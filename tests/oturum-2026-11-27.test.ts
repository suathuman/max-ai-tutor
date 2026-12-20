// 2026-11-27 session audit fixes (Suat: «bikaç max oturumu yaptım … eksikler yanlışlıklar var»). Run: deno test -A --no-check tests/
// Data: tests/fixtures/oturum-2026-11-27.json — real transcripts of df4b66ea (geo), 91c82897 (chem), 24fd9c8c (gesch).
import assert from "node:assert/strict";
import { suatWillBeenden } from "../apps/web/lib/abschluss.ts";
import { beantworteteFragenSeitPunkt } from "../apps/web/lib/voice/relay-devir.ts";

const FIX = JSON.parse(await Deno.readTextFile(new URL("./fixtures/oturum-2026-11-27.json", import.meta.url)));

Deno.test("end wish: his real «let's stop» sentences close the session (91c82897 was refused and got a drawing task)", () => {
  assert.ok(FIX.suat_91c82897.some((z: string) => /Wir können abschließen/.test(z) && suatWillBeenden(z)), "«Wir können abschließen.»");
  assert.ok(FIX.suat_df4b66ea.some((z: string) => /wir sind fertig/i.test(z) && suatWillBeenden(z)), "«Max, wir sind fertig.»");
  for (const z of ["Ich möchte jetzt aufhören.", "Lass uns für heute Schluss machen.", "bugünlük bitirelim", "Schluss für heute."]) assert.ok(suatWillBeenden(z), z);
});

Deno.test("end wish: content sentences about finishing are NOT a wish to stop (no false close in the three real sessions)", () => {
  for (const z of ["Die Reaktion ist abgeschlossen.", "Der Kolonialkrieg war 1763 beendet.", "Am Ende ist die Schale fertig besetzt.", "Die Revolution wurde abgeschlossen, als …"]) assert.equal(suatWillBeenden(z), false, z);
  // every real Suat line of the three sessions except the actual end wishes
  const alle = [...FIX.suat_df4b66ea, ...FIX.suat_91c82897, ...FIX.suat_24fd9c8c];
  const treffer = alle.filter((z: string) => suatWillBeenden(z));
  for (const z of treffer) assert.match(z, /abschließen|fertig|schließen/i, `unexpected end wish: ${z}`);
  assert.ok(treffer.length <= 3, `end wishes found: ${treffer.length}`);
});

Deno.test("relay note: the London question answered before the 8,23-min relay is listed as already answered (24fd9c8c)", () => {
  const b = beantworteteFragenSeitPunkt(FIX.gesch_bisRelay);
  assert.ok(b.some((f) => /Zölle auf Tee belassen/.test(f)), `listed: ${b.join(" | ")}`);
  assert.ok(b.length <= 8);
});

Deno.test("relay note: answered questions across Punkt borders are listed, the still-open last question is not", () => {
  const t = "Max: Was ist das alte Thema hier eigentlich?\nSuat: das ist eine alte Antwort hier\n[Bildschirm: Punkt 2 von 5 — X]\nMax: Wie funktioniert das genau im Detail?\nSuat: so funktioniert es im Detail ja\nMax: Und warum ist das so wichtig für uns?";
  assert.deepEqual(beantworteteFragenSeitPunkt(t), ["Was ist das alte Thema hier eigentlich?", "Wie funktioniert das genau im Detail?"]);
});

/* ---------- Stufe-III-Pflicht (REGELN.iiiPflicht) ---------- */
import { anTranskript, lernplanSetzen, maxText, neuerLernState, punktAbschliessen, punktZeigen, REGELN, REGELN_ALT, type LernPunkt, type Regeln, userText, userTurnEnde } from "../apps/web/lib/lern-ablauf.ts";
const LEITER = "FRAGENLEITER (von unten nach oben):\n- [q1] AFB I · Was ist ein Enzym?\n- [q2] AFB II · Erklären Sie die Aktivierungsenergie.\n- [q3] AFB III · Beurteilen Sie: «Ein Enzym macht eine Reaktion erst möglich.»";
function sitzung3(regeln: Regeln = REGELN) {
  const L = neuerLernState(regeln); let now = 1_800_000_000_000; let tr = "";
  const plan: LernPunkt[] = [1, 2].map((nr) => ({ nr, von: 2, unitId: `u${nr}:tanim`, art: "tanim", titel: `t${nr}`, text: `INHALT:\nText\n${LEITER}\nERWARTET (nur für dich): Kern.`, visualId: null, rolle: "neu" } as LernPunkt));
  const zeige = (p?: LernPunkt) => { if (p) tr += punktZeigen(L, p, now); };
  zeige(lernplanSetzen(L, plan, "", now));
  const d = () => ({ now: () => now, startedAt: 1_800_000_000_000, fach: "biologie", transcript: () => tr, mark: (x: string) => { tr += x; }, pruefer: () => Promise.resolve({ urteil: "teilweise", grund: "" }), zeigePunkt: zeige, ladeFortschritt: () => {}, kompakt: (x: string) => x, karte: () => {} });
  return { L, runde(m = "Erklären Sie die Aktivierungsenergie genauer.", s = "Die Aktivierungsenergie ist die Energie, die man braucht, damit die Reaktion startet, zum Beispiel beim Zucker.") { tr = anTranskript(tr, "Max", m); maxText(L, m); now += 15_000; tr = anTranskript(tr, "Suat", s); userText(L, s, now); userTurnEnde(L); now += 15_000; }, zu(a: Record<string, unknown>) { return punktAbschliessen(L, a, d()); } };
}

Deno.test("III-Pflicht: «unsicher» without a III rung is refused once with the instruction to ask a III question; the second close passes", async () => {
  const s = sitzung3();
  for (let i = 0; i < 4; i++) s.runde();
  const r1 = await s.zu({ status: "unsicher", frage_id: ["q1", "q2"] });
  assert.equal(r1.abgelehnt, true);
  assert.match(String(r1.grund), /KEINE Stufe-III-Frage/);
  assert.equal(s.L.results.at(-1)!.grund, "stufe_iii_fehlt");
  s.runde("Beurteilen Sie: «Ein Enzym macht eine Reaktion erst möglich.»", "Das stimmt nicht, das Enzym beschleunigt nur, die Reaktion wäre auch ohne möglich, aber sehr langsam.");
  const r2 = await s.zu({ status: "unsicher", frage_id: ["q1", "q2"] });
  assert.ok(!r2.abgelehnt, "refused only once per Punkt");
});

Deno.test("III-Pflicht: a close after a III rung passes at once; REGELN_ALT keeps the old behaviour", async () => {
  const s = sitzung3();
  for (let i = 0; i < 4; i++) s.runde();
  const r = await s.zu({ status: "unsicher", frage_id: ["q3"] });
  assert.ok(!r.abgelehnt || !/Stufe-III/.test(String(r.grund)));
  const alt = sitzung3(REGELN_ALT);
  for (let i = 0; i < 4; i++) alt.runde();
  const ra = await alt.zu({ status: "unsicher", frage_id: ["q1"] });
  assert.ok(!ra.abgelehnt || !/Stufe-III/.test(String(ra.grund)));
});

Deno.test("III-Pflicht: MAX's own claim «stufe: III» without a III ladder id does not count", async () => {
  const s = sitzung3();
  for (let i = 0; i < 4; i++) s.runde();
  const r = await s.zu({ status: "unsicher", stufe: "III" });
  assert.equal(r.abgelehnt, true);
  assert.match(String(r.grund), /KEINE Stufe-III-Frage/);
});

Deno.test("fallback rungs (jq:) satisfy the III-Pflicht but do not grant «sitzt»", async () => {
  const L3 = "FRAGENLEITER:\n- [jq:c1:0] AFB II · Anwendung: Erklären Sie das genauer.\n- [jq:c1:trap] AFB III · Prüfung: Beurteilen Sie die Aussage: «X ist immer Y.»";
  const s = sitzung3();
  s.L.plan.forEach((p) => { p.text = `INHALT:\nText\n${L3}\nERWARTET (nur für dich): Kern.`; });
  for (let i = 0; i < 4; i++) s.runde();
  const u = await s.zu({ status: "unsicher", frage_id: ["jq:c1:trap"] });
  assert.ok(!u.abgelehnt || !/Stufe-III/.test(String(u.grund)), "III-Pflicht satisfied by the jq III rung");
  const t = sitzung3();
  t.L.plan.forEach((p) => { p.text = `INHALT:\nText\n${L3}\nERWARTET (nur für dich): Kern.`; });
  for (let i = 0; i < 4; i++) t.runde();
  const r = await t.zu({ status: "sitzt", frage_id: ["jq:c1:trap"], eigenes_beispiel: true, letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false });
  assert.equal(r.abgelehnt, true);
  assert.match(String(r.grund), /Stufe III/);
});
