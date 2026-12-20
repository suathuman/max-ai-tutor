// SITZT-PRÜFER (2026-10-14, Suat: «evet, Claude Haiku ile») — YALNIZ SUNUCUDA (app/api/exam/sitzt-pruefen).
// Neden: uzh-cb döküm incelemesi — 9 birimin 5'i yanlış ya da yardımlı cevapla «sitzt» kapandı; kapı MAX'ın kendi
// beyanına (yardım yok, doğru) dayanıyordu, ekran cevabın DOĞRULUĞUNU yargılayamıyordu. Bu modül birimin ERWARTET'i +
// INHALT'ı ile Suat'ın o birimdeki son iki cevabını karşılaştırır. Hata → çağıran «Prüfung nicht möglich» (kapalı başarısızlık).
import "server-only";
import { ledgerClaude } from "./gemini-usage";
import { parseRichterAntwort, richterPrompt, type RichterEingabe, type Urteil } from "./richter-prompt";
export { richterPrompt };

export type { Urteil };
export interface RichterErgebnis { urteil: Urteil; grund: string; model: string }

// Model id from env (MAX rule: model ids live in env); default = the model the Prüfer was calibrated with (2026-10-14).
export const RICHTER_MODEL = process.env.MAX_RICHTER_MODEL || "claude-haiku-4-5-20251001";

export async function richte(a: RichterEingabe & { sessionId?: string }, timeoutMs = 8000): Promise<RichterErgebnis> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY fehlt");
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctl.signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: RICHTER_MODEL, max_tokens: 600, /* 2026-11-20: 200 cut the JSON (07a32c1e, 2 of 8 calls hit 200) */ messages: [{ role: "user", content: richterPrompt(a) }] }),
    });
    if (!res.ok) throw new Error(`claude ${res.status}`);
    const j = (await res.json()) as { content?: { type: string; text?: string }[]; stop_reason?: string; usage?: { input_tokens?: number; output_tokens?: number } };
    // usage_ledger — oturum içinde: beklemeden (gecikme eklemesin), hata asla yukarı çıkmaz.
    void ledgerClaude({ service: "sitzt-pruefen", model: RICHTER_MODEL, inputTokens: j.usage?.input_tokens ?? 0, outputTokens: j.usage?.output_tokens ?? 0, sessionId: a.sessionId });
    const text = (j.content ?? []).filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
    if (j.stop_reason === "max_tokens") console.warn("[sitzt-pruefer] max_tokens erreicht", a.sessionId ?? "");
    const o = parseRichterAntwort(text);
    return { urteil: o.urteil, grund: o.grund.slice(0, 300), model: RICHTER_MODEL };
  } finally {
    clearTimeout(t);
  }
}
