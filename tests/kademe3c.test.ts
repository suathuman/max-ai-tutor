// KADEME 3c — rule version 2 (lern-auswahl frageTyp(q, 2)), text-bound guard, concept assignment v2 (kademe3-lib).
// Rule 1 must stay the Kademe 2 table: every v1 expectation of tests/lern-auswahl.test.ts still runs unchanged.
import assert from "node:assert/strict";
const eq = (a: unknown, b: unknown) => assert.deepEqual(a, b);
import {
  frageTyp, frageTypen, REGELN_EDGE, REGELN_EDGE_K2, REGELN_EDGE_K3B, typRegelVon, verweistAufText, waehleBlockFrage, waehleNachHedef, gefragtAus, paketTyp, typVon,
} from "../supabase/functions/_shared/lern-auswahl.ts";
import { konzeptGruppenV2, ordneZuV2, programmTypenV2, etikett } from "../scripts/kademe3-lib.ts";

const T2 = (t: string) => frageTyp({ question_de: t }, 2);
const T1 = (t: string) => frageTyp({ question_de: t }, 1);

Deno.test("rule switch: REGELN_EDGE = rule 2; K2 and K3B keep rule 1 (rollback value)", () => {
  eq(typRegelVon(REGELN_EDGE), 2);
  eq(typRegelVon(REGELN_EDGE_K3B), 1);
  eq(typRegelVon(REGELN_EDGE_K2), 1);
  eq({ ...REGELN_EDGE, typRegel: undefined }, { ...REGELN_EDGE_K3B, typRegel: undefined });
  // default argument = rule 1
  eq(frageTyp({ question_de: "Beurteilen Sie diese Behauptung." }), "degerlendirme-gorus");
});

Deno.test("rule 2: a claim to judge is richtig/falsch + Begründung (K3b arbitration 6/40)", () => {
  for (const t of [
    "Ein Schüler behauptet: «Wenn ein Atom ein Neutron mehr hat, wird es zu einem anderen Element.» Beurteilen Sie diese Behauptung und begründen Sie, warum.",
    "Es wird behauptet: «Das Stück ist zeitlos.» Prüfen und beurteilen Sie diese Behauptung begründet am Text.",
    "Beurteilen Sie folgende These: «Die Boston Tea Party war ein reiner Schmuggleraufstand.» Treffen Sie ein klares Urteil.",
    "Ein Kollege deutet beides als zwei Tälchen. Beurteilen Sie diese Deutung: Wie unterscheiden Sie Tal und Grat?",
    "Beurteilen Sie folgende Aussagen mit „richtig“ oder mit „falsch“.",
  ]) { eq(T2(t), "dogru-yanlis-gerekce"); }
  eq(T1("Beurteilen Sie folgende These: «Die Boston Tea Party war ein reiner Schmuggleraufstand.»"), "degerlendirme-gorus");
  // an opinion task without a claim stays an opinion
  eq(T2("Beurteilen Sie die Wirksamkeit der Massnahme."), "degerlendirme-gorus");
});

Deno.test("rule 2: A-or-B judgements are Zuordnung; «noch ein Y?» without alternative is richtig/falsch", () => {
  eq(T2("Ein Stück Gusseisen wird durchgesägt. Beurteilen Sie, ob ein Reinstoff oder Gemisch vorliegt, und begründen Sie über die Phasen."), "siniflandirma-atama");
  eq(T2("Beurteilen Sie anhand zweier Fälle, ob jeweils Nachfrage im ökonomischen Sinn vorliegt."), "siniflandirma-atama");
  eq(T2("Ist eine Pilzzelle mit Zellwand noch eine Tierzelle, eine Pflanzenzelle oder keines von beiden? Begründen Sie."), "siniflandirma-atama");
  eq(T2("Ist eine geschlossene Höhenlinie ohne Höhenzahl noch eine eindeutige Information? Begründen Sie."), "dogru-yanlis-gerekce");
  eq(T2("Cette information sur ses intentions est-elle explicite ou implicite ? Justifiez votre classement."), "siniflandirma-atama");
  // richtig oder falsch is never a Zuordnung
  eq(T2("Ist die Aussage richtig oder falsch? Begründen Sie."), "dogru-yanlis-gerekce");
});

Deno.test("rule 2: beurteilen warum → Begründung; beurteilen wie … erklärt → Erklärung; mechanism object → mekanizma", () => {
  eq(T2("Beurteilen Sie, weshalb diese Enzyme nicht frei im Cytoplasma wirken dürfen."), "neden-sonuc");
  eq(T2("Beurteilen Sie, wie sich dieser Unterschied aus dem Zellaufbau erklärt."), "aciklama");
  eq(T2("Analysieren Sie den Transmissionsmechanismus, über den die Kapitalintensivierung wirkt."), "mekanizma-nasil");
  eq(T1("Analysieren Sie den Transmissionsmechanismus, über den die Kapitalintensivierung wirkt."), "aciklama");
});

Deno.test("rule 2: operator gaps closed", () => {
  eq(T2("Leiten Sie die Bedingung an den reellen Parameter c her, für die die Gleichung genau eine Lösung hat."), "hesap-turetme");
  eq(T1("Leiten Sie die Bedingung an den reellen Parameter c her, für die die Gleichung genau eine Lösung hat."), null);
  eq(T2("Leiten Sie diese Funktion ab: ln((x+1)/x)"), "hesap-turetme");
  eq(T2("Führen Sie den theoretischen Beweis, dass die Reallohnsteigerung in eine Stagflation münden muss."), "kanit-gosterme");
  eq(T2("Wie gelangt ein Verdauungsenzym aus der Zelle nach aussen?"), "mekanizma-nasil");
  eq(T2("In einem Experiment wird Thioharnstoff zugesetzt. Was geschieht mit der Abbaurate von Harnstoff?"), "vakaya-uygulama");
  // the adverb «begründet» is not an operator
  eq(T2("Wählen Sie begründet die Bindungstypen aus und erklären Sie den Konformationsverlust."), "aciklama");
  eq(T2("Choisissez une scène de consultation et défendez l'une de ces lectures contre l'autre."), "degerlendirme-gorus");
});

Deno.test("rule 2: language operators and the three language types", () => {
  eq(T2("III.2 Fill in the correct forms of the verbs. There is an example at the beginning (0). (6 points)"), "tamamlama-donusturme");
  eq(T2("3. Récrivez les parties soulignées à la forme active. (2 points/phrase)"), "tamamlama-donusturme");
  eq(T2("1. Certains rituels sont liés à la fête d'anniversaire. ( ) (2 points) (Justification) ........"), "dogru-yanlis-gerekce");
  eq(T2("4. In what sense was Gow a pioneer for heliskiing? (6 points)"), "metin-anlama");
  eq(T2("3. What does the author say about the Royal Family? (6 points)"), "metin-anlama");
  eq(T2("3. Sports is a way of putting your life in controlled danger. Comment on the statement by giving examples."), "yazili-metin-uretimi");
  eq(T2("1. “He who believes is strong; he who doubts is weak.” – Louisa May Alcott. Comment."), "yazili-metin-uretimi");
  eq(T2("Place Alice's Adventures in Wonderland in its literary period. What are the typical features?"), "eser-baglam");
  eq(T2("I.1 Explain (in English) or give a synonym of the words as they appear in the text."), "tanim-cagirma");
  eq(T2("Tell me about a decision you made in the last few years that changed your life."), "betimleme");
  eq(T2("Should Switzerland make civic service compulsory? Argue it orally as you would build it in an essay."), "degerlendirme-gorus");
  // the wider instruction filter never loses a type the whole text has
  eq(T2("III.1 Complete the second sentence so that it has a similar meaning to the first one, using the word given. Use three to seven words."), "tamamlama-donusturme");
  eq(T2("Trouvez le substantif pour : trier, résister. Pour chacun, dites pourquoi il est masculin ou féminin."), "neden-sonuc");
});

Deno.test("rule 2: German context sentences are not instructions (no FR -er false positive)", () => {
  eq(T2("Der Lehrer zeigt eine Grafik. Erklären Sie den Verlauf."), T1("Der Lehrer zeigt eine Grafik. Erklären Sie den Verlauf."));
  eq(frageTypen("Erklären Sie die Wirkungsweise eines Enzyms.", 1), ["aciklama"]);
});

Deno.test("text-bound guard: line refs, cloze gaps, V/F justification, «in the text»", () => {
  for (const t of ["2. Le cas … a été critiqué. (l. 31-33) Mettez cette phrase à la forme active.", "What does the text say? (6 points) Answer in the text …", "Until moving out, Sheila only (0. eat) ate processed foods. She (1. not think) ……… too much.",
    "5. Les sans-abri préfèrent les institutions. ( ) Justification (lignes : ……)", "1. From what you have read in the article, explain what goblin mode entails."]) eq(verweistAufText(t), true);
  for (const t of ["Erklären Sie die Wirkungsweise eines Enzyms.", "Tell me about a decision you made.", "Beurteilen Sie diese Behauptung."]) eq(verweistAufText(t), false);
});

const Q = (id: string, source: string, question_de: string, extra: Record<string, unknown> = {}) => ({ id, source, source_ref: id, question_de, year: 2024, ...extra });
Deno.test("selection: rule 2 skips a real task that needs its text; rule 1 keeps Kademe 2 behaviour", () => {
  const textGebunden = Q("t1", "sbfi_aufgabe", "1. From what you have read in the article, explain what goblin mode entails. (6 points)");
  const frei = Q("t2", "sbfi_aufgabe", "Explain why people today speak of goblin mode in social media debates.");
  const leer = gefragtAus([]);
  eq(waehleBlockFrage([textGebunden], () => true, leer, new Set(), REGELN_EDGE_K3B)?.q.id, "t1");
  eq(waehleBlockFrage([textGebunden], () => true, leer, new Set(), REGELN_EDGE), null);
  eq(waehleBlockFrage([textGebunden, frei], () => true, leer, new Set(), REGELN_EDGE)?.q.id, "t2");
  // the K3 type rotation uses the same rule version
  const claim = Q("c1", "sbfi_aufgabe", "Ein Schüler behauptet: «Enzyme verschieben das Gleichgewicht.» Beurteilen Sie diese Behauptung.");
  eq(waehleNachHedef(["dogru-yanlis-gerekce"], [claim], () => true, [], () => true, [], leer, new Set(), new Set(), REGELN_EDGE)?.frageTyp, "dogru-yanlis-gerekce");
  eq(waehleNachHedef(["dogru-yanlis-gerekce"], [claim], () => true, [], () => true, [], leer, new Set(), new Set(), REGELN_EDGE_K3B), null);
  // a carried label (meta.frage_typ) still wins over the rule; paket: rule first, generator label only when the rule has none
  eq(typVon({ question_de: "Beurteilen Sie diese Behauptung.", meta: { frage_typ: "aciklama" } }, 2), "aciklama");
  eq(paketTyp({ id: "p", frage: "Beurteilen Sie diese Behauptung.", typ: "aciklama" }, 2), "dogru-yanlis-gerekce");
  eq(paketTyp({ id: "p", frage: "Quelle est la promesse ?", typ: "metin-anlama" }, 1), null);
});

Deno.test("concept assignment v2: glossary terms, secondary stems ≥ 2, non-distinctive tie = mehrdeutig", () => {
  const K = [
    { id: "a", subtopic_id: "x-01", term_de: "Das ökonomische Prinzip — Minimum und Maximum", glossary: [{ terim: "Optimumprinzip" }], oral_sentences: [{ de: "Haushalte vergleichen Preise beim Einkaufen." }], jury_questions: [] },
    { id: "b", subtopic_id: "x-01", term_de: "Das ökonomische Prinzip — anwenden und hinterfragen", glossary: [], oral_sentences: [{ de: "Unternehmen senken Kosten durch Automatisierung." }], jury_questions: [] },
  ];
  const G = konzeptGruppenV2(K, []).get("x-01")!;
  // glossary term is a primary stem
  eq(ordneZuV2("Erklären Sie das Optimumprinzip.", G).length, 1);
  // only the shared stems «ökonom…/prinzip» → both groups (mehrdeutig), not none
  eq(ordneZuV2("Erläutern Sie das ökonomische Prinzip an einem Beispiel.", G).length, 2);
  // two secondary stems of one group
  eq(ordneZuV2("Wie senken Unternehmen ihre Kosten?", G).length, 1);
  // one secondary stem alone is not enough
  eq(ordneZuV2("Was tun Unternehmen?", G), []);
});

Deno.test("programme item relating a work to author and time is eser-baglam (UZH en-pr-4 / fr-pr-4 / de-mue-2)", () => {
  assert.ok(programmTypenV2("Fähigkeit, Beziehungen zum Autor / zur Autorin und seiner / ihrer Zeit herzustellen").includes("eser-baglam"));
  assert.ok(programmTypenV2("diese Werke nach Gehalt und Form zu würdigen und sie in das Werk des Autors sowie in das Geistesleben der Zeit einzuordnen").includes("eser-baglam"));
  eq(etikett("generiert", "Beurteilen Sie diese Behauptung.", "bio-mol-02", {}, 2).frageTyp, "dogru-yanlis-gerekce");
  eq(etikett("generiert", "Beurteilen Sie diese Behauptung.", "bio-mol-02").frageTyp, "degerlendirme-gorus");
});
