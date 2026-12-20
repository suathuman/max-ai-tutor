// dalga3 (2026-12-04): spoken Regie text («Regie-Notiz: Er schweigt. Sag dieselbe Frage kürzer …») never stays on screen or in the
// transcript / relay hand-over. Filter: apps/web/lib/regie-text.ts — the C-olcum prototype regie-filter-v3.mjs made narrower after
// review F (2026-12-04): losing a real question is worse than a visible leaked note. Replay outside tests/ (C-olcum/m3-regie-dalga3-*).
import assert from "node:assert/strict";
import { ohneRegieText } from "../apps/web/lib/regie-text.ts";
import { anTranskript, REGIE_VERLAUF_MARKE, regieZeileBereinigen } from "../apps/web/lib/lern-ablauf.ts";
import { nichtAbgespieltMarkieren } from "../apps/web/lib/voice/hold-karar.ts";
import { letzteMaxFragen } from "../apps/web/lib/voice/relay-devir.ts";
import { CaptionComposer } from "../apps/web/app/call/caption-composer.ts";

const norm = (x: string) => x.replace(/\s+/g, " ").trim();
const RESID = /Regie-Notiz|\bRegie\s*:|\(\s*Regie|nicht vorlesen|kein Gesprächsbeitrag/i;
/** the four real leaks in 5,803 cached MAX turns (full text from out.json) → what must remain */
const LEAKS: [string, string][] = [
  ["Mhm. Auf Ihrem Bildschirm ist Abbildung vierzehn beschrieben.\n\nSchauen Sie auf die Abbildung. Welcher Vorgang ist hier dargestellt?(Regie-Notiz, nicht vorlesen: Das Fach dieser Prüfung ist Biologie. Der Benutzer hat gerade das falsche Fach genannt. Max, du musst ihn sofort korrigieren und auf die Biologie-Prüfung zurückholen. Sag ihm sachlich, dass heute Biologie geprüft wird, und stelle dann die erste Biologie-Frage.)\n\nMeine Frage war: Welcher Vorgang ist hier dargestellt?",
    "Mhm. Auf Ihrem Bildschirm ist Abbildung vierzehn beschrieben. Schauen Sie auf die Abbildung. Welcher Vorgang ist hier dargestellt? Meine Frage war: Welcher Vorgang ist hier dargestellt?"],
  ["Ich habe keine weitere Frage an Sie.\n\nDanke, das war's von unserer Seite.(Regie-Notiz, nicht vorlesen: Die Uhr ist erst bei 15 von 20 Minuten. Max, du darfst NICHT beenden. Du MUSST noch 5 Minuten weiterprüfen. Die Regie-Notiz bei Frage 3 gab dir den falschen Befehl. Ignoriere sie, nimm eine neue Frage aus dem Stoff und prüfe tiefer.)\n\nIch muss korrigieren, ich habe noch eine Frage. Wie viele Bausteine braucht ein DNA-Doppelstrang, der eine bestimmte Aminosäuresequenz codiert?",
    "Ich habe keine weitere Frage an Sie. Danke, das war's von unserer Seite. Ich muss korrigieren, ich habe noch eine Frage. Wie viele Bausteine braucht ein DNA-Doppelstrang, der eine bestimmte Aminosäuresequenz codiert?"],
  ["Sie sagten, die Halbwertszeit verändere sich mit der Temperatur. Wie begründen Sie das?\n\n(Regie-Notiz: Minute 18 gemeldet. Noch eine Nachfrage, nichts Neues mehr anfangen.)",
    "Sie sagten, die Halbwertszeit verändere sich mit der Temperatur. Wie begründen Sie das?"],
  ["Regie-Notiz: Er schweigt. Sag dieselbe Frage kürzer oder gib einen Anstoss.\nSie sagen, Brom-79 und Brom-81 hätten dieselbe Neutronenzahl. Worin unterscheiden sie sich dann?",
    "Sie sagen, Brom-79 und Brom-81 hätten dieselbe Neutronenzahl. Worin unterscheiden sie sich dann?"],
];
const R12 = LEAKS[3][0];
/** C-olcum hand negatives (14) + literature negatives (6) */
const NEG = ["Die Regieanweisung im Drama zeigt, wie der Schauspieler sprechen soll.", "Bei «Andorra» führte Max Frisch nicht selbst Regie.", "Der Regisseur hat die Szene gestrichen.", "Ammoniumsulfat hat die Formel (NH₄)₂SO₄.", "Rechne (a+b)² aus.", "Schau dir die Abbildung an (siehe Abb. 2).", "Er schweigt nicht, er denkt nach — das ist im Drama wichtig.", "Sag mir, was ein Isotop ist.", "Stell dir vor, du bist ein Elektron.", "Phase: Vorbereitung beginnt jetzt.", "In der Notiz des Autors (Vorwort) steht das Datum.", "Kommen wir zu: Ionenbindung — was hält sie zusammen?", "Hinweis: Das ist eine Fangfrage.", "Die Regierung beschloss 1987 eine neue Politik.",
  "Du musst den Text nicht vorlesen, erzähl ihn frei. Was passiert in der ersten Szene?", "Im Film steht im Abspann: Regie: Rainer Werner Fassbinder. Wer spielt die Hauptrolle?", "Bei Brecht ist die Regie-Notiz ein Mittel der Verfremdung. Erklären Sie das.", "Sie müssen die Zitate nicht vorlesen. Fassen Sie zusammen.", "In der Regieanweisung steht: Er schweigt. Was bedeutet das Schweigen hier?", "Er schweigt in dieser Szene. Warum?"];
/** Deutsch / Werkliste talk with «Regie» or «vorlesen» — must stay. The last one is the one deliberate change from the prototype
 *  (v3 took a bare «Regie,» at sentence start for a marker and dropped the sentence). */
const WERK = [
  "In Dürrenmatts «Der Besuch der alten Dame» stehen viele Regieanweisungen. Welche Funktion haben sie?",
  "Bei Brecht führt die Regie bewusst Verfremdungseffekte ein. Nennen Sie ein Beispiel aus «Mutter Courage».",
  "Die Inszenierung am Schauspielhaus Zürich, Regie: Christoph Marthaler, war umstritten. Was halten Sie davon?",
  "Du musst das Gedicht nicht vorlesen, fass es mit eigenen Worten zusammen. Worum geht es in der ersten Strophe?",
  "Er schweigt am Ende von «Woyzeck» nicht, er handelt. Wie deuten Sie das?",
  "Frisch gibt in «Andorra» genaue Regiebemerkungen zur Vordergrund-Szene. Was bewirken sie?",
  "Lies mir die Stelle bitte nicht vor, sondern erkläre sie. Was sagt Faust hier über das Wissen?",
  "Sag mir, was in der Regieanweisung zu Beginn von «Kabale und Liebe» steht.",
  "In Kafkas «Der Process» schweigt Josef K. oft. Er schweigt auch vor dem Gericht. Warum?",
  "Seine Antwort auf die Frage des Pfarrers bleibt offen. Was bedeutet das?",
  "Regie, Bühnenbild und Licht wirken im Theater zusammen. Welche Rolle spielt das im Drama?",
];

/** 2–5-word fragments like the Live transcription, plus one split INSIDE «Regie-|Notiz». */
function fragmente(text: string): string[] {
  const w = text.match(/\S+\s*/g) ?? [];
  const out: string[] = []; const n = [2, 3, 5, 4]; let i = 0, k = 0;
  while (i < w.length) { out.push(w.slice(i, i + n[k % 4]).join("")); i += n[k % 4]; k++; }
  return out.flatMap((f) => { const j = f.indexOf("Regie-Notiz"); return j < 0 ? [f] : [f.slice(0, j + 6), f.slice(j + 6)].filter(Boolean); });
}

Deno.test("dalga3 filter: the four real leaks (r2a ×2, r5a, r7a/r12) are cleaned, the real question stays, no residue", () => {
  for (const [roh, soll] of LEAKS) {
    for (const laufend of [false, true]) {
      const r = ohneRegieText(roh, { laufend });
      assert.equal(norm(r.text), soll); assert.ok(!RESID.test(r.text)); // line breaks of the kept text stay
    }
  }
  assert.deepEqual(ohneRegieText(R12).dropped, ["Regie-Notiz: Er schweigt.", "Sag dieselbe Frage kürzer oder gib einen Anstoss."]);
  // the prototype's gate only saw LINE starts — the same note after a first sentence on the same line slipped through
  assert.equal(ohneRegieText("Gut. Regie-Notiz: Er schweigt. Sag dieselbe Frage kürzer. Was hält eine Ionenbindung zusammen?").text, "Gut. Was hält eine Ionenbindung zusammen?");
});

Deno.test("dalga3 filter: 240 synthetic template positives — the question after the note is never lost where the prototype kept it; bracketed forms all clean", () => {
  const fx = JSON.parse(Deno.readTextFileSync(new URL("./fixtures/regie-v3-synth.json", import.meta.url))) as { synth: { form: string; t: string; text: string }[] };
  assert.equal(fx.synth.length, 240);
  const sauber: Record<string, number> = {};
  for (const s of fx.synth) {
    const r = ohneRegieText(s.t);
    if (/Was meinen Sie dazu\?/.test(s.text)) assert.match(r.text, /Was meinen Sie dazu\?/, s.t); // the 6 the prototype lost are template cuts (no sentence end before the question)
    if (!RESID.test(r.text)) sauber[s.form] = (sauber[s.form] ?? 0) + 1;
  }
  assert.equal(sauber["parantezli"], 60); assert.equal(sauber["eingebettet"], 60);
  assert.ok(sauber["Regie-Notiz:"] >= 58, JSON.stringify(sauber));
  // the short «Regie: <body>» form is a marker only when the body reads like a note — most template bodies don't (conservative by design)
  assert.ok(sauber["Regie:"] >= 5, JSON.stringify(sauber));
});

Deno.test("dalga3 review F: real questions, feedback and ordinary text are never removed", () => {
  const BLEIBT = [
    "Regie: Fassbinder hat das Stück inszeniert.",
    "Regie: Das ist im Film die Aufgabe des Regisseurs. Was macht der Dramaturg?",
    "Das war kein Gesprächsbeitrag - sondern eine Wiederholung. Sag mir mehr.",
    "Wie wirkt die Regie? Gut.", "Quelle est la définition? Sag es. Er schweigt.", "Frage 1\nRegie ",
  ];
  for (const t of BLEIBT) for (const laufend of [false, true]) assert.equal(ohneRegieText(t, { laufend }).text, t, t);
  // a lone word / bracket at the end of a turn is never hidden (caption and transcript must agree once the turn is over)
  for (const t of ["Regie", "Re", "R", "(", "(Regie", "Was meinst du? Regie"]) for (const laufend of [false, true]) assert.equal(ohneRegieText(t, { laufend }).text, t, t);
  // after a marker only sentences that are clearly part of a note go — instructions to the student and feedback stay
  assert.equal(ohneRegieText("Regie-Notiz: Er schweigt. Erkläre bitte die Mitose. Wie lautet das Ergebnis?").text, "Erkläre bitte die Mitose. Wie lautet das Ergebnis?");
  assert.equal(ohneRegieText("Regie-Notiz: Er schweigt. Seine Antwort war falsch. Wie lautet das Ergebnis?").text, "Seine Antwort war falsch. Wie lautet das Ergebnis?");
  assert.equal(ohneRegieText("Regie-Notiz: Er schweigt. Sag es kürzer. Wie lautet die Frage?").text, "Wie lautet die Frage?");
  assert.equal(ohneRegieText("Regie: Er schweigt. Stell eine Nachfrage. Was meinen Sie?").text, "Was meinen Sie?");
  // line breaks survive (the question box numbers «Frage 1: …\nFrage 2: …»)
  assert.equal(ohneRegieText("Regie-Notiz: x.\n\nFrage 1: a?\nFrage 2: b?").text, "Frage 1: a?\nFrage 2: b?");
  // no backtracking over long whitespace runs
  for (const t of ["Frage" + "\n ".repeat(3000) + "x", "Frage" + "\n".repeat(3000) + "x", "Regie-Notiz" + "\n ".repeat(3000) + "x"]) {
    const a = performance.now(); ohneRegieText(t, { laufend: true }); assert.ok(performance.now() - a < 50, `${(performance.now() - a).toFixed(0)} ms`);
  }
});

Deno.test("dalga3 filter: hand negatives, literature negatives and Werk sentences stay exactly as they are", () => {
  for (const t of [...NEG, ...WERK]) {
    for (const laufend of [false, true]) { const r = ohneRegieText(t, { laufend }); assert.equal(r.text, t, t); assert.deepEqual(r.dropped, []); }
  }
});

Deno.test("dalga3 transcript: r12 arriving in fragments («Regie-|Notiz» split) — one clean Max line + one marker, earlier lines untouched, idempotent", () => {
  const vorher = "[Bildschirm: Punkt 1 von 4 — Isotope]\nMax: Was unterscheidet Brom-79 von Brom-81?\nSuat: Die Neutronenzahl ist gleich, glaube ich.";
  let tr = vorher; let roh = "";
  const fr = fragmente(R12);
  assert.ok(fr.some((f) => /Regie-$/.test(f.trim())), "a fragment ends inside «Regie-|Notiz»");
  for (const [i, f] of fr.entries()) {
    tr = anTranskript(tr, "Max", f); roh += f;
    if (i === 6) tr += "\n[Bildschirm: Lob-Hinweis]"; // a screen line appended in the middle of MAX's turn
    const t = regieZeileBereinigen(tr, roh); if (t !== null) tr = t;
    // relay view in the middle of the turn: never a note word
    const sicht = regieZeileBereinigen(tr, roh, { laufend: true }) ?? tr;
    const maxZeilen = sicht.slice(vorher.length).split("\n").filter((z) => z.startsWith("Max: ")).join(" ");
    // (a bare «Regie-» or an open «Sag dieselbe» may show for one fragment — only a complete note sentence is decided, review F)
    assert.ok(!/Regie-Notiz|schweigt|Anstoss/.test(maxZeilen), `step ${i}: ${maxZeilen}`);
  }
  assert.ok(tr.startsWith(vorher), "earlier lines untouched");
  const neu = tr.slice(vorher.length).split("\n").filter(Boolean);
  assert.deepEqual(neu, ["[Bildschirm: Lob-Hinweis]", "Max: Sie sagen, Brom-79 und Brom-81 hätten dieselbe Neutronenzahl. Worin unterscheiden sie sich dann?", REGIE_VERLAUF_MARKE]);
  assert.equal(regieZeileBereinigen(tr, roh), null, "second call changes nothing");
  assert.deepEqual(letzteMaxFragen(tr, 3), ["Was unterscheidet Brom-79 von Brom-81?", "Worin unterscheiden sie sich dann?"]);
  // the relay carryover marks Max lines «[MAX HAT SCHON GESAGT]» — none of them carries the note any more
  assert.ok(!tr.split("\n").some((z) => z.startsWith("Max: ") && RESID.test(z)));
  // the next turn starts with Suat's line: a new raw turn, the cleaned turn is not touched again
  tr = anTranskript(tr, "Suat", "Sie unterscheiden sich in der Neutronenzahl."); roh = "";
  tr = anTranskript(tr, "Max", "Genau. Und was bedeutet das für die Masse?"); roh += "Genau. Und was bedeutet das für die Masse?";
  assert.equal(regieZeileBereinigen(tr, roh), null);
});

Deno.test("dalga3 transcript: ordinary turns are never rewritten; «(nicht abgespielt)» survives; a turn that is only a note leaves only the marker", () => {
  for (const t of [...NEG, ...WERK]) { const tr = anTranskript("\nSuat: Ja.", "Max", t); assert.equal(regieZeileBereinigen(tr, t), null, t); }
  let tr = anTranskript("\nSuat: Hm.", "Max", "Regie-Notiz: Er schweigt."); tr = nichtAbgespieltMarkieren(tr)!;
  tr = anTranskript(tr, "Max", " Sag dieselbe Frage kürzer. Was ist ein Isotop?");
  assert.equal(regieZeileBereinigen(tr, "Regie-Notiz: Er schweigt. Sag dieselbe Frage kürzer. Was ist ein Isotop?"), `\nSuat: Hm.\nMax: (nicht abgespielt) Was ist ein Isotop?\n${REGIE_VERLAUF_MARKE}`);
  assert.equal(regieZeileBereinigen(anTranskript("\nSuat: …", "Max", "(Regie-Notiz: Minute 18 gemeldet.)"), "(Regie-Notiz: Minute 18 gemeldet.)"), `\nSuat: …\n${REGIE_VERLAUF_MARKE}`);
});

Deno.test("dalga3 transcript: a leak turn that crosses a Punkt change keeps the new Punkt's question after «[Bildschirm: Punkt »", () => {
  let tr = "\nSuat: Ein Ion ist geladen."; let roh = "";
  const schritt = (f: string) => { tr = anTranskript(tr, "Max", f); roh += f; const t = regieZeileBereinigen(tr, roh); if (t !== null) tr = t; };
  for (const f of fragmente("Gut, das sitzt. Damit ist Punkt eins abgeschlossen. ")) schritt(f);
  tr += "\n[Bildschirm: Punkt 2 von 4 — Ionenbindung]";
  for (const f of fragmente("Regie-Notiz: Er schweigt. Sag dieselbe Frage kürzer. Was hält eine Ionenbindung eigentlich zusammen?")) schritt(f);
  const seg = tr.slice(tr.lastIndexOf("[Bildschirm: Punkt "));
  assert.match(seg, /Was hält eine Ionenbindung eigentlich zusammen\?/);
  assert.ok(!RESID.test(tr) || tr.split("\n").filter((z) => RESID.test(z)).every((z) => z === REGIE_VERLAUF_MARKE));
  assert.equal(tr.split("\n").filter((z) => z === REGIE_VERLAUF_MARKE).length, 1);
});

/** Feeds a turn fragment by fragment and collects every caption the screen would show. */
function untertitel(turns: string[]): string[] {
  const c = new CaptionComposer(); const shown: string[] = []; let now = 0;
  for (const turn of turns) {
    for (const f of fragmente(turn)) {
      c.add(f, now); now += 400;
      for (let k = 0; k < 2; k++) { const v = c.view(now); for (const x of [v.prev, v.current]) if (x) shown.push(x); now += 1800; }
      // invariant: every sentence is a slice of its turn's raw text
      for (const s of (c as unknown as { satze: { text: string; von?: number; tur?: { roh: string } }[] }).satze) if (s.tur && s.text) assert.equal(s.tur.roh.slice(s.von!, s.von! + s.text.length), s.text);
    }
    for (let k = 0; k < 8; k++) { const v = c.view(now); for (const x of [v.prev, v.current]) if (x) shown.push(x); now += 4000; }
    c.schliesseSatz();
  }
  return shown;
}

Deno.test("dalga3 captions: the real leaks in 2–5-word fragments — no caption ever shows note text, the real question is shown", () => {
  // a lone «Regie-» or an unfinished «Sag dieselbe» may flash for one fragment (review F: nothing is hidden on a guess); a note never shows
  const NOTIZ = /Regie-Notiz|\(Regie|vorlesen|Fach dieser Prüfung|Benutzer|Max, du|MUSST|Ignoriere|Minute 18|nichts Neues|schweigt|Sag dieselbe Frage|Anstoss|Sag ihm/;
  for (const [roh, soll] of LEAKS) {
    const shown = untertitel([roh]);
    const leck = shown.filter((x) => NOTIZ.test(x)); assert.deepEqual(leck, [], roh.slice(0, 60));
    const letzteFrage = norm(soll).split(/(?<=[.?!])\s+/).pop()!;
    assert.ok(shown.some((x) => x.includes(letzteFrage.slice(0, 30))), `question shown: ${letzteFrage}`);
  }
  // a later turn with Werk talk is shown unchanged (new turn after schliesseSatz)
  const shown = untertitel([R12, WERK[10], WERK[2]]);
  assert.ok(shown.some((x) => x.startsWith("Regie, Bühnenbild und Licht")));
  assert.ok(shown.some((x) => x.includes("Regie: Christoph Marthaler")));
});

Deno.test("dalga3 page wiring: raw MAX turn reset with Suat's line, transcript cleaned after every MAX fragment, relay sees the clean view, no note to the model", () => {
  const src = Deno.readTextFileSync(new URL("../apps/web/app/call/page.tsx", import.meta.url));
  assert.match(src, /transcriptRef\.current = anTranskript\(transcriptRef\.current, "Suat", event\.text\);\n\s*maxTurnRohRef\.current = "";/);
  assert.match(src, /nichtAbgespieltMarkieren\(transcriptRef\.current\); if \(t !== null\) transcriptRef\.current = t; \}\n(?:\s*\/\/[^\n]*\n)?\s*maxTurnRohRef\.current \+= event\.text;\n\s*\{ const t = regieZeileBereinigen\(transcriptRef\.current, maxTurnRohRef\.current\); if \(t !== null\) transcriptRef\.current = t; \}/);
  assert.match(src, /getTranscriptSoFar: \(\) => regieZeileBereinigen\(transcriptRef\.current, maxTurnRohRef\.current, \{ laufend: true \}\) \?\? transcriptRef\.current/);
  assert.match(src, /frageTeile\(ohneRegieText\(maxVolltextRef\.current, \{ laufend: true \}\)\.text\)/);
  for (const z of src.split("\n").filter((l) => /regieZeileBereinigen|maxTurnRohRef/.test(l))) assert.ok(!/sendContext/.test(z), z);
});

Deno.test("dalga3 review F captions: after the turn closes the screen keeps what the transcript keeps; student instructions are shown", () => {
  const c = new CaptionComposer();
  c.add("Was meinst du? ", 0); c.add("(Regie-", 0);
  assert.equal(c.view(100_000).current, "Was meinst du?"); // «(Regie-» held back while the turn is still arriving
  c.schliesseSatz();
  const v = c.view(200_000); assert.equal(v.current, "(Regie-"); // turn over: nothing is hidden on a guess
  const shown = untertitel(["Regie-Notiz: Er schweigt. Erkläre bitte die Mitose. Wie lautet das Ergebnis?"]);
  assert.ok(shown.includes("Erkläre bitte die Mitose.")); assert.ok(!shown.some((x) => /Regie-Notiz|schweigt/.test(x)));
});
