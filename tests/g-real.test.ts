// G-real (2026-12-04): real SBFI/ETH units — text repairs + the vetted list (GEPRUEFT at the end of apps/web/lib/pruef-regie.ts). Pure, no network.
// Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { einheitAehnlich, einheitGefragt, einheitSchluessel, GEPRUEFT, mundlicheEinheiten, neuerRegieState, REAL_FAECHER, realeEinheiten, regieMaxTurn, regieOptsFuerFach, REGIE_VOLL, pruefFragenAus } from "../apps/web/lib/pruef-regie.ts";

Deno.test("repairs: no split after an ordinal, ETH «ti» ligature, «Produkt- und» kept, numbered context sentence and operator sentences are not glued on", () => {
  assert.deepEqual(mundlicheEinheiten("Beurteilen Sie die Neutralität der Schweiz während des 2. Weltkrieges."), ["Beurteilen Sie die Neutralität der Schweiz während des 2. Weltkrieges."]);
  assert.deepEqual(mundlicheEinheiten("Prüfer: Wie kam es zur amerikanischen RevoluNon? Prüfer: Was ist sonst noch wichtig?"), ["Wie kam es zur amerikanischen Revolution?"]);
  assert.match(mundlicheEinheiten("1. Nennen Sie je zwei Produkt- und zwei Marktziele für die neue Schokolade der Firma.")[0], /Produkt- und zwei/);
  assert.deepEqual(mundlicheEinheiten("Berechnen Sie die Zahl der ATP-Moleküle in einer Zelle. Berechnen Sie die Masse ATP in einer Zelle."),
    ["Berechnen Sie die Zahl der ATP-Moleküle in einer Zelle.", "Berechnen Sie die Masse ATP in einer Zelle."]);
  assert.deepEqual(mundlicheEinheiten("Was versteht man unter Streitwert ?"), ["Was versteht man unter Streitwert?"]);
  assert.equal(einheitSchluessel("Wie  kommt Plastik ins Plankton ?"), einheitSchluessel("Wie kommt Plastik ins Plankton?"));
});

Deno.test("vetted list: a case-study sub-question never becomes a real unit, a vetted one does; unknown text yields nothing", () => {
  // wirt-macro-01 (round 2 finding): «Nennen Sie die entsprechenden Gesetzesartikel» and the Lagercrantz narrative were offered as questions
  const fall = pruefFragenAus(`- [Matura-Aufgabe (SBFI-Archiv) 2023] 6) Arbeitsvertrag 30 Minuten, 20 Punkte a) In den folgenden Arbeitsvertrag haben sich fünf Fehler eingeschlichen. Nennen und korrigieren Sie die Fehler und geben Sie den entsprechenden Gesetzesartikel an. b) Nennen Sie die entsprechenden Gesetzesartikel.
- [Matura-Aufgabe (SBFI-Archiv) 2025] Welche Batterien man denn bräuchte, fragte Lagercrantz, wie viele pro Jahr und was sie denn so kosten sollten?`);
  // I-wirtschaft: the Arbeitsvertrag line has no Paula case text here (anchor «alleinerziehende Mutter» missing) → still nothing
  assert.equal(fall.filter((f) => f.real).length, 2); assert.deepEqual(realeEinheiten(fall), []);
  assert.ok(mundlicheEinheiten(fall[0].frage).length > 0); // extracted, but not vetted
  for (const u of realeEinheiten(fall)) assert.ok(GEPRUEFT.has(einheitSchluessel(u.frage)));
});

Deno.test("REAL_FAECHER: geografie + geschichte switched on by the G-real gate, wirtschaft_recht by I-wirtschaft (case units); a vetted history unit reaches the Regie state once", () => {
  assert.deepEqual([...REAL_FAECHER].sort(), ["biologie", "chemie", "geografie", "geschichte", "wirtschaft_recht"]);
  assert.equal(regieOptsFuerFach("wirtschaft_recht").realQuota, 2); assert.equal(regieOptsFuerFach("geschichte").realQuota, 2);
  // gesch-b-01 cached prompt (ETH protocol 2021): two vetted units; the same protocol listed twice yields each unit once
  const z = "- [ETH-Prüfungsprotokoll 2021] Ich habe als Schwerpunkt die Französische Revolution gewählt. Prüfer: Was war die Ausgangslage vor der Französischen Revolution? Prüfer: Welche ausländischen Gefahren gab es für die Französische Revolution?";
  const S = neuerRegieState(`${z}\n${z.replace("2021", "2022")}`, 20, { ...REGIE_VOLL, realQuota: 2 });
  assert.deepEqual(S.real.map((u) => u.frage), ["Was war die Ausgangslage vor der Französischen Revolution?", "Welche ausländischen Gefahren gab es für die Französische Revolution?"]);
  assert.ok(GEPRUEFT.size >= 100);
});

Deno.test("one-shot offer: MAX paraphrases the real unit → it is never offered again, the paraphrase opens a new line, the next real unit comes only after that line", () => {
  const P = `### Punkt 1/1 — Prüfungsfrage: Was waren die Ursachen der Französischen Revolution?
- [ETH-Prüfungsprotokoll 2021] Ich habe als Schwerpunkt die Französische Revolution gewählt. Prüfer: Was war die Ausgangslage vor der Französischen Revolution? Prüfer: Welche ausländischen Gefahren gab es für die Französische Revolution?`;
  const S = neuerRegieState(P, 20, { ...REGIE_VOLL, realQuota: 2 });
  const turns = ["Was waren die Ursachen der Französischen Revolution?", "Mhm. Warum war die Steuerlast so ungleich verteilt?", "Wie hätte der König das Defizit anders lösen können?",
    "Beurteilen Sie: Die Revolution war vor allem eine Hungerrevolte.", "Was folgt daraus für die Rolle des Bürgertums?",
    "Gut. Wie sah Frankreich um 1788 politisch und gesellschaftlich aus, bevor alles losging?", // paraphrase of «Was war die Ausgangslage …?»
    "Mhm. Welche Rolle spielte dabei der Dritte Stand?", "Und warum reichte die Einberufung der Generalstände nicht?", "Was folgt daraus für den König?", "Beurteilen Sie seine Rolle."];
  const offers = turns.map((t, i) => regieMaxTurn(S, t, 4 + i)?.text.match(/diese Prüfungsfrage[^«]*«([^»]+)»/)?.[1] ?? null);
  const gezeigt = offers.filter(Boolean);
  assert.equal(offers[4], "Was war die Ausgangslage vor der Französischen Revolution?");
  assert.equal(offers[5], null); // before G-real: the SAME unit again here (loop-demo)
  assert.equal(new Set(gezeigt).size, gezeigt.length); // no unit offered twice
  assert.equal(offers[9], "Welche ausländischen Gefahren gab es für die Französische Revolution?"); // next unit after the new line is exhausted
  assert.equal(S.realGefragt, 0); assert.equal(S.realVerfehlt, 1);
  // a close paraphrase of a long unit is recognised (not counted toward the quota, but the line is new and the unit is gone)
  const lang = { id: "x", frage: "Erklären Sie mit Osmose, warum Bakterien unter Penicillin vor allem beim Wachsen und Teilen verändert werden.", item: 0, gestellt: false, angeboten: 0, fehl: 0 };
  const para = "Gut. Was hat Osmose damit zu tun, dass Penicillin Bakterien schädigt?";
  assert.equal(einheitGefragt(lang, para), false); assert.equal(einheitAehnlich(lang, para), true);
  assert.equal(einheitAehnlich(lang, "Mhm. Welche Rolle spielte dabei der Dritte Stand?"), false);
});
