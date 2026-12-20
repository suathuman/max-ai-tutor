// 2026-11-21 independent audit (DENETIM-BAGIMSIZ-2026-11-21 items 1, 3, 17): wide figure filter (BW), concept fit of real tasks from
// another subtopic (FK), honest labels for generated cards + no empty ECHTE PRÜFUNGSFRAGEN heading (KE). ALT stays byte-identical.
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  REGELN_EDGE, REGELN_EDGE_ALT, REGELN_EDGE_K3B, bildWeitTreffer, konzeptStaemme, muendlichListe, nichtMuendlich, passtKonzeptFremd,
  verweistAufAbbildungStreng, verweistAufAbbildungWeit, waehleBlockFrage,
} from "../supabase/functions/_shared/lern-auswahl.ts";
import { qLabels, renderRealQuestions } from "../supabase/functions/_shared/exam-mode.ts";

// live bio-phys-01 ETH protocol that became the binding PRÜFUNGSFRAGE of bio-mol-02 «Enzyme I» (shortened, wording kept)
const LUCHS = "Aufgabe 1. und 2. waren ca. 50/50 aufgeteilt Aufgabe 1. (Spezialgebiet: Ökologie) Unten stehenden Graphik wurde mir geben. (In der Originalen war nicht beschriftet was Schneehase und was Luchs ist) Was können sie sehen? Wie könnte der Anstieg um 1855 zustande gekommen sein? Aufgabe 1. (Spezialgebiet: Mensch) Zuerst wurde mir ein Wirbel aus einer Wirbelsäule gegeben und gefragt wie die einzelnen Teile heißen. Aufgabe 2. Folgen Bilder wurden mir geben. (Alle ohne Beschriftungen, aber sonst genau gleich) Bild 1. Was ist typisch für ein Pflanzend Zelle? Bild 2. Beschreiben sie was sie sehen. Schreiben sie die (chemische) Fotosynthese Reaktion auf. Bild 3. Was sehen die auf der Graphik?";

Deno.test("BW: the live Luchs/Wirbel protocol is not orally askable (MT missed it); flag off = MT as before", () => {
  assert(!verweistAufAbbildungStreng(LUCHS), "the strict filter missed it (audit: tsx → false)");
  assert(verweistAufAbbildungWeit(LUCHS));
  assertEquals(nichtMuendlich(LUCHS, REGELN_EDGE), true);
  assertEquals(nichtMuendlich(LUCHS, REGELN_EDGE_K3B), true);
  assertEquals(nichtMuendlich(LUCHS, { ...REGELN_EDGE, bildWeit: false }), false);
  assertEquals(nichtMuendlich(LUCHS, REGELN_EDGE_ALT), false);
});

Deno.test("BW: phrases from protocols and tasks (DE / EN / FR)", () => {
  for (const t of [
    "Danach wurde mir ein Bild eines Feldes gezeigt und ich musste bestimmen, wo wir uns befinden.",
    "Mir wurden drei Gesteine vorgelegt und ich sollte sie bestimmen.",
    "Ich bekam ein paar Bilder von Zellen und musste sie beschreiben.",
    "Untenstehende Abbildung zeigt die physiologisch relevante Form der Asparaginsäure.",
    "Betrachten Sie das obige Diagramm für eine chemische Reaktion mit und ohne Katalysator.",
    "Konsultieren Sie zur Lösung dieser Aufgabe das Diagramm 1.",
    "Erläutern Sie anhand der Karte (unten) die Mächtekonstellation in Europa nach 1815.",
    "11.2 Rechts im Bild sehen Sie die zwei Aminosäureketten von Insulin.",
    "Die Grafik zeigt den Zahlenwert des Ionenprodukts des Wassers in Abhängigkeit der Temperatur.",
    "Setzen Sie folgende Karikatur in den historischen Kontext.",
    "Using the graph below, describe the evolution of rural and urban populations.",
    "Note two ways in which this problem illustrated in the photographs could be solved.",
    "I was given a picture of a city and had to describe it.",
    "10. Décrivez l’image qui illustre le texte et donnez un titre.",
    "Observez le document 2 et répondez.",
    // after-run misses (independent check): fixed
    "Es sind drei Diagramme gegeben. Zwei zeigen die Entwicklung der Größe von Bakterienpopulationen.",
    "Erläutern Sie das Nervensystem beim Menschen. (gegeben: Modell einer Synapse)",
    "Studieren Sie zuerst sorgfältig die nachfolgende zeitgenössische Abbildung.",
    "A) Studieren Sie zuerst sorgfältig die Karte auf Seite 4.",
    "B) Beschreiben Sie mit Bezug auf die zeitgenössische Illustration die Lebensverhältnisse der Arbeiterschaft.",
  ]) assert(verweistAufAbbildungWeit(t), t);
});

Deno.test("BW: plain oral questions are NOT caught (false positives measured on the live pool)", () => {
  for (const t of [
    "Wie könnte man die Produktregel herleiten? (Eine Funktion wurde mir gegeben, die ich anhand der Kettenregel ableiten musste.)",
    "Ergänzen Sie die folgende Tabelle. Element Nukleonenzahl Anzahl Protonen Natrium 23 11",
    "Welches Bild der Frau zeichnet Fontane in Effi Briest?",
    "Beschreiben Sie das Weltbild der Aufklärung.",
    "Was sehen Sie als Hauptursache der Inflation?",
    "Erklären Sie die Fotosynthese und ihre Bedeutung für die Nahrungskette.",
    "Mir wurde die Frage gestellt, wie Enzyme die Aktivierungsenergie senken.",
    "Describe the main character and his development.",
    "Expliquez le rôle de la mémoire dans le roman.",
    "Was versteht man unter Osmose? Geben Sie ein Beispiel.",
    "Bestimmen Sie die Ableitung (gegeben: f(x) = x² · sin x).",
  ]) assert(!verweistAufAbbildungWeit(t), `${t} → «${bildWeitTreffer(t)}»`);
});

Deno.test("BW: selection and the instruction list drop the protocol; ALT keeps it", () => {
  const q = { id: "luchs", source: "eth_protocol", source_ref: "eth-a21-ben&noah.pdf", question_de: LUCHS, year: 2021, meta: {} };
  const g = { typen: new Set<string>(), refs: new Set<string>() };
  assertEquals(waehleBlockFrage([q], () => true, g, new Set(), REGELN_EDGE), null);
  assertEquals(muendlichListe([q], REGELN_EDGE).length, 0);
  assertEquals(muendlichListe([q], REGELN_EDGE_ALT).length, 1);
});

Deno.test("FK: a foreign real task fits a concept only through the concept's own stems + ≥2 non-generic keyword hits", () => {
  const cofaktor = konzeptStaemme(["der Cofaktor, das Coenzym und die prosthetische Gruppe", "das Coenzym", "die prosthetische Gruppe", "das NAD⁺", "die Katalase"]);
  assert(cofaktor.includes("coenzym") && cofaktor.includes("prosthe"));
  // live: passtEcht matched the Luchs protocol through «keine», «ohne», «reaktion»
  const kw = new Set(["keine", "ohne", "reaktion", "coenzym", "enzym", "gruppe", "katalase", "wasserstoffperoxid"]);
  assertEquals(passtKonzeptFremd(LUCHS, cofaktor, kw), false);
  assertEquals(passtKonzeptFremd("Das Coenzym NAD⁺ überträgt Wasserstoff. Welche Rolle spielt die prosthetische Gruppe der Katalase beim Abbau von Wasserstoffperoxid?", cofaktor, kw), true);
  // stem present but only generic hits → no fit
  assertEquals(passtKonzeptFremd("Ein Coenzym ohne Reaktion: keine Wirkung.", cofaktor, kw), false);
});

const ROW = (source: string, question_de: string) => ({ source, question_de, year: null, source_ref: null, expected_skeleton: [], common_error: null });

Deno.test("KE: oral_card labelled KI-generiert, «echte Prüfungsfrage» only for ETH/Matura; flag off byte-identical", () => {
  const qs = [ROW("oral_card", "Erklären Sie die Substratspezifität."), ROW("eth_protocol", "Was ist ein Enzym?")];
  const tone = [ROW("eth_subject", "Beschreiben Sie kurz um was es in 1984 geht.")];
  for (const lernen of [true, false]) {
    const alt = renderRealQuestions(qs, tone, lernen);
    assertEquals(renderRealQuestions(qs, tone, lernen, REGELN_EDGE_ALT), alt, "ALT = no regeln argument, byte for byte");
    assert(alt.includes("- [Prüfungskarte] Erklären") && alt.includes("Nur Fragen aus Protokoll, Prüfungskarte oder Matura"));
    const neu = renderRealQuestions(qs, tone, lernen, REGELN_EDGE);
    assert(neu.includes("- [Prüfungskarte (KI-generiert, keine Originalfrage)] Erklären"), neu);
    assert(neu.includes("- [ETH-Prüfungsprotokoll] Was ist ein Enzym?"));
    assert(!neu.includes("Prüfungskarte oder Matura") && !neu.includes("und Prüfungskarten"));
    // the heading keeps «ECHTE PRÜFUNGSFRAGEN ZU DIESEM THEMA» (uzh-prep tools/max-canli-denetim.js parses it) and says what else is in the list
    assert(neu.startsWith("## ECHTE PRÜFUNGSFRAGEN ZU DIESEM THEMA — dazu KI-generierte Übungsfragen (Herkunft in der Klammer)"));
    assert(neu.includes("Nur Fragen aus einem ETH-Prüfungsprotokoll, der Matura (SBFI) oder der ETH-Aufnahmeprüfung nennst du «echte Prüfungsfrage»"));
  }
  assertEquals(qLabels(REGELN_EDGE).oral_card, "Prüfungskarte (KI-generiert, keine Originalfrage)");
  assertEquals(qLabels(REGELN_EDGE).sidecar_jury, "Jury-Frage (KI-generiert, keine Originalfrage)");
  assertEquals(qLabels(REGELN_EDGE_ALT).oral_card, "Prüfungskarte");
  for (const s of ["eth_protocol", "sbfi", "sbfi_aufgabe", "eth_written", "generiert", "realitaetsnah"]) assertEquals(qLabels(REGELN_EDGE)[s], qLabels(REGELN_EDGE_ALT)[s]);
});

Deno.test("KE 17: no topic question (en-write-01 Prüfung: only tone rows) → no ECHTE PRÜFUNGSFRAGEN heading over an empty list", () => {
  const tone = [ROW("eth_subject", "Ich habe einen Textausschnitt aus The Great Gatsby bekommen.")];
  const alt = renderRealQuestions([], tone, false, REGELN_EDGE_ALT);
  assert(alt.startsWith("## ECHTE PRÜFUNGSFRAGEN ZU DIESEM THEMA") && alt.includes("Mindestens eine deiner Hauptfragen kommt aus dieser Liste"), "old (bug kept under ALT)");
  const neu = renderRealQuestions([], tone, false, REGELN_EDGE);
  assert(!neu.includes("ECHTE PRÜFUNGSFRAGEN") && !neu.includes("Mindestens eine deiner Hauptfragen"), neu);
  assert(neu.startsWith("## SO FRAGEN ECHTE PRÜFER IN DIESEM FACH") && neu.includes("Great Gatsby"));
  assertEquals(renderRealQuestions([], [], false, REGELN_EDGE), "");
});

Deno.test("FK 2026-11-22: a stem common in the subject pool does not make a foreign task fit", async () => {
  const { passtKonzeptFremd, konzeptStaemme } = await import("../supabase/functions/_shared/lern-auswahl.ts");
  const st = konzeptStaemme(["die Arbeitsteilung und die globale Entwicklung"]);
  const kw = new Set(["arbeitsteilung", "globale", "entwicklung", "spezialisierung", "börsengang"]);
  const text = "Beschreiben Sie die globale Entwicklung der Spezialisierung beim Börsengang eines Unternehmens.";
  const haeufig = (s: string) => (["globale", "entwick", "spezial"].includes(s) ? 0.2 : 0.01);
  if (!passtKonzeptFremd(text, st, kw)) throw new Error("without frequency the old behaviour (fit) must stay");
  if (passtKonzeptFremd(text, st, kw, haeufig)) throw new Error("common stems alone must not fit");
  if (!passtKonzeptFremd("Erklären Sie die Arbeitsteilung und Spezialisierung bei der globalen Entwicklung.", st, kw, haeufig)) throw new Error("rare own stem must still fit");
});

Deno.test("bildWeit 2026-11-22: drawing INTO a printed figure is not askable; drawing from scratch stays askable", () => {
  for (const t of [
    "8. Gegeben seien die Funktionen f(x) und g(x). Zeichnen Sie f(x) + g(x) und f(x)·g(x) an den entsprechenden Stellen unten ein.",
    "Tragen Sie die Punkte ins Koordinatensystem ein.",
    "Zeichnen Sie dieses Sechseck in die Figur oben ein und schattieren Sie es.",
    "Zeichnen Sie die Asymptote in die Abbildung ein.",
  ]) assert(verweistAufAbbildungWeit(t), t);
  for (const t of [
    "Zeichnen Sie ein Baumdiagramm und berechnen Sie P(A).",
    "Skizzieren Sie den Graphen von f und begründen Sie die Lage der Nullstellen.",
    "Zeichnen Sie eine Skizze und erklären Sie den Strahlensatz.",
  ]) assert(!verweistAufAbbildungWeit(t), t);
  // ALT stays byte-identical: the old (non-wide) predicate is untouched
  assert(!nichtMuendlich("Tragen Sie die Punkte ins Koordinatensystem ein.", REGELN_EDGE_ALT));
});
