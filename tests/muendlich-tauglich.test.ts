// MT (2026-11-21): oral askability filter for real written tasks — figure references the first filter missed, tick-box formats.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { ankreuzFormat, verweistAufAbbildung, verweistAufAbbildungStreng, waehleBlockFrage, REGELN_EDGE, REGELN_EDGE_ALT } from "../supabase/functions/_shared/lern-auswahl.ts";

Deno.test("MT: strict figure filter catches the live misses, keeps plain questions", () => {
  for (const t of ["Aufgabe A.3 – Grundlagenwissen (2 Punkte). Betrachten Sie Abbildung 2 und beantworten Sie folgende Fragen.",
    "Betrachten Sie die Abbildung 2. Abb. 2: Schalenbau der Erde", "Hierfür bekam ich eine Abbildung zwei Alterspyramiden (1950 und 2019).",
    "Frage: Eine Graphik mit einer Geburtenrate: Musste erklären warum", "Task A.2 – Look at Figure 1. Fig. 1: Schematic representation"]) {
    assert(verweistAufAbbildungStreng(t), t);
  }
  for (const t of ["Erklären Sie den Unterschied zwischen Klima und Wetter.", "Definieren Sie: a) Erdbeben b) Epizentrum.", "Beschreiben Sie die Plattentektonik."]) {
    assert(!verweistAufAbbildungStreng(t), t);
  }
  assert(!verweistAufAbbildung("Betrachten Sie Abbildung 2 und beantworten Sie folgende Fragen."), "old filter unchanged (it missed this)");
});

Deno.test("MT: tick-box / single-choice formats", () => {
  assert(ankreuzFormat("Zu jedem der fünf Aufgabenthemen sind vier Aussagen aufgeführt. Davon ist jeweils nur eine einzige Aussage richtig."));
  assert(ankreuzFormat("Beurteilen Sie mit «richtig» oder «falsch», indem Sie die betreffenden Kästchen unmissverständlich ankreuzen."));
  assert(!ankreuzFormat("Beurteilen Sie diese Aussage und begründen Sie Ihr Urteil."));
});

Deno.test("MT: selection honours the flag; ALT unchanged", () => {
  const q = { id: "x", source: "sbfi_aufgabe", source_ref: "r1", question_de: "Aufgabe A.3 (4 Punkte). Betrachten Sie Abbildung 2. Erklären Sie die Entstehung des Föhns.", year: 2024, meta: {} };
  const g = { typen: new Set<string>(), refs: new Set<string>() };
  assertEquals(waehleBlockFrage([q], () => true, g, new Set(), REGELN_EDGE), null);
  const ohne = waehleBlockFrage([q], () => true, g, new Set(), { ...REGELN_EDGE, muendlichTauglich: false });
  assertEquals(ohne?.q.id, "x");
  assertEquals(waehleBlockFrage([q], () => true, g, new Set(), REGELN_EDGE_ALT), null);
});

Deno.test("MT 5b: instruction-level lists (ECHTE PRÜFUNGSFRAGEN, simulation) drop figure / tick-box tasks; ALT keeps them", async () => {
  const { muendlichListe } = await import("../supabase/functions/_shared/lern-auswahl.ts");
  const qs = [
    { question_de: "Aufgabe A.3 – Grundlagenwissen (2 Punkte). Betrachten Sie Abbildung 2 und beantworten Sie folgende Fragen." },
    { question_de: "Beurteilen Sie folgende Aussagen mit „richtig“ oder mit „falsch“, indem Sie die betreffenden Kästchen unmissverständlich ankreuzen." },
    { question_de: "Erklären Sie den natürlichen Treibhauseffekt und begründen Sie, warum er lebenswichtig ist." },
  ];
  assertEquals(muendlichListe(qs, REGELN_EDGE).map((q) => q.question_de), [qs[2].question_de]);
  assertEquals(muendlichListe(qs, REGELN_EDGE_ALT), qs);
});
