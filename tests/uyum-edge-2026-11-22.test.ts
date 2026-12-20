// 2026-11-22 alignment audit (uzh-prep documents/max-oneri/UYUM-DENETIMI-2026-11-22.md §3 rows 5, 6, 8, 13). Each rule has its own
// switch, on in REGELN_EDGE and the 3c rollback value K3B, absent in ALT (byte-identical directives: scripts/pruef-liste-olcum/alt-eq.ts).
import { assert, assertEquals } from "jsr:@std/assert@1";
import * as LA from "../supabase/functions/_shared/lern-auswahl.ts";
const { REGELN_EDGE, REGELN_EDGE_ALT, REGELN_EDGE_K2, REGELN_EDGE_K3B, REGELN_EDGE_K3B_REIN } = LA;

const Q = (id: string, source: string, question_de: string, extra: Record<string, unknown> = {}) => ({ id, source, source_ref: `ref-${id}`, question_de, year: 2023, meta: {}, ...extra });

Deno.test("HL flag: on in REGELN_EDGE and K3B, absent in ALT / K2 / K3B_REIN", () => {
  assertEquals([REGELN_EDGE.hilfsListe, REGELN_EDGE_K3B.hilfsListe], [true, true]);
  assertEquals([!!REGELN_EDGE_ALT.hilfsListe, !!REGELN_EDGE_K2.hilfsListe, !!REGELN_EDGE_K3B_REIN.hilfsListe], [false, false, false]);
  assert(!("hilfsListe" in REGELN_EDGE_ALT));
});

Deno.test("HL helper list: MC / figure tasks out, off-concept real tasks out, generated cards and fitting real tasks stay", () => {
  const liste = [
    Q("mc", "sbfi_aufgabe", "Von den folgenden Aussagen ist nur eine einzige Aussage richtig. Kreuzen Sie diese im Quadrat rechts an: Der Föhn entsteht …"), // live geo-atmo-01
    Q("kaestchen", "sbfi", "Kästchen unmissverständlich ankreuzen: Welche Luftmasse ist am wärmsten?"),
    Q("meiose", "eth_protocol", "Danach hatte er verschiedenen Phasen der Meiose auf kleine Kärtchen skiziert. Ich konnte sie aneinander Reihen."), // live bio-mol-02 Enzyme
    Q("enzym", "eth_protocol", "Wie senkt ein Enzym die Aktivierungsenergie?"),
    Q("karte", "oral_card", "Erklären Sie, wie ein Enzym die Aktivierungsenergie einer Reaktion senkt."),
  ];
  const passt = (q: { id: string }) => q.id !== "meiose"; // stands for exam-mode's fremdOk (FK/FK2) of the block concept
  assertEquals(LA.hilfsListeFilter(liste, REGELN_EDGE, passt).map((q) => q.id), ["enzym", "karte"]);
  assertEquals(LA.hilfsListeFilter(liste, REGELN_EDGE_K3B, passt).map((q) => q.id), ["enzym", "karte"]);
  // generated cards never meet the concept fit (they were written for the subtopic)
  assertEquals(LA.hilfsListeFilter(liste, REGELN_EDGE, () => false).map((q) => q.id), ["karte"]);
  // off: the list as before, same objects in the same order
  assertEquals(LA.hilfsListeFilter(liste, REGELN_EDGE_ALT, passt), liste);
  assertEquals(LA.hilfsListeFilter(liste, { ...REGELN_EDGE, hilfsListe: false }, passt), liste);
});

Deno.test("BW2 flag: on in REGELN_EDGE and K3B, absent in ALT / K2 / K3B_REIN", () => {
  assertEquals([REGELN_EDGE.bildWeit2, REGELN_EDGE_K3B.bildWeit2], [true, true]);
  assertEquals([!!REGELN_EDGE_ALT.bildWeit2, !!REGELN_EDGE_K2.bildWeit2, !!REGELN_EDGE_K3B_REIN.bildWeit2], [false, false, false]);
});

// live bio-mol-02 gesamt (2026-11-22 15:38Z) + the five other forms the live pool had (3367 questions, 7 newly caught, all figures/forms)
const BW2_TREFFER = [
  "11.2 Eineiige und zweieiige Zwillinge entstehen auf unterschiedliche Weise. Zeigen Sie dies, indem Sie die nötigen Bildteile in den gestrichelten Rahmen der Abbil- dungen (unten) ergänzen.",
  "9.1 Bei Hühnern sind die Eizellen von einer Kalkschale umgeben. Die Folge einer Behandlung mit 10 %-iger Essigsäure (bei Raumtemperatur in ca. 48 h), zeigen die Bilder Mitte bzw. rechts. Erklären Sie den Grössenunterschied.",
  "12.1 Das Schema rechts stellt eine Nahrungskette in einem Ökosystem dar. Vervollständigen Sie die Aussagen.",
  "Entstanden sind sie vor Jahrhunderten auf der Insel Man (Bild Mitte, rot eingekreist) als Folge einer Mutation.",
  "10.2 Barry White (links) singt einen ganz leisen Ton, anschliessend Montserrat Caballé (rechts) einen etwas höheren lauten Ton.",
  "11.4 Malte schreibt einen Spickzettel. Ergänzen Sie die noch offenen Stellen (✗) im Spickzettel (Stichworte).",
  "Morbus Wilson wird autosomal rezessiv vererbt. Das Familienbild zeigt vier Generationen (siehe Zeichnung): Kranke Personen sind blau.",
];
const BW2_FREI = [
  "(2 P) b) Eine Karte wird gezogen und auf den Tisch gelegt. Mit welcher Wahrscheinlichkeit zeigt die Karte die Farbe rot?", // measured FP excluded
  "Blech im Punkt O. [Abbildung: Rechteck mit Ursprung O unten links; Breite oben 60 (rechts) und 40 (schräger Teil links)] Berechnen Sie die Fläche.", // figure in words
  "Erklären Sie, warum die Linke und die Rechte sich in der Frage der Verfassungsrevision 1874 einig waren.",
  "Erklären Sie den Unterschied zwischen kompetitiver und allosterischer Hemmung.",
];
Deno.test("BW2: the missed figure/form references are not askable; FPs measured on the pool stay askable; off = BW as before", () => {
  const AUS = { ...REGELN_EDGE, bildWeit2: false };
  for (const t of BW2_TREFFER) {
    assert(LA.bildWeit2Treffer(t) !== null, t);
    assert(LA.nichtMuendlich(t, REGELN_EDGE), t);
    assert(LA.nichtMuendlich(t, REGELN_EDGE_K3B), t);
  }
  // before BW2 these passed as askable (that is the miss)
  assertEquals(BW2_TREFFER.filter((t) => LA.nichtMuendlich(t, AUS)), []);
  for (const t of BW2_FREI) { assertEquals(LA.bildWeit2Treffer(t), null, t); assertEquals(LA.nichtMuendlich(t, REGELN_EDGE), LA.nichtMuendlich(t, AUS), t); }
  // ALT never reaches BW2 (MT and BW off)
  for (const t of BW2_TREFFER) assertEquals(LA.nichtMuendlich(t, REGELN_EDGE_ALT), LA.nichtMuendlich(t, { ...REGELN_EDGE_ALT, bildWeit2: true }));
});

Deno.test("LE flag: on in REGELN_EDGE and K3B, absent in ALT / K2 / K3B_REIN", () => {
  assertEquals([REGELN_EDGE.loesungEcht, REGELN_EDGE_K3B.loesungEcht], [true, true]);
  assertEquals([!!REGELN_EDGE_ALT.loesungEcht, !!REGELN_EDGE_K2.loesungEcht, !!REGELN_EDGE_K3B_REIN.loesungEcht], [false, false, false]);
});

// live rows (exam_questions, GET 2026-11-22): math-alg-07 «f(x) = 4 − 2^x» carries ITS OWN solution as raw JSON; the egg task
// 2020b-biologie-22gf-a91 carries the Fotosynthese solution of «Teil 1, Aufgabe 1» (uzh-prep v1→v2 transfer)
const roh = (soru: string) => `{"soru":"${soru}","adimlar":[{"baslik":"a) Fonksiyonun yapısı","ne":"…","hesap":"f′(x) = −ln2 · 2^x"}]}`;
const MATH = Q("m", "sbfi_aufgabe", "3 (13 Punkte) Gegeben sei die Funktion f(x) = 4 − 2ˣ, x ∈ ℝ a) Bestimmen Sie die Nullstellen …",
  { expected_skeleton: [roh("f(x) = 4 − 2^x üstel fonksiyonunun sıfır yeri, Aufgabe 3")], meta: { loesung: ["1. a) Fonksiyonun yapısı …", "Ergebnis: N(2 | 0)"] } });
const EI = Q("ei", "sbfi_aufgabe", "9.1 Bei Hühnern sind die Eizellen von einer Kalkschale umgeben. Vervollständigen Sie die Reaktionsgleichungen …",
  { expected_skeleton: [roh("Biologie Grundlagenfach, Sommer 2020 (Serie b), Teil 1, Aufgabe 1 (1 Punkt): Als Stichwort angeben, welchen Schritt der Fotosynthese das Sonnenlicht ermöglicht.")], meta: { loesung: ["1. Aufgabenstellung klären … Lichtreaktion"] } });
const GLEICH = Q("g", "sbfi_aufgabe", "1.1 Hinweis: mit Anteil (HI) % sind Volumenprozente gemeint …",
  { expected_skeleton: [roh("Aufgabe 1.1 / Frage 2: Aus Diagramm 1 …")], meta: { loesung: ["Gleichgewicht …"] } });
const KARTE = Q("k", "oral_card", "Erklären Sie, wie ein Enzym die Aktivierungsenergie senkt.", { expected_skeleton: ["Aktivierungsenergie sinkt", "Übergangszustand stabilisiert"] });

Deno.test("LE: raw cozum JSON never as Erwartete Punkte; plain solution line instead; another task's solution withheld", () => {
  assert(LA.rohCozumJson(MATH.expected_skeleton[0]) && !LA.rohCozumJson("Aktivierungsenergie sinkt"));
  assertEquals(LA.erwartetePunkte(MATH, REGELN_EDGE), ["1. a) Fonksiyonun yapısı … · Ergebnis: N(2 | 0)"]);
  assertEquals([LA.loesungWiderspricht(MATH), LA.loesungWiderspricht(EI), LA.loesungWiderspricht(GLEICH), LA.loesungWiderspricht(KARTE)], [false, true, false, false]);
  assertEquals(LA.erwartetePunkte(EI, REGELN_EDGE), []);
  assertEquals(LA.loesungZeile(EI, REGELN_EDGE), null); // the «Richtig ist» card of a block question too
  assertEquals(LA.loesungZeile(EI), "1. Aufgabenstellung klären … Lichtreaktion"); // without the rule set: as before
  assertEquals(LA.erwartetePunkte(KARTE, REGELN_EDGE), KARTE.expected_skeleton); // ordinary skeletons untouched
  // a JSON cut at 12 000 (no closing quote) is still recognised by its prefix
  assert(LA.rohCozumJson(`{"soru":"…","adimlar":[{"baslik":"a)`));
  // off: expected_skeleton strings exactly as before
  assertEquals(LA.erwartetePunkte(MATH, REGELN_EDGE_ALT), MATH.expected_skeleton);
  assertEquals(LA.erwartetePunkte(EI, { ...REGELN_EDGE, loesungEcht: false }), EI.expected_skeleton);
});

Deno.test("VF flag: on in REGELN_EDGE and K3B, absent in ALT / K2 / K3B_REIN", () => {
  assertEquals([REGELN_EDGE.vertFall, REGELN_EDGE_K3B.vertFall], [true, true]);
  assertEquals([!!REGELN_EDGE_ALT.vertFall, !!REGELN_EDGE_K2.vertFall, !!REGELN_EDGE_K3B_REIN.vertFall], [false, false, false]);
});

// two live exam_units «fall» rows (GET 2026-11-22): vert-ar-04 without KRITERIEN/NACHFRAGEN, vert-ma-19 with both (answers inside)
const FALL_AR04 = Deno.readTextFileSync(new URL("./fixtures/vert-fall-ar-04.txt", import.meta.url));
const FALL_MA19 = Deno.readTextFileSync(new URL("./fixtures/vert-fall-ma-19.txt", import.meta.url));
Deno.test("VF fallAufgabe: only the German case + numbered questions reach the screen — no TR, KRITERIEN, NACHFRAGEN/Antwort, ZEITPLAN", () => {
  for (const f of [FALL_AR04, FALL_MA19]) {
    const a = LA.fallAufgabe(f)!;
    assert(a && a.text.length > 200);
    assert(!/\bTR:|KRITERIEN|NACHFRAGEN|Antwort:|ZEITPLAN|VORBEREITUNG|VERBUNDENE THEMEN|FALLSIMULATION|SACHVERHALT/.test(a.text), a.text);
    assert(!/[ışğİ]/.test(a.text), "no Turkish line on the screen");
    assert(!/^\d+\.\s*\((?:beschreiben|erklaeren|anwenden|beurteilen)\)/m.test(a.text), "operator tags removed");
    const fragen = a.text.split("\n").filter((z) => /^\d+\.\s/.test(z));
    assert(fragen.length >= 3, `questions: ${fragen.length}`);
    assert(!/^Prüfungssimulation/.test(a.titel) && a.titel.length > 10);
  }
  assert(LA.fallAufgabe(FALL_AR04)!.text.startsWith("Die Talgemeinde Bergau ist ein erfundenes Fallbeispiel"));
  assertEquals(LA.fallAufgabe("FALLSIMULATION: x\nKRITERIEN:\nnur Kriterien"), null);
});

Deno.test("VF vertFallWahl: own subtopic first, else nearest of the same theme (tie → lower), never another theme", () => {
  const r = (id: string, st: string) => ({ id, subtopic_id: st, inhalt: FALL_AR04 });
  const rows = [r("a", "vert-ar-02"), r("b", "vert-ar-04"), r("c", "vert-ar-04"), r("d", "vert-ma-03"), r("e", "vert-ar-10")];
  assertEquals(LA.vertFallWahl(rows, "vert-ar-03", 0)?.subtopic_id, "vert-ar-02"); // live case: vert-ar-03 has no fall of its own
  assertEquals(LA.vertFallWahl(rows, "vert-ar-04", 0)?.id, "b");
  assertEquals(LA.vertFallWahl(rows, "vert-ar-04", 1)?.id, "c"); // rotated by day
  assertEquals(LA.vertFallWahl(rows, "vert-ma-01", 0)?.subtopic_id, "vert-ma-03");
  assertEquals(LA.vertFallWahl(rows, "vert-st-01", 0), null);
  assertEquals(LA.vertFallWahl(rows, "wirt-law-02", 0), null);
  assertEquals(LA.vertFallWahl([r("x", "vert-ar-05"), { id: "y", subtopic_id: "vert-ar-01", inhalt: "FALLSIMULATION: leer" }], "vert-ar-01", 0)?.id, "x"); // empty fall skipped
});

Deno.test("IU flag: on in REGELN_EDGE and K3B, absent in ALT / K2 / K3B_REIN", () => {
  assertEquals([REGELN_EDGE.istemUyum, REGELN_EDGE_K3B.istemUyum], [true, true]);
  assertEquals([!!REGELN_EDGE_ALT.istemUyum, !!REGELN_EDGE_K2.istemUyum, !!REGELN_EDGE_K3B_REIN.istemUyum], [false, false, false]);
});

Deno.test("IU: every replacement hits its instruction constant; after it no «15 bis 20 Minuten» and no «drei bis vier Minuten»", async () => {
  const EM = await import("../supabase/functions/_shared/exam-mode.ts");
  const quellen = [EM.EXAM_MODE_DE, EM.EXAM_PRUEFUNG_DE, EM.EXAM_WERK_PROVA_DE, EM.vorbereitungDe("aufgabe"), EM.vorbereitungDe(null), EM.vorbereitungDe("text", true),
    EM.renderTagespaketSim({ format: "20 Minuten", ablauf: [{ schritt: "Kernfrage", min: "0–5", frage: "Erklären Sie …" }] } as never)];
  const alle = quellen.join("\n§§\n");
  for (const [a] of EM.ISTEM_UYUM) assert(alle.includes(a), `source text drifted: ${a}`);
  for (const q of quellen) {
    const neu = EM.istemUyumText(q, REGELN_EDGE);
    assert(!/drei bis vier Minuten|15 bis 20 Minuten/.test(neu), neu.slice(0, 200));
    assertEquals(EM.istemUyumText(q, REGELN_EDGE_ALT), q); // off: byte for byte
    assertEquals(EM.istemUyumText(q), q);
  }
  assert(EM.istemUyumText(EM.EXAM_MODE_DE, REGELN_EDGE).includes("eine volle Prüfung kommt etwa alle zwei Wochen"));
  const wp = EM.istemUyumText(EM.EXAM_WERK_PROVA_DE, REGELN_EDGE);
  assert(wp.includes("Minute 0–5") && wp.includes("Minute 5–10") && !wp.includes("Minute 4–10") && wp.includes("vier bis fünf Minuten"));
  // the assembled directive's study material is never touched: the rule only rewrites the listed sentences
  assertEquals(EM.istemUyumText("Er sprach drei bis vier Minuten über den Föhn.", REGELN_EDGE), "Er sprach drei bis vier Minuten über den Föhn.");
});

Deno.test("FA flag: on in REGELN_EDGE and K3B, absent in ALT / K2 / K3B_REIN", () => {
  assertEquals([REGELN_EDGE.formArtik, REGELN_EDGE_K3B.formArtik], [true, true]);
  assertEquals([!!REGELN_EDGE_ALT.formArtik, !!REGELN_EDGE_K2.formArtik, !!REGELN_EDGE_K3B_REIN.formArtik], [false, false, false]);
  assert(LA.FORM_ARTIK_QUELLEN.has("sbfi_aufgabe") && LA.FORM_ARTIK_QUELLEN.has("sbfi") && !LA.FORM_ARTIK_QUELLEN.has("eth_protocol"));
});

Deno.test("FA formArtikTemiz: the live block question (bio-mol-02, SBFI 2022 1.2) loses its form residue, the task stays", () => {
  const live = "1.2 Viele Enzyme sind substrat- und reaktionsspezifisch. Was bedeuten die beiden Ausdrücke? Kurzformulierungen substratspezifisch: reaktionsspezifisch: Eine enzymkatalysierte Reaktion: Skizzieren Sie die Kurve für die Reakti- onsgeschwindigkeit in Abhängigkeit von der Substrat-Konzentration. Darin sollen 3 Phasen deutlich unterscheidbar sein: a, b, c. Die Symbole s, Es und E un- terhalb des Achsensystems rechts können Ihnen eine Hilfe bei der Überlegung sein. 8 Begründen Sie den Kurvenverlauf in der Phase anhand von s, Es und E: a: b: c:";
  const t = LA.formArtikTemiz(live);
  assert(!/Kurzformulierungen|substratspezifisch:|\. 8 Begründen| a: b: c:$/.test(t), t);
  assert(t.startsWith("1.2 Viele Enzyme sind substrat- und reaktionsspezifisch. Was bedeuten die beiden Ausdrücke? Eine enzymkatalysierte Reaktion: Skizzieren Sie"));
  assert(t.includes("sein. Begründen Sie den Kurvenverlauf") && t.endsWith("anhand von s, Es und E:"));
  assert(t.includes("3 Phasen deutlich")); // a figure inside a sentence stays
  assertEquals(LA.formArtikTemiz("Verbessert die Situation, weil... missing value missing value missing value"), "Verbessert die Situation, weil...");
  assertEquals(LA.formArtikTemiz("Erklären Sie wie das vor sich geht. Kurzformulierungen 32.5 Punkte 11. Genetik"), "Erklären Sie wie das vor sich geht. Kurzformulierungen");
  const frei = "Erklären Sie den Unterschied zwischen kompetitiver und allosterischer Hemmung. Nennen Sie 2 Beispiele.";
  assertEquals(LA.formArtikTemiz(frei), frei);
  assertEquals(LA.formArtikTemiz("Gegeben: f(x) = 2x. Gesucht: die Nullstelle."), "Gegeben: f(x) = 2x. Gesucht: die Nullstelle."); // labels with content stay
});

Deno.test("LU flag + texts: one question per turn, no solution from MAX, «weiss nicht» inside an answer is not «nicht verstanden»", async () => {
  const EM = await import("../supabase/functions/_shared/exam-mode.ts");
  assertEquals([REGELN_EDGE.lernUyum, REGELN_EDGE_K3B.lernUyum, !!REGELN_EDGE_ALT.lernUyum, !!REGELN_EDGE_K2.lernUyum, !!REGELN_EDGE_K3B_REIN.lernUyum], [true, true, false, false, false]);
  const quellen = [EM.BLOCK_ABLAUF, EM.LANG_ABLAUF, EM.VERSTEH_REGEL];
  for (const [a] of EM.LERN_UYUM) assertEquals(quellen.filter((q) => q.includes(a)).length, 1, `source text drifted: ${a.slice(0, 60)}`);
  const b = EM.lernUyumText(EM.BLOCK_ABLAUF, REGELN_EDGE), l = EM.lernUyumText(EM.LANG_ABLAUF, REGELN_EDGE), v = EM.lernUyumText(EM.VERSTEH_REGEL, REGELN_EDGE);
  assert(b.includes("nie zwei Fragen in einem Zug") && b.indexOf("nie zwei Fragen") < b.indexOf("LANGANTWORT-FRAGE"));
  assert(b.includes("sagst du die Lösung NICHT selbst") && !b.includes("sag das Richtige in zwei, drei Sätzen"));
  assert(b.includes("vier bis fünf Minuten")); // the language block's «ein bis zwei Minuten» replace still finds its text
  assert(l.includes("EINE Frage pro Zug"));
  assert(v.includes("KURZ und FÜR SICH") && v.includes("keine neue Frage zu etwas anderem"));
  for (const q of quellen) { assertEquals(EM.lernUyumText(q, REGELN_EDGE_ALT), q); assertEquals(EM.lernUyumText(q), q); }
});
