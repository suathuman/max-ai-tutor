// DALGA 1b (2026-12-02) — prompt alignment with the graduated Langantwort, D4 (rule examples, rules once), D5 (repetition stopper,
// relay «schon gestellt»). Pure text functions; no network, no model.
import assert from "node:assert/strict";
import {
  BLOCK_ABLAUF, d4Text, EXAM_LERNEN_DE, LANG_ABLAUF, langStufenText, langStufePunkt, LERN_ABLAUF, LOB_REGEL, lernplanFuerClient, REGEL_VERWEIS, VERSTEH_REGEL,
} from "../supabase/functions/_shared/exam-mode.ts";
import { assessPrompt, langZielSatz } from "../supabase/functions/_shared/exam-assess.ts";
import { REGELN_EDGE, REGELN_EDGE_VOR_DALGA1 } from "../supabase/functions/_shared/lern-auswahl.ts";
import { letzteMaxFragen, nachRelayNotiz, wiederholungNotiz, wiederholungStufe } from "../apps/web/lib/voice/relay-devir.ts";

const ERW = "ERWARTET (nur für dich): 4–5 Minuten zusammenhängend (≈ 550+ Wörter am Stück, ohne Unterbrechung), gegliedert. Inhaltlich: Kern.";
const kernText = `PUNKT 5 VON 6 — Prüfungsantwort: Prüfungsantwort am Stück (4–5 Minuten)\n${LANG_ABLAUF}\nINHALT:\nX\n${ERW}\n`;

Deno.test("1b Langantwort text: a 250 Punkt names today's target; «vier bis fünf Minuten» / «≈ 550+» only as the exam goal", () => {
  const t = langStufePunkt(kernText, 250);
  assert.match(t, /HEUTE-ZIEL LANGANTWORT: ≈ 250\+ Wörter am Stück \(≈ 2 Minuten\)/);
  assert.match(t, /nenne sie NICHT «zu kurz»/);
  assert.match(t, /«Sie haben jetzt etwa 2 Minuten\.»/);
  assert.ok(!t.includes("«Sie haben jetzt vier bis fünf Minuten.»"));
  assert.ok(!t.includes("«das waren etwa zwei Minuten — in der Prüfung zu kurz»"), "the example that calls 2 minutes «zu kurz» is gone");
  assert.ok(!/≈ 550\+ Wörter am Stück\)/.test(t));
  assert.match(t, /ERWARTET \(nur für dich\): heute ≈ 250\+ Wörter zusammenhängend .*Ziel im Examen ≈550 Wörter \/ 4–5 Min\./);
  assert.ok(t.indexOf("HEUTE-ZIEL") < t.indexOf("\nINHALT:\n"), "before the content");
  assert.match(langStufePunkt(kernText, 400), /≈ 400\+ Wörter am Stück \(≈ 3 Minuten\)/);
  assert.equal(langStufePunkt(kernText, 550), kernText, "stage 3 = the old text");
  const block = langStufePunkt(`PUNKT 0 VON 0 — Prüfungsblock: X\n${BLOCK_ABLAUF}\nLANGANTWORT-FRAGE: …\nREDEPLAN / ERWARTET (nur für dich): x`, 250);
  assert.ok(!block.includes("«Sie haben jetzt vier bis fünf Minuten.»") && block.includes("HEUTE-ZIEL"));
});

Deno.test("1b session text: «unter ~550 Wörtern … zu kurz» becomes the Punkt's HEUTE-ZIEL; 550 / 4–5 min stays the exam goal; off = byte-identical", () => {
  const neu = langStufenText(EXAM_LERNEN_DE, REGELN_EDGE);
  assert.ok(!neu.includes("unter ~550 Wörtern"));
  assert.match(neu, /unter dem HEUTE-ZIEL des Punkts/);
  assert.match(neu, /Ziel im Examen \(≈550 Wörter \/ 4–5 Minuten\)/);
  assert.ok(!neu.includes("er spricht **4–5 Minuten am Stück**"));
  assert.equal(langStufenText(EXAM_LERNEN_DE, REGELN_EDGE_VOR_DALGA1), EXAM_LERNEN_DE);
});

Deno.test("1b grader: Prüfungsantwort Punkte carry today's target; the status rule says the day's target counts, the grade keeps the exam scale", () => {
  const p = assessPrompt({ subjectName: "Chemie", examLanguage: "de", kind: "lernen", learnerName: "Suat", nativeNameDe: "Türkisch", targetGrade: 6, concepts: [],
    officialItems: [], transcript: "", units: [{ id: "k:kern", titel: "Prüfungsantwort am Stück (4–5 Minuten)", art: "kern", nrs: [5], langZiel: 250 }] });
  assert.match(p, /- Punkt 5: \[kern\] .* — LANGANTWORT-ZIEL HEUTE ≈ 250 Wörter am Stück/);
  assert.match(p, /nicht «unsicher» nur, weil es unter 550 Wörtern blieb/);
  assert.equal(langZielSatz([{}, { langZiel: 550 }]), "");
});

Deno.test("D4: no Brot / Ei / «Küche, Brot» example left in the Lernen texts; off = byte-identical", () => {
  for (const t of [LERN_ABLAUF, EXAM_LERNEN_DE]) {
    const neu = d4Text(t, REGELN_EDGE);
    assert.ok(!/Brot|Kauen|Ei gekocht|kochendes Wasser/.test(neu), neu.slice(0, 80));
    assert.equal(d4Text(t, REGELN_EDGE_VOR_DALGA1), t);
  }
  assert.ok(/Brot/.test(LERN_ABLAUF) && /Brot/.test(EXAM_LERNEN_DE), "the old texts had them (the measured leak)");
});

Deno.test("D4: Punkt texts carry a one-line rule reference instead of LOB + VERSTEH + ABLAUF (measured size drop)", () => {
  const u = (id: string, art: string) => ({ id, concept_id: "k", idx: 0, art, phase: "lernen", titel: art, inhalt: "Inhalt des Punkts.", pruef_frage: null, erwartet: "Kern.", operator: null, visual_id: null });
  const ep = { plan: [u("k:vor", "vor"), u("k:tanim", "begriff"), u("k:schritt-1", "schritt"), u("k:bsp", "beispiel"), u("k:kern", "kern")].map((x) => ({ u: x, rolle: "neu" as const })) } as never;
  const alt = lernplanFuerClient(ep, new Map(), [], {}, false, REGELN_EDGE_VOR_DALGA1);
  const neu = lernplanFuerClient(ep, new Map(), [], {}, false, REGELN_EDGE);
  for (const p of neu) { assert.ok(!p.text.includes(LOB_REGEL) && !p.text.includes(VERSTEH_REGEL.slice(0, 60)), p.art); assert.ok(!/Brot|Ei gekocht/.test(p.text)); }
  for (const p of neu.filter((x) => x.art !== "kern")) assert.ok(p.text.includes(REGEL_VERWEIS));
  assert.ok(neu.find((x) => x.art === "kern")!.text.includes("PRÜFUNGSANTWORT AM STÜCK"), "the kern Punkt keeps its own ABLAUF");
  const n = (l: { text: string }[]) => l.reduce((s, p) => s + p.text.length, 0);
  const drop = 1 - n(neu) / n(alt);
  console.log(`D4 Punkt text: ${n(alt)} → ${n(neu)} characters (−${Math.round(drop * 100)} %) for 5 Punkte`);
  assert.ok(drop > 0.5, String(drop));
});

Deno.test("D5: the repetition stopper acts at the FIRST repeat (note at 2, STOPP at 3); before: note at 3, STOPP at 4", () => {
  assert.deepEqual([1, 2, 3, 4].map((n) => wiederholungStufe(n, true)), ["keine", "notiz", "stopp", "stopp"]);
  assert.deepEqual([1, 2, 3, 4].map((n) => wiederholungStufe(n, false)), ["keine", "keine", "notiz", "stopp"]);
});

Deno.test("D5: the relay note names MAX's last 3 questions as «schon gestellt»; without them the old note", () => {
  const tr = ["Max: Was ist ein Isotop genau?", "Suat: Ein Atom mit anderer Neutronenzahl.", "Max: Gut. Warum hat Chlor die Atommasse 35,45?",
    "Suat: Wegen der Mischung.", "Max: Und wie unterscheiden sich Cu-63 und Cu-65 im Kern?", "Max: Ist 14C ein Ion oder ein Isotop?"].join("\n");
  const f = letzteMaxFragen(tr, 3);
  assert.deepEqual(f, ["Gut. Warum hat Chlor die Atommasse 35,45?".replace("Gut. ", ""), "Und wie unterscheiden sich Cu-63 und Cu-65 im Kern?", "Ist 14C ein Ion oder ein Isotop?"]);
  const n = nachRelayNotiz({ offeneFrage: true, antwortOffen: false, letzteFragen: f });
  assert.match(n, /SCHON GESTELLT .*«Ist 14C ein Ion oder ein Isotop\?»/);
  assert.ok(!nachRelayNotiz({ offeneFrage: true, antwortOffen: false }).includes("SCHON GESTELLT"));
});

Deno.test("D5 texts: the FIRST repeat says «neue Stufe oder nächster Punkt — nicht die Antwort verraten»; only the STOPP lets MAX say the answer", () => {
  const n = wiederholungNotiz("notiz", 2, "Was misst das Thermometer bei der Destillation genau?", true);
  assert.match(n, /neue Stufe oder nächster Punkt/);
  assert.match(n, /Nicht die Antwort verraten/);
  assert.ok(!/Antwort jetzt SELBST|richtige Antwort in einem Satz selbst/.test(n));
  assert.match(wiederholungNotiz("stopp", 3, "Was misst das Thermometer?", true), /STOPP\. .*richtige Antwort in einem Satz selbst/);
  // before DALGA 1b (note at the 3rd asking): the old wording, byte for byte
  assert.match(wiederholungNotiz("notiz", 3, "X?", false), /^\(Regie-Notiz, nicht vorlesen: Du hast diese Frage jetzt 3× gestellt \(«X\?»\)\. Stell sie NICHT noch einmal\. Sag die richtige Antwort jetzt SELBST/);
});
