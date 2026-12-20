// CLAUDE ÖNDE, GEMINI YEDEK — oturum DIŞI metin işleri için tek giriş (2026-10-20, Suat: «ayda 100 USD Anthropic
// kredisi var; tasarruf ettiren her yerde kullan»). Önce callClaude (claude-text.ts); HER hatada eski Gemini Flash
// çağrısı (429/5xx'te bekleyerek tekrar) — dönüş biçimi aynı: düz metin. İki taraf da usage_ledger'a yazar
// (claude-text.ts / gemini-usage.ts). Canlı ses buraya GELMEZ (ücretsiz Gemini anahtarlarında kalır).
// MODEL_SAGLAYICI=gemini → Claude hiç denenmez (geri dönüş).
import { callClaude, claudeEnabled } from "./claude-text.ts";
import { ledgerGemini, geminiTextKeys } from "./gemini-usage.ts";
import { getServiceClient } from "./supabase-client.ts";

type Ledger = { from(t: string): { insert(rows: unknown): PromiseLike<{ error: unknown }> } };

export async function callTextModel(
  prompt: string,
  o: {
    /** usage_ledger.service ve log etiketi */
    service: string;
    maxTokens: number;
    json?: boolean;
    claudeModel?: string;
    geminiTemperature?: number;
    geminiAttempts?: number;
    geminiBackoffMs?: number;
    supabase?: Ledger;
    userId?: string | null;
    sessionId?: string | null;
  },
): Promise<{ ok: true; text: string; provider: "claude" | "gemini"; model: string } | { ok: false; status: number | string }> {
  const supabase = o.supabase ?? (getServiceClient() as unknown as Ledger);
  if (claudeEnabled()) {
    const c = await callClaude(prompt, {
      caller: o.service, maxTokens: o.maxTokens, json: o.json, model: o.claudeModel,
      ledger: { supabase, service: o.service, userId: o.userId, sessionId: o.sessionId },
    });
    if (c.ok) return { ok: true, text: c.text, provider: "claude", model: c.model };
    console.error(`${o.service}: claude ${c.status} → Gemini yedeğe düşülüyor`);
  }
  const keys = geminiTextKeys(); // yalnız ücretsiz anahtarlar; denemeler arasında döner (429 → öteki)
  if (!keys.length) return { ok: false, status: "no_gemini_key" };
  const model = Deno.env.get("GEMINI_FLASH_MODEL_ID") ?? "gemini-flash-latest";
  const attempts = Math.max(o.geminiAttempts ?? 3, keys.length * 2); // 2026-11-23: her anahtar en az iki kez (geçici 503 sonrası ikinci şans)
  const backoff = o.geminiBackoffMs ?? 2000;
  let res: Response | null = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const apiKey = keys[attempt % keys.length];
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          ...(o.json ? { responseMimeType: "application/json" } : {}),
          ...(o.geminiTemperature !== undefined ? { temperature: o.geminiTemperature } : {}),
        },
      }),
    });
    if (res.ok) break;
    if (attempt === attempts - 1) break;
    // 2026-11-23: kredi/erişim hatası (401/402/403) → beklemeden sıradaki anahtar (ücretsiz-1 402 «prepayment depleted» veriyordu,
    // eski kod 402'de duruyordu, ücretsiz-2 hiç denenmiyordu). 400 vb. istek hatası → dur.
    if (res.status === 401 || res.status === 402 || res.status === 403) continue;
    if (!(res.status === 429 || res.status >= 500)) break;
    await new Promise((r) => setTimeout(r, backoff * (attempt + 1)));
  }
  if (!res || !res.ok) {
    console.error(`${o.service}: gemini failed`, res?.status, res ? (await res.text()).slice(0, 300) : "");
    return { ok: false, status: res?.status ?? "no_response" };
  }
  const data = await res.json();
  await ledgerGemini({ supabase, service: o.service, requestedModel: model, data, userId: o.userId, sessionId: o.sessionId });
  const text = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  return { ok: true, text, provider: "gemini", model: data.modelVersion ?? model };
}
