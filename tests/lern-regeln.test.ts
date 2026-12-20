// Kademe 1 rules (2026-11-20) — synthetic scenarios on the pure flow module (no network, no model).
// Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import {
  type LernPunkt, type PrueferUrteil, type PunktArgs, type Regeln, anTranskript, lernplanSetzen, maxText, minutenTick, neuerLernState,
  punktAbschliessen, punktZeigen, REGELN, REGELN_VOR_DALGA1, userText, userTurnEnde, REGELN_VOR_DALGA7 } from "../apps/web/lib/lern-ablauf.ts";
import { parseRichterAntwort } from "../apps/web/lib/richter-prompt.ts";

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const punkt = (nr: number, art: string, unitId: string, extra: Partial<LernPunkt> = {}): LernPunkt =>
  ({ nr, von: 0, unitId, art, titel: `${art} ${nr}`, text: `INHALT:\nText ${nr}\nERWARTET (nur für dich): Kern ${nr} ist richtig.`, visualId: null, rolle: "neu", ...extra });

/** Small driver: a session with a clock, a transcript and a scripted Prüfer. */
export function sitzung(plan: LernPunkt[], opts: { regeln?: Regeln; verdicts?: PrueferUrteil[]; sim?: string } = {}) {
  const L = neuerLernState(opts.regeln ?? REGELN);
  plan.forEach((p) => { p.von = plan.length; });
  let now = T0; let tr = "";
  const notes: string[] = [];
  const verdicts = [...(opts.verdicts ?? [])]; let prueferCalls = 0;
  const zeige = (p: LernPunkt | undefined) => { if (p) tr += punktZeigen(L, p, now); };
  zeige(lernplanSetzen(L, plan, opts.sim ?? "", now));
  const deps = () => ({
    now: () => now, startedAt: T0, fach: "biologie", transcript: () => tr, mark: (x: string) => { tr += x; },
    pruefer: () => { prueferCalls++; return Promise.resolve(verdicts.length ? verdicts.shift()! : { urteil: "richtig", grund: "" }); },
    zeigePunkt: zeige, ladeFortschritt: () => {}, kompakt: (x: string) => x,
  });
  return {
    L, get tr() { return tr; }, notes, get prueferCalls() { return prueferCalls; },
    zeit(ms: number) { now += ms; },
    /** one exchange: MAX speaks, Suat answers (one user turn) */
    runde(suat = "Das ist meine Antwort mit Kern und Beispiel aus dem Alltag.", max = "Okay. Erklär mir das bitte genauer?") {
      maxText(L, max); tr = anTranskript(tr, "Max", max);
      now += 20_000;
      tr = anTranskript(tr, "Suat", suat);
      for (const m of userText(L, suat).marken) tr += m;
      userTurnEnde(L);
      now += 20_000;
    },
    tick() { const e = minutenTick(L, now, T0, deps()); for (const m of e.marken) tr += m; for (const n of e.notizen) notes.push(n.text); return e; },
    abschliessen(a: PunktArgs) { return punktAbschliessen(L, a, deps()); },
    deps,
  };
}
export const SITZT: PunktArgs = { status: "sitzt", letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false, eigenes_beispiel: true };

Deno.test("Prüfer parser: ```json fence and a cut-off object still give the verdict", () => {
  assert.deepEqual(parseRichterAntwort('```json\n{"urteil":"teilweise","grund":"Brot"}\n```'), { urteil: "teilweise", grund: "Brot" });
  // 07a32c1e 13:32:58: fenced and cut at max_tokens — no closing brace
  assert.deepEqual(parseRichterAntwort('```json\n{\n"urteil": "teilweise",\n"grund": "Die Kernaussage ist richtig, aber die Aussage «die Denat'),
    { urteil: "teilweise", grund: "Die Kernaussage ist richtig, aber die Aussage «die Denat" });
  assert.equal(parseRichterAntwort('{"urteil":"richtig","grund":"ok"}').urteil, "richtig");
  assert.throws(() => parseRichterAntwort("```json\n{\n"));
  assert.throws(() => parseRichterAntwort('{"urteil":"gut"}'));
});

Deno.test("Prüfer «nicht möglich» does not count as a rejection; bounded — the 2nd failure closes «unsicher», never «sitzt»", async () => {
  const s = sitzung([punkt(1, "begriff", "u1"), punkt(2, "begriff", "u2")], { verdicts: [null, null] });
  for (let i = 0; i < 3; i++) s.runde();
  const r1 = await s.abschliessen(SITZT);
  assert.equal(r1.abgelehnt, true);
  assert.equal(s.L.gateAblehnung, 0, "gate not counted");
  assert.equal(s.L.results.length, 0, "no «abgelehnt» row");
  assert.match(s.tr, /Prüfer-Check Punkt 1 — nicht möglich · technisch, zählt nicht/);
  s.runde();
  const r2 = await s.abschliessen(SITZT);
  assert.ok(!r2.abgelehnt);
  assert.deepEqual(s.L.results.map((r) => [r.unitId, r.status]), [["u1", "unsicher"]]);
});

Deno.test("counters belong to the Punkt: showing it again does not reset gate/ABG; a Nochmal round starts fresh", async () => {
  const { punktZeigen: zeigen, punktSchluessel } = await import("../apps/web/lib/lern-ablauf.ts");
  const p1 = punktpaar();
  const s = sitzung([p1, punkt(2, "begriff", "u2")]);
  s.L.gateAblehnung = 2; s.L.prueferAusfall = 1; s.zeit(3 * MIN);
  zeigen(s.L, s.L.plan[1], T0 + 3 * MIN);           // leave Punkt 1
  assert.equal(s.L.gateAblehnung, 0);
  zeigen(s.L, p1, T0 + 5 * MIN);                    // the same Punkt again
  assert.equal(s.L.gateAblehnung, 2); assert.equal(s.L.prueferAusfall, 1); assert.equal(s.L.punktErstAt, T0);
  const nochmal = { ...p1, titel: "Nochmal: " + p1.titel };
  assert.notEqual(punktSchluessel(nochmal), punktSchluessel(p1));
  zeigen(s.L, nochmal, T0 + 6 * MIN);
  assert.equal(s.L.gateAblehnung, 0, "Nochmal round = new Punkt");
});
function punktpaar() { return punkt(1, "begriff", "u1"); }

Deno.test("legacy rules (REGELN_ALT) reset the counters on every showing", async () => {
  const { punktZeigen: zeigen, REGELN_ALT } = await import("../apps/web/lib/lern-ablauf.ts");
  const p1 = punkt(1, "begriff", "u1");
  const s = sitzung([p1, punkt(2, "begriff", "u2")], { regeln: REGELN_ALT });
  s.L.gateAblehnung = 2;
  zeigen(s.L, s.L.plan[1], T0 + MIN); zeigen(s.L, p1, T0 + 2 * MIN);
  assert.equal(s.L.gateAblehnung, 0);
});

Deno.test("A1: an Einstieg gets at most 2 rejections, then «unsicher · später» — re-queued at the END, not two Punkte later", async () => {
  const s = sitzung([punkt(1, "vor", "v1"), punkt(2, "begriff", "b2"), punkt(3, "schritt", "b3"), punkt(4, "pruefungsblock", "k1")],
    { verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "y" }, { urteil: "teilweise", grund: "z" }] });
  for (let i = 0; i < 3; i++) s.runde();
  assert.equal((await s.abschliessen(SITZT)).abgelehnt, true);
  s.runde();
  assert.equal((await s.abschliessen(SITZT)).abgelehnt, true);
  s.runde();
  const r3 = await s.abschliessen(SITZT); // third attempt: Prüfer says teilweise again — no third rejection
  assert.ok(!r3.abgelehnt);
  assert.deepEqual(s.L.results.map((r) => [r.status, r.grund ?? ""]), [["abgelehnt", "pruefer"], ["abgelehnt", "pruefer"], ["unsicher", "spaeter"]]);
  assert.match(s.tr, /Punkt 1 abgeschlossen — unsicher · später/);
  assert.deepEqual(s.L.plan.map((p) => p.titel), ["vor 1", "begriff 2", "schritt 3", "pruefungsblock 4", "vor 1"], "back once, at the end");
  assert.equal(s.L.plan[s.L.idx].unitId, "b2");
});

Deno.test("A1: a sitzt that passes the Prüfer still counts after the cap", async () => {
  const s = sitzung([punkt(1, "vor", "v1"), punkt(2, "begriff", "b2")],
    { verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "y" }, { urteil: "richtig", grund: "" }] });
  for (let i = 0; i < 3; i++) s.runde();
  await s.abschliessen(SITZT); s.runde(); await s.abschliessen(SITZT); s.runde();
  await s.abschliessen(SITZT);
  assert.equal(s.L.results.at(-1)!.status, "sitzt");
});

Deno.test("A1: after 6 minutes the SCREEN closes the Einstieg (tick), shows the next Punkt; a late call for the old Punkt does not count", async () => {
  // pre-D1 row («unsicher · später · Zeit»); DALGA 1 writes «offen» — tests/dalga1-web.test.ts
  const s = sitzung([punkt(1, "vor", "v1"), punkt(2, "begriff", "b2"), punkt(3, "pruefungsblock", "k1")], { regeln: REGELN_VOR_DALGA1 });
  s.runde(); s.runde();
  s.zeit(4 * MIN); s.tick(); assert.equal(s.L.results.length, 0, "not yet at 5:20");
  s.zeit(1 * MIN);
  const e = s.tick();
  assert.deepEqual(s.L.results.map((r) => [r.unitId, r.status, r.grund]), [["v1", "unsicher", "spaeter"]]);
  assert.match(s.tr, /Punkt 1 abgeschlossen — unsicher · später · Zeit/);
  assert.match(s.tr, /\[Bildschirm: Punkt 2 von 3 — begriff 2\]/);
  assert.equal(e.notizen.length, 1);
  assert.match(e.notizen[0].text, /Die Zeit für diesen Einstieg ist um/);
  assert.match(e.notizen[0].text, /Text 2/, "the note carries the next Punkt");
  s.runde(); // he finishes his sentence
  const spaet = await s.abschliessen(SITZT);
  assert.ok(!spaet.abgelehnt);
  assert.equal(s.L.results.length, 1, "late call: no row, no rejection on Punkt 2");
  assert.equal(s.L.gateAblehnung, 0);
});

Deno.test("A1: the deferred Einstieg at the end gets one more attempt (its counters continue)", async () => {
  const s = sitzung([punkt(1, "vor", "v1"), punkt(2, "begriff", "b2")],
    { verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "y" }, { urteil: "teilweise", grund: "z" }, { urteil: "richtig", grund: "" }, { urteil: "teilweise", grund: "w" }] });
  for (let i = 0; i < 3; i++) s.runde();
  await s.abschliessen(SITZT); s.runde(); await s.abschliessen(SITZT); s.runde(); await s.abschliessen(SITZT); // später (+ «Richtig ist» card)
  s.runde("Kern 1 ist richtig."); // he reads the card once — not an answer of b2
  for (let i = 0; i < 3; i++) s.runde();
  await s.abschliessen(SITZT); // b2 sitzt
  assert.equal(s.L.plan[s.L.idx].unitId, "v1");
  for (let i = 0; i < 3; i++) s.runde();
  const r = await s.abschliessen(SITZT);
  assert.ok(!r.abgelehnt, "no further rejection");
  assert.equal(s.L.results.filter((x) => x.unitId === "v1" && x.status === "abgelehnt").length, 2);
  assert.equal(s.L.results.at(-1)!.status, "unsicher");
  assert.equal(s.L.plan.filter((p) => p.unitId === "v1").length, 2, "not re-queued a second time");
});

Deno.test("A2: at minute 15 the tick starts the first Prüfungsblock (answered Punkt closes «unsicher · Zeit»)", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "schritt", "b2"), punkt(3, "pruefungsblock", "k1"), punkt(4, "begriff", "c1"), punkt(5, "pruefungsblock", "k2")], { regeln: REGELN_VOR_DALGA7 });
  s.runde();
  s.zeit(13 * MIN); s.tick(); assert.equal(s.L.idx, 0, "not yet");
  s.zeit(1.5 * MIN);
  const e = s.tick();
  assert.equal(s.L.plan[s.L.idx].unitId, "k1");
  assert.deepEqual(s.L.results.map((r) => [r.unitId, r.status]), [["b1", "unsicher"]]);
  assert.match(s.tr, /Punkt 1 abgeschlossen — unsicher · Zeit\]/);
  assert.match(s.tr, /Zeit \(15 Min\.\) — weiter zum Prüfungsblock, 1 Punkte für das nächste Mal/);
  assert.match(e.notizen[0].text, /Prüfungsblock/);
  assert.match(e.notizen[0].text, /Text 3/);
});

Deno.test("A2: an untouched Punkt is not closed — the screen just jumps to the block", () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "pruefungsblock", "k1")], { regeln: REGELN_VOR_DALGA7 });
  s.zeit(15 * MIN); s.tick();
  assert.equal(s.L.results.length, 0);
  assert.equal(s.L.plan[s.L.idx].unitId, "k1");
});

Deno.test("A2: a rejected call after minute 15 does not delay the block", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "schritt", "b2"), punkt(3, "pruefungsblock", "k1")], { regeln: REGELN_VOR_DALGA7, verdicts: [{ urteil: "teilweise", grund: "x" }] });
  for (let i = 0; i < 3; i++) s.runde();
  s.zeit(15 * MIN);
  const r = await s.abschliessen(SITZT);
  assert.ok(!r.abgelehnt);
  assert.match(String(r.naechster_punkt), /Text 3/);
  assert.deepEqual(s.L.results.map((x) => [x.status, x.grund ?? ""]), [["abgelehnt", "pruefer"], ["unsicher", ""]]);
});

Deno.test("A2: the second block is due at minute 32, not before", async () => {
  // langPflicht off: this test is about the block clock, not the Langantwort refusal (tests/uyum-2026-11-22.test.ts)
  const s = sitzung([punkt(1, "pruefungsblock", "k1"), punkt(2, "begriff", "c1"), punkt(3, "schritt", "c2"), punkt(4, "pruefungsblock", "k2")], { regeln: { ...REGELN, langPflicht: null } });
  for (let i = 0; i < 4; i++) s.runde();
  await s.abschliessen({ status: "unsicher" }); // block 1 done
  s.runde(); s.zeit(20 * MIN); s.tick();
  assert.equal(s.L.plan[s.L.idx].unitId, "c1", "minute ~23: no jump");
  s.zeit(10 * MIN); s.tick();
  assert.equal(s.L.plan[s.L.idx].unitId, "k2");
});

Deno.test("A4a/b: an «unsicher» close is checked; teilweise → neutral «Richtig ist» card = the unit's ERWARTET; his repetition is not an answer of the next Punkt", async () => {
  const karten: (string | null)[] = [];
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")], { verdicts: [{ urteil: "teilweise", grund: "Haiku-Grund" }] });
  for (let i = 0; i < 4; i++) s.runde();
  const { punktAbschliessen: pa } = await import("../apps/web/lib/lern-ablauf.ts");
  const r = await pa(s.L, { status: "unsicher" }, {
    now: () => T0 + 5 * MIN, startedAt: T0, fach: "biologie", transcript: () => s.tr, mark: () => {},
    pruefer: () => Promise.resolve({ urteil: "teilweise", grund: "Haiku-Grund" }), zeigePunkt: (p) => { if (p) punktZeigenT(s, p); }, ladeFortschritt: () => {}, kompakt: (x) => x,
    karte: (t) => karten.push(t),
  });
  assert.deepEqual(karten, ["Kern 1 ist richtig."], "card text = ERWARTET, not the Prüfer's grund");
  assert.match(String(r.naechster_punkt), /^ZUERST \(Bildschirm\): Auf seinem Bildschirm steht jetzt neutral «Richtig ist/);
  assert.equal(s.L.karte, "offen");
  const start = s.L.punktStartTurns;
  s.runde("Kern 1 ist richtig.");
  assert.equal(s.L.punktStartTurns, start + 1, "repetition not counted for Punkt 2");
  assert.equal(s.L.karte, "gesagt");
  s.runde();
  assert.equal(s.L.karte, null, "card goes when MAX speaks again");
});
async function punktZeigenT(s: ReturnType<typeof sitzung>, p: LernPunkt) { const { punktZeigen: z } = await import("../apps/web/lib/lern-ablauf.ts"); z(s.L, p, T0); }

Deno.test("A4a: no Prüfer and no card when he asked to move on («weiter»), or when the unit has no ERWARTET", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2", { text: "INHALT:\nohne Erwartung" }), punkt(3, "begriff", "b3")], { verdicts: [{ urteil: "falsch", grund: "" }] });
  s.runde(); s.runde("weiter");
  await s.abschliessen({ status: "unsicher" });
  assert.equal(s.prueferCalls, 0);
  for (let i = 0; i < 4; i++) s.runde();
  const r = await s.abschliessen({ status: "unsicher" });
  assert.equal(s.prueferCalls, 1);
  assert.doesNotMatch(String(r.naechster_punkt), /ZUERST/);
  assert.equal(s.L.karte, null);
});

Deno.test("A4a: sitzt behind a closed gate that the Prüfer calls teilweise → «unsicher» + card, without a second Prüfer call", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")], { verdicts: [{ urteil: "teilweise", grund: "1" }, { urteil: "teilweise", grund: "2" }, { urteil: "teilweise", grund: "3" }, { urteil: "teilweise", grund: "4" }] });
  for (let i = 0; i < 3; i++) s.runde();
  for (let k = 0; k < 3; k++) { await s.abschliessen(SITZT); s.runde(); }
  const r = await s.abschliessen(SITZT);
  assert.equal(s.prueferCalls, 4);
  assert.equal(s.L.results.at(-1)!.status, "unsicher");
  assert.match(String(r.naechster_punkt), /^ZUERST/);
});

Deno.test("A4a: end of the Prüfungssimulation is checked against today's block ERWARTET; teilweise → card, then the close is accepted", async () => {
  const { simAbschlussPruefen } = await import("../apps/web/lib/lern-ablauf.ts");
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "pruefungsblock", "k1", { text: "ERWARTET (nur für dich): Enzyme senken die Aktivierungsenergie." })], { sim: "SIM", verdicts: [{ urteil: "teilweise", grund: "x" }] });
  s.L.simAktiv = true; s.L.planFertig = true;
  const karten: (string | null)[] = []; let marks = "";
  const d = { now: () => T0, startedAt: T0, fach: "biologie", transcript: () => "[Bildschirm: Prüfungssimulation]\nMax: Was sind Enzyme?\nSuat: Enzyme sind Fette.\n[Bildschirm: Punkt 2 über Zeit]",
    mark: (x: string) => { marks += x; }, pruefer: (e: { antworten: string[] }) => { assert.deepEqual(e.antworten, ["Enzyme sind Fette."]); return Promise.resolve({ urteil: "teilweise", grund: "x" }); },
    zeigePunkt: () => {}, ladeFortschritt: () => {}, kompakt: (x: string) => x, karte: (t: string | null) => karten.push(t) };
  const r1 = await simAbschlussPruefen(s.L, d);
  assert.equal(r1?.ok, false);
  assert.deepEqual(karten, ["Enzyme senken die Aktivierungsenergie."]);
  assert.match(marks, /Prüfer-Kontrolle Prüfungssimulation — teilweise/);
  assert.equal(await simAbschlussPruefen(s.L, d), null, "second call closes");
});

Deno.test("no Punkt reminders during the Prüfungssimulation (07a32c1e: «Punkt 8 über Zeit» in the simulation)", () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")], { sim: "SIM" });
  s.L.simAktiv = true; s.L.planFertig = true;
  s.zeit(10 * MIN);
  const e = s.tick();
  assert.equal(e.notizen.length, 0); assert.doesNotMatch(s.tr, /über Zeit/);
});

Deno.test("Prüfer input starts at the Punkt marker, not at «Punkt n über Zeit» (07a32c1e #6 lost the question)", async () => {
  const { prueferEingabe } = await import("../apps/web/lib/lern-ablauf.ts");
  const tr = "\n[Bildschirm: Punkt 3 von 9 — X]\nMax: Was passiert ohne Kofaktoren?\nSuat: Dann geht es nicht.\n[Bildschirm: Punkt 3 über Zeit]\nSuat: Die Enzyme brauchen Kofaktoren.";
  const e = prueferEingabe(tr, punkt(3, "vor", "v"));
  assert.deepEqual(e.antworten, ["Dann geht es nicht.", "Die Enzyme brauchen Kofaktoren."]);
  assert.equal(e.fragen[1], "Was passiert ohne Kofaktoren?");
});

Deno.test("A8: the end hint and the simulation start name only what the screen recorded («Nenne NUR: …»)", async () => {
  const s = sitzung([punkt(1, "begriff", "b1", { titel: "Enzyme I" }), punkt(2, "begriff", "b2", { titel: "Enzyme II — Temperatur" })], { sim: "SIM-TEXT" });
  for (let i = 0; i < 3; i++) s.runde();
  await s.abschliessen(SITZT);
  s.zeit(45 * MIN); s.runde("Kern 1 ist richtig."); // (card repetition, if any)
  const s2 = sitzung([punkt(1, "begriff", "b1", { titel: "Enzyme I" }), punkt(2, "begriff", "b2", { titel: "Enzyme II — Temperatur" }), punkt(3, "begriff", "b3", { titel: "Enzyme III" })], { sim: "SIM-TEXT" });
  for (let i = 0; i < 3; i++) s2.runde();
  await s2.abschliessen(SITZT);
  s2.zeit(45 * MIN); for (let i = 0; i < 4; i++) s2.runde();
  const r = await s2.abschliessen({ status: "unsicher" }); // minute ≥ 42 → simulation
  const t = String(r.naechster_punkt ?? r.grund ?? "");
  assert.match(t, /^SIM-TEXT/);
  assert.match(t, /Nenne NUR diese Punkte, keine anderen Themen — sitzt: Enzyme I; unsicher: Enzyme II — Temperatur; heute nicht dran \(kommen das nächste Mal zuerst\): Enzyme III\./);
});

Deno.test("A2: a Punkt closed by the block clock is not re-queued today (comes back next session, as the hint says)", () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "schritt", "b2"), punkt(3, "pruefungsblock", "k1"), punkt(4, "begriff", "c1")]);
  s.runde(); s.zeit(15 * MIN); s.tick();
  assert.deepEqual(s.L.plan.map((p) => p.unitId), ["b1", "b2", "k1", "c1"], "no «Nochmal: b1» after the block");
});

Deno.test("pause: nothing is forced while paused; the pause is credited to the Punkt clock", async () => {
  const { pauseSetzen } = await import("../apps/web/lib/lern-ablauf.ts");
  const s = sitzung([punkt(1, "vor", "v1"), punkt(2, "begriff", "b2")]);
  s.runde();
  pauseSetzen(s.L, true);
  s.zeit(10 * MIN); s.tick();
  assert.equal(s.L.results.length, 0, "paused: no forced close");
  pauseSetzen(s.L, false, 10 * MIN);
  s.tick();
  assert.equal(s.L.results.length, 0, "after resume the Einstieg still has its time");
  s.zeit(6 * MIN); s.tick();
  assert.equal(s.L.results.length, 1);
});

Deno.test("stale-call guard after a screen switch is bounded (2×) and never blocks «weiter»", async () => {
  const s = sitzung([punkt(1, "vor", "v1"), punkt(2, "begriff", "b2"), punkt(3, "begriff", "b3")]);
  s.runde(); s.zeit(6 * MIN); s.tick(); // screen closes v1 → b2
  const r1 = await s.abschliessen({ status: "unsicher" }); const r2 = await s.abschliessen({ status: "unsicher" });
  assert.ok(!r1.abgelehnt && !r2.abgelehnt); assert.equal(s.L.results.length, 1);
  const r3 = await s.abschliessen({ status: "unsicher" }); // third: normal gates again
  assert.equal(r3.abgelehnt, true);
  const t = sitzung([punkt(1, "vor", "v1"), punkt(2, "begriff", "b2"), punkt(3, "begriff", "b3")]);
  t.runde(); t.zeit(6 * MIN); t.tick();
  t.runde("weiter");
  await t.abschliessen({ status: "unsicher" });
  assert.equal(t.L.results.at(-1)!.unitId, "b2", "his «weiter» closes b2 at once");
});
