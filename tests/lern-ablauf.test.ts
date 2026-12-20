// Mechanism proof (2026-11-20, Kademe 1): replays session 07a32c1e through the extracted Lernen flow gates
// (apps/web/lib/lern-ablauf.ts) with the constants unchanged and checks that the 20 recorded unit results and the
// screen markers (Punkt sequence incl. Nochmal, «er versteht es nicht», «über Zeit», block jump at minute 37,
// simulation at minute 45) come out again.
// Run: deno test -A tests/   (root: pnpm test)
// The replay runs with REGELN_ALT — the rules the session actually ran under. The Kademe 1 rules (REGELN) change the flow
// from the first divergence on; a replay with them is counterfactual (the model would have answered differently) and is not
// used as proof — tests/lern-regeln.test.ts covers the new rules with synthetic scenarios.
//
// INPUTS (from the recording, never the recorded outcome):
//   - turnLog: 2 483 transcript chunks with their client timestamps (sessions.analysis_transcript)
//   - startedAt: recordingStartedAtMs (set in the same tick as startedAtRef)
//   - call times: the `at` of each unit result (the model's punkt_abschliessen call; `at` is taken after the Prüfer await)
//   - Prüfer verdicts: the 8 «Prüfer-Check» lines, in order, injected as the Prüfer's answers
//   - the model's claimed status per call (not recorded) — see CLAIMS below, each inference is documented
//   - the 60-second tick: startedAt + k·60 s (the interval starts when the page goes live)
// NOT COVERED by this fixture (cur.text is not stored in the session): anahtar_yok (ERWARTET keywords), FRAGENLEITER
// Stufe, eigenes_beispiel, langantwort_kurz — their code was moved mechanically and is exercised by the synthetic tests.
import assert from "node:assert/strict";
import {
  type LernPunkt, type PrueferEingabe, type PrueferUrteil, type PunktArgs, anTranskript, lernplanSetzen, maxText, minutenTick, neuerLernState,
  punktAbschliessen, punktZeigen, REGELN_ALT, type Regeln, userText, userTurnEnde,
} from "../apps/web/lib/lern-ablauf.ts";

type Fixture = {
  startedAt: number; plan: LernPunkt[]; turnLog: { ts: number; text: string; speaker: "user" | "max" }[];
  unitResults: { at: number; nr: number; status: string; unitId: string; grund?: string; art?: string; stufe?: string; frage_id?: string[] }[];
  transcript: string;
};
const F: Fixture = JSON.parse(await Deno.readTextFile(new URL("./fixtures/sitzung-07a32c1e.json", import.meta.url)));

/* CLAIMS — what the model passed to punkt_abschliessen (not recorded). Default: status «sitzt» with
   letzte_antwort_ohne_korrektur_richtig=true, hilfe_gebraucht=false (no «hilfe_flag» row exists, so every sitzt claim
   carried these flags). «unsicher» only where the recording shows no Prüfer-Check before the close (a sitzt claim that
   passes the earlier gates always reaches the Prüfer and leaves a «Prüfer-Check» line) and the gate was open, or where MAX
   announced «unsicher» itself. stufe/frage_id are echoes of the model's arguments (the fixture has no FRAGENLEITER). */
const U = (stufe?: string): PunktArgs => ({ status: "unsicher", ...(stufe ? { stufe } : {}) });
const S = (stufe?: string, frage_id?: string[]): PunktArgs => ({ status: "sitzt", letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false, ...(stufe ? { stufe } : {}), ...(frage_id ? { frage_id } : {}) });
export const CLAIMS: PunktArgs[] = [
  S(), S(), S(), S("III"),              // P1: korrektur ×2, Prüfer teilweise, Prüfer «nicht möglich» behind a closed gate
  S(), S(), S(), S(), U("II"),          // P2: Prüfer teilweise, «nicht verstanden» ×3 (sitzt or unsicher give the same row), close without Prüfer-Check
  S(), S(), S(), S("III"),              // P3: Prüfer ×2, korrektur, Prüfer teilweise behind a closed gate
  S(), U(), S(), S("III", ["enzym_spezifitat"]), // Nochmal P1: korrektur; call 2 has no Prüfer-Check with the gate open → unsicher; Prüfer teilweise; Prüfer richtig
  U("III"),                             // Prüfungsblock: «Langantwort ≈ 58 Wörter», no Prüfer-Check
  U(), U("I"),                          // P7: zu früh unsicher, then unsicher
];
export const VERDICTS: PrueferUrteil[] = [...F.transcript.matchAll(/^\[Bildschirm: Prüfer-Check Punkt \d+ — (richtig|teilweise|falsch|nicht möglich)(?: · (.*))?\]$/gm)]
  .map((m) => m[1] === "nicht möglich" ? null : { urteil: m[1], grund: m[2] ?? "" });

const MARKER = /^\[Bildschirm: (Punkt \d+ von |Punkt \d+ abgeschlossen|Prüfer-Check|er versteht es nicht|Punkt \d+ über Zeit|Zeit \(|Prüfungssimulation|er will weiter|Punkt auf seinen Wunsch)/;
const marker = (t: string) => t.split("\n").filter((z) => MARKER.test(z));

type Event = { t: number; ord: number; k: "user" | "max" | "tick" | "call"; text?: string; i?: number };

export async function replay(claims: PunktArgs[], verdicts: PrueferUrteil[], regeln: Regeln = REGELN_ALT) {
  const L = neuerLernState(regeln);
  let tr = "";
  let now = F.startedAt - 300; // the plan is shown just before startedAtRef is set
  const zeige = (p: LernPunkt | undefined) => { if (p) tr += punktZeigen(L, p, now); };
  zeige(lernplanSetzen(L, structuredClone(F.plan), "PRÜFUNGSSIMULATION (fixture)", now));
  const ev: Event[] = [];
  F.turnLog.forEach((x, n) => ev.push({ t: x.ts, ord: n, k: x.speaker, text: x.text }));
  const ende = Math.max(...F.turnLog.map((x) => x.ts));
  for (let k = 1; F.startedAt + k * 60_000 <= ende; k++) ev.push({ t: F.startedAt + k * 60_000, ord: 1e6 + k, k: "tick" });
  F.unitResults.forEach((r, i) => ev.push({ t: r.at, ord: 2e6 + i, k: "call", i }));
  ev.sort((a, b) => a.t - b.t || a.ord - b.ord);
  const q = [...verdicts]; let prueferCalls = 0; const prueferEingaben: PrueferEingabe[] = [];
  const antworten: Record<string, unknown>[] = [];
  for (const e of ev) {
    now = e.t;
    if (e.k === "user") {
      tr = anTranskript(tr, "Suat", e.text!);
      for (const m of userText(L, e.text!).marken) tr += m;
      userTurnEnde(L);
    } else if (e.k === "max") {
      maxText(L, e.text!);
      tr = anTranskript(tr, "Max", e.text!);
    } else if (e.k === "tick") {
      for (const m of minutenTick(L, now, F.startedAt).marken) tr += m;
    } else {
      antworten.push(await punktAbschliessen(L, claims[e.i!], {
        now: () => now, startedAt: F.startedAt, fach: "biologie", transcript: () => tr, mark: (s) => { tr += s; },
        pruefer: (pe) => { prueferCalls++; prueferEingaben.push(pe); return Promise.resolve(q.shift() ?? null); },
        zeigePunkt: zeige, ladeFortschritt: () => {}, kompakt: (x) => x,
      }));
    }
  }
  return { L, tr, prueferCalls, rest: q.length, antworten, prueferEingaben };
}

Deno.test("replay 07a32c1e: 20 unit results reproduced with unchanged constants", async () => {
  const r = await replay(CLAIMS, VERDICTS);
  assert.equal(VERDICTS.length, 8);
  assert.equal(r.prueferCalls, 8, "Prüfer reached exactly 8 times");
  assert.deepEqual(r.L.results, F.unitResults);
});

Deno.test("replay 07a32c1e: screen markers reproduced (Nochmal order, nicht verstanden, über Zeit, block 37 min, sim 45 min)", async () => {
  const r = await replay(CLAIMS, VERDICTS);
  assert.deepEqual(marker(r.tr), marker(F.transcript));
  assert.ok(r.tr.includes("[Bildschirm: Zeit (37 Min.) — weiter zum Prüfungsblock, 4 Punkte für das nächste Mal]"));
  assert.ok(r.tr.includes("[Bildschirm: Prüfungssimulation — Zeit (45 Min.), noch 3 Punkte für das nächste Mal]"));
});
