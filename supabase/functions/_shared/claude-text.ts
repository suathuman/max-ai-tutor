// CLAUDE ÖNDE, GEMINI YEDEK (2026-10-14). Suat: «puanlama vb. için Anthropic kredisini kullan — şu anki yapı
// bozulmadan; canlı oturum Claude'a GİTMEZ.» Gemini kredisi canlı sesle ortak (10 Ekim'de bitmişti); oturum
// DIŞI metin işleri (notlama, Lernen işaretleme) önce Claude'a gidiyor. Bu dosya yalnız Claude çağrısını yapar;
// her hata `{ ok:false }` döner ve çağıran kendi eski Gemini çağrısına düşer — dönüş biçimi değişmez.
// Uygulama örneği ve ölçümler: uzh-prep tools/model-metin.js.
//  - claude-sonnet-5-5 varsayılan olarak DÜŞÜNÜYOR: çıktı bütçesinin tamamı düşünmeye gidip cevap boş
//    gelebiliyor → thinking:{type:"between_tools"} (bu modelde "disabled" 400 veriyor).
//  - temperature bu modellerde 400 («deprecated») → gönderilmiyor.
//  - Claude aynı istemde Gemini'den uzun yazıyor → çağıran cömert max_tokens verir; stop_reason=max_tokens
//    kesik cevap demek → hata sayılır (kesik JSON = sonuç yok).
//  - MODEL_SAGLAYICI=gemini → Claude hiç denenmez (geri dönüş / karşılaştırma için).
// Deno (Edge Functions) ve Node (scripts/assess-kalibrasyon) ikisinde de çalışır.

const env = (k: string): string | undefined => {
  const g = globalThis as { Deno?: { env: { get(k: string): string | undefined } }; process?: { env: Record<string, string | undefined> } };
  return g.Deno?.env.get(k) ?? g.process?.env[k];
};

export const CLAUDE_TEXT_MODEL = () => env("CLAUDE_TEXT_MODEL") ?? "claude-sonnet-5-5";

export function claudeEnabled(): boolean {
  return Boolean(env("ANTHROPIC_API_KEY")) && env("MODEL_SAGLAYICI") !== "gemini";
}

/** USD / 1M token — platform.claude.com/docs/en/about-claude/pricing, 2026-10-20'de okundu. Haiku 5.5: istem >100K token
 *  ise 0.50 / 2.50. Tabloda olmayan model: cost 0, provider sonunda «?» (tahmin yok). Düşünme token'ı output_tokens'ta. */
const CLAUDE_PRICES: Record<string, { in: number; out: number; inLong?: number; outLong?: number }> = {
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-4-5-20251001": { in: 1, out: 5 }, // sitzt-richter (RICHTER_MODEL)
  "claude-haiku-5-5": { in: 0.1, out: 0.5, inLong: 0.5, outLong: 2.5 },
};
export function claudeCost(model: string, tin: number, tout: number): { usdIn: number; usdOut: number; priced: boolean } {
  const p = CLAUDE_PRICES[model];
  if (!p) return { usdIn: 0, usdOut: 0, priced: false };
  const long = tin > 100_000 && p.inLong !== undefined;
  const r5 = (x: number) => Math.round(x * 100000) / 100000;
  return { usdIn: r5((tin * (long ? p.inLong! : p.in)) / 1e6), usdOut: r5((tout * (long ? p.outLong! : p.out)) / 1e6), priced: true };
}

/** usage_ledger (2026-10-20, Suat: «ayda 100 USD Anthropic kredisi var — tasarruf ettiren her yerde kullan»; aylık
 *  harcama ölçülsün). supabase DIŞARIDAN verilir — bu dosya Node'da da çalışır, istemci import etmez. Asla fırlatmaz. */
export interface ClaudeLedger {
  supabase: { from(t: string): { insert(rows: unknown): PromiseLike<{ error: unknown }> } };
  service: string;
  userId?: string | null;
  sessionId?: string | null;
}
async function ledgerClaude(l: ClaudeLedger, model: string, tin: number, tout: number): Promise<void> {
  try {
    const userId = l.userId ?? env("MAX_USER_ID");
    if (!userId) return;
    const c = claudeCost(model, tin, tout);
    const base = { user_id: userId, session_id: l.sessionId ?? null, service: l.service, provider: `${model}${c.priced ? "" : "?"}` };
    const { error } = await l.supabase.from("usage_ledger").insert([
      { ...base, units: tin, unit_type: "token_in", cost_usd: c.usdIn },
      { ...base, units: tout, unit_type: "token_out", cost_usd: c.usdOut },
    ]);
    if (error) console.error("claude usage_ledger insert failed (non-fatal)", l.service, error);
  } catch (err) {
    console.error("claude usage_ledger failed (non-fatal)", l.service, String(err).slice(0, 200));
  }
}

export type ClaudeReply = { ok: true; text: string; model: string } | { ok: false; status: number | string };

export async function callClaude(
  prompt: string,
  opts: { caller: string; maxTokens: number; json?: boolean; model?: string; system?: string; ledger?: ClaudeLedger },
): Promise<ClaudeReply> {
  const key = env("ANTHROPIC_API_KEY");
  if (!key) return { ok: false, status: "no_key" };
  const model = opts.model ?? CLAUDE_TEXT_MODEL();
  const system = [opts.system, opts.json ? "Antworte ausschliesslich mit gültigem JSON, ohne Codeblock und ohne Begleittext." : ""].filter(Boolean).join("\n\n");
  let res: Response | null = null;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model,
          max_tokens: opts.maxTokens,
          ...(model.includes("sonnet") || model.includes("opus") ? { thinking: { type: "between_tools" } } : {}),
          // 2026-10-20: claude-haiku-5-5 da varsayılan DÜŞÜNÜYOR — 3 000 token'ın tamamı düşünmeye gitti, metin boş (ölçüldü);
          // «between_tools» burada cevapsız döndü, «disabled» çalışıyor.
          ...(model.includes("haiku-5") ? { thinking: { type: "disabled" } } : {}),
          ...(system ? { system } : {}),
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (res.ok) break;
      if (!(res.status === 429 || res.status >= 500) || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
  } catch (err) {
    console.error(`${opts.caller}: claude network`, String(err).slice(0, 200));
    return { ok: false, status: "network" };
  }
  if (!res || !res.ok) {
    console.error(`${opts.caller}: claude failed`, res?.status, res ? (await res.text()).slice(0, 200) : "");
    return { ok: false, status: res?.status ?? "no_response" };
  }
  const data = await res.json() as { content?: { type: string; text?: string }[]; stop_reason?: string; usage?: { input_tokens?: number; output_tokens?: number } };
  const text = (data.content ?? []).filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
  // Tüketim — function loglarında «[model-usage]» ile aranır (ölçmeden tasarruf rakamı verme).
  console.log("[model-usage]", JSON.stringify({ caller: opts.caller, provider: "anthropic", model, in: data.usage?.input_tokens ?? 0, out: data.usage?.output_tokens ?? 0, stop: data.stop_reason }));
  // Kesik/boş cevap da faturalanır → ledger sonuç kontrolünden ÖNCE.
  if (opts.ledger) await ledgerClaude(opts.ledger, model, data.usage?.input_tokens ?? 0, data.usage?.output_tokens ?? 0);
  if (data.stop_reason === "max_tokens") return { ok: false, status: "max_tokens" };
  if (!text.trim()) return { ok: false, status: "empty" };
  return { ok: true, text, model };
}
