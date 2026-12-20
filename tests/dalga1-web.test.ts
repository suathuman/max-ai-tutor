// DALGA 1 (2026-12-01) — web flow rules (apps/web/lib/lern-ablauf.ts), synthetic scenarios on the pure module (no network, no
// model). Each rule next to the rule set before it (REGELN_VOR_DALGA1) where the old behaviour is the measured fault.
import assert from "node:assert/strict";
import {
  anTranskript, frageAehnlich, type LernPunkt, lernplanSetzen, leiterKarte, maxText, minutenTick, neuerLernState, type PrueferUrteil, punktAbschliessen,
  type PunktArgs, punktZeigen, REGELN, REGELN_VOR_DALGA1, type Regeln, userText, userTurnEnde, REGELN_VOR_DALGA7 } from "../apps/web/lib/lern-ablauf.ts";

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const punkt = (nr: number, art: string, unitId: string, extra: Partial<LernPunkt> = {}): LernPunkt =>
  ({ nr, von: 0, unitId, art, titel: `${art} ${nr}`, text: `INHALT:\nText ${nr}\nERWARTET (nur für dich): Kern ${nr} ist richtig.`, visualId: null, rolle: "neu", ...extra });
function sitzung(plan: LernPunkt[], opts: { regeln?: Regeln; verdicts?: PrueferUrteil[] } = {}) {
  const L = neuerLernState(opts.regeln ?? REGELN);
  plan.forEach((p) => { p.von = plan.length; });
  let now = T0; let tr = "";
  const notes: string[] = []; const pruef: string[] = [];
  const verdicts = [...(opts.verdicts ?? [])];
  const zeige = (p: LernPunkt | undefined) => { if (p) tr += punktZeigen(L, p, now); };
  zeige(lernplanSetzen(L, plan, "", now));
  const deps = () => ({
    now: () => now, startedAt: T0, fach: "chemie", transcript: () => tr, mark: (x: string) => { tr += x; },
    pruefer: (e: { erwartet: string }) => { pruef.push(e.erwartet); return Promise.resolve(verdicts.length ? verdicts.shift()! : { urteil: "richtig", grund: "" }); },
    zeigePunkt: zeige, ladeFortschritt: () => {}, kompakt: (x: string) => x,
  });
  return {
    L, get tr() { return tr; }, notes, pruef,
    zeit(ms: number) { now += ms; },
    runde(suat = "Das ist meine Antwort mit Kern und Beispiel aus dem Alltag.", max = "Okay. Erklär mir das bitte genauer?") {
      const e = maxText(L, max); for (const m of e.marken) tr += m; for (const n of e.notizen) notes.push(n.text);
      tr = anTranskript(tr, "Max", max);
      now += 20_000;
      tr = anTranskript(tr, "Suat", suat);
      for (const m of userText(L, suat).marken) tr += m;
      userTurnEnde(L);
      now += 20_000;
    },
    tick() { const e = minutenTick(L, now, T0, deps()); for (const m of e.marken) tr += m; for (const n of e.notizen) notes.push(n.text); return e; },
    abschliessen(a: PunktArgs) { return punktAbschliessen(L, a, deps()); },
  };
}
const SITZT: PunktArgs = { status: "sitzt", letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false, eigenes_beispiel: true };
// ends with ERWARTET words (the «anahtar_yok» gate looks for at least one of them in his own words)
const woerter = (n: number) => [...Array.from({ length: n - 2 }, (_, i) => `wort${i}`), "Minuten", "Unterbrechung"].join(" ");

Deno.test("D1: the 6-minute clock closes an Einstieg «offen» (grund zeit, marker «offen · später · Zeit»), re-queued at the end; before: «unsicher»", () => {
  for (const [regeln, status, grund] of [[REGELN, "offen", "zeit"], [REGELN_VOR_DALGA1, "unsicher", "spaeter"]] as const) {
    const s = sitzung([punkt(1, "vor", "v:vor"), punkt(2, "begriff", "b:tanim"), punkt(3, "pruefungsblock", "k:kern")], { regeln });
    s.runde(); s.runde(); s.zeit(5 * MIN); s.tick();
    assert.deepEqual(s.L.results.map((r) => [r.unitId, r.status, r.grund]), [["v:vor", status, grund]]);
    assert.match(s.tr, new RegExp(`Punkt 1 abgeschlossen — ${status} · später · Zeit`));
    assert.deepEqual(s.L.plan.map((p) => p.unitId), ["v:vor", "b:tanim", "k:kern", "v:vor"], "back once at the end");
    if (regeln === REGELN) assert.deepEqual([s.L.results[0].zeit, s.L.results[0].spaeter], [true, true]);
  }
});

Deno.test("D1: a «mit Hilfe» Einstieg past its cap closes at once (no D13 round): grund mit_hilfe, spaeter and the Prüfer verdict as own fields", async () => {
  const s = sitzung([punkt(1, "vor", "v:vor"), punkt(2, "begriff", "b:tanim")], { verdicts: [{ urteil: "teilweise", grund: "x" }] });
  s.runde(); s.runde("Antwort mit Beispiel.", "Nicht ganz: es ist anders. Warum?"); s.runde("Antwort zwei.", "Fast. Denk an den Kern. Was passiert?");
  assert.equal(s.L.mitHilfe, "hinweis");
  s.zeit(6 * MIN); // past the Einstieg cap → the clock rules, no new-question round
  const r = await s.abschliessen(SITZT);
  assert.ok(!r.abgelehnt);
  assert.equal(s.L.results.length, 1);
  const zu = s.L.results[0];
  assert.deepEqual([zu.status, zu.grund, zu.spaeter, zu.mit_hilfe, zu.pruefer], ["unsicher", "mit_hilfe", true, true, "teilweise"]);
});

Deno.test("D1: the clock's close carries the screen's own evidence — a «mit Hilfe» Einstieg closed by the tick is «offen» WITH mit_hilfe (→ report «unsicher»)", () => {
  const s = sitzung([punkt(1, "vor", "v:vor"), punkt(2, "begriff", "b:tanim")]);
  s.runde(); s.runde("A.", "Nicht ganz: so nicht. Warum?"); s.runde("B.", "Fast. Denk an den Kern. Was passiert?");
  s.zeit(5 * MIN); s.tick();
  assert.deepEqual([s.L.results[0].status, s.L.results[0].grund, s.L.results[0].mit_hilfe], ["offen", "zeit", true]);
});

Deno.test("D13 is NOT offered while a «nicht verstanden» re-explanation is pending (that gate refuses first)", async () => {
  const s = sitzung([punkt(1, "begriff", "b:tanim"), punkt(2, "begriff", "c:tanim")]);
  s.runde(); s.runde("A.", "Nicht ganz: so nicht. Warum?"); s.runde("B.", "Fast. Was passiert beim Erhitzen?");
  s.runde("Das verstehe ich nicht.", "Okay?");
  const r = await s.abschliessen(SITZT);
  assert.equal(r.abgelehnt, true);
  assert.notEqual(s.L.results.at(-1)!.grund, "mit_hilfe_neu");
});

Deno.test("D13 mid-turn: the refusal arrives inside MAX's turn — what he said before it (solution, old question) is not judged again", async () => {
  const s = sitzung([punkt(1, "begriff", "b:tanim"), punkt(2, "begriff", "c:tanim")], { regeln: REGELN_VOR_DALGA7 });
  s.runde(); s.runde("A eins.", "Nicht ganz: so nicht. Warum?"); s.runde("A zwei.", "Fast. Was passiert mit dem Enzym bei hoher Temperatur?");
  s.runde("Es denaturiert.", "Mhm.");
  maxText(s.L, "Richtig, es liegt an einem Enzym namens Bromelain, das die Proteine spaltet. Was passiert mit dem Enzym bei hoher Temperatur?");
  const r = await s.abschliessen(SITZT); // same MAX turn
  assert.equal(r.abgelehnt, true);
  const e = maxText(s.L, " Gut. Neue Frage: Warum kocht man Ananas, bevor man sie in Wackelpudding gibt?");
  assert.equal(s.L.mitHilfe, null, "the pre-refusal text does not flag the round");
  assert.equal(s.L.mitHilfeRunde!.wiederholt, false);
  assert.deepEqual(e.marken, []);
});

Deno.test("D13 in a Prüfungsblock: langantwort_kurz, then «mit Hilfe», then the new question — «sitzt» stays reachable (the round row is no 2nd rejection)", async () => {
  const s = sitzung([punkt(1, "pruefungsblock", "k:kern", { langMin: 250, text: "INHALT:\nX\nERWARTET (nur für dich): Kern Minuten Unterbrechung." }), punkt(2, "begriff", "x:tanim")]);
  s.runde(); s.runde(); s.runde(woerter(60), "Sie haben jetzt vier bis fünf Minuten.");
  assert.equal((await s.abschliessen(SITZT)).abgelehnt, true); // langantwort_kurz
  s.runde(woerter(300), "Nicht ganz: der Teil fehlt. Warum?"); s.runde("B.", "Fast. Was folgt daraus für die Prüfung?");
  assert.equal(s.L.mitHilfe, "hinweis");
  assert.equal((await s.abschliessen(SITZT)).abgelehnt, true); // the D13 round
  s.runde(woerter(280), "Okay. Ein neuer Fall: Was gilt für Chlor mit seinen zwei Isotopen?");
  s.runde("Chlor hat die Massenzahlen 35 und 37, daraus folgt die mittlere Atommasse.", "Mhm.");
  await s.abschliessen(SITZT);
  assert.deepEqual(s.L.results.map((r) => [r.status, r.grund ?? ""]), [["abgelehnt", "langantwort_kurz"], ["abgelehnt", "mit_hilfe_neu"], ["sitzt", ""]]);
});

Deno.test("D13: after «mit Hilfe» one NEW unaided question; answered right → «sitzt» (before: «unsicher · mit Hilfe» at once)", async () => {
  const lauf = async (regeln: Regeln) => {
    const s = sitzung([punkt(1, "begriff", "b:tanim"), punkt(2, "begriff", "c:tanim")], { regeln });
    s.runde(); s.runde("Antwort eins mit Beispiel.", "Nicht ganz: die Temperatur senkt die Aktivität. Warum?");
    s.runde("Antwort zwei mit Beispiel.", "Fast. Denk an das aktive Zentrum. Was passiert dort beim Erhitzen?");
    assert.equal(s.L.mitHilfe, "hinweis");
    const r1 = await s.abschliessen(SITZT);
    return { s, r1 };
  };
  const alt = await lauf(REGELN_VOR_DALGA1);
  assert.ok(!alt.r1.abgelehnt);
  assert.deepEqual(alt.s.L.results.map((r) => [r.status, r.grund]), [["unsicher", "mit_hilfe"]]);
  const { s, r1 } = await lauf(REGELN);
  assert.equal(r1.abgelehnt, true);
  assert.match(String(r1.grund), /EINE NEUE Prüffrage/);
  assert.match(String(r1.grund), /NICHT noch einmal «Was passiert dort beim Erhitzen\?»/, "names the question that must not come again");
  assert.match(s.tr, /mit Hilfe — eine neue Frage ohne Hilfe/);
  s.runde("Beim Kochen eines Eis verändert sich das Protein dauerhaft, weil die Struktur zerstört wird.", "Okay. Was passiert mit einem Enzym in der Waschmaschine bei 90 Grad?");
  s.runde("Es wird denaturiert und verliert seine Funktion, wie das Eiweiss im Ei.", "Mhm.");
  const r2 = await s.abschliessen(SITZT);
  assert.ok(!r2.abgelehnt);
  assert.deepEqual(s.L.results.map((r) => [r.status, r.grund ?? ""]), [["abgelehnt", "mit_hilfe_neu"], ["sitzt", ""]]);
});

Deno.test("D13: a hint in the round, or the SAME question again, keeps it «mit Hilfe» → «unsicher» (no second round)", async () => {
  for (const variante of ["hinweis", "gleiche"] as const) {
    const s = sitzung([punkt(1, "begriff", "b:tanim"), punkt(2, "begriff", "c:tanim")]);
    s.runde(); s.runde("A eins.", "Nicht ganz: so nicht. Warum?"); s.runde("A zwei.", "Fast. Was passiert mit dem Enzym bei hoher Temperatur?");
    assert.equal((await s.abschliessen(SITZT)).abgelehnt, true);
    if (variante === "hinweis") s.runde("Antwort.", "Nein, falsch: das aktive Zentrum ändert sich. Was heisst das?");
    else s.runde("Antwort.", "Also nochmal: Was passiert mit dem Enzym bei hoher Temperatur?");
    s.runde("Antwort mit Beispiel.", "Mhm.");
    const r = await s.abschliessen(SITZT);
    assert.ok(!r.abgelehnt, variante);
    assert.deepEqual(s.L.results.filter((x) => x.status !== "abgelehnt").map((x) => [x.status, x.grund]), [["unsicher", "mit_hilfe"]], variante);
    if (variante === "gleiche") assert.match(s.tr, /gleiche Frage wie vor «mit Hilfe»/);
  }
  assert.equal(frageAehnlich("Gut. Was passiert mit dem Enzym bei hoher Temperatur?", "Was passiert mit dem Enzym bei hoher Temperatur?"), true);
  assert.equal(frageAehnlich("Was passiert mit einem Enzym in der Waschmaschine bei 90 Grad?", "Was passiert mit dem Enzym bei hoher Temperatur?"), false);
});

Deno.test("Langantwort stages: langMin 250 → 300 words sit; 400 → refused; no langMin → 550 as before; the Prüfer reads today's target", async () => {
  const kern = (langMin?: number) => punkt(1, "pruefungsblock", "k:kern", { ...(langMin ? { langMin } : {}),
    text: "INHALT:\nX\nERWARTET (nur für dich): 4–5 Minuten zusammenhängend (≈ 550+ Wörter am Stück, ohne Unterbrechung), gegliedert. Inhaltlich: Kern." });
  const lauf = async (langMin: number | undefined, n: number) => {
    const s = sitzung([kern(langMin), punkt(2, "begriff", "x:tanim")]);
    s.runde(); s.runde(); s.runde("Sie haben jetzt Zeit.", "Sie haben jetzt vier bis fünf Minuten."); s.runde(woerter(n), "Mhm.");
    const r = await s.abschliessen(SITZT);
    return { s, r };
  };
  const a = await lauf(250, 300);
  assert.ok(!a.r.abgelehnt, JSON.stringify([a.r, a.s.L.results]));
  const zu = a.s.L.results.at(-1)!;
  assert.deepEqual([zu.status, zu.lang_ziel], ["sitzt", 250]);
  assert.ok(zu.woerter! >= 300 && zu.woerter! < 400, String(zu.woerter));
  assert.match(a.s.pruef[0], /≈ 250\+ Wörter/, "the Prüfer's ERWARTET follows the stage");
  const b = await lauf(400, 300);
  assert.equal(b.r.abgelehnt, true);
  assert.match(String(b.r.grund), /Ziel heute: ≈ 400\+ Wörter am Stück/);
  const c = await lauf(undefined, 300);
  assert.equal(c.r.abgelehnt, true);
  assert.match(String(c.r.grund), /4–5 Minuten am Stück \(≈ 550\+ Wörter\)/);
  const alt = sitzung([kern(250), punkt(2, "begriff", "x:tanim")], { regeln: REGELN_VOR_DALGA1 });
  alt.runde(); alt.runde(); alt.runde(); alt.runde(woerter(300), "Mhm.");
  assert.equal((await alt.abschliessen(SITZT)).abgelehnt, true, "before DALGA 1 the field is ignored (550)");
});

const LEITER = (k: string) => `INHALT:\nText\nERWARTET (nur für dich): Kern ist richtig.\nFRAGENLEITER (…):\n- [${k}:q1] AFB I · Verständnis: Was ist X?\n- [${k}:q4] AFB III · Prüfung: Ist «X immer» richtig? Begründen Sie.\n- [${k}:q5] AFB III · Prüfung: Warum ist Y nicht salzfrei?`;

Deno.test("D2: III requirement per CONCEPT — after one III rung of the concept, its next Punkt needs no new one (before: refused again → same III re-asked)", async () => {
  const plan = () => [punkt(1, "vor", "k:vor", { text: LEITER("k") }), punkt(2, "begriff", "k:tanim"), punkt(3, "schritt", "k:schritt-1"), punkt(4, "begriff", "z:tanim")];
  for (const [regeln, erwartet] of [[REGELN, false], [REGELN_VOR_DALGA1, true]] as const) {
    const s = sitzung(plan(), { regeln });
    for (let i = 0; i < 4; i++) s.runde(); await s.abschliessen({ status: "unsicher" }); // vor
    for (let i = 0; i < 4; i++) s.runde(); assert.ok(!(await s.abschliessen({ status: "unsicher", stufe: "III", frage_id: ["k:q4"] })).abgelehnt);
    for (let i = 0; i < 4; i++) s.runde();
    const r = await s.abschliessen({ status: "unsicher" });
    assert.equal(Boolean(r.abgelehnt), erwartet, regeln === REGELN ? "per concept" : "per Punkt");
    if (erwartet) assert.equal(s.L.results.at(-1)!.grund, "stufe_iii_fehlt");
  }
});

Deno.test("D2: the refusal names a not-yet-asked III rung by id; fragetypen ids from LernPunkt.leiter count as III (30.11: «t9» refused)", async () => {
  const s = sitzung([punkt(1, "vor", "k:vor", { text: LEITER("k"), leiter: [{ id: "chem-stoff-02:c0:t9", afb: "III", frage: "Destillat salzfrei, Filtrat nicht — warum?" }] }),
    punkt(2, "begriff", "k:tanim"), punkt(3, "begriff", "k:tanim2")]);
  for (let i = 0; i < 4; i++) s.runde(); await s.abschliessen({ status: "unsicher" });
  for (let i = 0; i < 4; i++) s.runde();
  const r = await s.abschliessen({ status: "unsicher", frage_id: ["k:q1"] });
  assert.equal(r.abgelehnt, true);
  assert.match(String(r.grund), /Nimm diese, noch nicht gestellt: \[k:q4\]/);
  s.runde();
  const r2 = await s.abschliessen({ status: "unsicher", stufe: "III", frage_id: ["chem-stoff-02:c0:t9"] });
  assert.ok(!r2.abgelehnt, "the fragetypen III id is recognised");
  assert.equal(s.L.results.at(-1)!.stufe, "III");
  const karte = leiterKarte(s.L.plan, true);
  assert.deepEqual(karte.get("chem-stoff-02:c0:t9"), { afb: "III", konzept: "k", frage: "Destillat salzfrei, Filtrat nicht — warum?" });
  assert.equal(leiterKarte(s.L.plan, false).has("chem-stoff-02:c0:t9"), false);
});

Deno.test("D7: every row of a Punkt with a real question carries quelle_ref (rejections too) and the shown refs are kept", async () => {
  const s = sitzung([punkt(1, "pruefungsblock", "k:kern", { quelleRef: "2020b-chemie-15sf-a1", frageTyp: "aciklama" }), punkt(2, "begriff", "x:tanim")]);
  assert.deepEqual(s.L.gezeigtRefs, ["2020b-chemie-15sf-a1"]);
  s.runde();
  const r = await s.abschliessen(SITZT); // too early → rejection row
  assert.equal(r.abgelehnt, true);
  assert.equal(s.L.results[0].quelle_ref, "2020b-chemie-15sf-a1");
  const alt = sitzung([punkt(1, "pruefungsblock", "k:kern", { quelleRef: "2020b-chemie-15sf-a1" })], { regeln: REGELN_VOR_DALGA1 });
  alt.runde(); await alt.abschliessen(SITZT);
  assert.equal(alt.L.results[0].quelle_ref, undefined, "before: only the closing row");
  assert.deepEqual(alt.L.gezeigtRefs, []);
});
