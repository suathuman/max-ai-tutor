// Kademe 5 merge (2026-11-21): ÇK + MT + web twins + Kademe 3/3c in one tree. Rule sets and the ONE oral-askability predicate.
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  REGELN_EDGE, REGELN_EDGE_ALT, REGELN_EDGE_K2, REGELN_EDGE_K3B, REGELN_EDGE_K3B_REIN, ankreuzFormat, gefragtAus, nichtMuendlich,
  typRegelVon, erzeugtProKonzept, treffer, verweistAufAbbildung, verweistAufAbbildungStreng, verweistAufText, waehleBlockFrage, waehleNachHedef,
} from "../supabase/functions/_shared/lern-auswahl.ts";

const Q = (id: string, source: string, question_de: string) => ({ id, source, source_ref: `ref-${id}`, question_de, year: 2024, meta: {} });
const leer = gefragtAus([]);

Deno.test("K5 rule sets: NEU all on, ALT all off, K3B = NEU minus typRegel (ÇK + MT stay), K3B_REIN = 3b exactly, K2 historic", () => {
  assertEquals([REGELN_EDGE.ciftKavram, REGELN_EDGE.muendlichTauglich, REGELN_EDGE.typAlleQuellen, typRegelVon(REGELN_EDGE)], [true, true, true, 2]);
  assertEquals([REGELN_EDGE_ALT.ciftKavram, REGELN_EDGE_ALT.muendlichTauglich, !!REGELN_EDGE_ALT.typAlleQuellen, typRegelVon(REGELN_EDGE_ALT)], [false, false, false, 1]);
  // 3c rollback undoes only 3c
  assertEquals({ ...REGELN_EDGE, typRegel: undefined }, { ...REGELN_EDGE_K3B, typRegel: undefined });
  assertEquals([REGELN_EDGE_K3B.ciftKavram, REGELN_EDGE_K3B.muendlichTauglich, REGELN_EDGE_K3B.typAlleQuellen, typRegelVon(REGELN_EDGE_K3B)], [true, true, true, 1]);
  // BW / FK / FK2 / FK3 / KE (2026-11-21/22, after the merge) are on in K3B too, like EK — stripped for the 3b comparison
  const { erzeugtKonzept: _ek, bildWeit: _bw, fremdKonzept: _fk, fremdKonzept2: _fk2, fremdKonzept3: _fk3, geschwister: _gk, kiEtikett: _ke, hilfsListe: _hl, bildWeit2: _bw2, loesungEcht: _le, vertFall: _vf, istemUyum: _iu, formArtik: _fa, lernUyum: _lu, grundlageBeleg: _gb, historieFach: _hf, langStufen: _ls, leiterFeld: _lf, regelnEinmal: _re, vertiefung: _vt, ...k3bOhneEk } = REGELN_EDGE_K3B;
  assertEquals({ ...k3bOhneEk, ciftKavram: false, muendlichTauglich: false }, REGELN_EDGE_K3B_REIN);
  assertEquals([REGELN_EDGE.erzeugtKonzept, REGELN_EDGE_K3B.erzeugtKonzept, !!REGELN_EDGE_ALT.erzeugtKonzept, !!REGELN_EDGE_K3B_REIN.erzeugtKonzept], [true, true, false, false]);
  assertEquals([REGELN_EDGE_K2.ciftKavram, REGELN_EDGE_K2.muendlichTauglich, REGELN_EDGE_K2.typAlleQuellen], [false, false, false]);
});

const bild = "Aufgabe A.3 (4 Punkte). Betrachten Sie Abbildung 2. Erklären Sie die Entstehung des Föhns."; // MT only (strict figure)
const altBild = "Erklären Sie die abgebildete Substanz und ihre Wirkung im Körper."; // old figure filter
const kreuz = "Beurteilen Sie mit «richtig» oder «falsch», indem Sie die betreffenden Kästchen ankreuzen: Enzyme senken die Aktivierungsenergie."; // MT only
const text = "Explain what the author means by «a quiet revolution» (l. 34-35)."; // 3c only
const frei = "Erklären Sie den Unterschied zwischen kompetitiver und allosterischer Hemmung.";

Deno.test("K5 nichtMuendlich: each part behind its own switch, nothing either branch excluded is lost", () => {
  assert(verweistAufAbbildung(altBild) && verweistAufAbbildungStreng(bild) && !verweistAufAbbildung(bild) && ankreuzFormat(kreuz) && verweistAufText(text));
  for (const t of [altBild, bild, kreuz, text]) assert(nichtMuendlich(t, REGELN_EDGE), t);
  assert(!nichtMuendlich(frei, REGELN_EDGE));
  // MT off = fix/kademe3: old figure filter + text guard
  const ohneMT = { ...REGELN_EDGE, muendlichTauglich: false };
  assertEquals([altBild, bild, kreuz, text, frei].map((t) => nichtMuendlich(t, ohneMT)), [true, false, false, true, false]);
  // typRegel 1 (K3B rollback) = fix/cift-kavram: strict figure + tick-box, no text guard
  assertEquals([altBild, bild, kreuz, text, frei].map((t) => nichtMuendlich(t, REGELN_EDGE_K3B)), [true, true, true, false, false]);
  // ALT: old figure filter only
  assertEquals([altBild, bild, kreuz, text, frei].map((t) => nichtMuendlich(t, REGELN_EDGE_ALT)), [true, false, false, false, false]);
});

Deno.test("K5 waehleBlockFrage: figure, tick-box and text-bound real tasks all skipped, the free one chosen", () => {
  const pool = [Q("b", "sbfi_aufgabe", bild), Q("k", "sbfi_aufgabe", kreuz), Q("t", "sbfi_aufgabe", text), Q("f", "sbfi_aufgabe", frei)];
  assertEquals(waehleBlockFrage(pool, () => true, leer, new Set(), REGELN_EDGE)?.q.id, "f");
  assertEquals(waehleBlockFrage(pool.slice(0, 3), () => true, leer, new Set(), REGELN_EDGE), null);
});

Deno.test("K5 waehleNachHedef: the hedef path uses the same predicate (MT was missing there before the merge)", () => {
  // a claim to judge with a tick-box (rule 2: dogru-yanlis-gerekce) must not be chosen with MT on.
  const k = Q("k", "sbfi_aufgabe", "Beurteilen Sie die Aussage «Enzyme senken die Aktivierungsenergie» und begründen Sie Ihr Urteil. Kreuzen Sie richtig oder falsch an.");
  assert(ankreuzFormat(k.question_de));
  const typ = (r: typeof REGELN_EDGE) => waehleNachHedef(["dogru-yanlis-gerekce"], [k], () => true, [], () => true, [], leer, new Set(), new Set(), r);
  assertEquals(typ(REGELN_EDGE), null);
  const ohneMT = typ({ ...REGELN_EDGE, muendlichTauglich: false });
  assertEquals(ohneMT?.art, "echt"); // fix/kademe3 behaviour: chosen
  const b = Q("b", "sbfi_aufgabe", "Betrachten Sie Abbildung 2. Beurteilen Sie die Aussage «Föhn ist ein trockener Fallwind» und begründen Sie.");
  assertEquals(waehleNachHedef(["dogru-yanlis-gerekce"], [b], () => true, [], () => true, [], leer, new Set(), new Set(), REGELN_EDGE), null);
});

Deno.test("EK erzeugtProKonzept: own concept's row first, sibling overlap goes to the best fit, tie kept for both, order rules", () => {
  const kw = (s: string) => new Set(s.split(" "));
  const A = { cid: "A", kw: kw("orbitalmodell pauli prinzip hundsche regel elektronen") }, B = { cid: "B", kw: kw("elektronen ionisierung energie schale") };
  const g = (id: string, q: string, typ = "kern", source = "generiert") => ({ id, source, source_ref: null, question_de: q, meta: { typ } });
  const rows = [
    g("alt1", "Erklären Sie die Ionisierung und die Energie einer Schale.", "kern"),          // B (3 vs 0)
    g("a1", "Begründen Sie mit dem Pauli Prinzip und der Hundschen Regel die Elektronen.", "transfer"), // A 4 / B 1 → A only
    g("t1", "Was sind Elektronen?", "kern"),                                                 // tie 1/1 → both, mehrdeutig
    g("a2", "Orbitalmodell: Wie viele Elektronen passen nach Pauli?", "kern"),               // A 3 / B 1
    g("x", "Beschreiben Sie den Föhn.", "kern"),                                             // none
    g("r1", "Orbitalmodell und Pauli Prinzip im Vergleich.", "verknuepfung", "realitaetsnah"), // A, realitaetsnah first
    { id: "s", source: "sbfi_aufgabe", source_ref: "r", question_de: "Pauli Prinzip Orbitalmodell Elektronen", meta: {} }, // real: ignored
  ];
  assertEquals(treffer(rows[1].question_de, A.kw), 4);
  const { proKonzept, mehrdeutig } = erzeugtProKonzept(rows, [A, B], ["kern", "transfer", "verknuepfung"], new Set(["a2"]));
  assertEquals(mehrdeutig, 1);
  // A (2026-11-21 decision: hits before source): a1 (4 hits) → r1 (3, realitaetsnah) → t1 (1); a2 last (asked last session)
  assertEquals(proKonzept.get("A")!.map((q) => q.id), ["a1", "r1", "t1", "a2"]);
  assertEquals(proKonzept.get("B")!.map((q) => q.id), ["alt1", "t1"]);
  // nothing asked: a2 (3 hits) ties r1 (3) → realitaetsnah first, then generiert
  assertEquals(erzeugtProKonzept(rows, [A, B], ["transfer", "verknuepfung", "kern"], new Set()).proKonzept.get("A")!.map((q) => q.id), ["a1", "r1", "a2", "t1"]);
  // equal hits + same source → type rotation decides
  const k1 = g("k1", "Pauli und Orbitalmodell", "kern"), k2 = g("k2", "Pauli und Orbitalmodell!", "transfer");
  assertEquals(erzeugtProKonzept([k1, k2], [A], ["transfer", "verknuepfung", "kern"], new Set()).proKonzept.get("A")!.map((q) => q.id), ["k2", "k1"]);
  // fr-vocab-05 shape: own generated rows (2-3 hits) beat an older realitaetsnah row with 1 hit
  const F = { cid: "F", kw: kw("opinion défendre donner pense") };
  const fr = [g("rn", "On reproche aux jeunes ... votre opinion ?", "kern", "realitaetsnah"), g("o1", "Défendez votre opinion : pense", "kern"), g("o2", "Donner et défendre votre opinion", "transfer")];
  assertEquals(erzeugtProKonzept(fr, [F], ["kern", "transfer", "verknuepfung"], new Set()).proKonzept.get("F")!.map((q) => q.id), ["o2", "o1", "rn"]);
  assertEquals(erzeugtProKonzept(rows, [], ["kern"], new Set()).proKonzept.size, 0);
});

Deno.test("3c text guard: grammatical «l'article» is not a text reference; reading context still is", () => {
  assert(!verweistAufText("Donnez le substantif de la même famille avec l’article un ou une : protéger, s’exprimer, pauvre, changer."));
  assert(!verweistAufText("Mettez l'article défini devant les noms suivants."));
  assert(verweistAufText("Selon l'article, pourquoi les jeunes travaillent-ils moins ?"));
  assert(verweistAufText("Dans l’article, l'auteur critique la publicité. Expliquez."));
  assert(verweistAufText("What does the article say about remote work?"));
  assert(verweistAufText("Find a word in the article that means «difficult»."));
  // the 5 real FR reading tasks that only mention «l'article» (measured 2026-11-21) stay text-bound
  assert(verweistAufText("Que demande concrètement Mathieu Bock-Côté vers la fin de l’article et quel exemple positif cite-t-il ? (3 points)"));
  assert(verweistAufText("Quels sont les éléments considérés par le professeur Sean Jacobs dans la conclusion de l’article ? (3 points)"));
});
