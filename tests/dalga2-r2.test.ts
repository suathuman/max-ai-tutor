// DALGA 2 round 2 (2026-12-02): real-question injection (M4) and wrong-claim pin (M1) of the Prüfungs-Regie. Pure, no network. Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { einheitGefragt, greiftAuf, mundlicheEinheiten, neuerRegieState, regieBehauptung, regieFrageBewertet, regieMaxTurn, regieOptsFuerFach, REGIE_VOLL } from "../apps/web/lib/pruef-regie.ts";

const PROMPT = `### Punkt 1/2 — Prüfungsfrage: Woraus besteht ein Nukleotid?
- [Matura-Aufgabe (SBFI-Archiv) 2023] 11.3 Bei Personen mit der Krankheit Sichelzel- lanämie wird anstelle des normalen roten Blutfarbstoffs Hämoglobin A (HbA) Sichel- zell-Hämoglobin (HbS) gebildet. Ursache ist eine Mutation im Hämoglobin-Gen auf Chro- mosom 11. Welchen Einfluss auf die Aminosäurese- quenz von Hämoglobin hat die Mutation? Herleitung in Kurzformulierung
- [ETH-Prüfungsprotokoll 2022] Was kannst du mir über den Begriff ER sagen? Da haben wir darauf eigentlich über die gesamte Zelle geredet
- [ETH-Prüfungsprotokoll 2024] Wie erfolgt die Regenerierung von ATP (Zellatmung)? Zeichnen Sie Chloroplasten.
- [Matura-Aufgabe (SBFI-Archiv) 2020] 11.4 In A – M sind die Schritte gegeben. Ordnen Sie sie in die passende Reihenfolge. Phase A steht am Anfang der Reihe.`;

Deno.test("mundlicheEinheiten: du→Sie, context-dependent written tasks yield nothing, a question keeps its context sentence", () => {
  assert.deepEqual(mundlicheEinheiten("Was kannst du mir über den Begriff ER sagen? Da haben wir darauf eigentlich geredet"), ["Was können Sie mir über den Begriff ER sagen?"]);
  assert.deepEqual(mundlicheEinheiten("11.4 In A – M sind die Schritte gegeben. Ordnen Sie sie in die passende Reihenfolge. Phase A steht am Anfang der Reihe."), []);
  const u = mundlicheEinheiten("11.3 Bei Personen mit Sichelzell- anämie wird HbA durch HbS ersetzt. Ursache ist eine Mutation im Hämoglobin-Gen auf Chromosom 11. Welchen Einfluss auf die Aminosäuresequenz von Hämoglobin hat die Mutation? Herleitung in Kurzformulierung");
  // G-real: «Chromosom 11.» is no sentence end any more (ordinal rule) → the unit carries the disease sentence too (more self-contained)
  assert.equal(u.length, 1); assert.match(u[0], /^Bei Personen mit Sichelzellanämie.*Ursache ist eine Mutation.*Welchen Einfluss.*\?$/); assert.doesNotMatch(u[0], /\bdu\b/);
});

function bisAusgeschoepft(S: ReturnType<typeof neuerRegieState>) {
  regieMaxTurn(S, "Woraus besteht ein Nukleotid?", 0);
  regieMaxTurn(S, "Mhm. Warum ist das Phosphat für das Nukleotid wichtig?", 1);
  regieMaxTurn(S, "Beurteilen Sie: Ein Nukleotid ist nur die Base.", 2);
  regieMaxTurn(S, "Was folgt daraus für die Länge des Strangs?", 3);
  return regieMaxTurn(S, "Und was würde passieren, wenn das Phosphat fehlt?", 4)!;
}
Deno.test("M4: realQuota 2 only for biologie/chemie, 0 elsewhere; the exhausted note carries ONE real unit, asking it counts, quota stops, a missed offer is repeated twice then dropped", () => {
  assert.equal(regieOptsFuerFach("biologie").realQuota, 2); assert.equal(regieOptsFuerFach("chemie").realQuota, 2); assert.equal(regieOptsFuerFach("wirtschaft_recht").realQuota, 2); // I-wirtschaft: vetted case units assert.equal(regieOptsFuerFach("geografie").realQuota, 2); assert.equal(regieOptsFuerFach("geschichte").realQuota, 2); assert.equal(regieOptsFuerFach("englisch").realQuota, 0); assert.equal(regieOptsFuerFach(null).realQuota, 0); assert.equal(REGIE_VOLL.realQuota, 0); assert.equal(REGIE_VOLL.behauptung, false);
  const aus = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, realQuota: 0 }); assert.doesNotMatch(bisAusgeschoepft(aus).text, /Stell ihm jetzt diese Prüfungsfrage/);
  const S = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, realQuota: 1 }); assert.ok(S.real.length >= 2);
  const n = bisAusgeschoepft(S); assert.match(n.text, /Stell ihm jetzt diese Prüfungsfrage.*«/s); assert.ok(S.angebot);
  const u = S.angebot!.frage; assert.equal(S.realGefragt, 0);
  regieMaxTurn(S, `Mhm. ${u}`, 5); assert.equal(S.realGefragt, 1); assert.equal(S.angebot, null);
  // quota met → no more offers, normal depth notes
  const n2 = regieMaxTurn(S, "Warum ist das so?", 6)!; assert.doesNotMatch(n2.text, /Stell ihm jetzt diese Prüfungsfrage/);
  assert.equal(einheitGefragt({ id: "x", frage: "Was können Sie mir über den Begriff ER sagen?", item: 0, gestellt: false, angeboten: 0, fehl: 0 }, "Mhm. Was können Sie mir über den Begriff ER sagen?"), true);
  assert.equal(einheitGefragt({ id: "x", frage: "Was können Sie mir über den Begriff ER sagen?", item: 0, gestellt: false, angeboten: 0, fehl: 0 }, "Was können Sie mir über den Begriff Operon sagen?"), false);
  // missed offer: MAX asks something else twice → given up (no endless repetition)
  const T = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, realQuota: 2 }); bisAusgeschoepft(T); assert.ok(T.angebot);
  const erstes = T.angebot!.id; regieMaxTurn(T, "Warum ist das so?", 5); regieMaxTurn(T, "Und weshalb?", 6); assert.equal(T.realVerfehlt, 1); assert.notEqual(T.angebot?.id, erstes); // dropped, the next unit is offered (quota 2)
  // frage_bewerten accepted → hint carries the unit; late in the exam never
  const V = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, realQuota: 1 }); bisAusgeschoepft(V); V.angebot = null;
  const h = regieFrageBewertet(V, 8)!; assert.equal(h.angenommen, true); assert.match(h.hinweis, /Stell ihm jetzt diese Prüfungsfrage/);
  const W = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, realQuota: 1 }); assert.doesNotMatch(regieFrageBewertet(W, 19)!.hinweis, /Prüfungsfrage:|Stell ihm jetzt/);
});

Deno.test("M1: claim pinned — note quotes his words only; MAX moving on gets ONE corrective (respond), questioning it does not; frage_bewerten held once; correct answer closes", () => {
  const S = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, behauptung: true });
  regieMaxTurn(S, "Woraus besteht ein Nukleotid?", 0);
  const pre = regieBehauptung(S, { falsch: true, stelle: "ein Nukleotid besteht aus einer Aminosäure" })!;
  assert.equal(pre.respond, false); assert.match(pre.text, /«ein Nukleotid besteht aus einer Aminosäure»/); assert.doesNotMatch(pre.text, /Zucker|Pentose/);
  const m = regieMaxTurn(S, "Mhm. Warum paart Adenin nicht mit Cytosin?", 1)!;
  assert.equal(m.respond, true); assert.match(m.text, /hinweggegangen/); assert.equal(S.claimMahnungen, 1);
  // MAX now questions it → no second corrective
  assert.equal(S.claim!.mahnung, true);
  const ok = regieMaxTurn(S, "Sie sagten, ein Nukleotid bestehe aus einer Aminosäure. Wie kommen Sie darauf?", 2); assert.ok(!ok || !ok.respond); assert.equal(S.claim!.angesprochen, true);
  // a new claim, MAX questions it right away → no corrective at all
  regieBehauptung(S, { falsch: true, stelle: "die Basen paaren sich A mit G" });
  assert.ok(!regieMaxTurn(S, "Sie sagten, A paare sich mit G. Wie kommen Sie darauf?", 3)?.respond); assert.equal(S.claimMahnungen, 1);
  // open claim + frage_bewerten → held ONCE
  regieBehauptung(S, { falsch: true, stelle: "RNA ist stabiler als DNA" });
  const h = regieFrageBewertet(S, 4)!; assert.equal(h.angenommen, false); assert.match(h.hinweis, /RNA ist stabiler als DNA/);
  assert.notEqual(regieFrageBewertet(S, 4)?.hinweis, h.hinweis);
  // correct answer closes the claim; flag off = inert
  regieBehauptung(S, { falsch: false }); assert.equal(S.claim, null);
  const off = neuerRegieState(PROMPT, 20, REGIE_VOLL); assert.equal(regieBehauptung(off, { falsch: true, stelle: "x y z" }), null); assert.equal(off.claim, null);
});

Deno.test("greiftAuf: a question that quotes the claim counts, an echo followed by another topic does not", () => {
  assert.equal(greiftAuf("Mhm. Wie kommen Sie auf vierundzwanzig Chromosomen?", "genau vierundzwanzig Chromosomen"), true);
  assert.equal(greiftAuf("Mhm. Warum muss die DNA vor der Mitose repliziert werden?", "degeneriert heisst die DNA geht kaputt"), false);
  assert.equal(greiftAuf("Mhm. Wozu dient die Ligase?", "x"), true); // nothing checkable → never nag
});

Deno.test("round 2 Lernen: wiederholungSofort is optional and OFF in every shipped rule set; the note asks for ONE new question and no apology", async () => {
  const { REGELN, REGELN_VOR_DALGA1, REGELN_ALT } = await import("../apps/web/lib/lern-ablauf.ts");
  for (const r of [REGELN, REGELN_VOR_DALGA1, REGELN_ALT]) assert.ok(!r.wiederholungSofort);
  const { fruehFrageSofortNotiz } = await import("../apps/web/lib/voice/relay-devir.ts");
  const n = fruehFrageSofortNotiz("Was versteht man unter einem Arbeitsvertrag im Detail genau?");
  assert.match(n, /FRÜHEREN Sitzung/); assert.match(n, /entschuldige dich nicht/); assert.match(n, /Eine Frage, dann schweig/);
});

Deno.test("mundlicheEinheiten: form tasks are not asked aloud", () => {
  assert.deepEqual(mundlicheEinheiten("Geben Sie an ob der pH-Wert [ ] steigt [ ] sinkt"), []);
  assert.deepEqual(mundlicheEinheiten("Worum geht es inhaltlich im Text?"), []);
  assert.deepEqual(mundlicheEinheiten("Um welche Verbindung handelt es sich?"), []);
});
