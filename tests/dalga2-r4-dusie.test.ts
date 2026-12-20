// dalga2 round 4 (A2): Lernen du/Sie — rule 6 in POSITIVE phrasing only (r3's literal negative examples «nie ‹Das haben Sie …›» measured worse),
// and the EINSTIEG Kurzfragen («im Sie-Ton») now say that the feedback after them is du again (MAX-SIM: Wirtschaft Lernen sessions flipped to Sie
// from the first turn and stayed there — chain1 12/21 sessions; the EINSTIEG is the first thing MAX says).
import assert from "node:assert/strict";
import { LERNEN_FORM_DE, PRUEFUNG_FORM_DE } from "../supabase/functions/_shared/exam-mode.ts";
const src = Deno.readTextFileSync(new URL("../supabase/functions/_shared/exam-mode.ts", import.meta.url));
Deno.test("r4/A2: Lernen rule 6 — du is the default, Sie only for the wording of an exam question, positive examples only", () => {
  assert.match(LERNEN_FORM_DE, /6\. ANREDE: Ihr seid per du/);
  assert.match(LERNEN_FORM_DE, /Den Sie-Ton hat nur der Wortlaut einer Prüfungsfrage/);
  assert.match(LERNEN_FORM_DE, /«Das hast du richtig berechnet\.»/);
  // no literal Sie-feedback sentence anywhere in the form block (a negative example can prime the very form it forbids)
  assert.doesNotMatch(LERNEN_FORM_DE, /\b(haben|hatten) Sie\b|\bSie haben\b|\bnie «/);
  assert.doesNotMatch(PRUEFUNG_FORM_DE, /ANREDE: Ihr seid per du/);
});
Deno.test("r4/A2: the EINSTIEG Kurzfragen hand the session back to du", () => {
  assert.match(src, /im Sie-Ton, ohne Hilfe, aus dem, was schon sass[^\n]*Den Sie-Ton hat nur die Frage selbst; deine Rückmeldung zu seiner Antwort und alles danach sagst du wieder per du\./);
  assert.match(src, /nichts neu erklären, was schon sass\. Diesen Satz sagst du per du\./);
});
