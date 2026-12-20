// DALGA 7 — regression tests from session e014a94d (2026-12-15, chem-bond-01, 37.8 min). Every test names what went wrong there.
import assert from "node:assert/strict";
import { frageAmEnde, type LernPunkt, maxText, REGELN, REGELN_VOR_DALGA7 } from "../apps/web/lib/lern-ablauf.ts";
import { sitzung, SITZT } from "./lern-regeln.test.ts";
import { duForm, punktFragenDu } from "../apps/web/lib/du-form.ts";
import { befundMarke, befundNotiz, blockBesprechung, checkLohnt, checkPrompt, parseCheck } from "../apps/web/lib/antwort-check.ts";
import { nachholenFaellig } from "../apps/web/lib/voice/hold-karar.ts";
import { geschwisterVergleich, istAuftrag, ohneAbbruch, passtGeschwister } from "../supabase/functions/_shared/lern-auswahl.ts";
import { NV_STRIKT } from "../apps/web/lib/lern-ablauf.ts";

const MIN = 60_000;
const p = (nr: number, art: string, unitId: string, extra: Partial<LernPunkt> = {}): LernPunkt =>
  ({ nr, von: 5, unitId, art, titel: `${art} ${nr}`, text: `Text ${nr}`, visualId: null, visualTitel: null, rolle: "neu", ...extra } as LernPunkt);
const blk = (nr: number, id = "c:kern") => p(nr, "pruefungsblock", id, { langMin: 250, text: "PRÜFUNGSFRAGE (ETH): Vergleichen Sie Kochsalz und Zucker.\nLANGANTWORT-FRAGE: Erklären Sie die Stoffeigenschaften zusammenhängend.\nERWARTET (nur für dich): Gitter." });
const wort = (n: number) => Array.from({ length: n }, (_, i) => `Wort${i}`).join(" ");
type S = ReturnType<typeof sitzung>;
const vollerBlock = (s: S) => {
  s.runde("Kochsalz hat ein Gitter und Zucker besteht aus Molekülen.", "Vergleichen Sie Kochsalz und Zucker.");
  s.runde(wort(122), "Erklären Sie die Stoffeigenschaften zusammenhängend. Sie haben jetzt vier bis fünf Minuten.");
  s.runde("Weil die Kräfte zwischen den Ionen stark sind.", "Warum schmilzt Kochsalz erst bei achthundert Grad?");
  s.runde("Ich weiss nicht.", "Was folgt daraus für Magnesiumoxid als Gegenbeispiel?");
  maxText(s.L, "Danke. Dieser Prüfungsblock ist beendet."); // his answer is booked when MAX starts
};

Deno.test("block: full + «weiss nicht» closes on MAX's call (e014a94d 28.4 min: refused «nicht_verstanden», 9 more minutes)", async () => {
  const s = sitzung([blk(1), p(2, "begriff", "d:tanim")]);
  vollerBlock(s); assert.ok(s.L.block?.voll, JSON.stringify(s.L.block));
  const r = await s.abschliessen({ status: "unsicher" });
  assert.ok(!r.abgelehnt, JSON.stringify(r).slice(0, 300));
  assert.equal(s.L.plan[s.L.idx].unitId, "d:tanim");
  assert.equal(s.L.results.at(-1)!.status, "unsicher");
});
Deno.test("block: full and MAX goes on → the screen closes it; inside the block no order to re-teach", () => {
  const s = sitzung([blk(1), p(2, "begriff", "d:tanim")]);
  vollerBlock(s);
  assert.doesNotMatch(s.notes.join("\n"), /ZUERST denselben Inhalt neu erklären/);
  s.tick(); s.runde("Eis hat grosse Hohlräume.", "Und warum schwimmt Eis auf dem Wasser?"); s.zeit(MIN); s.tick();
  assert.match(s.tr, /Prüfungsblock vom Bildschirm beendet — vollständig/);
  assert.equal(s.L.plan[s.L.idx].unitId, "d:tanim");
  assert.match(s.notes.at(-1)!, /Text 2/);
});
Deno.test("block: hard cap 14 minutes even when it never gets full; never while he is speaking", () => {
  const s = sitzung([blk(1), p(2, "begriff", "d:tanim")]);
  s.runde("Kochsalz hat ein Gitter.", "Vergleichen Sie Kochsalz und Zucker."); s.zeit(12 * MIN); s.tick(); assert.equal(s.L.idx, 0);
  s.zeit(2 * MIN); s.runde(); s.L.letzteUserAt = s.deps().now() - 5_000; s.tick(); assert.equal(s.L.idx, 0, "he spoke 5 s ago");
  s.zeit(MIN); s.tick(); assert.equal(s.L.idx, 1); assert.match(s.tr, /beendet — 14 Minuten/);
});
Deno.test("order: one block → not before minute 20; what it skipped comes after it, new Punkte before «Nochmal»", async () => {
  const plan = () => [p(1, "begriff", "c:tanim"), p(2, "begriff", "c:schritt-1"), p(3, "vor", "c:vor", { titel: "Nochmal: Einstieg" }), p(4, "vertiefung", "c:tanim-vertiefung"), blk(5)];
  const lauf = async (regeln = REGELN) => { const s = sitzung(plan(), { regeln, verdicts: [] }); for (let i = 0; i < 4; i++) s.runde(); maxText(s.L, "Gut."); await s.abschliessen({ status: "unsicher" }); s.runde("Im Gitter sind die Ionen fest.", "Weiter."); maxText(s.L, "Gut."); return s; };
  const minute = (s: S, m: number) => { s.zeit(m * MIN - (s.deps().now() - s.deps().startedAt)); s.tick(); };
  const alt = await lauf(REGELN_VOR_DALGA7); minute(alt, 16); assert.equal(alt.L.plan[alt.L.idx].art, "pruefungsblock", "old: minute 15");
  const s = await lauf(); minute(s, 16); assert.notEqual(s.L.plan[s.L.idx].art, "pruefungsblock");
  minute(s, 20.5);
  assert.equal(s.L.plan[s.L.idx].art, "pruefungsblock");
  const rest = s.L.plan.slice(s.L.idx + 1).map((x) => x.unitId);
  assert.equal(rest[0], "c:tanim-vertiefung", JSON.stringify(rest)); assert.ok(rest.indexOf("c:vor") > 0);
  assert.ok(["c:tanim", "c:schritt-1", "c:vor", "c:tanim-vertiefung", "c:kern"].every((u) => s.L.plan.some((x) => x.unitId === u)), "nothing lost");
});
Deno.test("close: MAX's own question is open → put off once (e014a94d Punkt 2: Stufe III credited for an unanswered question)", async () => {
  const s = sitzung([p(1, "begriff", "c:tanim"), p(2, "begriff", "d:tanim")]);
  for (let i = 0; i < 3; i++) s.runde();
  maxText(s.L, "Gut. Beurteile die Aussage: Metalle leiten, weil sich die Atomrümpfe bewegen, was sagst du dazu?");
  const r = await s.abschliessen({ ...SITZT, stufe: "III" });
  assert.equal(r.abgelehnt, true); assert.match(String(r.hinweis), /noch nicht geantwortet/); assert.equal(s.L.gateAblehnung, 0); assert.equal(s.L.results.length, 0);
  s.runde("Das ist falsch, es sind die Elektronen.", "");
  const r2 = await s.abschliessen({ ...SITZT, stufe: "III" }); assert.doesNotMatch(String(r2.hinweis ?? ""), /noch nicht geantwortet/);
  assert.equal(frageAmEnde("Sehr gut erklärt. Alles klar?"), false);
});
Deno.test("Vertiefung closed by the screen: with help «offen», without help «sitzt» (e014a94d Punkt 3: «sitzt» after a correction)", () => {
  const lauf = (hilfe: boolean) => {
    const s = sitzung([p(1, "vertiefung", "c:tanim-vertiefung"), p(2, "begriff", "d:tanim")]);
    for (let i = 0; i < 5; i++) { s.runde("Die Ionen sind im Gitter fest.", "Sag es mir in deinen Worten."); }
    if (hilfe) s.L.mitHilfe = "hinweis";
    for (let i = 0; i < 12 && s.L.idx === 0; i++) { s.zeit(MIN); s.tick(); }
    return s.L.results.at(-1)?.status;
  };
  assert.equal(lauf(false), "sitzt"); assert.equal(lauf(true), "offen");
});
Deno.test("Einstieg of a concept whose block is done does not come back today (e014a94d 37.5 min: the copper story again)", async () => {
  const s = sitzung([blk(1), p(2, "vor", "c:vor", { titel: "Nochmal: Einstieg" }), p(3, "begriff", "d:tanim")]);
  s.L.nochmal.add("c:vor"); vollerBlock(s); await s.abschliessen({ status: "unsicher" });
  assert.equal(s.L.plan[s.L.idx].unitId, "d:tanim"); assert.match(s.tr, /Einstieg entfällt heute/);
});
Deno.test("du form: Lernen questions arrive per du; block, kern and half-convertible sentences stay", () => {
  assert.equal(duForm("Beurteilen Sie die Aussage: «Metalle leiten.»"), "Beurteile die Aussage: «Metalle leiten.»");
  assert.equal(duForm("Erklären Sie an einem EIGENEN Beispiel, wie es geht, und ziehen Sie daraus einen Schluss."), "Erklär an einem EIGENEN Beispiel, wie es geht, und zieh daraus einen Schluss.");
  assert.equal(duForm("Wie erklären Sie sich das?"), "Wie erklärst du dir das?");
  assert.equal(duForm("Warum nennen Sie dieses Beispiel?"), "Warum nennst du dieses Beispiel?"); assert.equal(duForm("Wie begründen Sie das?"), "Wie begründest du das?");
  assert.equal(duForm("Ihre Aufgabe: Berechnen Sie die Masse."), "Deine Aufgabe: Berechne die Masse."); assert.equal(duForm("Dabei verlieren Sie Elektronen."), "Dabei verlieren Sie Elektronen.");
  assert.equal(duForm("Wie würden Sie Ihre Antwort begründen?"), "Wie würdest du deine Antwort begründen?");
  assert.equal(duForm("Welche Ladung haben Ionen? Sie sind geladen."), "Welche Ladung haben Ionen? Sie sind geladen.");
  assert.equal(duForm("Die Ionen sind fest. Warum leiten sie nicht?"), "Die Ionen sind fest. Warum leiten sie nicht?");
  assert.equal(punktFragenDu("INHALT:\nNennen Sie\nPRÜFFRAGE (oder gleichwertige Variante): Nennen Sie zwei Salze."), "INHALT:\nNennen Sie\nPRÜFFRAGE (oder gleichwertige Variante): Nenn zwei Salze.");
  const s = sitzung([p(1, "begriff", "c:tanim", { text: "PRÜFFRAGE (oder gleichwertige Variante): Erklären Sie Gitter." }), blk(2)]);
  assert.match(s.L.plan[0].text, /: Erklär Gitter\./); assert.match(s.L.plan[1].text, /Vergleichen Sie/);
  assert.equal(REGELN.dalga7, true);
});
Deno.test("answer check: parser, card marker, note; in the block only a summary afterwards", () => {
  const b = parseCheck('```json\n{"urteil":"falsch","zitat":"dass die Dichte grösser ist","richtig":"Eis hat eine kleinere Dichte als Wasser.","deutschFalsch":"die Elektronen sind beweglich gehen","deutschBesser":"die Elektronen bewegen sich frei"}\n```', "Also, dass die Dichte größer ist. Und die Elektronen sind beweglich gehen.")!;
  assert.equal(b.urteil, "falsch"); assert.match(befundMarke(b), /Korrektur — falsch .*kleinere Dichte[\s\S]*Deutsch — «/);
  assert.match(befundNotiz(b, false)!, /Richtig ist: Eis hat eine kleinere Dichte/); assert.equal(befundNotiz(b, true), null);
  assert.equal(parseCheck("keine Ahnung", ""), null); assert.equal(parseCheck('{"urteil":"gut"}', ""), null);
  const u = parseCheck('{"urteil":"unverständlich","richtig":"x","deutschFalsch":"a","deutschBesser":"b"}', "a b")!; assert.equal(u.richtig + u.deutschBesser, "");
  const erfunden = parseCheck('{"urteil":"falsch","zitat":"Salz hat Moleküle","richtig":"x","deutschFalsch":"","deutschBesser":""}', "Salz hat Ionen.")!; assert.equal(erfunden.urteil, "lückenhaft"); assert.equal(erfunden.richtig, "", "a quote he did not say is no finding");
  assert.deepEqual(blockBesprechung([b, b]), { sache: ["Eis hat eine kleinere Dichte als Wasser."], deutsch: ["«die Elektronen sind beweglich gehen» → «die Elektronen bewegen sich frei»"] });
  assert.equal(checkLohnt("Ich weiss nicht genau, sorry.", NV_STRIKT), false); assert.equal(checkLohnt("Ja, genau.", NV_STRIKT), false); assert.equal(checkLohnt("Im Gitter sind die Ionen fest an ihrem Platz.", NV_STRIKT), true);
  assert.match(checkPrompt({ frage: "F", antwort: "A", titel: "T", stoff: "S" }).system, /HÖRFEHLER/);
});
Deno.test("a dropped MAX turn is made up for after 5 quiet seconds (e014a94d: 33 s and 32 s of dead air)", () => {
  const l = { verworfenAt: 1_000, now: 5_500, lastUserVoiceMs: 900, lastUserTxMs: 0, modelAktiv: false, micAktiv: false };
  assert.equal(nachholenFaellig(l), false); assert.equal(nachholenFaellig({ ...l, now: 6_100 }), true);
  assert.equal(nachholenFaellig({ ...l, now: 6_100, lastUserVoiceMs: 3_000 }), false); assert.equal(nachholenFaellig({ ...l, now: 9_000, lastUserTxMs: 2_000 }), false);
  assert.equal(nachholenFaellig({ ...l, now: 9_000, modelAktiv: true }), false); assert.equal(nachholenFaellig({ ...l, now: 9_000, verworfenAt: 0 }), false);
});
Deno.test("sibling fit: the electronegativity question does not open the block of «Stoffeigenschaften» (80c84427)", () => {
  const cs = [
    { id: "s", term_de: "die Stoffeigenschaften aus der Bindungsart deuten", glossary: [{ terim: "die Schmelztemperatur", de: "Temperatur, bei der ein Stoff schmilzt" }, { terim: "die elektrische Leitfähigkeit", de: "" }] },
    { id: "e", term_de: "Elektronegativität, polare Elektronenpaarbindung und Dipolmoleküle", glossary: [{ terim: "die Elektronegativität", de: "" }, { terim: "der Dipol", de: "" }] },
    { id: "i", term_de: "Ionen — Bildung, Radius und Formelschreibweise", glossary: [{ terim: "das Kation", de: "" }] }];
  const falsch = "Vergleichen Sie die Bindung im Natriumchlorid und im Chlorwasserstoff. Erklären Sie mit der Elektronegativität, wann eine polare Bindung und ein Dipol entsteht.";
  assert.equal(passtGeschwister(geschwisterVergleich(falsch, cs[0], cs)), false); assert.equal(passtGeschwister(geschwisterVergleich(falsch, cs[1], cs)), true);
  assert.equal(passtGeschwister(geschwisterVergleich("Vergleichen Sie Schmelztemperatur und Leitfähigkeit von Salz und Zucker.", cs[0], cs)), true);
  assert.equal(istAuftrag("Das Salz Kupfersulfat-Pentahydrat besitzt die Verhältnisformel CuSO4∙5 H2O"), false); assert.equal(istAuftrag("Erklären sie den Aufbau des Salzes."), true);
  assert.equal(istAuftrag("Die Wiederholeinheit löst sich in Wasser."), false); for (const t of ["Fassen Sie den Text zusammen.", "Gib die Formel an.", "Weisen Sie nach, dass x gilt.", "Schildern Sie den Ablauf."]) assert.equal(istAuftrag(t), true, t);
  assert.equal(ohneAbbruch("Was ist eine kovalente Bindung, warum entsteht diese…"), "Was ist eine kovalente Bindung, warum entsteht diese?");
});
