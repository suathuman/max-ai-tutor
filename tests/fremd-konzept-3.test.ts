// FK3 (2026-11-22): comparative concept fit of a real task from another subtopic — this concept vs the concepts of the task's
// source subtopic (no subtopic / concept-less subtopic: the whole subject), stored lexicons on both sides, stem weights from the
// share of the subject's SUBTOPICS holding the stem. Veto / rescue around FK2's verdict. Measured on the 33 FK2-labelled foreign
// rows (scripts/pruef-liste-olcum/fk3-*). ALT stays without the flag.
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  FK2_TERM_FAKTOR, FK3_BODEN, FK3_RETTUNG, FK3_VETO, REGELN_EDGE, REGELN_EDGE_ALT, REGELN_EDGE_K2, REGELN_EDGE_K3B, REGELN_EDGE_K3B_REIN,
  fachLexikon, fk3Score, fk3Vergleich, passtKonzeptFremd3,
} from "../supabase/functions/_shared/lern-auswahl.ts";

const K = (id: string, subtopic_id: string, term_de: string, terme: string[] = []) => ({ id, subtopic_id, term_de, glossary: terme.map((t) => ({ terim: t })) });
// a small wirtschaft_recht-like subject: Preisbildung (vert-ma-14), Strafrecht (vert-ar-16), Kaufvertrag (wirt-law-02) + fillers
const PREIS = K("preis", "vert-ma-14", "Staatliche Eingriffe in die Preisbildung — Höchstpreis und Mindestpreis", ["der Höchstpreis", "der Mindestpreis"]);
const STRAF = K("straf", "vert-ar-16", "Das Strafgesetzbuch — Legalitätsprinzip, Vorsatz und Fahrlässigkeit", ["das Legalitätsprinzip", "der Vorsatz", "die Fahrlässigkeit", "die Schuldfähigkeit", "der Versuch"]);
const KAUF = K("kauf", "wirt-law-02", "Der Kaufvertrag — Gewährleistung und Verzug", ["die Gewährleistung", "der Verzug"]);
const FUELL = ["Bilanz", "Marketing", "Konjunktur", "Steuern", "Aktien"].map((w, i) => K(`f${i}`, `wirt-x-0${i}`, `${w}lehre — Grundlagen der ${w}politik`));
const FL = fachLexikon([PREIS, STRAF, KAUF, ...FUELL]);
const STRAFRECHT_AUFGABE = "5) Strafrecht (Strafgesetzbuch) 15 Minuten. Erläutern Sie Legalitätsprinzip, Vorsatz, Fahrlässigkeit, Schuldfähigkeit und Versuch. Wann sind staatliche Eingriffe in die Freiheit erlaubt?";

Deno.test("FK3 flag: on in REGELN_EDGE and the 3c rollback value K3B, absent in ALT / K2 / K3B_REIN", () => {
  assertEquals([REGELN_EDGE.fremdKonzept3, REGELN_EDGE_K3B.fremdKonzept3], [true, true]);
  assertEquals([!!REGELN_EDGE_ALT.fremdKonzept3, !!REGELN_EDGE_K2.fremdKonzept3, !!REGELN_EDGE_K3B_REIN.fremdKonzept3], [false, false, false]);
  assert(!("fremdKonzept3" in REGELN_EDGE_ALT), "ALT object unchanged (byte-identical directives)");
  assert(REGELN_EDGE.fremdKonzept && REGELN_EDGE.fremdKonzept2, "FK3 needs FK + FK2 in front");
});

Deno.test("FK3 df counts SUBTOPICS, not concepts or tasks: two concepts of one subtopic count once", () => {
  const fl = fachLexikon([K("a", "s1", "Die Arbeitsteilung"), K("b", "s1", "Arbeitsteilung und Spezialisierung"), K("c", "s2", "Der Börsengang")]);
  assertEquals(fl.n, 2);
  assertEquals(fl.df.get("arbeits"), 1);
});

Deno.test("FK3 weights: a stem in every subtopic weighs 0, one in a single subtopic the full factor", () => {
  const fl = fachLexikon([K("a", "s1", "Wirtschaft Arbeitsteilung"), K("b", "s2", "Wirtschaft Börsengang"), K("c", "s3", "Wirtschaft Kartell")]);
  const lex = fl.konzepte[0].lex;
  assertEquals(fk3Score("wirtschaft", lex, fl), 0);
  assertEquals(Math.round(fk3Score("arbeitsteilung", lex, fl) * 1000) / 1000, FK2_TERM_FAKTOR);
  assertEquals(fk3Score("arbeitsteilung", lex, fachLexikon([K("a", "s1", "Arbeitsteilung")])), 0, "one subtopic: no information");
});

Deno.test("FK3 veto (live vert-ma-14): a Strafrecht task passes FK2 for «Staatliche Eingriffe» but fits the subject's Strafgesetzbuch concept far better", () => {
  // the source subtopic wirt-recht-04 has no concepts → compared subject-wide
  const v = fk3Vergleich(STRAFRECHT_AUFGABE, PREIS, "wirt-recht-04", FL);
  assertEquals(v.basis, "fach");
  assert(v.own > 0 && v.own < FK3_VETO * v.ref, JSON.stringify(v));
  assertEquals(passtKonzeptFremd3(true, v), false);
  // …and for the Strafgesetzbuch concept itself the same task is kept
  assertEquals(passtKonzeptFremd3(true, fk3Vergleich(STRAFRECHT_AUFGABE, STRAF, "wirt-recht-04", FL)), true);
});

Deno.test("FK3 source subtopic with concepts: only that subtopic's concepts are compared", () => {
  const v = fk3Vergleich(STRAFRECHT_AUFGABE, PREIS, "wirt-law-02", FL);
  assertEquals(v.basis, "sub");
  assertEquals(v.ref, fk3Score(STRAFRECHT_AUFGABE, FL.konzepte.find((k) => k.id === "kauf")!.lex, FL));
});

Deno.test("FK3: the concept itself and its twins (same term_de, another paper) are never comparators", () => {
  const zwilling = { ...STRAF, id: "straf-2", subtopic_id: "vert-ar-17" };
  const fl = fachLexikon([PREIS, STRAF, zwilling, KAUF, ...FUELL]);
  const v = fk3Vergleich(STRAFRECHT_AUFGABE, STRAF, null, fl);
  assert(v.ref < v.own, JSON.stringify(v));
  assertEquals(passtKonzeptFremd3(false, v), v.own >= FK3_BODEN && v.own >= FK3_RETTUNG * v.ref);
});

Deno.test("FK3 rescue: a short ETH protocol FK2 rejected comes back only when it fits this concept clearly better and reaches the floor", () => {
  const kurz = "Prüfer: Was ist Vorsatz, was Fahrlässigkeit?";
  const v = fk3Vergleich(kurz, STRAF, null, FL);
  assert(v.own >= FK3_BODEN && v.own >= FK3_RETTUNG * v.ref, JSON.stringify(v));
  assertEquals(passtKonzeptFremd3(false, v), true);
  assertEquals(passtKonzeptFremd3(false, { own: FK3_BODEN - 0.01, ref: 0 }), false, "under the floor");
  assertEquals(passtKonzeptFremd3(false, { own: 5, ref: 5 / FK3_RETTUNG + 0.01 }), false, "not clearly better");
});

Deno.test("FK3 boundaries: FK2 pass kept at exactly FK3_VETO × ref and with no comparator score; FK2 reject stays without evidence", () => {
  assertEquals(passtKonzeptFremd3(true, { own: 4, ref: 10 }), true);
  assertEquals(passtKonzeptFremd3(true, { own: 3.99, ref: 10 }), false);
  assertEquals(passtKonzeptFremd3(true, { own: 0, ref: 0 }), true);
  assertEquals(passtKonzeptFremd3(false, { own: 0, ref: 0 }), false);
});
