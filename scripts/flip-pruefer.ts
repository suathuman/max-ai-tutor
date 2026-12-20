// FLIP TEST (A4c, 2026-11-20) — the Prüfer verdicts of session 07a32c1e, old prompt vs new Einstieg measure.
// Real Claude calls (Haiku, ~4k tokens in each) → NOT part of `pnpm test`; needs MAX_FLIP=1 and ANTHROPIC_API_KEY:
//   MAX_FLIP=1 deno run -A --no-check --env-file=~/max/apps/web/.env.local scripts/flip-pruefer.ts [--wdh 3]
// Inputs are exactly what the page sent: the legacy replay (tests/lern-ablauf.test.ts) rebuilds the transcript and the Prüfer
// input at each of the 8 calls. INHALT comes from the exam_units export (the session's Punkt texts are not stored); these
// Einstieg units have no ERWARTET, as in the session.
// Expectation (Suat / plan): real errors stay rejected — «Denaturierung am meisten umkehrbar» (#1), Katalase cut off (#4, #5);
// nitpicks are accepted — «Brot kein gutes Beispiel» (#3), «Mulde vereinfacht» (#7). #6 (Kofaktoren, off the Lehrstoff) and
// the controls #2 (old parse failure) and #8 (richtig) are reported.
import { CLAIMS, replay, VERDICTS } from "../tests/lern-ablauf.test.ts";
import { parseRichterAntwort, richterPrompt } from "../apps/web/lib/richter-prompt.ts";

if (Deno.env.get("MAX_FLIP") !== "1") { console.error("MAX_FLIP=1 setzen (echte Claude-Aufrufe)."); Deno.exit(2); }
const key = Deno.env.get("ANTHROPIC_API_KEY"); if (!key) { console.error("ANTHROPIC_API_KEY fehlt"); Deno.exit(2); }
const MODEL = Deno.env.get("MAX_RICHTER_MODEL") || "claude-haiku-4-5-20251001";
const wdh = Number(Deno.args[Deno.args.indexOf("--wdh") + 1]) || 3;
const F = JSON.parse(await Deno.readTextFile(new URL("../tests/fixtures/sitzung-07a32c1e.json", import.meta.url)));
const r = await replay(CLAIMS, VERDICTS);
const ERWARTUNG: Record<number, string> = { 1: "RET", 3: "kabul", 4: "RET", 5: "RET", 6: "?", 7: "kabul", 2: "(kontrol)", 8: "(kontrol)" };
let tin = 0, tout = 0;
async function urteil(prompt: string, maxTokens: number) {
  const t0 = Date.now();
  const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": key!, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] }) });
  const j = await res.json() as { content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number }; stop_reason?: string };
  tin += j.usage?.input_tokens ?? 0; tout += j.usage?.output_tokens ?? 0;
  const text = (j.content ?? []).filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
  let u = "parse-fehler"; try { u = parseRichterAntwort(text).urteil; } catch { /* stays */ }
  return { u, ms: Date.now() - t0, out: j.usage?.output_tokens ?? 0, stop: j.stop_reason };
}
const zeilen: string[] = [];
for (let i = 0; i < r.prueferEingaben.length; i++) {
  const e = r.prueferEingaben[i];
  const ui = F.unitInhalt[e.unitId] ?? { inhalt: "", erwartet: "" };
  const basis = { titel: e.titel, inhalt: ui.inhalt, erwartet: ui.erwartet || e.erwartet, antworten: e.antworten, fragen: e.fragen, lehrerVorher: e.lehrerVorher, punktFehler: e.punktFehler };
  const alt: string[] = [], neu: string[] = []; const ms: number[] = []; const out: number[] = [];
  for (let k = 0; k < wdh; k++) {
    const a = await urteil(richterPrompt(basis), 600); alt.push(a.u);
    const n = await urteil(richterPrompt({ ...basis, art: e.art }), 600); neu.push(n.u); ms.push(n.ms); out.push(n.out);
  }
  const aufgezeichnet = VERDICTS[i]?.urteil ?? "nicht möglich";
  zeilen.push(`#${i + 1} ${e.unitId.slice(0, 8)} ${e.art} | Sitzung: ${aufgezeichnet} | alt: ${alt.join(",")} | neu (art=vor): ${neu.join(",")} | erwartet: ${ERWARTUNG[i + 1]} | ms ${Math.min(...ms)}–${Math.max(...ms)} | out ${Math.max(...out)} tok\n   Antwort: ${e.antworten.at(-1)?.slice(0, 140)}`);
}
console.log(zeilen.join("\n"));
console.log(`Tokens: in ${tin}, out ${tout} ≈ ${((tin * 1 + tout * 5) / 1e6).toFixed(3)} USD (Haiku 4.5 Listenpreis)`);
