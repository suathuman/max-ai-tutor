// Kademe 2 (2026-11-20) — pure Prüfungsblock selection (supabase/functions/_shared/lern-auswahl.ts). No network, no model.
// Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import {
  type KandidatQ, verweistAufAbbildung, REGELN_EDGE, REGELN_EDGE_ALT, fnv8, frageTyp, frageTypen, gefragtAus, grundlageWahl, lernSlots, loesungZeile,
  materialZuteilung, quelleRef, textWachstum, waehleBlockFrage, zeichnenAufgabe,
} from "../supabase/functions/_shared/lern-auswahl.ts";

Deno.test("B1 frageTyp: operator → taxonomy id, unsure → null, material → material type", () => {
  assert.equal(frageTyp({ question_de: "Erklären Sie die Wirkungsweise eines Enzyms." }), "aciklama");
  assert.equal(frageTyp({ question_de: "Zeichnen Sie das Energiediagramm einer enzymkatalysierten Reaktion." }), "cizim-sema");
  assert.equal(frageTyp({ question_de: "Vergleichen Sie kompetitive und nicht-kompetitive Hemmung." }), "karsilastirma");
  assert.equal(frageTyp({ question_de: "Warum wird Brot beim langen Kauen süss?" }), "neden-sonuc");
  assert.equal(frageTyp({ question_de: "Berechnen Sie die Wechselzahl." }), "hesap-turetme");
  assert.equal(frageTyp({ question_de: "Gefragt: Reaktion Ammoniak mit Wasser" }), null);
  assert.equal(frageTyp({ question_de: "egal", source: "material" }), "materyal-onunde-serbest-anlatim");
  // first operator in the text is the main type; all are listed
  assert.deepEqual(frageTypen("Nennen Sie zwei Enzyme und begründen Sie ihr pH-Optimum."), ["secme-listeleme", "neden-sonuc"]);
  // beurteilen on a richtig/falsch task is the richtig/falsch type
  assert.deepEqual(frageTypen("Beurteilen Sie, ob die Aussagen richtig oder falsch sind."), ["dogru-yanlis-gerekce"]);
});

Deno.test("B1 frageTyp reads instruction sentences, not context; tasks pointing at an absent figure are skipped", () => {
  const wechsel = "Normalerweise ist dies erst bei hoher Substratkonzentration der Fall. Am Ende ist nur noch D nachweisbar. Was können Sie aus diesen Angaben für eine Voraussage zu den Wechselzahlen treffen?";
  assert.equal(frageTyp({ question_de: wechsel }), "vakaya-uygulama");
  assert.equal(verweistAufAbbildung("Die Enzyme arbeiten in einer Kette zusammen (Bild unten)."), true);
  assert.equal(verweistAufAbbildung("Die unten links abgebildete Substanz spielt eine Rolle."), true);
  assert.equal(verweistAufAbbildung("Erklären Sie die kompetitive Hemmung."), false);
  assert.equal(verweistAufAbbildung("(Ein Bild von Maltose wurde gezeigt) Was sehen Sie auf diesem Bild?"), true);
  assert.equal(verweistAufAbbildung("Erste Frage gezeichnet war eine Aminosäure. Was ist das?"), true);
  assert.equal(verweistAufAbbildung("Ein Luftballon ( wie die Beispiele rechts ) wird nach Zugabe (s. Liste unten) zugeknotet."), true);
  assert.equal(verweistAufAbbildung("indem Sie die Leerfelder in der Übersichts-Tabelle un- ten ausfüllen"), true);
  // ETH memory notes without an instruction are not askable as they stand
  assert.equal(waehleBlockFrage([Q("e9", "eth_protocol", "Gefragt: Reaktion Ammoniak mit Wasser")], () => true, gefragtAus([]), new Set(), REGELN_EDGE), null);
  assert.equal(waehleBlockFrage([Q("e8", "eth_protocol", "Andere bekamen Fragen, die ich nicht wusste: Man musste erklären, ob Cola sauer ist.")], () => true, gefragtAus([]), new Set(), REGELN_EDGE), null);
  const mitBild = Q("b1", "sbfi_aufgabe", "Erklären Sie die Enzymhemmung in der Abbildung rechts.");
  assert.equal(waehleBlockFrage([mitBild], () => true, gefragtAus([]), new Set(), REGELN_EDGE), null);
});

Deno.test("B1 quelleRef: unique refs stay, shared ETH protocol refs get a text hash, generated → null", () => {
  assert.equal(quelleRef({ source: "sbfi_aufgabe", source_ref: "2023a-biologie-sf-10-3", question_de: "x" }), "2023a-biologie-sf-10-3");
  const a = quelleRef({ source: "eth_protocol", source_ref: "eth-a25-sam.pdf", question_de: "Was ist ein Enzym?" });
  const b = quelleRef({ source: "eth_protocol", source_ref: "eth-a25-sam.pdf", question_de: "Zeichnen Sie eine Aminosäure." });
  assert.notEqual(a, b); assert.ok(a!.startsWith("eth-a25-sam.pdf#"));
  assert.equal(quelleRef({ source: "sbfi", source_ref: null, question_de: "Q" }), `sbfi#${fnv8("Q")}`);
  assert.equal(quelleRef({ source: "generiert", source_ref: "g1", question_de: "Q" }), null);
});

const Q = (id: string, source: string, text: string, extra: Partial<KandidatQ> = {}): KandidatQ => ({ id, source, source_ref: `${id}-ref`, question_de: text, ...extra });

Deno.test("B1 waehleBlockFrage: real before generated, asked types excluded, ETH oral first, keyword guard", () => {
  const pool = [
    Q("g1", "generiert", "Erklären Sie Enzyme (generiert)."),
    Q("s1", "sbfi_aufgabe", "Erklären Sie die Enzymhemmung am Beispiel."),
    Q("s2", "sbfi_aufgabe", "Zeichnen Sie das Energiediagramm mit und ohne Enzym."),
    Q("e1", "eth_protocol", "Vergleichen Sie Enzyme und anorganische Katalysatoren."),
    Q("x1", "sbfi_aufgabe", "Berechnen Sie die Pufferkapazität."), // other topic: fails the guard
  ];
  const passt = (q: KandidatQ) => /enzym/i.test(q.question_de);
  const leer = gefragtAus([]);
  const w = waehleBlockFrage(pool, passt, leer, new Set(), REGELN_EDGE)!;
  assert.equal(w.q.id, "e1"); assert.equal(w.frageTyp, "karsilastirma"); assert.ok(w.quelleRef!.startsWith("e1-ref#"));
  // karsilastirma + aciklama asked before → the drawing task
  const g = gefragtAus([{ metrics: { exam_unit_results: [{ frage_typ: "karsilastirma" }, { frage_typ: "aciklama", quelle_ref: null }] } }]);
  assert.equal(waehleBlockFrage(pool, passt, g, new Set(), REGELN_EDGE)!.q.id, "s2");
  // every real type asked → null (caller keeps the old chain; the block is never empty)
  const alle = gefragtAus([{ metrics: { exam_unit_results: [{ frage_typ: "karsilastirma" }, { frage_typ: "aciklama" }, { frage_typ: "cizim-sema" }] } }]);
  assert.equal(waehleBlockFrage(pool, passt, alle, new Set(), REGELN_EDGE), null);
  // a ref asked before is excluded even if its type is new
  const r = gefragtAus([{ metrics: { exam_unit_results: [{ quelle_ref: quelleRef(pool[3]) }] } }]);
  assert.equal(waehleBlockFrage(pool, passt, r, new Set(), REGELN_EDGE)!.q.id, "s1");
  // already set in another block today → not twice
  assert.equal(waehleBlockFrage(pool, passt, leer, new Set([quelleRef(pool[3])!]), REGELN_EDGE)!.q.id, "s1");
  // old rules: no change
  assert.equal(waehleBlockFrage(pool, passt, leer, new Set(), REGELN_EDGE_ALT), null);
});

Deno.test("B1/B4 budget: a long real question is skipped by selection, never cut", () => {
  const lang = Q("s9", "sbfi_aufgabe", "Erklären Sie Enzyme. " + "x".repeat(7000));
  const kurz = Q("s8", "sbfi_aufgabe", "Beschreiben Sie ein Enzym.");
  const w = waehleBlockFrage([lang, kurz], () => true, gefragtAus([]), new Set(), REGELN_EDGE)!;
  assert.equal(w.q.id, "s8"); assert.equal(w.q.question_de, "Beschreiben Sie ein Enzym.");
  assert.equal(waehleBlockFrage([lang], () => true, gefragtAus([]), new Set(), REGELN_EDGE), null);
});

Deno.test("B4 loesungZeile: full text, one line, only from an existing solution", () => {
  const t = "Schritt 1: E + S → ES.\nSchritt 2: " + "y".repeat(5000);
  const z = loesungZeile(Q("a", "sbfi", "q", { meta: { loesung: [t, "Ergebnis: E + P"] } }))!;
  assert.ok(!z.includes("\n")); assert.ok(z.includes("y".repeat(5000))); assert.ok(z.endsWith("Ergebnis: E + P"));
  assert.equal(loesungZeile(Q("b", "sbfi", "q", { expected_skeleton: [] })), null);
  // no fallback to expected_skeleton (raw cozum JSON for sbfi_aufgabe)
  assert.equal(loesungZeile(Q("c", "sbfi_aufgabe", "q", { expected_skeleton: ['{"soru":"…","adimlar":[{"ne":"Görev …"}]}'] })), null);
});

Deno.test("B3 materialZuteilung: ≥40 % of blocks, only freigegeben + stumm, shortfall reported", () => {
  const m = (id: string, cid: string, f = true, s = true) => ({ id, cid, freigegeben: f, stumm: s, visualDa: true });
  const k = [m("m1", "A"), m("m2", "A"), m("p1", "B", false, false), m("p2", "B", true, false)];
  const r = materialZuteilung(["A", "B"], k, new Set(), REGELN_EDGE);
  assert.equal(r.soll, 1); assert.equal(r.zuteilung.get("A")!.id, "m1"); assert.equal(r.zuteilung.has("B"), false); assert.equal(r.fehlend, 0);
  // concept B only has pictures that write the answer → never opened, shortfall counted
  const r2 = materialZuteilung(["B"], k, new Set(), REGELN_EDGE);
  assert.equal(r2.soll, 1); assert.equal(r2.zuteilung.size, 0); assert.equal(r2.fehlend, 1);
  // unused first
  assert.equal(materialZuteilung(["A"], k, new Set(["m1"]), REGELN_EDGE).zuteilung.get("A")!.id, "m2");
  // 5 blocks → target 2
  assert.equal(materialZuteilung(["A", "B", "C", "D", "E"], k, new Set(), REGELN_EDGE).soll, 2);
  // old rule: at most one
  assert.equal(materialZuteilung(["A", "A2"], [m("m1", "A"), m("x", "A2")], new Set(), REGELN_EDGE_ALT).zuteilung.size, 1);
});

Deno.test("B3 zeichnenAufgabe: the question's own drawing sentence; none for non-drawing questions", () => {
  const z = zeichnenAufgabe("Enzyme senken die Aktivierungsenergie. Zeichnen Sie das Energiediagramm einer enzymkatalysierten Reaktion.", REGELN_EDGE)!;
  assert.match(z, /^Zeichne auf Papier: Zeichnen Sie das Energiediagramm einer enzymkatalysierten Reaktion\./);
  assert.match(zeichnenAufgabe("Wie sieht die Strukturformel von Alanin aus?", REGELN_EDGE)!, /Strukturformel von Alanin/);
  assert.equal(zeichnenAufgabe("Erklären Sie die Enzymhemmung.", REGELN_EDGE), null);
  // labels before a colon are not part of the drawing sentence (SBFI 2022a SF 14)
  assert.equal(zeichnenAufgabe("substratspezifisch: reaktionsspezifisch: Eine enzymkatalysierte Reaktion: Skizzieren Sie die Kurve für die Reaktionsgeschwindigkeit.", REGELN_EDGE),
    "Zeichne auf Papier: Skizzieren Sie die Kurve für die Reaktionsgeschwindigkeit. — dann beschreibe Schritt für Schritt, was du gezeichnet hast.");
  assert.equal(zeichnenAufgabe("Zeichnen Sie X.", REGELN_EDGE_ALT), null);
  // nouns alone do not request a drawing
  assert.equal(zeichnenAufgabe("Im Schema ist der Ablauf dargestellt. Erklären Sie ihn.", REGELN_EDGE), null);
  assert.equal(zeichnenAufgabe("Ergänzen Sie die Beschriftung der Teile.", REGELN_EDGE), null);
  assert.match(zeichnenAufgabe("Geben Sie die Lewisformel von Ethanol an.", REGELN_EDGE)!, /Lewisformel von Ethanol/);
  assert.match(zeichnenAufgabe("Wie viele Neutronen, Bohr Modell aufzeichnen.", REGELN_EDGE)!, /Bohr Modell aufzeichnen/);
});

Deno.test("5a lernSlots: blocks get 40 % of the 50 min; old formula unchanged", () => {
  // old: (50 − 8·2)/6.5 = 5.2 → 5 ; new: (50 − 20)/6.5 = 4.6 → 5 ; with faster pace (3 min/unit): old 11, new 10
  assert.equal(lernSlots(50, 2, 8, 6.5, 20, REGELN_EDGE_ALT), 5);
  assert.equal(lernSlots(50, 2, 8, 3, 20, REGELN_EDGE_ALT), 11);
  assert.equal(lernSlots(50, 2, 8, 3, 20, REGELN_EDGE), 10);
  assert.equal(lernSlots(50, 1, 8, 3, 20, REGELN_EDGE), 10); // one block: 8 → 20 min reserved
  assert.equal(lernSlots(50, 1, 8, 3, 20, REGELN_EDGE_ALT), 14);
  assert.equal(lernSlots(50, 0, 8, 3, 20, REGELN_EDGE), 17); // no focus concept → no block time
});

Deno.test("5b grundlageWahl: at most one, not one shown last session (07a32c1e opened with two bio-mol-01 Einstieg units)", () => {
  const k = [{ id: "2f210a21:vor" }, { id: "83234bd5:vor" }, { id: "2f210a21:tanim" }];
  assert.deepEqual(grundlageWahl(k, new Set(), REGELN_EDGE_ALT).map((x) => x.id), ["2f210a21:vor", "83234bd5:vor"]);
  assert.deepEqual(grundlageWahl(k, new Set(["2f210a21:vor", "83234bd5:vor"]), REGELN_EDGE).map((x) => x.id), ["2f210a21:tanim"]);
  assert.deepEqual(grundlageWahl(k, new Set(), REGELN_EDGE).map((x) => x.id), ["2f210a21:vor"]);
  assert.deepEqual(grundlageWahl(k, new Set(k.map((x) => x.id)), REGELN_EDGE), []);
});

Deno.test("6 textWachstum", () => {
  const w = textWachstum({ directive: "a".repeat(100), punkte: ["b".repeat(100)] }, { directive: "a".repeat(100), punkte: ["b".repeat(110)] });
  assert.equal(w.alt, 200); assert.equal(w.neu, 210); assert.equal(Math.round(w.prozent), 5);
});

// ── KADEME 3: type rotation over all sources ─────────────────────────────────────────────────────────────────────────
import { hedefAus, REGELN_EDGE_K2, REGELN_EDGE_K3B, typVon, waehleNachHedef, type PaketFrage } from "../supabase/functions/_shared/lern-auswahl.ts";

Deno.test("K3 hedefAus: typhedef content → list; malformed/absent → [] (Kademe 2 stays)", () => {
  assert.deepEqual(hedefAus(JSON.stringify({ hedef: ["cizim-sema", "aciklama"] })), ["cizim-sema", "aciklama"]);
  assert.deepEqual(hedefAus(null), []);
  assert.deepEqual(hedefAus("{kaputt"), []);
});

Deno.test("K3 waehleNachHedef: open target type first; real > generated > paket of that type; material type left to B3", () => {
  const passt = () => true;
  const echt = [Q("s1", "sbfi_aufgabe", "Zeichnen Sie das Energiediagramm mit und ohne Enzym.")];
  const erz = [Q("g1", "generiert", "Vergleichen Sie Enzym und Katalysator."), Q("g2", "generiert", "Erklären Sie die RGT-Regel am Fieber.")];
  const pk: PaketFrage[] = [{ id: "bio-mol-02:c1:q1", afb: "III", frage: "Berechnen Sie die Wechselzahl aus den Angaben.", erwartet: ["x"] }, { id: "bio-mol-02:c1:q0", afb: "I", frage: "Lesen Sie die Werte aus der Tabelle ab." }];
  const hedef = ["materyal-onunde-serbest-anlatim", "cizim-sema", "karsilastirma", "aciklama", "hesap-turetme", "veriden-okuma"];
  const leer = gefragtAus([]);
  const w1 = waehleNachHedef(hedef, echt, passt, erz, passt, pk, leer, new Set(), new Set(), REGELN_EDGE)!;
  assert.deepEqual([w1.art, w1.frageTyp], ["echt", "cizim-sema"]);
  // cizim-sema asked last session → next open type karsilastirma: no real question of that type → generated
  const g1 = gefragtAus([{ metrics: { exam_unit_results: [{ frage_typ: "cizim-sema" }] } }]);
  const w2 = waehleNachHedef(hedef, echt, passt, erz, passt, pk, g1, new Set(), new Set(), REGELN_EDGE)!;
  assert.deepEqual([w2.art, w2.frageTyp, (w2 as { q: KandidatQ }).q.id], ["erzeugt", "karsilastirma", "g1"]);
  // cizim, vergleich, erklären asked → hesap-turetme: only in the paket
  const g2 = gefragtAus([{ metrics: { exam_unit_results: [{ frage_typ: "cizim-sema" }, { frage_typ: "karsilastirma" }, { frage_typ: "aciklama" }] } }]);
  const w3 = waehleNachHedef(hedef, echt, passt, erz, passt, pk, g2, new Set(), new Set(), REGELN_EDGE)!;
  assert.deepEqual([w3.art, w3.frageTyp], ["paket", "hesap-turetme"]);
  // an AFB I paket rung is never the block question (veriden-okuma only exists as AFB I here)
  assert.equal(waehleNachHedef(["veriden-okuma"], [], passt, [], passt, pk, leer, new Set(), new Set(), REGELN_EDGE), null);
  // the paket question was asked before → veriden-okuma has no candidate anywhere → cycle restarts with the type asked longest ago
  const g3 = gefragtAus([{ metrics: { exam_unit_results: [{ frage_typ: "hesap-turetme" }] } }, { metrics: { exam_unit_results: [{ frage_typ: "aciklama" }] } }, { metrics: { exam_unit_results: [{ frage_typ: "cizim-sema" }, { frage_typ: "karsilastirma" }] } }]);
  const w4 = waehleNachHedef(hedef, echt, passt, erz, passt, pk, g3, new Set(), new Set(["bio-mol-02:c1:q1"]), REGELN_EDGE)!;
  assert.equal(w4.grund.includes("am längsten"), true);
  assert.ok(["cizim-sema", "karsilastirma"].includes(w4.frageTyp), w4.frageTyp); // both asked in the oldest session (index 2)
  // a real question already asked (ref) is never asked again, even when its type comes round again
  const g4 = gefragtAus([{ metrics: { exam_unit_results: [{ frage_typ: "cizim-sema", quelle_ref: "s1-ref" }] } }]);
  assert.equal(waehleNachHedef(["cizim-sema"], echt, passt, [], passt, [], g4, new Set(), new Set(), REGELN_EDGE), null);
  // set today in an earlier block → not again
  assert.equal(waehleNachHedef(["karsilastirma"], [], passt, erz, passt, [], leer, new Set(["g1"]), new Set(), REGELN_EDGE), null);
  // only the material type → null (B3 handles material)
  assert.equal(waehleNachHedef(["materyal-onunde-serbest-anlatim"], echt, passt, erz, passt, pk, leer, new Set(), new Set(), REGELN_EDGE), null);
});

Deno.test("K3 switch: off (Kademe 2), ALT, or no target list → null, so the Kademe 2 chain runs unchanged", () => {
  const echt = [Q("s1", "sbfi_aufgabe", "Zeichnen Sie das Energiediagramm mit und ohne Enzym.")];
  assert.equal(waehleNachHedef(["cizim-sema"], echt, () => true, [], () => true, [], gefragtAus([]), new Set(), new Set(), REGELN_EDGE_K2), null);
  assert.equal(waehleNachHedef(["cizim-sema"], echt, () => true, [], () => true, [], gefragtAus([]), new Set(), new Set(), REGELN_EDGE_ALT), null);
  assert.equal(waehleNachHedef([], echt, () => true, [], () => true, [], gefragtAus([]), new Set(), new Set(), REGELN_EDGE), null);
  // 3c: REGELN_EDGE = K3B + typRegel 2; K3B with the K3 switch off is Kademe 2 exactly — after the Kademe 5 merge K3B (the 3c
  // rollback value) also carries ÇK + MT on, K2 stays historic (both off), so they are switched off here for the comparison.
  const { erzeugtKonzept: _ek, bildWeit: _bw, fremdKonzept: _fk, fremdKonzept2: _fk2, fremdKonzept3: _fk3, geschwister: _gk, kiEtikett: _ke, hilfsListe: _hl, bildWeit2: _bw2, loesungEcht: _le, vertFall: _vf, istemUyum: _iu, formArtik: _fa, lernUyum: _lu, grundlageBeleg: _gb, historieFach: _hf, langStufen: _ls, leiterFeld: _lf, regelnEinmal: _re, vertiefung: _vt, ...k3bOhneEk } = REGELN_EDGE_K3B; // EK, BW, FK, KE (after the merge) are not part of Kademe 2 either
  assert.deepEqual({ ...k3bOhneEk, typAlleQuellen: false, ciftKavram: false, muendlichTauglich: false }, REGELN_EDGE_K2);
  assert.deepEqual({ ...REGELN_EDGE, typRegel: undefined }, { ...REGELN_EDGE_K3B, typRegel: undefined });
});

Deno.test("K3 typVon: synced meta.frage_typ wins (also an explicit null = unsure); before the sync the same rule", () => {
  assert.equal(typVon({ question_de: "Vergleichen Sie A und B.", meta: { frage_typ: "aciklama" } }), "aciklama");
  assert.equal(typVon({ question_de: "Vergleichen Sie A und B.", meta: { frage_typ: null } }), null);
  assert.equal(typVon({ question_de: "Vergleichen Sie A und B.", meta: { typ: "kern" } }), "karsilastirma");
});

// ── KADEME 3b: concept × type history, read-time types, stable ids for every source ─────────────────────────────────
import { paketRef, paketTyp, quelleRefAlle } from "../supabase/functions/_shared/lern-auswahl.ts";

Deno.test("K3b gefragtAus: per concept (unit prefix) and type from the CURRENT label map, stored type only as fallback", () => {
  const s = [{ metrics: { exam_unit_results: [
    { unitId: "c1:kern", frage_typ: "aciklama", quelle_ref: "generiert#aaaa0001" },   // label later corrected to karsilastirma
    { unitId: "c2:kern", frage_typ: "cizim-sema", quelle_ref: "paket#bbbb0002" },
    { unitId: "c1:kern", frage_typ: "hesap-turetme" },                                  // old record without ref
  ] } }];
  const karte = new Map<string, string | null>([["generiert#aaaa0001", "karsilastirma"]]);
  const c1 = gefragtAus(s, { unit: (u) => u.startsWith("c1:"), typ: karte });
  assert.deepEqual([...c1.typen].sort(), ["hesap-turetme", "karsilastirma"]);
  assert.deepEqual([...c1.refs].sort(), ["generiert#aaaa0001", "paket#bbbb0002"]); // refs stay subtopic-wide
  // without options = Kademe 2 behaviour (stored types, all units)
  assert.deepEqual([...gefragtAus(s).typen].sort(), ["aciklama", "cizim-sema", "hesap-turetme"]);
});

Deno.test("K3b stable ids: real = quelleRef, generated/paket = text hash (same key as the tag file), material = visual id", () => {
  assert.equal(quelleRefAlle({ source: "sbfi_aufgabe", source_ref: "2022a-x", question_de: "q" }), "2022a-x");
  assert.equal(quelleRefAlle({ source: "generiert", source_ref: "uzh-prep generiert 2026-11-15", question_de: "Erklären  Sie X." }), `generiert#${fnv8("Erklären Sie X.")}`);
  assert.equal(quelleRefAlle({ source: "material", source_ref: "abc:sema", question_de: "q" }), "material#abc:sema");
  assert.equal(paketRef(" Nennen Sie  zwei. "), `paket#${fnv8("Nennen Sie zwei.")}`);
  // paket type: rule first; generator label only where the rule finds no operator, and only operator types
  assert.equal(paketTyp({ id: "x", frage: "Vergleichen Sie A und B.", typ: "aciklama" }), "karsilastirma");
  assert.equal(paketTyp({ id: "x", frage: "In einem Experiment wird Thioharnstoff zugesetzt.", typ: "vakaya-uygulama" }), "vakaya-uygulama");
  assert.equal(paketTyp({ id: "x", frage: "Ananas im Wackelpudding.", typ: "gunluk-hayat-girisi" }), null);
});

Deno.test("K3b waehleNachHedef: generated/paket picks carry a stable ref; an asked generated question is not asked again", () => {
  const passt = () => true;
  const g = Q("g1", "generiert", "Vergleichen Sie Enzym und Katalysator.");
  const w = waehleNachHedef(["karsilastirma"], [], passt, [g], passt, [], gefragtAus([]), new Set(), new Set(), REGELN_EDGE)!;
  assert.equal(w.quelleRef, quelleRefAlle(g));
  const asked = gefragtAus([{ metrics: { exam_unit_results: [{ quelle_ref: quelleRefAlle(g) }] } }]);
  assert.equal(waehleNachHedef(["karsilastirma"], [], passt, [g], passt, [], asked, new Set(), new Set(), REGELN_EDGE), null);
});
