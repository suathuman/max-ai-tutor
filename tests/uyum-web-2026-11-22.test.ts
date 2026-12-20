// UYUM 2026-11-22 (audit documents/max-oneri/UYUM-DENETIMI-2026-11-22.md H4/H5) — web flow rules on the pure module.
// (a) Langantwort required (langPflicht) + two questions in one breath (eineFrage); (b) «nicht verstanden» only as a short standalone
// statement (nvKurz) + the screen checks that MAX re-explains (nvErklaerPflicht). Evidence: fixture session 07a32c1e.
// Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import {
  anTranskript, fragenAnzahl, LANG_MIN_WOERTER_DE, type LernPunkt, lernplanSetzen, maxText, neuerLernState, neuErklaert, NICHT_VERSTANDEN,
  erklaerWoerter, NV_SCHRITT_MIN, nichtVerstandenKurz, type PrueferUrteil, punktAbschliessen, type PunktArgs, punktZeigen, REGELN, REGELN_ALT, REGELN_VOR_DALGA1, type Regeln, userText,
  userTurnEnde,
} from "../apps/web/lib/lern-ablauf.ts";

const T0 = 1_800_000_000_000;
const MIN = 60_000;
type Fixture = { startedAt: number; plan: LernPunkt[]; turnLog: { ts: number; text: string; speaker: "user" | "max" }[]; transcript: string };
const F: Fixture = JSON.parse(await Deno.readTextFile(new URL("./fixtures/sitzung-07a32c1e.json", import.meta.url)));

const punkt = (nr: number, art: string, unitId: string, extra: Partial<LernPunkt> = {}): LernPunkt =>
  ({ nr, von: 0, unitId, art, titel: `${art} ${nr}`, text: `INHALT:\nText ${nr}\nERWARTET (nur für dich): Kern ${nr} ist richtig.`, visualId: null, rolle: "neu", ...extra });
const SITZT: PunktArgs = { status: "sitzt", letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false, eigenes_beispiel: true };

function sitzung(plan: LernPunkt[], opts: { regeln?: Regeln; verdicts?: PrueferUrteil[]; fach?: string } = {}) {
  const L = neuerLernState(opts.regeln ?? REGELN);
  plan.forEach((p) => { p.von = plan.length; });
  let now = T0; let tr = "";
  const notes: string[] = [];
  const verdicts = [...(opts.verdicts ?? [])];
  const zeige = (p: LernPunkt | undefined) => { if (p) tr += punktZeigen(L, p, now); };
  zeige(lernplanSetzen(L, plan, "", now));
  const deps = () => ({
    now: () => now, startedAt: T0, fach: opts.fach ?? "biologie", transcript: () => tr, mark: (x: string) => { tr += x; },
    pruefer: () => Promise.resolve(verdicts.length ? verdicts.shift()! : { urteil: "richtig", grund: "" }),
    zeigePunkt: zeige, ladeFortschritt: () => {}, kompakt: (x: string) => x, karte: () => {},
  });
  return {
    L, get tr() { return tr; }, notes,
    max(text: string) { const e = maxText(L, text); tr = anTranskript(tr, "Max", text); for (const m of e.marken) tr += m; for (const n of e.notizen) notes.push(n.text); now += 15_000; },
    suat(text: string) { tr = anTranskript(tr, "Suat", text); const e = userText(L, text, now); for (const m of e.marken) tr += m; for (const n of e.notizen) notes.push(n.text); userTurnEnde(L); now += 15_000; },
    runde(suat = "Das ist meine Antwort mit Kern und Beispiel aus dem Alltag.", max = "Okay. Was folgt daraus für die Zelle?") { this.max(max); this.suat(suat); },
    abschliessen(a: PunktArgs) { return punktAbschliessen(L, a, deps()); },
  };
}
const woerter = (n: number) => Array.from({ length: n }, (_, i) => `wort${i}`).join(" ") + ".";

/* ---------- fixture evidence ---------- */
/** His whole turns and MAX's whole turns from the recorded chunk stream. */
const turns: { speaker: "user" | "max"; text: string }[] = [];
for (const c of F.turnLog) {
  const last = turns[turns.length - 1];
  if (last && last.speaker === c.speaker) last.text += (/^\s/.test(c.text) ? "" : " ") + c.text; else turns.push({ speaker: c.speaker, text: c.text });
}
const TRIGGER = ["Eiweiß kann man nichts", "das Antwort von zweite Frage", "Zelllösung weiß ich momentan nicht", "was die Bindungen schon wieder heißt"];
const triggerIdx = TRIGGER.map((k) => turns.findIndex((t) => t.speaker === "user" && t.text.includes(k)));

Deno.test("(b) 07a32c1e: the 4 recorded triggers are content answers — old rule fires on all 4, nichtVerstandenKurz on none", () => {
  assert.ok(triggerIdx.every((i) => i >= 0), "all four turns found in the chunk stream");
  for (const i of triggerIdx) {
    assert.ok(NICHT_VERSTANDEN.test(turns[i].text), `old rule fired: ${turns[i].text.slice(0, 50)}`);
    assert.equal(nichtVerstandenKurz(turns[i].text, false), false);
    assert.equal(nichtVerstandenKurz(turns[i].text, true), false);
  }
});

Deno.test("(b) 07a32c1e chunk stream through the flow: REGELN_ALT 4 «er versteht es nicht» markers, REGELN 0", () => {
  const zaehle = (regeln: Regeln) => {
    const L = neuerLernState(regeln); let tr = "";
    lernplanSetzen(L, structuredClone(F.plan), "", F.startedAt); tr += punktZeigen(L, L.plan[0], F.startedAt);
    for (const c of F.turnLog) {
      if (c.speaker === "user") { for (const m of userText(L, c.text, c.ts).marken) tr += m; userTurnEnde(L); }
      else for (const m of maxText(L, c.text).marken) tr += m;
    }
    return { nv: (tr.match(/er versteht es nicht/g) ?? []).length, luecke: (tr.match(/Lücke in seiner Antwort/g) ?? []).length };
  };
  assert.equal(zaehle(REGELN_ALT).nv, 4);
  const neu = zaehle(REGELN);
  assert.equal(neu.nv, 0);
  assert.ok(neu.luecke >= 3, `the three named gaps get the light note (got ${neu.luecke})`);
});

Deno.test("(b) true positives stay: short standalone statements (incl. non-ASCII boundary cases)", () => {
  for (const t of ["Keine Idee.", "Ich weiß eigentlich nichts.", "Ich weiß nur so viel.", "Versteh ich nicht.", "Anlamadım.", "Das weiß ich nicht.", "Ich weiss nicht.",
    "Das habe ich nicht verstanden. Kannst du es nochmal erklären?", "Ich verstehe das nicht. Was ist eine Peptidbindung genau?", "Also, ich verstehe das nicht ganz."]) {
    assert.ok(nichtVerstandenKurz(t, false), t);
  }
  assert.equal(nichtVerstandenKurz("keine Ahnung", false), false, "no end punctuation: only when the turn is complete");
  assert.ok(nichtVerstandenKurz("keine Ahnung", true));
  assert.equal(nichtVerstandenKurz("Das Eiweiß kann man nichts mehr flüssig machen.", true), false, "«Eiweiß» is not «weiß»");
  assert.equal(nichtVerstandenKurz("Ich weiß nicht genau, aber ich denke, die Wasserstoffbrücken brechen auf und die Form geht verloren.", true), false);
});

Deno.test("(b) a premature trigger on a first short sentence is withdrawn when the turn grows into content", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")]);
  s.max("Was passiert mit dem Protein beim Kochen?");
  s.suat("Ich weiß nicht.");
  assert.match(s.tr, /er versteht es nicht \(1×\)/);
  s.suat("Vielleicht geht die Tertiärstruktur verloren, weil die Wasserstoffbrücken durch die Hitze aufbrechen und die Form sich ändert.");
  s.max("Okay. Und was bleibt erhalten?");
  assert.match(s.tr, /«verstehe nicht» zurückgenommen/);
  assert.equal(s.L.nvSayi, 0); assert.equal(s.L.nvWartet, false); assert.equal(s.L.nvTurn, -99);
  for (let i = 0; i < 3; i++) s.runde();
  const r = await s.abschliessen(SITZT);
  assert.ok(!r.abgelehnt, "no «nicht verstanden» refusal after the withdrawal");
});

/* ---------- (b) re-explanation on screen ---------- */
const maxNach = (i: number) => turns.slice(i + 1).find((t) => t.speaker === "max")!.text;
Deno.test("(b) neuErklaert: MAX's turns after 07a32c1e triggers 1–3 (evaluation + new question) are not re-explanations; a real one is", () => {
  for (const i of triggerIdx.slice(0, 3)) {
    assert.equal(neuErklaert(maxNach(i)), false, maxNach(i).slice(0, 60));
    assert.ok(erklaerWoerter(maxNach(i)) < NV_SCHRITT_MIN, `not even a step: ${erklaerWoerter(maxNach(i))} words`);
  }
  const echt = "Okay, nochmal ganz anders. Stell dir ein Wollknäuel vor: Der Faden selbst ist die Kette der Aminosäuren, das ist die Primärstruktur. " +
    "Wenn du den Faden zu einer Spirale drehst, ist das die Sekundärstruktur. Wenn du die Spirale zu einem Knäuel faltest, ist das die Tertiärstruktur. " +
    "Hitze ist wie ein Föhn, der die lockeren Knoten löst: das Knäuel fällt auseinander, aber der Faden bleibt ganz. Welche Ebene bleibt also beim Kochen?";
  assert.ok(neuErklaert(echt));
});

Deno.test("(b) after a true «verstehe nicht»: evaluation + new question → marker, note, close refused; a re-explanation releases it (A5 not raised)", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")]);
  s.max("Was ist die Primärstruktur eines Proteins?");
  s.suat("Das verstehe ich nicht.");
  assert.match(s.notes.at(-1)!, /Deine NÄCHSTE Antwort ist eine NEUE ERKLÄRUNG/);
  s.max("Mhm, du hast richtig gesagt, dass es um Proteine geht. Stell dir ein Bakterium vor. Was passiert bei Hitze?");
  s.suat("Die Struktur geht kaputt.");
  assert.match(s.tr, /nicht neu erklärt \(1×\)/);
  assert.match(s.notes.at(-1)!, /du hast eben NICHT neu erklärt/);
  s.max("Okay. Und was folgt daraus?"); s.suat("Es ist denaturiert."); s.max("Gut. Und warum?"); s.suat("Weil die Bindungen brechen.");
  const r1 = await s.abschliessen({ status: "unsicher" });
  assert.equal(r1.abgelehnt, true);
  assert.match(String(r1.grund), /seitdem hast du NICHT neu erklärt/);
  s.max("Okay, ganz einfach: Die Primärstruktur ist nur die Reihenfolge der Aminosäuren, wie Perlen auf einer Kette. Das liegt daran, dass sie durch feste Peptidbindungen " +
    "verbunden sind. Die räumliche Form darüber hält nur durch schwache Bindungen zusammen. Bei Hitze lösen sich die schwachen Bindungen, die Kette selbst bleibt. Welche Bindung hält die Perlen?");
  assert.doesNotMatch(s.tr, /mit Hilfe — Lösung vorgesagt/, "re-explaining is not «Lösung vorgesagt» while it is due");
  s.suat("Die Peptidbindung hält die Aminosäuren zusammen, die Reihenfolge bleibt beim Kochen gleich.");
  assert.match(s.tr, /\[Bildschirm: neu erklärt\]/);
  s.runde(); s.runde(); s.runde();
  // «unsicher» would still need a second «verstehe nicht» round (old rule nvSayi < 2, unchanged); «sitzt» after the re-explanation passes
  const r2 = await s.abschliessen(SITZT);
  assert.ok(!r2.abgelehnt, JSON.stringify(r2).slice(0, 200));
  assert.equal(s.L.results.at(-1)!.status, "sitzt");
});

Deno.test("(b) bounded: without a re-explanation the refusals stop at the gate counter (no endless loop)", async () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")]);
  s.max("Was ist ein Enzym?"); s.suat("Keine Ahnung.");
  let n = 0;
  for (let i = 0; i < 10; i++) {
    s.runde("Ein Enzym ist ein Katalysator.", "Mhm. Und wofür braucht man es?");
    const r = await s.abschliessen({ status: "unsicher" });
    if (!r.abgelehnt) break;
    n++;
  }
  assert.ok(n >= 1 && n <= 5, `refusals ${n}`);
  assert.equal(s.L.results.at(-1)!.status, "unsicher");
  assert.equal(s.notes.filter((x) => /du hast eben NICHT neu erklärt/.test(x)).length, 2, "at most NV_MAHNUNG_MAX notes");
});

/* ---------- (a) Langantwort ---------- */
Deno.test("(a) Prüfungsblock: a short «unsicher» close is refused once (Langantwort-Frage alone + one Nachfrage), the second closes «unsicher»", async () => {
  const s = sitzung([punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim")]);
  for (let i = 0; i < 4; i++) s.runde();
  const r1 = await s.abschliessen({ status: "unsicher" });
  assert.equal(r1.abgelehnt, true);
  assert.match(String(r1.grund), /LANGANTWORT-FRAGE ALLEIN/);
  assert.match(String(r1.grund), /vier bis fünf Minuten/);
  assert.equal(s.L.results.at(-1)!.grund, "langantwort_kurz");
  s.runde();
  const r2 = await s.abschliessen({ status: "unsicher" });
  assert.ok(!r2.abgelehnt);
  assert.match(s.tr, /Punkt 1 abgeschlossen — unsicher · Langantwort ≈ \d+ Wörter/);
});

Deno.test("(a) a long stretch (≥ 550 words) closes «unsicher» without the refusal; REGELN_ALT keeps the old behaviour", async () => {
  const s = sitzung([punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim")]);
  for (let i = 0; i < 3; i++) s.runde();
  s.max("Sie haben jetzt vier bis fünf Minuten."); s.suat(woerter(LANG_MIN_WOERTER_DE + 10));
  assert.ok(!(await s.abschliessen({ status: "unsicher" })).abgelehnt);
  const alt = sitzung([punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim")], { regeln: REGELN_ALT });
  for (let i = 0; i < 4; i++) alt.runde();
  assert.ok(!(await alt.abschliessen({ status: "unsicher" })).abgelehnt);
});

Deno.test("(a) the old sitzt refusal counts: after one «Zu kurz» rejection an «unsicher» close passes (at most one Langantwort round)", async () => {
  const s = sitzung([punkt(1, "kern", "k:kern"), punkt(2, "begriff", "x:tanim")]);
  for (let i = 0; i < 4; i++) s.runde();
  const r1 = await s.abschliessen(SITZT);
  assert.match(String(r1.grund), /Zu kurz für die Prüfungsantwort/);
  s.runde();
  assert.ok(!(await s.abschliessen({ status: "unsicher" })).abgelehnt);
});

Deno.test("(a) exempt: «weiter»; language block uses its own target (120 words, 1–2 min)", async () => {
  const w = sitzung([punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim")]);
  for (let i = 0; i < 4; i++) w.runde();
  w.suat("weiter");
  assert.ok(!(await w.abschliessen({ status: "unsicher" })).abgelehnt);
  const en = sitzung([punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim")], { fach: "englisch" });
  for (let i = 0; i < 4; i++) en.runde();
  const r = await en.abschliessen({ status: "unsicher" });
  assert.match(String(r.grund), /1–2 Minuten am Stück, ≈ 120\+/);
});

Deno.test("(a) MAX said the solution (A5 «mit Hilfe») → the sitzt claim becomes «unsicher», the Langantwort is still asked for once", async () => {
  // pre-D13 (A5 closes at once); with DALGA 1 the first claim gets the new-question round first — tests/dalga1-web.test.ts
  const s = sitzung([punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim")], { regeln: REGELN_VOR_DALGA1 });
  s.max("Frische Ananas verhindert, dass Gelatine fest wird. Erklären Sie diese Beobachtung.");
  s.suat("Weil die Dose die Ananas von draussen schützt und deshalb bleibt es fest.");
  s.max("Okay. Tatsächlich liegt das aber an einem Enzym in der frischen Ananas, das die Gelatine-Proteine spaltet.");
  assert.match(s.tr, /mit Hilfe — Lösung vorgesagt/);
  for (let i = 0; i < 3; i++) s.runde();
  const r = await s.abschliessen(SITZT);
  assert.equal(r.abgelehnt, true);
  assert.match(String(r.grund), /LANGANTWORT-FRAGE ALLEIN/);
});

Deno.test("(a) two questions in one breath: 07a32c1e block opening → one marker + note per showing; not in begriff Punkte", () => {
  const i6 = turns.findIndex((t) => t.speaker === "max" && t.text.includes("Frische Ananas"));
  assert.ok(fragenAnzahl(turns[i6].text) >= 2, turns[i6].text.slice(0, 120));
  const s = sitzung([punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim")]);
  s.max(turns[i6].text);
  assert.match(s.tr, /\[Bildschirm: zwei Fragen auf einmal\]/);
  assert.match(s.notes.at(-1)!, /ZWEI Fragen bzw\. Aufträge auf einmal/);
  s.suat("Ich glaube, es liegt an einem Enzym in der Ananas.");
  s.max("Mhm. Erklären Sie das genauer. Und was passiert in der Dose?");
  assert.equal((s.tr.match(/zwei Fragen auf einmal/g) ?? []).length, 1, "once per showing");
  const b = sitzung([punkt(1, "begriff", "b1")]);
  b.max("Wie ändert sich die Form des Proteins? Und warum kann das für das Bakterium tödlich sein?");
  assert.doesNotMatch(b.tr, /zwei Fragen auf einmal/);
  // measurement for the report: how many MAX turns of 07a32c1e count ≥ 2 questions/tasks (all Punkt types)
  const n = turns.filter((t) => t.speaker === "max" && fragenAnzahl(t.text) >= 2).length;
  console.log(`07a32c1e: ${n} of ${turns.filter((t) => t.speaker === "max").length} MAX turns have ≥ 2 questions/tasks`);
});

Deno.test("(b) small steps add up: three short explaining turns with a mini-question each → no reminder, «neu erklärt» after the sum", () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")]);
  s.max("Was ist die Primärstruktur?"); s.suat("Keine Ahnung.");
  s.max("Okay, ganz einfach. Stell dir eine Perlenkette vor, jede Perle ist eine Aminosäure und alle hängen in einer festen Reihe. Was ist dann die Kette?");
  s.suat("Das Protein.");
  s.max("Genau so ungefähr. Die Reihenfolge der Perlen ist festgelegt und ändert sich beim Kochen nicht, weil die Verbindungen sehr fest sind. Was bleibt beim Kochen gleich?");
  s.suat("Die Reihenfolge.");
  s.max("Und diese Reihenfolge heisst Primärstruktur, sie ist der Bauplan für die ganze spätere Faltung des Proteins im Raum. Wie würdest du es jetzt erklären?");
  s.suat("Die Primärstruktur ist die Reihenfolge der Aminosäuren.");
  assert.doesNotMatch(s.tr, /nicht neu erklärt/);
  assert.match(s.tr, /\[Bildschirm: neu erklärt\]/);
});

Deno.test("(b) no re-explanation duty in a Prüfungsblock: A5 «Lösung vorgesagt» stays on, no «Lücke» note there", () => {
  const s = sitzung([punkt(1, "pruefungsblock", "k:kern"), punkt(2, "begriff", "x:tanim")]);
  s.max("Frische Ananas verhindert, dass Gelatine fest wird. Erklären Sie diese Beobachtung.");
  s.suat("Keine Ahnung.");
  assert.match(s.tr, /er versteht es nicht \(1×\)/);
  assert.equal(s.L.nvWartet, false);
  s.max("Okay. Tatsächlich liegt das an einem Enzym in der frischen Ananas, das die Gelatine-Proteine spaltet.");
  assert.match(s.tr, /mit Hilfe — Lösung vorgesagt/);
  s.suat("Also das Enzym spaltet die Proteine, aber ich weiß momentan nicht mehr, wie das Enzym in der Ananas heisst und warum die Dose anders ist.");
  assert.doesNotMatch(s.tr, /Lücke in seiner Antwort/);
});

Deno.test("(b) outside kern/block an explaining turn after the trigger is not «Lösung vorgesagt»", () => {
  const s = sitzung([punkt(1, "begriff", "b1"), punkt(2, "begriff", "b2")]);
  s.max("Warum wird Gelatine mit frischer Ananas nicht fest?"); s.suat("Das verstehe ich nicht.");
  s.max("Okay, ganz einfach. Das liegt daran, dass in frischer Ananas ein Enzym steckt, das wie eine kleine Schere die Eiweissketten der Gelatine zerschneidet. Was macht die Schere?");
  assert.doesNotMatch(s.tr, /Lösung vorgesagt/);
});
