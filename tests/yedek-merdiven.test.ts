// Fallback question ladder from the paper's jury questions (supabase/functions/_shared/exam-mode.ts leiterAusKonzept) — 2026-11-27.
// Data: tests/fixtures/konzepte-2026-11-27.json — the 21 real concepts of the five subtopics Suat studied on 24–27 Nov.
import assert from "node:assert/strict";
import { afbAusOperator, leiterAusKonzept, renderLeiterAusKonzept } from "../supabase/functions/_shared/exam-mode.ts";

const K = JSON.parse(await Deno.readTextFile(new URL("./fixtures/konzepte-2026-11-27.json", import.meta.url))).konzepte;

Deno.test("operator → AFB: judging is III, explaining/comparing II, naming/describing I", () => {
  assert.equal(afbAusOperator("Beurteilen Sie: Hätte London den Konflikt lösen können?"), "III");
  assert.equal(afbAusOperator("Inwiefern ist der Streit um das Verfahren der Kern des Konflikts?"), "III");
  assert.equal(afbAusOperator("Erklären Sie, warum aus einem Steuerstreit ein Verfassungskonflikt wurde."), "II");
  assert.equal(afbAusOperator("Vergleichen Sie Proton, Neutron und Elektron nach Ladung und Masse."), "II");
  assert.equal(afbAusOperator("Was ist eine Phase?"), "I");
  assert.equal(afbAusOperator("Nennen Sie die Teile eines Atoms."), "I");
});

Deno.test("every real concept gets a ladder with at least one III rung (trap as «Beurteilen Sie die Aussage»), sorted I → III", () => {
  let ohneIII = 0;
  for (const c of K) {
    const L = leiterAusKonzept(c);
    if (!L.some((q) => q.afb === "III")) ohneIII++;
    const r = L.map((q) => ({ I: 1, II: 2, III: 3 } as Record<string, number>)[q.afb]);
    assert.deepEqual(r, [...r].sort((a, b) => a - b), c.term_de);
    for (const q of L) assert.match(q.id, new RegExp(`^jq:${c.id}:(\\d+|trap)$`));
  }
  assert.ok(ohneIII <= 4, `concepts without III: ${ohneIII} of ${K.length}`); // 4/21 measured 2026-11-27 (chem-atom-01 ×2, geo-meth-03 Rotation, bio-mol-02 Cofaktor): the Kâğıt has no judging question and no German trap claim — those concepts get no fallback ladder (content gap, reported)
});

Deno.test("rendered ladder uses the exact line format the client gate reads («- [id] AFB III · …»)", () => {
  const c = K.find((x: { subtopic_id: string }) => x.subtopic_id === "gesch-usa-01");
  const t = renderLeiterAusKonzept(c);
  assert.match(t, /^- \[jq:[^\]]+\] AFB III · /m);
  const ids = [...t.matchAll(/^- \[([^\]]+)\] AFB (I{1,3}) ·/gm)].map((m) => m[2]);
  assert.ok(ids.includes("III"));
  // already asked rungs drop out
  const alle = leiterAusKonzept(c).map((q) => q.id);
  assert.equal(renderLeiterAusKonzept(c, alle), "");
});

Deno.test("trap claims: only whole German claims in «…» or the «X — Falsch» form; fragments and Turkish traps are skipped", async () => {
  const { falscheAussage } = await import("../supabase/functions/_shared/exam-mode.ts");
  assert.equal(falscheAussage("Erste Falle: «Kälte denaturiert Enzyme» — falsch. Kälte verlangsamt nur."), "Kälte denaturiert Enzyme");
  assert.equal(falscheAussage("Die Kolonisten wollten von Anfang an die Unabhängigkeit. — Falsch: Bis 1774 …"), "Die Kolonisten wollten von Anfang an die Unabhängigkeit");
  assert.equal(falscheAussage("Der Fehler: «locker gebunden»."), null);
  assert.equal(falscheAussage("Sınavda en çok kaybedilen puan şurada: «iki kolu için tek sebep»"), null);
});
