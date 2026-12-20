// FK2 (2026-11-22): weighted concept fit of a real task from another subtopic (term + Begriffe + kernaussagen, rare stems weigh
// most, stems in ≥ FK2_HAEUFIG_MAX of the subject pool 0). Measured on 33 hand-labelled foreign block questions
// (scripts/pruef-liste-olcum/fk2-score.ts). ALT stays without the flag.
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  FK2_HAEUFIG_MAX, FK2_SCHWELLE, FK2_TERM_FAKTOR, REGELN_EDGE, REGELN_EDGE_ALT, REGELN_EDGE_K2, REGELN_EDGE_K3B, REGELN_EDGE_K3B_REIN,
  fremdKonzeptScore, konzeptLexikon, passtKonzeptFremd2,
} from "../supabase/functions/_shared/lern-auswahl.ts";

/** pool of n tasks; each [stem-bearing word, share] appears in round(share·n) of them */
function pool(n: number, woerter: [string, number][]): string[] {
  const p = Array.from({ length: n }, (_, i) => `aufgabe nummer ${i}`);
  for (const [w, share] of woerter) for (let i = 0; i < Math.round(share * n); i++) p[i] += ` ${w}`;
  return p;
}
const haeufigVon = (p: string[]) => (st: string) => (p.length < 50 ? 0 : p.filter((t) => t.includes(st)).length / p.length);

const ARBEITSTEILUNG = {
  term_de: "Die Entwicklung der Arbeitsteilung — von der Handwerksarbeit zur globalen Wertschoepfungskette",
  glossary: [{ terim: "die Arbeitsteilung", de: "Aufteilung einer Aufgabe auf mehrere Träger." }, { terim: "die Spezialisierung", de: "Beschränkung auf wenige Tätigkeiten." }],
  formula: "Arbeitsteilung → Spezialisierung → höhere Produktivität → Tauschzwang",
  oral_sentences: [{ de: "Adam Smith zeigte das an der Stecknadelfabrik." }],
};

Deno.test("FK2 flag: on in REGELN_EDGE and the 3c rollback value K3B, absent in ALT / K2 / K3B_REIN", () => {
  assertEquals([REGELN_EDGE.fremdKonzept2, REGELN_EDGE_K3B.fremdKonzept2], [true, true]);
  assertEquals([!!REGELN_EDGE_ALT.fremdKonzept2, !!REGELN_EDGE_K2.fremdKonzept2, !!REGELN_EDGE_K3B_REIN.fremdKonzept2], [false, false, false]);
  assert(!("fremdKonzept2" in REGELN_EDGE_ALT), "ALT object unchanged (byte-identical directives)");
});

Deno.test("FK2 lexicon: term + glossary terms ×2, prose (definitions, formula, oral sentences) nouns only ×1", () => {
  const lex = konzeptLexikon(ARBEITSTEILUNG);
  assertEquals(lex.get("arbeits"), FK2_TERM_FAKTOR);
  assertEquals(lex.get("spezial"), FK2_TERM_FAKTOR);
  assertEquals(lex.get("stecknad"), undefined, "stems are cut at 7 letters");
  assertEquals(lex.get("steckna"), 1);
  assertEquals(lex.get("produkt"), 1);
  assertEquals(lex.get("zeigte"), undefined, "a prose verb is not in the lexicon");
  assertEquals(lex.get("höhere"), undefined, "a prose adjective is not in the lexicon");
  // a Tagespaket's kernaussagen replace formula + oral sentences
  const mitKern = konzeptLexikon(ARBEITSTEILUNG, ["Die Ausdehnung des Marktes begrenzt die Arbeitsteilung."]);
  assertEquals([mitKern.get("ausdehn"), mitKern.get("marktes"), mitKern.get("steckna")], [1, 1, undefined]);
});

Deno.test("FK2: Börsengang task (live vert-ar-03) does not fit Arbeitsteilung; an Arbeitsteilung task does", () => {
  const p = pool(75, [["global", 0.3], ["entwicklung", 0.4], ["spezialisiert", 0.06], ["arbeitsteilung", 0.03], ["börsengang", 0.03], ["produktivität", 0.04]]);
  const lex = konzeptLexikon(ARBEITSTEILUNG), h = haeufigVon(p);
  const boerse = "2) Börsengang 15 Minuten. Galderma ist ein auf Dermatologie spezialisiertes Unternehmen mit globaler Entwicklung.";
  const passt = "Erklären Sie die Arbeitsteilung: Wie führt die Spezialisierung zu höherer Produktivität? Nennen Sie Adams Smiths Stecknadelfabrik.";
  assert(fremdKonzeptScore(boerse, lex, h, p.length) < FK2_SCHWELLE, String(fremdKonzeptScore(boerse, lex, h, p.length)));
  assertEquals(passtKonzeptFremd2(boerse, lex, h, p.length), false);
  assertEquals(passtKonzeptFremd2(passt, lex, h, p.length), true);
});

Deno.test("FK2 cap: a head word in 10 % of a small pool still counts (FK's 5 % cut zeroed «Kaufvertrag»); ≥ cap counts 0", () => {
  const OR = { term_de: "Das Obligationenrecht — Vertrag, Kaufvertrag und Mietvertrag", glossary: [{ terim: "der Kaufvertrag" }, { terim: "die Gewährleistung" }] };
  const lex = konzeptLexikon(OR);
  const text = "6) Kaufvertrag. Auszug aus BGE: der Käufer verlangt Gewährleistung für den gelieferten Hubstapler.";
  const p10 = pool(75, [["kaufvertrag", 0.1], ["gewährleistung", 0.1]]);
  assert(fremdKonzeptScore(text, lex, haeufigVon(p10), 75) > 0);
  const p25 = pool(75, [["kaufvertrag", FK2_HAEUFIG_MAX + 0.05], ["gewährleistung", FK2_HAEUFIG_MAX + 0.05]]);
  assertEquals(fremdKonzeptScore(text, lex, haeufigVon(p25), 75), 0);
});

Deno.test("FK2 weights are normalised to (0, factor]: pools of 100 and 400 stay on one scale, a single-task stem weighs the factor", () => {
  const lex = konzeptLexikon(ARBEITSTEILUNG);
  const text = "Arbeitsteilung und Spezialisierung";
  const a = pool(100, [["arbeitsteilung", 0.02], ["spezialisierung", 0.05]]), b = pool(400, [["arbeitsteilung", 0.02], ["spezialisierung", 0.05]]);
  const sa = fremdKonzeptScore(text, lex, haeufigVon(a), 100), sb = fremdKonzeptScore(text, lex, haeufigVon(b), 400);
  assert(sa > 0 && sb > 0);
  // ln(cap/share)/ln(cap·n) differs only through the floor and the denominator; same order of magnitude, both below 2 × 2
  assert(sa <= 2 * FK2_TERM_FAKTOR && sb <= 2 * FK2_TERM_FAKTOR, `${sa} ${sb}`);
  // a stem found in a single task weighs exactly the term factor
  const c = pool(100, [["arbeitsteilung", 0.01]]);
  assertEquals(Math.round(fremdKonzeptScore("arbeitsteilung", lex, haeufigVon(c), 100) * 1000) / 1000, FK2_TERM_FAKTOR);
});

Deno.test("FK2: a pool under 50 tasks (Deutsch, 42) is not weighted → FK alone decides", () => {
  const lex = konzeptLexikon({ term_de: "Erörterung und Essay — die zwei Grundformen" });
  assertEquals(passtKonzeptFremd2("3. Das Bürgerjahr. Was halten Sie von dieser Idee?", lex, () => 0, 42), true);
});
