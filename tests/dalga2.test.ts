// DALGA 2 (2026-12-02) — MAX-SIM measured: the exam prompt lists curriculum words as «Nicht ansprechen» and the Prüfung state lived only in
// the prompt. Pure checks, no network, no model. Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { blockedOhneFachwort } from "../supabase/functions/_shared/prompts.ts";
import { neuerRegieState, pruefFragenAus, regieFrageBewertet, regieMaxTurn, uhrNotiz, UHR_MELDUNGEN, ENDE_GESAGT, REGIE_VOLL } from "../apps/web/lib/pruef-regie.ts";

Deno.test("blocklist: a blocked word that is this session's subject matter is not listed; private topics stay", () => {
  const directive = "### Punkt 1/6 — begriff: Reinstoff, Gemisch und Phase\nINHALT: Ein Gemisch besteht aus mehreren Reinstoffen; jede Phase …";
  assert.deepEqual(blockedOhneFachwort(["Rana", "Ex-Freundin", "Reinstoff", "Gemisch", "Phase"], directive), ["Rana", "Ex-Freundin"]);
  // another subject: nothing of the directive matches → unchanged (noise stays, nothing is lost)
  assert.deepEqual(blockedOhneFachwort(["Rana", "Phase"], "### Punkt 1/2 — Klimazonen der Erde"), ["Rana", "Phase"]);
  // whole word only: «Grana» does not make «Rana» subject matter
  assert.deepEqual(blockedOhneFachwort(["Rana"], "Die Grana im Chloroplasten"), ["Rana"]);
});

const PROMPT = `## PRÜFUNGSFRAGEN HEUTE
### Punkt 1/3 — Prüfungsfrage: Woraus besteht ein Nukleotid?
PRÜFFRAGE (oder eine gleichwertige Variante): Woraus besteht ein Nukleotid?
### Punkt 2/3 — Prüfungsfrage: Warum paart Adenin nicht mit Cytosin?
### Punkt 3/3 — Prüfungsantwort: Prüfungsantwort am Stück (4–5 Minuten)
- [Matura-Aufgabe (SBFI-Archiv) 2020] 11.2 Wir betrachten die Replikation eines kurzen Ausschnitts. Erklären Sie, warum die Replikation semikonservativ heisst. (3 P)
- [ETH-Prüfungsprotokoll 2022] Was kannst du mir über den Begriff ER sagen? Da haben wir viel geredet
- [Übungsfrage, KI-generiert] Was ist eine Base im Nukleotid, wenn man es genau nimmt?`;

Deno.test("pruefFragenAus: numbered questions are mandatory, real SBFI/ETH items are flagged real, generated ones are skipped", () => {
  const f = pruefFragenAus(PROMPT);
  assert.equal(f.filter((x) => x.mandatory).length, 2);
  assert.deepEqual(f.filter((x) => x.real).map((x) => x.frage.slice(0, 12)), ["11.2 Wir bet", "Was kannst d"]);
});

Deno.test("Regie: depth counts Nachfragen of one Hauptfrage, a follow-up sharing words is NOT a new Hauptfrage, ladder escalates, then next Hauptfrage (real oral question first)", () => {
  const S = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, fragen: true, realQuota: 0 });
  const n0 = regieMaxTurn(S, "Guten Tag. Woraus besteht ein Nukleotid?", 0)!;
  assert.equal(S.aktuell, 0); assert.equal(S.tiefe, 0); assert.match(n0.text, /Nachfrage 1/);
  const n1 = regieMaxTurn(S, "Mhm. Warum ist das Phosphat für das Nukleotid wichtig?", 1)!;
  assert.equal(S.tiefe, 1); assert.match(n1.text, /Nachfrage 2.*ANWENDEN/s);
  regieMaxTurn(S, "Beurteilen Sie: Ein Nukleotid ist nur die Base.", 2);
  const n3 = regieMaxTurn(S, "Was folgt daraus für die Länge des Strangs?", 3)!;
  assert.equal(S.tiefe, 3); assert.match(n3.text, /Nachfrage 4/);
  const n4 = regieMaxTurn(S, "Und was würde passieren, wenn das Phosphat fehlt?", 4)!;
  assert.equal(S.tiefe, 4); assert.match(n4.text, /ausgeschöpft/); assert.match(n4.text, /Was kannst du mir über den Begriff ER sagen\?/);
  assert.equal(regieMaxTurn(S, "Danke.", 5), null); // no question → no note
});

Deno.test("Regie: «Danke, das war's» before the clock ran out → gate note with respond; at/after the end it stays silent", () => {
  assert.ok(ENDE_GESAGT.test("Mhm. Danke, das war's von unserer Seite."));
  const S = neuerRegieState(PROMPT, 20, REGIE_VOLL);
  const g = regieMaxTurn(S, "Danke, das war's von unserer Seite.", 7.4)!;
  assert.equal(g.respond, true); assert.match(g.text, /erst 7 von 20 Minuten/); assert.equal(S.fruehEnde, 1);
  assert.equal(regieMaxTurn(neuerRegieState(PROMPT, 20, REGIE_VOLL), "Danke, das war's von unserer Seite.", 19.5), null);
});

Deno.test("clock notes: the strings of the page (moved to the shared module) incl. the end note", () => {
  assert.deepEqual(UHR_MELDUNGEN, [5, 10, 15, 18, 20]);
  assert.match(uhrNotiz(10, 20).text, /Halbzeit/); assert.match(uhrNotiz(18, 20).text, /beenden darfst du die Prüfung erst, wenn die Uhr die 20 meldet/);
  // r6: the minute-18 note is not a sentence MAX can say to him as-is (r5: spoken once): it talks ABOUT him and says not to announce it
  assert.match(uhrNotiz(18, 20).text, /^\(Regie-Notiz, nicht vorlesen: Prüfungszeit: 18 von 20 Minuten — noch 2\. Für dich als Prüfer .*höchstens noch eine Hauptfrage oder deine letzte Nachfrage.*Kündige ihm davon nichts an\. Nicht unterbrechen, wenn er gerade spricht\.\)$/s);
  assert.doesNotMatch(uhrNotiz(18, 20).text, /Noch EINE Hauptfrage|nichts Neues mehr anfangen/);
  const e = uhrNotiz(20, 20); assert.equal(e.ende, true); assert.match(e.marker, /Prüfungszeit um/); assert.match(e.text, /sitzung_abschliessen/);
});

Deno.test("Regie: frage_bewerten before four Nachfragen is held once (verdict kept), after four it is accepted and carries the next Hauptfrage; late in the exam never held", () => {
  const S = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, fragen: true, realQuota: 0 });
  regieMaxTurn(S, "Guten Tag. Woraus besteht ein Nukleotid?", 0);
  regieMaxTurn(S, "Mhm. Warum ist das Phosphat wichtig?", 1);
  const h = regieFrageBewertet(S, 3)!;
  assert.equal(h.angenommen, false); assert.match(h.hinweis, /erst 1 von 4 Nachfragen/); assert.match(h.hinweis, /Nachfrage 2/);
  assert.equal(regieFrageBewertet(S, 3.5)!.angenommen, true, "held only once per Hauptfrage");
  assert.equal(S.neu, true);
  // new Hauptfrage after the accepted verdict: depth restarts even though the question shares words
  regieMaxTurn(S, "Mhm. Kommen wir zur Replikation. Was bedeutet semikonservativ?", 4);
  assert.equal(S.tiefe, 0); assert.equal(S.neu, false);
  for (let i = 0; i < 4; i++) regieMaxTurn(S, `Und warum gilt das, Frage ${i}?`, 5 + i);
  const a = regieFrageBewertet(S, 9)!; assert.equal(a.angenommen, true); assert.match(a.hinweis, /wörtlich/);
  const S2 = neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, fragen: true, realQuota: 0 }); regieMaxTurn(S2, "Woraus besteht ein Nukleotid?", 0);
  assert.equal(regieFrageBewertet(S2, 18.5)!.angenommen, true);
  assert.equal(regieFrageBewertet(neuerRegieState(PROMPT, 20, { ...REGIE_VOLL, tiefe: false }), 1), null);
});
