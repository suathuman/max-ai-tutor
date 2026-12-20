// Long-phase hold decision (apps/web/lib/voice/hold-karar.ts) — 2026-11-20. Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { HOLD_ECHT_SPRACHE_MS, holdEntscheid, holdStimme, NICHT_ABGESPIELT, nichtAbgespieltMarkieren, type Hold, type HoldRegel } from "../apps/web/lib/voice/hold-karar.ts";

const HOLD_MS = 1_200, FRAME = 256, T = 1_000_000;
/** Runs the client's 100-ms interval over a hold; `stimme(t)` = is the mic frame ending at t voiced; `tx` = input transcript time. */
function lauf(regel: HoldRegel, stimme: (dt: number) => boolean, tx = 0): { e: string; at: number } {
  const h: Hold = { startedAt: T, voiceMs: 0 };
  let lastVoice = T - 500; // he spoke just before MAX started (that is why the hold exists)
  for (let dt = 100; dt <= 3_000; dt += 100) {
    if (dt % FRAME < 100) { const v = stimme(dt); holdStimme(h, FRAME, v); if (v) lastVoice = T + dt; } // a mic frame ends
    const e = holdEntscheid(h, { now: T + dt, lastUserVoiceMs: lastVoice, lastUserTxMs: tx && T + dt >= tx ? tx : 0, holdMs: HOLD_MS }, regel);
    if (e !== "warten") return { e, at: dt };
  }
  return { e: "warten", at: -1 };
}

Deno.test("hold: one mic peak → OLD rule drops the turn, NEW rule plays it after LONG_HOLD_MS (07a32c1e 2348 s: ~0.25 s voiced, then silence)", () => {
  const peak = (dt: number) => dt >= 256 && dt < 512;
  assert.deepEqual(lauf("alt", peak).e, "verwerfen");
  assert.deepEqual(lauf("echt", peak), { e: "abspielen", at: HOLD_MS });
});

Deno.test("hold: continuous speech (≥ 600 ms voiced) → drop under both rules", () => {
  const spricht = (dt: number) => dt >= 200;
  assert.equal(lauf("echt", spricht).e, "verwerfen");
  assert.equal(lauf("alt", spricht).e, "verwerfen");
  assert.ok(HOLD_ECHT_SPRACHE_MS > FRAME * 2 && HOLD_ECHT_SPRACHE_MS <= FRAME * 3, "two frames are not enough, three are");
  assert.equal(lauf("echt", (dt) => dt >= 256 && dt < 768).e, "abspielen", "two voiced frames (512 ms) still play");
});

Deno.test("hold: a server input transcript after the hold started → drop (even without mic level)", () => {
  assert.deepEqual(lauf("echt", () => false, T + 400).e, "verwerfen");
  assert.deepEqual(lauf("echt", () => false, T - 50).e, "abspielen", "a transcript from before the hold does not count");
});

Deno.test("hold: OLD rule unchanged — no voice → plays at LONG_HOLD_MS; any voice after start → drop at once", () => {
  assert.deepEqual(lauf("alt", () => false), { e: "abspielen", at: HOLD_MS });
  assert.equal(lauf("alt", (dt) => dt === 800).e, "verwerfen");
  // old rule ignores transcripts and the voiced total
  const h: Hold = { startedAt: T, voiceMs: 5_000 };
  assert.equal(holdEntscheid(h, { now: T + 100, lastUserVoiceMs: T - 1, lastUserTxMs: T + 50, holdMs: HOLD_MS }, "alt"), "warten");
});

Deno.test("dropped turn: MAX's line after Suat's last line gets «(nicht abgespielt)»; idempotent; no line yet → null", () => {
  const tr = "\nMax: Frage eins?\nSuat: Antwort.\n[Bildschirm: Lob-Hinweis]\nMax: Erzählen Sie mir alles";
  const m = nichtAbgespieltMarkieren(tr)!;
  assert.equal(m, `\nMax: Frage eins?\nSuat: Antwort.\n[Bildschirm: Lob-Hinweis]\nMax: ${NICHT_ABGESPIELT}Erzählen Sie mir alles`);
  assert.equal(nichtAbgespieltMarkieren(m), m);
  assert.equal(nichtAbgespieltMarkieren("\nMax: Frage?\nSuat: Antwort."), null);
});
