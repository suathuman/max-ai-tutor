// Kademe 2 (2026-11-20) — web flow rules on the pure module; fixture 07a32c1e where it carries the evidence, synthetic otherwise.
// Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import {
  anTranskript, KORREKTUR, KORREKTUR_ABER, type LernPunkt, lernplanSetzen, maxText, minutenTick, neuerLernState, type PrueferUrteil,
  punktAbschliessen, type PunktArgs, punktZeigen, REGELN, REGELN_ALT, REGELN_VOR_DALGA1, type Regeln, userText, userTurnEnde, vorwegnahme, REGELN_VOR_DALGA7 } from "../apps/web/lib/lern-ablauf.ts";

const T0 = 1_800_000_000_000;
const SITZT: PunktArgs = { status: "sitzt", letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false, eigenes_beispiel: true };
/** Driver like tests/lern-regeln.test.ts `sitzung`, but it also applies the effects of maxText (marks, notes). */
function sitzung(plan: LernPunkt[], opts: { regeln?: Regeln; verdicts?: PrueferUrteil[]; sim?: string; startMin?: number } = {}) {
  const L = neuerLernState(opts.regeln ?? REGELN);
  plan.forEach((p) => { p.von = plan.length; });
  let now = T0 + (opts.startMin ?? 0) * MIN; let tr = "";
  const notes: string[] = []; const karten: (string | null)[] = [];
  const verdicts = [...(opts.verdicts ?? [])]; let prueferCalls = 0;
  const zeige = (p: LernPunkt | undefined) => { if (p) tr += punktZeigen(L, p, now); };
  zeige(lernplanSetzen(L, plan, opts.sim ?? "", now));
  const deps = () => ({
    now: () => now, startedAt: T0, fach: "biologie", transcript: () => tr, mark: (x: string) => { tr += x; },
    pruefer: () => { prueferCalls++; return Promise.resolve(verdicts.length ? verdicts.shift()! : { urteil: "richtig", grund: "" }); },
    zeigePunkt: zeige, ladeFortschritt: () => {}, kompakt: (x: string) => x, karte: (t: string | null) => { karten.push(t); },
  });
  return {
    L, get tr() { return tr; }, notes, karten, get prueferCalls() { return prueferCalls; }, get now() { return now; },
    zeit(ms: number) { now += ms; },
    max(text: string) { const e = maxText(L, text); tr = anTranskript(tr, "Max", text); for (const m of e.marken) tr += m; for (const n of e.notizen) notes.push(n.text); },
    suat(text: string) { tr = anTranskript(tr, "Suat", text); const e = userText(L, text, now); for (const m of e.marken) tr += m; for (const n of e.notizen) notes.push(n.text); userTurnEnde(L); },
    runde(suat = "Das ist meine Antwort mit Kern und Beispiel aus dem Alltag.", max = "Okay. Erklär mir das bitte genauer?") {
      this.max(max); now += 20_000; this.suat(suat); now += 20_000;
    },
    tick() { const e = minutenTick(L, now, T0, deps()); for (const m of e.marken) tr += m; for (const n of e.notizen) notes.push(n.text); return e; },
    abschliessen(a: PunktArgs) { return punktAbschliessen(L, a, deps()); },
  };
}

const MIN = 60_000;
type Fx = { startedAt: number; turnLog: { ts: number; text: string; speaker: "user" | "max" }[]; unitResults: { at: number; status?: string }[] };
const F: Fx = JSON.parse(await Deno.readTextFile(new URL("./fixtures/sitzung-07a32c1e.json", import.meta.url)));
const punkt = (nr: number, art: string, unitId: string, extra: Partial<LernPunkt> = {}): LernPunkt =>
  ({ nr, von: 0, unitId, art, titel: `${art} ${nr}`, text: `INHALT:\nText ${nr}\nERWARTET (nur für dich): Kern ${nr} ist richtig.`, visualId: null, rolle: "neu", ...extra });

/** MAX turns of the recording (consecutive chunks of one speaker), with the Suat turn before and the turn start time. */
function turns() {
  const out: { sp: "user" | "max"; chunks: string[]; ts: number }[] = [];
  for (const x of F.turnLog) {
    const last = out[out.length - 1];
    if (last && last.sp === x.speaker) last.chunks.push(x.text); else out.push({ sp: x.speaker, chunks: [x.text], ts: x.ts });
  }
  return out;
}
const SIM_AB = F.unitResults[F.unitResults.length - 1].at; // the Prüfungssimulation started with the last close (45.1 min)

Deno.test("A5: Vorwegnahme detector on all 66 MAX turns of 07a32c1e, chunk by chunk — exactly the six audit cases (O-07)", () => {
  const t = turns();
  const maxTurns = t.filter((x) => x.sp === "max");
  assert.equal(maxTurns.length, 66);
  const treffer: { i: number; art: string; anfang: string }[] = [];
  t.forEach((x, i) => {
    if (x.sp !== "max" || x.ts >= SIM_AB) return; // the simulation is not Lernen (rule off there)
    const vorher = i > 0 && t[i - 1].sp === "user" ? t[i - 1].chunks.join("") : "";
    let acc = "", art: string | null = null;
    for (const c of x.chunks) { // as the page sees it: the turn grows chunk by chunk
      acc += c;
      const a0 = acc.slice(0, 240);
      art = vorwegnahme(acc, { korrektur: KORREKTUR.test(a0) || KORREKTUR_ABER.test(a0), antwortVorher: Boolean(vorher), suatVorher: vorher });
      if (art) break;
    }
    if (art) treffer.push({ i, art, anfang: x.chunks.join("").slice(0, 40) });
  });
  // audit lines 28, 61, 133 (question + «du hast richtig …» in the same turn) and 94, 141, 180 (MAX said the solution)
  assert.deepEqual(treffer.map((x) => [x.art, x.anfang]), [
    ["selbst", "Mhm, bei Kälte wird die Aktivität gering"],
    ["selbst", "Mhm, glykosidische Bindung stimmt. Zum A"],
    ["loesung", "Mhm, Katalase-Enzyme lösen die Reaktion "],
    ["selbst", "Mhm, der Faden an sich, die Primärstrukt"],
    ["loesung", "Mhm, die Reihenfolge bestimmt nicht nur "],
    ["loesung", "Okay, du hast dir überlegt, dass der Sch"],
  ]);
});

Deno.test("A5: «stimmt das wirklich? Tatsächlich …» after his wrong number is a correction (a hint), not a solution; his request for the answer is not Vorwegnahme", () => {
  const korr = "Okay, der Punkt mit den Bausteinen ist richtig. Aber du hast gesagt, der Körper kann 30 davon selbst herstellen – stimmt das wirklich? Tatsächlich sind es nur acht essenzielle Aminosäuren.";
  assert.ok(KORREKTUR_ABER.test(korr.slice(0, 240)));
  assert.equal(vorwegnahme(korr, { korrektur: true, antwortVorher: true, suatVorher: "…" }), null);
  assert.equal(vorwegnahme("Es liegt an einem Enzym namens Bromelain.", { korrektur: false, antwortVorher: true, suatVorher: "Kannst du bitte noch einmal sagen, was das Antwort war für die Frage?" }), null);
  assert.equal(vorwegnahme("Es liegt an einem Enzym namens Bromelain.", { korrektur: false, antwortVorher: true, suatVorher: "Weil die Ananas geschützt ist." }), "loesung");
  // before any answer in the Punkt, explaining is teaching, not giving the answer away
  assert.equal(vorwegnahme("Das liegt an den starken Atombindungen.", { korrektur: false, antwortVorher: false, suatVorher: "" }), null);
});

Deno.test("A5: «mit Hilfe» → a sitzt claim closes «unsicher · mit Hilfe» without another rejection; the Punkt comes back (Nochmal) and can sit there", async () => {
  // A5 as deployed before DALGA 1 (D13 replaced the immediate close by one new-question round — tests/dalga1-web.test.ts)
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2"), punkt(3, "begriff", "b3")], { regeln: REGELN_VOR_DALGA1 });
  s.runde(); s.runde();
  s.runde("Ich glaube, es ist das aktive Zentrum mit einem Beispiel aus dem Alltag.", "Was passiert danach mit dem Enzym? Mhm, genau, es bleibt unverändert.");
  assert.equal(s.L.mitHilfe, "selbst");
  assert.match(s.tr, /\[Bildschirm: mit Hilfe — Frage selbst beantwortet\]/);
  s.runde();
  const r = await s.abschliessen(SITZT);
  assert.ok(!r.abgelehnt, "no rejection round");
  assert.deepEqual(s.L.results.map((x) => [x.unitId, x.status, x.grund]), [["b1", "unsicher", "mit_hilfe"]]);
  assert.match(s.tr, /Punkt 1 abgeschlossen — unsicher · mit Hilfe/);
  assert.deepEqual(s.L.plan.map((p) => p.titel), ["begriff 1", "begriff 2", "begriff 3", "Nochmal: begriff 1"]);
  // the Nochmal showing starts clean
  for (const _ of [0, 1]) { for (let i = 0; i < 4; i++) s.runde(); await s.abschliessen(SITZT); }
  assert.equal(s.L.plan[s.L.idx].titel, "Nochmal: begriff 1");
  assert.equal(s.L.mitHilfe, null);
  for (let i = 0; i < 4; i++) s.runde();
  await s.abschliessen(SITZT);
  assert.equal(s.L.results.at(-1)!.status, "sitzt");
});

Deno.test("A5: the 2nd correction in a showing → «mit Hilfe»; one correction is not enough; normal turns flag nothing", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")], { regeln: REGELN_VOR_DALGA1 }); // the close is A5 (pre-D13)
  s.runde(); s.runde("Antwort eins mit Beispiel.", "Okay. Und warum ist das so? Erklär es mir.");
  assert.equal(s.L.mitHilfe, null);
  s.runde("Antwort zwei mit Beispiel.", "Nicht ganz: die Temperatur senkt die Aktivität. Warum?");
  assert.equal(s.L.hinweise, 1); assert.equal(s.L.mitHilfe, null);
  s.runde("Antwort drei mit Beispiel.", "Fast. Denk an das aktive Zentrum. Was passiert dort?");
  assert.equal(s.L.mitHilfe, "hinweis");
  s.runde();
  await s.abschliessen(SITZT);
  assert.equal(s.L.results.at(-1)!.grund, "mit_hilfe");
});

Deno.test("A5: REGELN_ALT is unchanged (no flag, the old Prüfer-reject wording)", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")], { regeln: REGELN_ALT, verdicts: [{ urteil: "teilweise", grund: "x" }] });
  s.runde(); s.runde("A mit Beispiel.", "Was passiert danach? Mhm, genau, es bleibt."); s.runde();
  assert.equal(s.L.mitHilfe, null);
  const r = await s.abschliessen(SITZT);
  assert.match(String(r.grund), /Korrigiere den Fehler bzw\. ergänze das Fehlende kurz/);
  const s2 = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")], { verdicts: [{ urteil: "teilweise", grund: "x" }] });
  for (let i = 0; i < 3; i++) s2.runde();
  const r2 = await s2.abschliessen(SITZT as PunktArgs);
  assert.match(String(r2.grund), /Sag die Lösung NICHT selbst/);
  assert.ok(REGELN.mitHilfe && !REGELN_ALT.mitHilfe);
});

Deno.test("A7: 07a32c1e has 0 Satzbau cycles in 66 MAX turns (audit O-09); his target errors are found in his own words", () => {
  const L = neuerLernState(REGELN);
  lernplanSetzen(L, [punkt(1, "begriff", "b1")], "", T0);
  for (const x of F.turnLog) {
    if (x.speaker === "max") maxText(L, x.text); else { userText(L, x.text); userTurnEnde(L); }
  }
  assert.equal(L.satzbauZyklen, 0);
  const namen = [...L.satzbauFehler].map((f) => f.split(": «")[0]);
  assert.ok(namen.some((n) => n.startsWith("«nennt man")), "«nennt man als» found");
  assert.ok(namen.some((n) => n.startsWith("Plural")), "plural -en found");
  assert.ok([...L.satzbauFehler].some((f) => /die Proteinen|die Produkten|die Enzymen/.test(f)));
});

Deno.test("A7: a cycle = model sentence / «Sag ihn jetzt du» + his turn; consecutive steps are one cycle; note once before the simulation", () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "pruefungsblock", "k1")], { sim: "SIM" });
  s.runde("Die Proteinen werden zerstört, das nennt man als Denaturierung.", "Okay. Was passiert bei Hitze?");
  s.runde("Die Proteine werden denaturiert.", "Ein Satzbau-Tipp: du hast «die Proteinen» gesagt. So klingt es prüfungsreif: Die Proteine werden denaturiert. Sag ihn jetzt du.");
  assert.equal(s.L.satzbauZyklen, 1);
  s.runde("Das Enzym wird denaturiert.", "Derselbe Bau, anderer Inhalt: sag ihn jetzt du mit «Enzym».");
  assert.equal(s.L.satzbauZyklen, 1, "step 4 of the same cycle is not a new cycle");
  s.runde("Antwort.", "Gut. Weiter: warum?");
  s.runde("Antwort.", "So klingt es prüfungsreif: Enzyme senken die Aktivierungsenergie. Sag ihn jetzt du.");
  assert.equal(s.L.satzbauZyklen, 2);
  s.zeit(34 * MIN); s.tick(); // minute ~37: the due Prüfungsblock comes first (A2), the note on the next tick
  assert.equal(s.L.plan[s.L.idx].unitId, "k1");
  s.zeit(MIN); s.tick();
  assert.equal(s.notes.filter((n) => n.includes("Satzbau-Zyklen")).length, 1);
  assert.match(s.notes.find((n) => n.includes("Satzbau-Zyklen"))!, /Heute erst 2 von 3 .*nennt man … als.*[Dd]ie Proteinen/);
  s.zeit(MIN); s.tick();
  assert.equal(s.notes.filter((n) => n.includes("Satzbau-Zyklen")).length, 1, "only once");
});

Deno.test("A7: abschlussErlaubt — Lernen with fewer than 3 cycles is refused once, then passes; time escape; without the quota unchanged", async () => {
  const { abschlussErlaubt } = await import("../apps/web/lib/abschluss.ts");
  const base = { lernplan: true, planFertig: true, kind: "lernen", redeEnde: false, minuten: 50 };
  assert.equal(abschlussErlaubt(base), true);
  assert.equal(abschlussErlaubt({ ...base, satzbau: { zyklen: 1, soll: 3, abgelehnt: false, kacisMin: 55 } }), false);
  assert.equal(abschlussErlaubt({ ...base, satzbau: { zyklen: 1, soll: 3, abgelehnt: true, kacisMin: 55 } }), true, "second call passes");
  assert.equal(abschlussErlaubt({ ...base, minuten: 56, satzbau: { zyklen: 0, soll: 3, abgelehnt: false, kacisMin: 55 } }), true);
  assert.equal(abschlussErlaubt({ ...base, satzbau: { zyklen: 3, soll: 3, abgelehnt: false, kacisMin: 55 } }), true);
  assert.equal(abschlussErlaubt({ ...base, planFertig: false, satzbau: { zyklen: 3, soll: 3, abgelehnt: true, kacisMin: 55 } }), false);
});

Deno.test("A9a: a Prüfungsblock on a connection older than 3 min needs the relay first; younger, no block, or the simulation: no", async () => {
  const { blockRelayNoetig } = await import("../apps/web/lib/lern-ablauf.ts");
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "pruefungsblock", "k1")]);
  assert.equal(blockRelayNoetig(s.L, 5 * MIN), false, "begriff on screen");
  for (let i = 0; i < 4; i++) s.runde();
  await s.abschliessen(SITZT);
  assert.equal(s.L.plan[s.L.idx].art, "pruefungsblock");
  assert.equal(blockRelayNoetig(s.L, 3 * MIN - 1), false);
  assert.equal(blockRelayNoetig(s.L, 3 * MIN + 1), true);
  assert.equal(blockRelayNoetig({ ...s.L, regeln: REGELN_ALT }, 6 * MIN), false);
});

Deno.test("A9b: «Ich höre dich nicht» stops the Punkt clock until his next turn (07a32c1e wording); capped; the tick forces nothing meanwhile", async () => {
  const { HOER_AUSFALL } = await import("../apps/web/lib/lern-ablauf.ts");
  const echt = F.turnLog.filter((x) => x.speaker === "user" && HOER_AUSFALL.test(x.text)).map((x) => x.text.trim());
  assert.deepEqual(echt, ["Ich höre dich nicht.", "Ich höre dich jetzt schon nicht mehr."], "2 of the 3 complaints (the 3rd came as «Ich störe dich»)");
  assert.equal(F.turnLog.filter((x) => x.speaker === "user" && /verstehe|weiß/.test(x.text) && HOER_AUSFALL.test(x.text)).length, 0);
  const s = sitzung([punkt(1, "vor", "v1"), punkt(2, "begriff", "b1")]);
  s.runde(); s.zeit(5 * MIN);
  const start = s.L.punktStartAt;
  s.max("Erzählen Sie mir alles über Enzyme."); s.zeit(5_000); s.suat("Ich höre dich nicht.");
  assert.match(s.tr, /er hört MAX nicht — Punkt-Uhr angehalten/);
  s.zeit(2 * MIN); s.tick(); // Einstieg on screen > 6 min — without the stop the screen would close it here
  assert.equal(s.L.plan[s.L.idx].unitId, "v1", "no Einstieg cap while he cannot hear (≤ 3 min)");
  s.zeit(90_000);
  s.max("Hörst du mich jetzt wieder?"); s.zeit(5_000); s.suat("Ja, jetzt höre ich dich gut.");
  assert.match(s.tr, /Ton wieder da — Punkt-Uhr 180 s angehalten/, "capped at 3 min");
  assert.equal(s.L.punktStartAt, start + 3 * MIN);
  assert.equal(s.L.hoerAusfallAt, 0);
});

Deno.test("K1 (a): 20 = 15 + one begriff Punkt — 07a32c1e exchange time leaves room for the 4 answers of an «unsicher» close", () => {
  const t = turns();
  const antworten = t.filter((x) => x.sp === "user").length;
  const dauer = (Math.max(...F.turnLog.map((x) => x.ts)) - F.startedAt) / 1000;
  const proAustausch = dauer / antworten;
  assert.ok(proAustausch > 40 && proAustausch < 55, `≈ 47 s per exchange (${proAustausch.toFixed(1)} s)`);
  assert.ok((REGELN.blockNachFokus!.spaetestensMin - REGELN.blockZwang!.minuten[0]) * 60 >= 4 * proAustausch + 60, "4 answers + Prüfer fit in 5 min");
});

Deno.test("K1 (a): at minute 15 the screen goes to the block's begriff (not the block); its close starts the block; at 20 the block comes anyway", async () => { // the Einstieg's time close is pre-D1 here («unsicher»; DALGA 1 writes «offen»)
  const plan = () => [punkt(1, "vor", "g:vor"), punkt(2, "vor", "k:vor"), punkt(3, "begriff", "k:tanim"), punkt(4, "schritt", "k:schritt-1"), punkt(5, "pruefungsblock", "k:kern")];
  const s = sitzung(plan(), { regeln: REGELN_VOR_DALGA1 });
  s.runde(); s.zeit(15 * MIN); s.tick();
  assert.equal(s.L.plan[s.L.idx].unitId, "k:tanim", "Einstiege cut, the focus begriff first");
  assert.match(s.tr, /weiter zum Kernbegriff des Blocks/);
  s.zeit(MIN); s.tick();
  assert.equal(s.L.plan[s.L.idx].unitId, "k:tanim", "no jump while the focus Punkt runs (< 20)");
  for (let i = 0; i < 4; i++) s.runde();
  await s.abschliessen({ status: "unsicher" });
  assert.equal(s.L.plan[s.L.idx].unitId, "k:kern", "begriff closed → block (schritt for the next time)");
  // nobody closes the begriff: minute 20 → block
  const s2 = sitzung(plan(), { regeln: REGELN_VOR_DALGA1 });
  s2.runde(); s2.zeit(15 * MIN); s2.tick(); s2.runde(); s2.zeit(4 * MIN); s2.tick();
  assert.equal(s2.L.plan[s2.L.idx].unitId, "k:kern");
  assert.deepEqual(s2.L.results.map((r) => [r.unitId, r.status]), [["g:vor", "unsicher"], ["k:tanim", "unsicher"]]);
  // a concept without begriff/schritt before its block: no wait
  const s3 = sitzung([punkt(1, "vor", "g:vor"), punkt(2, "vor", "k:vor"), punkt(3, "pruefungsblock", "k:kern")], { regeln: REGELN_VOR_DALGA7 });
  s3.runde(); s3.zeit(15 * MIN); s3.tick();
  assert.equal(s3.L.plan[s3.L.idx].unitId, "k:kern");
});

Deno.test("K1 (b): the simulation starts from a rejected call after minute 42 and from the tick at 47 — not only from an accepted close", async () => {
  const plan = () => [punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim"), punkt(3, "begriff", "y:tanim")];
  const s = sitzung(plan(), { sim: "SIMULATION", regeln: REGELN_VOR_DALGA7 });
  for (let i = 0; i < 4; i++) s.runde(); await s.abschliessen({ status: "unsicher" }); // block done
  s.zeit(40 * MIN); s.runde();
  const r = await s.abschliessen(SITZT); // 1 answer → «zu früh», rejected — at minute ~43
  assert.equal(s.L.simAktiv, true);
  assert.match(String(r.naechster_punkt), /^SIMULATION/);
  assert.equal(s.L.results.at(-1)!.status, "unsicher");
  const s2 = sitzung(plan(), { sim: "SIMULATION", regeln: REGELN_VOR_DALGA7 });
  for (let i = 0; i < 4; i++) s2.runde(); await s2.abschliessen({ status: "unsicher" });
  s2.zeit(42 * MIN); s2.tick();
  assert.equal(s2.L.simAktiv, false, "minute ~45: not yet (the 45-min hint first)");
  s2.zeit(3 * MIN); s2.tick();
  assert.equal(s2.L.simAktiv, true, "minute 47: the screen starts it");
  assert.ok(s2.notes.some((n) => n.includes("SIMULATION")));
  const alt = sitzung(plan(), { sim: "SIMULATION", regeln: { ...REGELN_VOR_DALGA7, simZwang: null } });
  for (let i = 0; i < 4; i++) alt.runde(); await alt.abschliessen({ status: "unsicher" });
  alt.zeit(47 * MIN); alt.tick(); assert.equal(alt.L.simAktiv, false, "switch off = old behaviour");
});

Deno.test("K1 (c): after the «Richtig ist» card, a real answer to the next Punkt counts; only a repetition of the card is discarded", async () => {
  const s = sitzung([punkt(1, "begriff", "b1", { text: "INHALT:\nx\nERWARTET (nur für dich): Enzyme senken die Aktivierungsenergie und werden nicht verbraucht." }), punkt(2, "begriff", "b2"), punkt(3, "begriff", "b3")],
    { verdicts: [{ urteil: "teilweise", grund: "" }] });
  for (let i = 0; i < 4; i++) s.runde();
  await s.abschliessen({ status: "unsicher" });
  assert.equal(s.L.karte, "offen");
  const start = s.L.punktStartTurns;
  s.runde("Das aktive Zentrum bindet das Substrat wie ein Schlüssel im Schloss.", "Lies den Satz auf deinem Bildschirm bitte einmal laut.");
  s.max("Okay, und warum ist das spezifisch?");
  assert.equal(s.L.punktStartTurns, start, "his answer counts for Punkt 2");
  assert.match(s.tr, /Karte nicht vorgelesen — seine Antwort zählt/);
  // the card is read aloud → discarded (as before)
  const s2 = sitzung([punkt(1, "begriff", "b1", { text: "INHALT:\nx\nERWARTET (nur für dich): Enzyme senken die Aktivierungsenergie und werden nicht verbraucht." }), punkt(2, "begriff", "b2"), punkt(3, "begriff", "b3")],
    { verdicts: [{ urteil: "teilweise", grund: "" }] });
  for (let i = 0; i < 4; i++) s2.runde();
  await s2.abschliessen({ status: "unsicher" });
  const st2 = s2.L.punktStartTurns;
  s2.runde("Enzyme senken die Aktivierungsenergie und werden nicht verbraucht.", "Lies den Satz auf deinem Bildschirm bitte einmal laut.");
  assert.equal(s2.L.punktStartTurns, st2 + 1);
  assert.equal(s2.L.punktSuat, "");
});

Deno.test("Contract: quelleRef / frageTyp of a Punkt go into its result row as quelle_ref / frage_typ; absent fields add nothing", async () => {
  // langPflicht off: this test is about the row contract, not the Langantwort refusal (tests/uyum-2026-11-22.test.ts)
  const s = sitzung([punkt(1, "pruefungsblock", "k:kern", { quelleRef: "sbfi_aufgabe:2023a-bio-sf:10.3", frageTyp: "hemmung-abbildung" }), punkt(2, "begriff", "x:tanim")], { regeln: { ...REGELN, langPflicht: null } });
  for (let i = 0; i < 4; i++) s.runde();
  await s.abschliessen({ status: "unsicher" });
  for (let i = 0; i < 4; i++) s.runde();
  await s.abschliessen({ status: "unsicher" });
  assert.deepEqual(s.L.results.map((r) => [r.unitId, r.quelle_ref, r.frage_typ]), [["k:kern", "sbfi_aufgabe:2023a-bio-sf:10.3", "hemmung-abbildung"], ["x:tanim", undefined, undefined]]);
  assert.ok(!("quelle_ref" in s.L.results[1]) && !("frage_typ" in s.L.results[1]), "no empty keys (replay deepEqual stays exact)");
});

Deno.test("Contract B3: zeichnen → screen step; punkt_abschliessen is not accepted (and not a rejection) until «fertig» / 3 min; «weiter» passes", async () => {
  const z = "Zeichne das Energiediagramm einer enzymkatalysierten Reaktion.";
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "pruefungsblock", "k:kern", { zeichnen: z }), punkt(3, "begriff", "b3")]);
  for (let i = 0; i < 4; i++) s.runde();
  const r = await s.abschliessen({ status: "unsicher" });
  assert.match(String(r.naechster_punkt), /ZEICHENSCHRITT \(Bildschirm\): .*Zeichne das Energiediagramm/);
  assert.match(s.tr, /\[Bildschirm: Zeichenschritt — Zeichne das Energiediagramm/);
  assert.deepEqual(s.L.zeichnung && [s.L.zeichnung.text, s.L.zeichnung.fertig], [z, false]);
  for (let i = 0; i < 4; i++) s.runde();
  const n0 = s.L.results.length;
  const r1 = await s.abschliessen({ status: "unsicher" });
  assert.equal(r1.ok, false); assert.match(String(r1.hinweis), /Zeichenschritt läuft noch/);
  assert.equal(s.L.results.length, n0, "no row"); assert.equal(s.L.gateAblehnung, 0, "no gate count");
  s.max("Sag «fertig», wenn du so weit bist."); s.zeit(5_000); s.suat("Ich bin fertig.");
  assert.equal(s.L.zeichnung!.fertig, true);
  assert.ok(s.notes.some((n) => n.includes("Die Zeichnung ist fertig")));
  const r2 = await s.abschliessen({ status: "unsicher" });
  assert.notEqual(r2.ok, false);
  // 3-minute escape on the tick, and «weiter» is never held
  const s2 = sitzung([punkt(1, "begriff", "b1", { zeichnen: z }), punkt(2, "begriff", "b2")]);
  s2.zeit(3 * MIN); s2.tick();
  assert.equal(s2.L.zeichnung!.fertig, true); assert.match(s2.tr, /Zeichnung fertig \(Zeit/);
  const s3 = sitzung([punkt(1, "begriff", "b1", { zeichnen: z }), punkt(2, "begriff", "b2")]);
  s3.runde(); s3.runde("weiter");
  await s3.abschliessen({ status: "unsicher" });
  assert.equal(s3.L.plan[s3.L.idx].unitId, "b2");
  // switched off / field absent: old behaviour
  const s4 = sitzung([punkt(1, "begriff", "b1", { zeichnen: z }), punkt(2, "begriff", "b2")], { regeln: REGELN_ALT });
  assert.equal(s4.L.zeichnung, null);
});

Deno.test("A5: block phrasing «…sagen? Sie haben vier bis fünf Minuten.» is not a self-answer", () => {
  assert.equal(vorwegnahme("Was wissen Sie über Enzyme? Sie haben vier bis fünf Minuten.", { korrektur: false, antwortVorher: true, suatVorher: "x" }), null);
  assert.equal(vorwegnahme("Was passiert dann? Sie haben das richtig erklärt.", { korrektur: false, antwortVorher: true, suatVorher: "x" }), "selbst");
});

Deno.test("A5 on the recording through maxText/userText (showings = recorded closes): mit Hilfe per showing and why", () => {
  const L = neuerLernState(REGELN);
  const P = (i: number): LernPunkt => ({ nr: i, von: 99, unitId: "u" + i, art: "begriff", titel: "S" + i, text: "", visualId: null, rolle: "neu" });
  lernplanSetzen(L, [P(0)], "", F.startedAt); punktZeigen(L, P(0), F.startedAt);
  const closes = (F.unitResults as { at: number; status?: string }[]).filter((r) => r.status !== "abgelehnt").map((r) => r.at);
  const ev = [...F.turnLog.map((x, n) => ({ t: x.ts, o: n, x })), ...closes.map((t, i) => ({ t, o: 1e6 + i, x: null }))].sort((a, b) => a.t - b.t || a.o - b.o);
  const per: (string | null)[] = []; let show = 0;
  for (const e of ev) {
    if (!e.x) { per[show] = L.mitHilfe; show++; punktZeigen(L, P(show), e.t); continue; }
    if (e.t >= closes[closes.length - 1]) break; // simulation
    if (e.x.speaker === "max") maxText(L, e.x.text); else { userText(L, e.x.text, e.t); userTurnEnde(L); }
  }
  per[show] = L.mitHilfe;
  // 7 showings: Einstieg P1 (9 correction turns → «hinweis»), P2 selbst, P3 lösung, Nochmal P1 selbst, block lösung, P7 none, sim start
  assert.deepEqual(per, ["hinweis", "selbst", "loesung", "selbst", "loesung", null, null]);
});
