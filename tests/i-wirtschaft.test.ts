// I-wirtschaft (2026-12-04): vetted CASE units for wirtschaft_recht (GEPRUEFT_FALL at the end of apps/web/lib/pruef-regie.ts), keyed by anchors
// in the item text (the prompt has no source_ref). Pure, no network. Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { einheitSchluessel, fallEinheitenFuer, GEPRUEFT_FALL, neuerRegieState, regieFrageBewertet, regieMaxTurn, regieOptsFuerFach, REGIE_VOLL } from "../apps/web/lib/pruef-regie.ts";

// SBFI 2023a Aufgabe 6 d) as it stands in the prompt (PDF hyphenation «Nen- nen», «drin- gendes» included)
const PAULA = "- [Matura-Aufgabe (SBFI-Archiv) 2023] 6) Arbeitsvertrag 30 Minuten, 20 Punkte d) Paula Pestalozzi arbeitet seit dem 01.03.2009 bei der Holzschuh AG als Schuhmacherin. Paula ist alleinerziehende Mutter. Der Vater des Kindes lebt im Ausland und weitere Be- zugs- oder Vertrauenspersonen gibt es nicht. Das Kind wird von 07:00 bis 18:00 in einer Kindertagesstätte betreut. Am 23.04.2015 verlangt nun ihre Chefin, dass sie für ein drin- gendes Projekt, das keinen Aufschub duldet, Überstunden leistet. Paula muss aber ihr Kind bei der Kindertagesstätte abholen. Kann Paula die Überstunden verweigern? Nen- nen Sie den entsprechenden Gesetzesartikel, überprüfen Sie die Tatbestandsmerkmale und erläutern Sie die Rechtsfolge. (3P)";

Deno.test("case unit: the anchored item yields the case unit (case stem + question), never the bare «Kann Paula …?»; hyphenation and spacing do not matter", () => {
  const S = neuerRegieState(PAULA, 20, { ...REGIE_VOLL, realQuota: 2 });
  assert.equal(S.real.length, 1); const u = S.real[0];
  assert.equal(u.fall, true); assert.match(u.frage, /^Paula ist alleinerziehende Mutter;.*Kann Paula die Überstunden verweigern\?/);
  assert.ok(!/Gesetzesartikel/.test(u.frage));
  assert.deepEqual(fallEinheitenFuer(PAULA.replace(/\s+/g, "  ").replace("Nen- nen", "Nennen")).map((x) => x.frage), [u.frage]);
  // only one anchor present (the question without the case) → no unit
  assert.deepEqual(fallEinheitenFuer("- [Matura-Aufgabe (SBFI-Archiv) 2023] Kann Paula die Überstunden verweigern?"), []);
});

Deno.test("case unit in the Regie note: MAX is told to read the case first, then the question, in these words", () => {
  const S = neuerRegieState(`### Punkt 1/1 — Prüfungsfrage: Was regelt der Arbeitsvertrag?\n${PAULA}`, 20, regieOptsFuerFach("wirtschaft_recht"));
  assert.equal(S.opts.realQuota, 2);
  regieMaxTurn(S, "Was regelt der Arbeitsvertrag?", 2);
  const h = regieFrageBewertet(S, 3); // too early → held
  assert.equal(h?.angenommen, false);
  for (const [i, t] of ["Warum ist das so?", "Was folgt daraus für den Arbeitgeber?", "Beurteilen Sie diese Regel.", "Wo gilt das nicht mehr?"].entries()) regieMaxTurn(S, t, 4 + i);
  const r = regieFrageBewertet(S, 9);
  assert.equal(r?.angenommen, true);
  assert.match(r!.hinweis, /mit dem kurzen Fall davor \(erst den Fall vorlesen, dann die Frage stellen\), vollständig und in diesen Worten: «Paula ist alleinerziehende Mutter;/);
  // MAX reads it verbatim → counts as asked
  regieMaxTurn(S, `Gut. ${S.real[0].frage}`, 10); assert.equal(S.realGefragt, 1);
});

Deno.test("GEPRUEFT_FALL: 83 vetted entries, every anchor ≥ 12 normalised chars, no «» or newline, length 25–330, keys are normalised", () => {
  assert.equal(GEPRUEFT_FALL.length, 83);
  for (const e of GEPRUEFT_FALL) {
    assert.ok(e.f.length >= 25 && e.f.length <= 330, e.f); assert.ok(!/[«»\n]/.test(e.f), e.f);
    assert.ok(e.a.length >= 1); for (const a of e.a) { assert.ok(a.length >= 12, a); assert.equal(einheitSchluessel(a), a); }
  }
  assert.equal(new Set(GEPRUEFT_FALL.map((e) => einheitSchluessel(e.f))).size, 83);
});

Deno.test("subjects without case units are unchanged: a biology item gets no case unit", () => {
  assert.deepEqual(fallEinheitenFuer("- [ETH-Prüfungsprotokoll 2022] Was ist ein Enzym? Wie wirkt es?"), []);
});
