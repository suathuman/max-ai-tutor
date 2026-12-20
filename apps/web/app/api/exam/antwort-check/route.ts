// ANTWORT-CHECK — server side (DALGA 7, 2026-12-15). Key only here. The page calls it once per content answer while MAX speaks; every
// failure is { ok:false } and the page shows nothing (never a guessed correction). Every call is written to usage_ledger.
// Model measured on the 34 real answers of e014a94d: Haiku 5.5 and Haiku 4.5 missed wrong statements or corrected hearing errors, Sonnet 5.5
// found them all (median 2.7 s — asynchronous, MAX does not wait). Rules + material are cached (same prefix for a whole Punkt).
import { NextResponse } from "next/server";
import { checkPrompt, parseCheck } from "../../../../lib/antwort-check";
import { ledgerClaude } from "../../../../lib/gemini-usage";

const MODEL = process.env.MAX_CHECK_MODEL || "claude-sonnet-5-5";
type Usage = { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { sessionId?: string; unitId?: string; frage?: string; antwort?: string; titel?: string; stoff?: string };
  if (!b.antwort?.trim() || !b.titel) return NextResponse.json({ ok: false, fehler: "eingabe" }, { status: 400 });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json({ ok: false, fehler: "schluessel" }, { status: 503 });
  const antwort = b.antwort.slice(0, 3500);
  const p = checkPrompt({ frage: String(b.frage ?? "").slice(-700), antwort, titel: b.titel.slice(0, 300), stoff: String(b.stoff ?? "").slice(0, 7000) });
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(12_000),
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 600, ...(MODEL.includes("sonnet-5") ? { thinking: { type: "between_tools" } } : MODEL.includes("haiku-5") ? { thinking: { type: "disabled" } } : {}),
        system: [{ type: "text", text: p.system, cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: p.user }] }),
    });
    if (!res.ok) throw new Error(`claude ${res.status}`);
    const j = (await res.json()) as { content?: { type: string; text?: string }[]; usage?: Usage };
    const u = j.usage ?? {};
    // ledger in full-price input tokens: cache write 1.25×, cache read 0.1×
    void ledgerClaude({ service: "antwort-check", model: MODEL, inputTokens: Math.round((u.input_tokens ?? 0) + 1.25 * (u.cache_creation_input_tokens ?? 0) + 0.1 * (u.cache_read_input_tokens ?? 0)), outputTokens: u.output_tokens ?? 0, sessionId: b.sessionId });
    const text = (j.content ?? []).filter((x) => x.type === "text").map((x) => x.text ?? "").join("");
    const befund = parseCheck(text, antwort);
    if (!befund) throw new Error(`unlesbar: ${text.slice(0, 120)}`);
    console.log("[antwort-check]", JSON.stringify({ session: b.sessionId, unit: b.unitId, ...befund }));
    return NextResponse.json({ ok: true, befund });
  } catch (e) {
    console.error("[antwort-check] fehler", b.sessionId, b.unitId, String(e).slice(0, 200));
    return NextResponse.json({ ok: false, fehler: "modell" }, { status: 502 });
  }
}
