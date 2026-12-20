// DALGA 5 (2026-12-13) — session 900321ea (gesch-usa-02 Lernen, 25 min, Suat hung up). Replays the recorded transcript
// (tests/fixtures/sitzung-900321ea.txt = the realtime transcript as stored) through the real functions; no model, no network.
// Each test shows the OLD behaviour (REGELN_VOR_DALGA5 / carryoverAlt) producing the defect and the NEW one not producing it.
// What a replay can NOT show: that the model stops replaying / praising wrong answers — that needs a live session.
import assert from "node:assert/strict";
import {
  type LernPunkt, prueferEingabe, REGELN, REGELN_VOR_DALGA5, userText, userTurnEnde, neuerLernState, wiederholungGemeldet,
} from "../apps/web/lib/lern-ablauf.ts";
import { carryoverAlt, carryoverKompakt, laengsteGemeinsameFolge, letzterMaxTurnWoertlich, maxTurne, WOERTLICH_MIN } from "../apps/web/lib/voice/relay-devir.ts";
import { langStufePunkt } from "../supabase/functions/_shared/exam-mode.ts";
import { sitzung } from "./lern-regeln.test.ts";

const TR = await Deno.readTextFile(new URL("./fixtures/sitzung-900321ea.txt", import.meta.url));
const Z = TR.split("\n");
const bis = (zeile: number) => Z.slice(0, zeile - 1).join("\n"); // transcript before 1-based line `zeile`
const T0 = 1_800_000_000_000, MIN = 60_000;
const punkt = (nr: number, art: string, unitId: string, extra: Partial<LernPunkt> = {}): LernPunkt =>
  ({ nr, von: 0, unitId, art, titel: `${art} ${nr}`, text: `INHALT:\nText ${nr}\nERWARTET (nur für dich): Kern ${nr} ist richtig.`, visualId: null, rolle: "neu", ...extra });

/** longest word run of MAX's earlier turns (all but the last; statements AND questions) that travels verbatim in `carry` */
function laengsteMaxFolgeImCarryover(transcriptVorRelay: string, carry: string): number {
  const t = maxTurne(transcriptVorRelay.slice(-8000)).slice(0, -1); // phase 2: questions included
  return Math.max(0, ...t.map((x) => laengsteGemeinsameFolge(x, carry).n));
}

Deno.test("K1 source: the old carryover sends MAX's 58-word «Du meinst, der Kongress …» block (line 62) to the block connection; the compact one does not", () => {
  const vor = bis(80); // «Verbindung vor dem Prüfungsblock erneuert» — the connection that replayed it at line 101
  const alt = carryoverAlt(vor), neu = carryoverKompakt(vor);
  assert.match(alt, /Du meinst, der Kongress kann das Veto mit einer Zweidrittelmehrheit/);
  assert.ok(laengsteMaxFolgeImCarryover(vor, alt) >= 50, `old: ${laengsteMaxFolgeImCarryover(vor, alt)}`);
  assert.doesNotMatch(neu, /Du meinst, der Kongress kann das Veto mit einer Zweidrittelmehrheit/);
  assert.ok(laengsteMaxFolgeImCarryover(vor, neu) < 12, `new: ${laengsteMaxFolgeImCarryover(vor, neu)}`);
  // unprefixed paragraph lines of a MAX turn («Du hast …», «Kommen wir …») travelled unlabelled before
  assert.ok(alt.split("\n").some((z) => /^(Du hast|Kommen wir|Jetzt machen|Entscheiden Sie)/.test(z)), "old: unlabelled MAX lines");
  assert.ok(!neu.split("\n").some((z) => /^(Du hast|Kommen wir|Jetzt machen|Entscheiden Sie)/.test(z)), "new: every MAX line labelled");
  // his lines, the screen lines and MAX's open questions stay
  assert.match(neu, /\[Suat sagte\] /);
  assert.match(neu, /\[Bildschirm: Punkt 3 von 6/);
  assert.match(neu, /Fragen: «/);
});

Deno.test("K1 source, relay 22.17 min (before line 109): the replayed block (line 101) is in the old carryover again, not in the new", () => {
  const vor = bis(109);
  assert.ok(laengsteMaxFolgeImCarryover(vor, carryoverAlt(vor)) >= 50);
  assert.ok(laengsteMaxFolgeImCarryover(vor, carryoverKompakt(vor)) < 12);
});

Deno.test("K1 guard: the screen catches each replay of the block on the turn it happens (lines 101, 113, 119, 125), not its first saying (62)", () => {
  assert.equal(letzterMaxTurnWoertlich(bis(63)), null, "line 62 = first time");
  for (const z of [101, 113, 119, 125]) {
    // transcript up to the end of that MAX turn (next Suat line)
    let e = z; while (e < Z.length && !Z[e].startsWith("Suat: ")) e++;
    const r = letzterMaxTurnWoertlich(Z.slice(0, e).join("\n"));
    assert.ok(r && r.n >= 30, `line ${z}: ${r?.n}`);
  }
  // no alarm on any other MAX turn of this session before the first replay
  for (let e = 2; e < 100; e++) if (Z[e].startsWith("Suat: ")) assert.equal(letzterMaxTurnWoertlich(Z.slice(0, e).join("\n")), null, `line ${e}`);
  assert.equal(WOERTLICH_MIN, 20);
});

Deno.test("K1 guard false alarms: older session 07a32c1e (no replay reported) — at most one turn ≥ 20 words", async () => {
  const F = JSON.parse(await Deno.readTextFile(new URL("./fixtures/sitzung-07a32c1e.json", import.meta.url)));
  const z = String(F.transcript).split("\n"); let n = 0;
  for (let e = 1; e < z.length; e++) if (z[e].startsWith("Suat: ") && z[e - 1].startsWith("Max: ") && letzterMaxTurnWoertlich(z.slice(0, e).join("\n"))) n++;
  assert.ok(n <= 1, `alarms: ${n}`);
});

Deno.test("K1 deadlock: after a Wiederholungsstopp note the «Erklär es ANDERS» gate let nothing through (900321ea 20.59 + 20.79 rejected) — now «unsicher» closes", async () => {
  for (const [regeln, erwartAbgelehnt] of [[REGELN_VOR_DALGA5, true], [REGELN, false]] as const) {
    const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "tanim", "t2")], { regeln, verdicts: [{ urteil: "teilweise", grund: "x" }] });
    s.runde(); s.runde();
    wiederholungGemeldet(s.L, "notiz"); // the note says «neue Stufe oder punkt_abschliessen»
    const r = await s.abschliessen({ status: "unsicher" });
    const zuFrueh = s.L.results.some((x) => x.grund === "zu_frueh_unsicher");
    assert.equal(zuFrueh, erwartAbgelehnt, JSON.stringify(r).slice(0, 160));
    if (!erwartAbgelehnt) assert.equal(s.L.plan[s.L.idx].unitId, "t2");
  }
});

Deno.test("K1 deadlock, real Punkt 3: block with today's target 250 words, ≈159 words (card taken back), note fired → «unsicher» closes without a further refusal", async () => {
  for (const [regeln, frei] of [[REGELN_VOR_DALGA5, false], [REGELN, true]] as const) {
    const s = sitzung([punkt(3, "pruefungsblock", "df42a2d5:kern", { langMin: 250 }), punkt(4, "vor", "e8:vor")], { regeln, verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "x" }] });
    s.runde(Z[91].replace(/^Suat: /, "")); // his real block answer, 159 words
    s.runde(Z[93].replace(/^Suat: /, "")); s.runde(Z[95].replace(/^Suat: /, ""));
    wiederholungGemeldet(s.L, "notiz");
    const r = await s.abschliessen({ status: "unsicher", stufe: "III" });
    const abgelehnt = s.L.results.filter((x) => x.status === "abgelehnt").map((x) => x.grund);
    if (frei) { assert.deepEqual(abgelehnt, [], JSON.stringify(r).slice(0, 200)); assert.equal(s.L.plan[s.L.idx].unitId, "e8:vor"); }
    else assert.ok(abgelehnt.length >= 1, "old: refused");
  }
});

Deno.test("K1 deadlock: in a Prüfungsblock the gate never answers «Erklär es ANDERS, lass ihn zurückerklären»", async () => {
  const s = sitzung([punkt(1, "pruefungsblock", "b1"), punkt(2, "tanim", "t2")], { regeln: REGELN, verdicts: [{ urteil: "teilweise", grund: "x" }] });
  s.runde(); s.runde();
  const r = await s.abschliessen({ status: "unsicher" });
  assert.doesNotMatch(String(r.grund ?? ""), /Erklär es ANDERS/);
  const a = sitzung([punkt(1, "pruefungsblock", "b1"), punkt(2, "tanim", "t2")], { regeln: REGELN_VOR_DALGA5, verdicts: [{ urteil: "teilweise", grund: "x" }] });
  a.runde(); a.runde();
  assert.match(String((await a.abschliessen({ status: "unsicher" })).grund ?? ""), /Erklär es ANDERS/, "old behaviour");
});

const KARTE = Z[78].replace(/^\[Bildschirm: Richtig ist — /, "").replace(/\]$/, "");
const GELESEN = Z[89].replace(/^Suat: /, "");

Deno.test("K2: the card he read aloud (line 90, 198 words) was counted as Langantwort ≈ 197 — now its words are taken back", () => {
  assert.ok(GELESEN.split(/\s+/).length > 190 && KARTE.length > 1000);
  for (const [regeln, erwart] of [[REGELN_VOR_DALGA5, (n: number) => n >= 190], [REGELN, (n: number) => n === 0]] as const) {
    const L = neuerLernState(regeln);
    L.karte = "offen"; L.karteText = KARTE; L.sonSprecher = "max";
    const teile = GELESEN.match(/(?:\S+\s*){1,25}/g)!; // the transcript arrives in chunks
    userText(L, teile[0]); userTurnEnde(L);
    for (const t of teile.slice(1)) { userText(L, t); userTurnEnde(L); }
    assert.ok(erwart(L.punktWoerter), `${regeln === REGELN ? "new" : "old"}: punktWoerter ${L.punktWoerter}`);
  }
});

Deno.test("K2: his real answer after the card still counts (line 92, 159 words)", () => {
  const L = neuerLernState(REGELN);
  L.karte = "offen"; L.karteText = KARTE; L.sonSprecher = "max";
  userText(L, GELESEN); userTurnEnde(L);
  L.sonSprecher = "max"; L.maxTurWoerter = 34; // MAX: «Sie haben jetzt etwa 2 Minuten …»
  userText(L, Z[91].replace(/^Suat: /, "")); userTurnEnde(L);
  assert.ok(L.punktWoerter >= 150, `${L.punktWoerter}`);
});

Deno.test("K2: a genuine answer after a card (before an ordinary Punkt) is not discarded", () => {
  const L = neuerLernState(REGELN);
  L.karte = "offen"; L.karteText = "Kern 1 ist richtig: die Gewaltenteilung verteilt die Macht auf drei Organe."; L.sonSprecher = "max";
  const antwort = "Also im Alltag sieht man das, wenn ein Gericht ein Gesetz stoppt, zum Beispiel beim Wahlrecht in einem Bundesstaat, und der Kongress dann neu verhandeln muss.";
  for (const t of antwort.match(/(?:\S+\s*){1,8}/g)!) { userText(L, t); userTurnEnde(L); }
  assert.ok(L.punktWoerter >= 25 && !L.karteVerworfenTurn, `${L.punktWoerter}`);
});

Deno.test("K2 phase 2 (b): the card before a Prüfungsblock is DEFERRED, not lost — shown at the first close after the block, never with the exam question", async () => {
  for (const [regeln, alt] of [[REGELN_VOR_DALGA5, true], [REGELN, false]] as const) {
    const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "pruefungsblock", "b1"), punkt(3, "tanim", "t3")], { regeln, verdicts: [{ urteil: "falsch", grund: "x" }, { urteil: "falsch", grund: "x" }, { urteil: "richtig", grund: "" }, { urteil: "richtig", grund: "" }] });
    for (let i = 0; i < 5; i++) s.runde();
    const r = await s.abschliessen({ status: "unsicher" });
    assert.equal(s.L.plan[s.L.idx].art, "pruefungsblock");
    if (alt) { assert.equal(s.L.karte, "offen", "old: card on screen at block start"); assert.match(String(r.naechster_punkt), /Lies den Satz[\s\S]*Prüfungsblock|Lies den Satz/); continue; }
    assert.notEqual(s.L.karte, "offen", "new: no card at block start");
    assert.doesNotMatch(String(r.naechster_punkt), /Lies den Satz/, "«Lies den Satz» not together with the block (exam question)");
    assert.equal(s.L.karteAufgeschoben, "Kern 1 ist richtig.");
    assert.match(s.tr, /Richtig-ist-Karte aufgeschoben/);
    for (let i = 0; i < 5; i++) s.runde("Eine lange Blockantwort mit vielen Wörtern über die Gewaltenteilung, das Veto, den Kongress und das Gericht, mit Beispiel aus der Geschichte.");
    let r2 = await s.abschliessen({ status: "unsicher", stufe: "III" });
    for (let k = 0; k < 5 && r2.abgelehnt; k++) { s.runde("Noch ein Satz zur Gewaltenteilung und zum Veto des Präsidenten, den der Kongress überstimmen kann."); r2 = await s.abschliessen({ status: "unsicher", stufe: "III" }); }
    assert.ok(s.L.karteAufgeschoben === undefined || s.L.plan[s.L.idx].unitId === "t3");
    assert.equal(s.L.plan[s.L.idx].unitId, "t3", `idx=${s.L.idx} results=${JSON.stringify(s.L.results.map((x) => [x.unitId, x.status, x.grund]))} r2=${JSON.stringify(r2).slice(0, 300)}`);
    // phase 4: two cards together (block + deferred) are more than one short sentence → on-screen summary, full text in the record
    assert.match(s.tr, /\[Bildschirm: Kurzfassung — [^\]]*Kern 1 ist richtig\./, "card shown after the block (as summary)");
    assert.match(s.tr, /\[Lernheft: Richtige Antwort vollständig — [^\]]*Kern 1 ist richtig\./);
    assert.notEqual(s.L.karte, "offen", "nothing to read aloud");
    assert.match(String(r2.naechster_punkt), /^ZUERST \(Bildschirm\)/);
    assert.equal(s.L.karteAufgeschoben, undefined);
  }
  // a card before an ordinary Punkt stays immediate
  const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "tanim", "t2")], { regeln: REGELN, verdicts: [{ urteil: "falsch", grund: "x" }, { urteil: "falsch", grund: "x" }] });
  for (let i = 0; i < 5; i++) s.runde();
  await s.abschliessen({ status: "unsicher" });
  assert.equal(s.L.karte, "offen");
});

Deno.test("K2: «etwa 2 Minuten» and «4–5 Minuten am Stück» no longer meet in one Punkt text (LANGANTWORT-FRAGE follows the stage)", () => {
  const t = "ABLAUF … «Sie haben jetzt vier bis fünf Minuten.» …\nLANGANTWORT-FRAGE: Erzählen Sie mir alles, was Sie über «amerikanische Verfassung» wissen — wie in der Prüfung, 4–5 Minuten am Stück.\nINHALT:\nx";
  const o = langStufePunkt(t, 250);
  assert.match(o, /«Sie haben jetzt etwa 2 Minuten\.»/);
  assert.match(o, /LANGANTWORT-FRAGE: .*etwa 2 Minuten am Stück/);
  assert.doesNotMatch(o.split("\nHEUTE-ZIEL")[0], /4–5 Minuten am Stück/);
  assert.equal(langStufePunkt(t, 550), t, "stage 550: unchanged");
});

Deno.test("K2: the Prüfer of the block sees the block question and his long answers, not the replayed Lernen question", () => {
  const seg = Z.slice(77, 121).join("\n"); // Punkt 3 (block) up to its close
  const cur: LernPunkt = punkt(3, "pruefungsblock", "df42a2d5:kern", {
    text: "PRÜFUNGSFRAGE (Tagespaket): Entscheiden Sie begründet: Welches Kontrollmittel zwischen den Gewalten wiegt am schwersten, und wo könnte es versagen?\nINHALT:\nx\nERWARTET (nur für dich): Mögliche Mittel: Veto …",
  });
  const alt = prueferEingabe(TR, cur, seg);
  assert.ok(alt.fragen.some((f) => /Pressefreiheit|Was passiert mit diesem Gesetz/.test(f)), "old: graded the replayed question");
  const neu = prueferEingabe(TR, cur, seg, { blockFrage: true });
  assert.match(neu.inhalt, /^PRÜFUNGSFRAGE DES BLOCKS .*Kontrollmittel/);
  assert.ok(neu.antworten[0].split(/\s+/).length >= 150 || neu.antworten.some((a) => a.split(/\s+/).length >= 150), neu.antworten.map((a) => a.split(/\s+/).length).join(","));
  assert.ok(!neu.antworten.includes(Z[89].replace(/^Suat: /, "")), "phase 2: the card reading is not one of them");
});

Deno.test("K3: the Einstieg cap no longer cuts his running answer (900321ea: closed at 6.00 min, his speech 5.81–6.01 → counted in Punkt 2)", () => {
  for (const [regeln, bleibt] of [[REGELN_VOR_DALGA5, false], [REGELN, true]] as const) {
    const s = sitzung([punkt(1, "vor", "v1"), punkt(2, "tanim", "t2")], { regeln });
    s.runde();
    s.zeit(6 * MIN);
    s.L.sonSprecher = "user"; s.L.letzteUserAt = T0 + 6 * MIN + 40_000 - 1_000; // he is speaking
    s.tick();
    assert.equal(s.L.plan[s.L.idx].unitId === "v1", bleibt, regeln === REGELN ? "new: waits" : "old: closes");
  }
  // an open question alone does not stretch the cap: he is silent → closes at 6:00 as before (budget 3 × 6 min before the block)
  const q = sitzung([punkt(1, "vor", "v1"), punkt(2, "tanim", "t2")], { regeln: REGELN });
  q.runde(); q.L.sonSprecher = "max"; q.L.maxTurnVoll = "Warum gibt es im Kongress zwei Kammern, also Repräsentantenhaus und Senat?";
  q.zeit(6 * MIN); q.tick(); assert.equal(q.L.plan[q.L.idx].unitId, "t2");
  // he keeps speaking: the grace ends after VOR_GNADE_MS (tick at 7:40 → closes)
  const g = sitzung([punkt(1, "vor", "v1"), punkt(2, "tanim", "t2")], { regeln: REGELN });
  g.runde(); g.zeit(6 * MIN); g.L.sonSprecher = "user"; g.L.letzteUserAt = T0 + 6 * MIN + 40_000; g.tick();
  assert.equal(g.L.plan[g.L.idx].unitId, "v1");
  g.zeit(MIN); g.L.letzteUserAt = T0 + 7 * MIN + 40_000; g.tick(); assert.equal(g.L.plan[g.L.idx].unitId, "t2", "after the grace the cap closes");
});

/* ---------------- phase 2 ---------------- */
import { werkzeugStatus, sitztVorher } from "../supabase/functions/_shared/lern-auswahl.ts";
import { dalga5Regeln, DALGA5_REGELN_KOPF, GRUND_RAHMEN, lernplanSetzen, lobImTurn, lobNachSchwach, schwacheAntwort } from "../apps/web/lib/lern-ablauf.ts";
import { lernStand } from "../apps/web/lib/voice/relay-devir.ts";

Deno.test("phase 2 (a): the read-aloud card (line 90, the longest «answer») is not in the block Prüfer's input", () => {
  const seg = Z.slice(77, 121).join("\n");
  const cur: LernPunkt = punkt(3, "pruefungsblock", "df42a2d5:kern", { text: "PRÜFUNGSFRAGE (Tagespaket): Entscheiden Sie begründet: Welches Kontrollmittel zwischen den Gewalten wiegt am schwersten, und wo könnte es versagen?\nINHALT:\nx" });
  const gelesen = Z[89].replace(/^Suat: /, "");
  assert.ok(prueferEingabe(TR, cur, seg).antworten.length >= 1);
  const ohne = prueferEingabe(TR, cur, seg, { blockFrage: true });
  assert.ok(!ohne.antworten.includes(gelesen), "card reading excluded");
  assert.ok(ohne.antworten.includes(Z[91].replace(/^Suat: /, "")), "his real block answer (line 92) is in");
  // old selection by length would have taken the card first
  const alleLaengen = seg.split("\n").filter((z) => z.startsWith("Suat: ")).map((z) => z.split(/\s+/).length);
  assert.equal(Math.max(...alleLaengen), Z[89].split(/\s+/).length);
});

Deno.test("phase 2 (c): a Punkt closed through wiederholtFrei stays «unsicher», keeps the open Langantwort visible and comes back as debt (no sitzt counted)", async () => {
  const s = sitzung([punkt(3, "pruefungsblock", "df42a2d5:kern", { langMin: 250 }), punkt(4, "vor", "e8:vor")], { regeln: REGELN, verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "x" }] });
  s.runde(Z[91].replace(/^Suat: /, "")); s.runde(Z[93].replace(/^Suat: /, ""));
  wiederholungGemeldet(s.L, "notiz");
  await s.abschliessen({ status: "unsicher", stufe: "III" });
  const zeilen = s.L.results.filter((r) => r.unitId === "df42a2d5:kern");
  assert.equal(zeilen.at(-1)!.status, "unsicher");
  assert.match(s.tr, /Abschluss nach Wiederholungsstopp — unsicher · Langantwort offen \(\d+\/250\) · kommt wieder/);
  // edge, next session: the screen verdict is «unsicher» and the Langantwort stage does not move up (no «sitzt»)
  const rows = s.L.results as unknown as Parameters<typeof werkzeugStatus>[0];
  assert.equal(werkzeugStatus(rows).get("df42a2d5:kern"), "unsicher");
  assert.equal(sitztVorher("df42a2d5:kern", [{ exam_unit_results: rows } as never]), 0);
  // a «sitzt» claim is not let through by the repetition (wiederholtFrei only frees «unsicher»)
  const t = sitzung([punkt(3, "pruefungsblock", "b", { langMin: 250 }), punkt(4, "vor", "v")], { regeln: REGELN, verdicts: [{ urteil: "richtig", grund: "" }] });
  t.runde("kurz"); wiederholungGemeldet(t.L, "notiz");
  await t.abschliessen({ status: "sitzt", letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false, stufe: "III" });
  assert.notEqual(t.L.results.filter((r) => r.unitId === "b" && r.status !== "abgelehnt").at(-1)?.status, "sitzt");
});

Deno.test("phase 2 (d): at all three relays (8.13, 14.01, 22.17 min) no earlier MAX run ≥ 12 words travels; last turn verbatim; a compact non-verbatim STAND says what was taught/corrected", () => {
  for (const e of [53, 80, 109]) {
    const vor = bis(e), neu = carryoverKompakt(vor);
    const n = laengsteMaxFolgeImCarryover(vor, neu);
    assert.ok(n < 12, `line ${e}: ${n}`);
    const letzter = maxTurne(vor.slice(-8000)).at(-1)!;
    assert.ok(laengsteGemeinsameFolge(letzter, neu).n >= Math.min(20, letzter.split(/\s+/).length - 2), `line ${e}: last turn verbatim`);
    assert.match(neu, /^\[STAND BIS HIER — vom System zusammengefasst, nicht wörtlich/);
    // the STAND itself carries no MAX sentence: its longest run against any MAX turn is short
    const st = lernStand(vor);
    assert.ok(Math.max(...maxTurne(vor).map((t) => laengsteGemeinsameFolge(t, st).n)) < 12, `line ${e}: STAND verbatim (screen titles only)`);
  }
  assert.ok(laengsteMaxFolgeImCarryover(bis(80), carryoverAlt(bis(80))) >= 20 && laengsteMaxFolgeImCarryover(bis(109), carryoverAlt(bis(109))) >= 20, "old carryover: ≥ 20-word blocks");
  const st = lernStand(bis(109));
  assert.match(st, /Punkt 2: Die amerikanische Verfassung[^\n]*\(unsicher\)[^\n]*schon erklärt: [^\n]*Veto/);
  assert.match(st, /schon korrigiert \(nicht noch einmal korrigieren\): [^\n]*Zweidrittelmehrheit/);
  assert.match(st, /Punkt 3: Prüfungsblock[^\n]*\(läuft\)/);
  assert.match(st, /offene Frage an ihn: «Was passiert mit diesem Gesetz/);
});

Deno.test("phase 2 prompt rules (K4/K5), one line per connection, only with REGELN.dalga5", () => {
  const l = dalga5Regeln(false), b = dalga5Regeln(true);
  assert.match(l, /Ist seine Antwort falsch oder halb, sag das als Erstes, kurz und freundlich/, "rule 1: name the wrong answer first");
  assert.match(l, /nie «Du meinst …»/, "rule 1: no «Du meinst»");
  assert.match(l, /Kein Lob nach einer falschen, halben oder sehr kurzen Antwort: kein «super», kein «gut verstanden», kein «genau»/, "rule 2: no praise after weak");
  assert.match(l, /höchstens EINEN Deutschfehler/, "rule 3: one German correction per turn");
  assert.match(l, /auch Prüfungsfragen im Lernen stellst du in der du-Form/, "rule 4 (rule 6 override): du in Lernen");
  assert.match(b, /In diesem Prüfungsblock bist du Prüfer und sprichst ihn mit Sie an/, "block keeps Sie");
  assert.match(l, /nie vorlesen, nie wörtlich übernehmen/, "rule 5: paraphrase");
  assert.ok(l.length >= 300, "one ≥300-char line → punktKompakt sends it once per connection");
  assert.ok(!l.includes("\n"));
  const L = neuerLernState(REGELN); const plan = [punkt(1, "tanim", "a"), punkt(2, "pruefungsblock", "b")];
  lernplanSetzen(L, plan, "", T0);
  assert.ok(plan[0].text.includes(DALGA5_REGELN_KOPF) && plan[0].text.includes("du-Form") && plan[1].text.includes("mit Sie an"));
  const L0 = neuerLernState(REGELN_VOR_DALGA5); const plan0 = [punkt(1, "tanim", "a")];
  lernplanSetzen(L0, plan0, "", T0); assert.ok(!plan0[0].text.includes(DALGA5_REGELN_KOPF), "flag off: unchanged");
});

Deno.test("phase 2 (K5): gate reasons reach the model framed as internal + to paraphrase; the III gate asks du-form in Lernen", async () => {
  const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "tanim", "t2")], { regeln: REGELN });
  s.runde();
  const r = await s.abschliessen({ status: "unsicher" });
  assert.equal(r.abgelehnt, true);
  assert.ok(String(r.grund).startsWith(GRUND_RAHMEN));
  const a = sitzung([punkt(1, "tanim", "t1"), punkt(2, "tanim", "t2")], { regeln: REGELN_VOR_DALGA5 });
  a.runde();
  assert.ok(!String((await a.abschliessen({ status: "unsicher" })).grund).startsWith(GRUND_RAHMEN), "flag off: unchanged");
});

Deno.test("phase 2 (K4): praise anywhere in the turn after a weak answer → note (900321ea lines 56, 111); no note for a neutral correction or a full answer", () => {
  assert.equal(lobImTurn(Z[55].replace(/^Max: /, "")), "super beschrieben");
  assert.equal(lobImTurn("Mhm, Sie haben die Gewaltenteilung mit Montesquieu richtig benannt und das Vetorecht erklärt."), "richtig benannt");
  assert.ok(lobImTurn("Okay. Du hast also gut verstanden, wie das läuft. Wollen wir weitermachen?"));
  assert.ok(lobImTurn("Das ist eine Frage. Genau, und dann?"), "mid-turn «Genau» after a sentence");
  assert.equal(lobImTurn("Nicht ganz. Der Kongress überstimmt das Veto mit zwei Dritteln. Was passiert dann?"), null);
  assert.equal(lobImTurn("Richtig ist: der Präsident hat das Veto."), "Richtig");
  const schwach = Z[108].replace(/^Suat: /, ""); // «dann prüft das oberste Gericht, weil jeder Pressefreiheit hat.»
  assert.ok(schwacheAntwort(schwach));
  assert.match(lobNachSchwach("Du hast den Ablauf gut beschrieben. Wie geht es weiter?", schwach)!, /^\(Regie-Notiz, nicht vorlesen: Du hast eben gelobt/);
  assert.equal(lobNachSchwach("Du hast den Ablauf gut beschrieben.", Z[91].replace(/^Suat: /, "")), null, "a 159-word answer is not weak");
  assert.equal(lobNachSchwach("Okay. Was fehlt noch?", schwach), null);
});

// ---- DALGA 5 phase 3 (2026-12-13) -----------------------------------------------------------------------------------------------
import { aufgeschobeneKarteVorEnde, maxText as maxTextNur, VORAB_NOTIZ, vorabNotiz } from "../apps/web/lib/lern-ablauf.ts";

Deno.test("K4 phase 3: «Wegen die Kontrolle.» → the pre-note goes out BEFORE MAX's turn (once per turn); a 159-word answer gets none; old rules none", () => {
  for (const [regeln, erwartet] of [[REGELN_VOR_DALGA5, false], [REGELN, true]] as const) {
    const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "tanim", "t2")], { regeln });
    s.runde(Z[91].replace(/^Suat: /, "")); // long answer
    assert.equal(vorabNotiz(s.L), null, "159 words: no note");
    s.runde("Wegen die Kontrolle.");
    const n = vorabNotiz(s.L);
    if (!erwartet) { assert.equal(n, null, "old rules: nothing"); continue; }
    assert.equal(n, VORAB_NOTIZ);
    assert.match(n!, /NICHT mit «genau»/);
    assert.equal(vorabNotiz(s.L), null, "once per turn (chunked transcript)");
    // MAX has started → too late, nothing (page: the timer fires after MAX's first transcript chunk)
    s.runde("Wegen die Kontrolle.");
    maxTextNur(s.L, "Mhm");
    assert.equal(vorabNotiz(s.L), null);
  }
});

Deno.test("K4 phase 3: a turn that repeats his previous answer gets the pre-note even if it is long", () => {
  const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "tanim", "t2")], { regeln: REGELN });
  const a = "Der Präsident kann ein Veto einlegen und der Kongress kann das Veto mit Zweidrittelmehrheit in beiden Kammern überstimmen, das ist Kontrolle.";
  s.runde(a); vorabNotiz(s.L);
  s.runde(a);
  assert.equal(vorabNotiz(s.L), VORAB_NOTIZ);
  s.runde("Das Gericht prüft Gesetze auf ihre Verfassungsmässigkeit, zum Beispiel Marbury gegen Madison im Jahr achtzehnhundertdrei, das war der Anfang.");
  assert.equal(vorabNotiz(s.L), null, "a new long answer: no note");
});

Deno.test("K2 phase 3 (1b open point): the session ends while the Prüfungsblock is still running → the deferred card is shown before sitzung_abschliessen; on HIS wish it goes into the record", async () => {
  const mk = () => sitzung([punkt(1, "tanim", "t1"), punkt(2, "pruefungsblock", "b1")], { regeln: REGELN, verdicts: [{ urteil: "falsch", grund: "x" }, { urteil: "falsch", grund: "x" }] });
  const s = mk();
  for (let i = 0; i < 5; i++) s.runde();
  await s.abschliessen({ status: "unsicher" });
  assert.equal(s.L.plan[s.L.idx].art, "pruefungsblock");
  assert.equal(s.L.karteAufgeschoben, "Kern 1 ist richtig.", "pending while the block runs — before phase 3 a session end here lost it");
  const k = aufgeschobeneKarteVorEnde(s.L, s.deps());
  assert.ok(k && k.ok === false, "sitzung_abschliessen refused once");
  assert.match(String(k!.hinweis), /sitzung_abschliessen noch einmal/);
  assert.match(s.tr, /\[Bildschirm: Richtig ist — [^\]]*Kern 1 ist richtig\./);
  assert.equal(s.L.karte, "offen");
  assert.equal(s.L.karteAufgeschoben, undefined);
  assert.equal(aufgeschobeneKarteVorEnde(s.L, s.deps()), null, "second call closes");
  // his wish: never refused, the card is written into the session record
  const w = mk();
  for (let i = 0; i < 5; i++) w.runde();
  await w.abschliessen({ status: "unsicher" });
  assert.equal(aufgeschobeneKarteVorEnde(w.L, w.deps(), { wunsch: true }), null);
  assert.match(w.tr, /Richtig ist \(aufgeschoben, nicht mehr gezeigt — Zusammenfassung\) — Kern 1 ist richtig\./);
  // old rules: never deferred, nothing to show
  const o = sitzung([punkt(1, "tanim", "t1")], { regeln: REGELN_VOR_DALGA5 });
  assert.equal(aufgeschobeneKarteVorEnde(o.L, o.deps()), null);
});

Deno.test("K2 phase 3: the Prüfungsblock is the LAST Punkt and finishes → the card comes with the final close (plan end)", async () => {
  const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "pruefungsblock", "b1")], { regeln: REGELN, verdicts: [{ urteil: "falsch", grund: "x" }, { urteil: "falsch", grund: "x" }, { urteil: "richtig", grund: "" }] });
  for (let i = 0; i < 5; i++) s.runde();
  await s.abschliessen({ status: "unsicher" });
  for (let i = 0; i < 5; i++) s.runde("Eine lange Blockantwort mit vielen Wörtern über die Gewaltenteilung, das Veto, den Kongress und das Gericht, mit Beispiel aus der Geschichte.");
  let r = await s.abschliessen({ status: "unsicher", stufe: "III" });
  for (let k = 0; k < 5 && !r.fertig; k++) { s.runde("Noch ein Satz zur Gewaltenteilung und zum Veto des Präsidenten, den der Kongress überstimmen kann."); r = await s.abschliessen({ status: "unsicher", stufe: "III" }); }
  assert.ok(r.fertig);
  assert.equal(s.L.karteAufgeschoben, undefined);
  assert.match(s.tr, /\[Bildschirm: (?:Richtig ist|Kurzfassung) — [^\]]*Kern 1 ist richtig\./);
});

// ---- DALGA 5 phase 4 (2026-12-13): block state on the page, card summary, early close, order, tool name -------------------------
import {
  BLOCK_VOLL_NOTIZ, blockFragenTeilen, blockRelayNotiz, blockVorabNotiz, karteKurzfassung, maxText as mt4, prueferEingabe as pe4, punktSchluessel,
  sitzungLaeuftSatz, WERKZEUG_LAUT,
} from "../apps/web/lib/lern-ablauf.ts";

const ETH = "Wie kam es zur amerikanischen RevoluNon? Was sind die Kerninhalte der amerikanischen Verfassung? Was ist sonst noch ein wichNges Merkmal einer DemokraNe? (Gewaltenteilung) Erklären Sie die Gewaltenteilung in der USA.";
const blockPunkt = (nr: number, unit: string) => punkt(nr, "pruefungsblock", unit, {
  titel: "Prüfungsblock: Der Verfassungskonvent — Gewaltenteilung",
  text: `PUNKT ${nr} — Prüfungsblock\nABLAUF (PRÜFUNGSBLOCK — jetzt bist du Prüfer): (1) kündige in einem Satz an: «Jetzt machen wir es wie in der Prüfung.»; (2) stell die PRÜFUNGSFRAGE …\nPRÜFUNGSFRAGE (ETH-Prüfungsprotokoll): ${ETH}\nLANGANTWORT-FRAGE: Erzählen Sie mir alles, was Sie über den Konvent wissen — etwa 2 Minuten am Stück.\nREDEPLAN / ERWARTET (nur für dich): heute ≈ 250+ Wörter zusammenhängend (≈ 2 Min.), gegliedert. Inhaltlich: Also, der Verfassungskonvent trat 1787 in Philadelphia zusammen. Der alte Bund durfte keine Steuern erheben. Die Macht wurde in drei Gewalten geteilt. Neun von dreizehn Staaten genügten.\nNACHFRAGEN (steigend): Nennen Sie ein Beispiel dafür, wie eine Gewalt die andere bremst. → Begründen Sie, warum die Verfassung nicht Einstimmigkeit verlangte.`,
});
const LANG = "Also der Konvent trat 1787 in Philadelphia zusammen, weil der alte Bund keine Steuern erheben durfte, und Madison brachte den Virginia-Plan ein, dann teilte man die Macht in Legislative, Exekutive und Judikative, der Senat kam aus dem Kompromiss mit den kleinen Staaten, und neun von dreizehn Staaten mussten zustimmen, danach stritten Föderalisten und Antiföderalisten, und 1791 kam die Bill of Rights.";

Deno.test("phase 4 K2: a stacked ETH PRÜFUNGSFRAGE becomes ONE question; the rest is kept in the record for a later block", () => {
  assert.deepEqual(blockFragenTeilen(ETH).length, 4);
  const s = sitzung([punkt(1, "tanim", "e8:tanim"), blockPunkt(2, "e8:kern")], { regeln: REGELN });
  const b = s.L.plan[1];
  // the question that fits the Punkt (title «… Gewaltenteilung») is kept — not blindly the first («Wie kam es zur … Revolution?»)
  assert.match(b.text, /PRÜFUNGSFRAGE \(ETH-Prüfungsprotokoll\): Erklären Sie die Gewaltenteilung in der USA\.\n/);
  assert.doesNotMatch(b.text, /Was sind die Kerninhalte|Wie kam es zur/);
  assert.equal(s.L.blockRestFragen?.length, 3);
  const alt = sitzung([punkt(1, "tanim", "e8:tanim"), blockPunkt(2, "e8:kern")], { regeln: REGELN_VOR_DALGA5 });
  assert.match(alt.L.plan[1].text, /Was sind die Kerninhalte/, "old rules: unchanged");
});

Deno.test("phase 4 K1/K2: relay forced MID-BLOCK → the new connection gets the block POSITION (no script, no restart); restart / double «beendet» / stacked questions are caught; cap 1+2; Prüfer grades the stored question", async () => {
  const s = sitzung([blockPunkt(1, "e8:kern"), punkt(2, "tanim", "t2")], { regeln: REGELN, verdicts: [{ urteil: "teilweise", grund: "" }] });
  assert.equal(s.L.plan[s.L.idx].art, "pruefungsblock");
  // block: question → answer → Langantwort question → Langantwort
  s.runde("Wegen den Steuern, die Kolonien wollten keine Steuern ohne Vertretung zahlen und haben sich deshalb unabhängig erklärt.", "Jetzt machen wir es wie in der Prüfung. Wie kam es zur amerikanischen Revolution?"); // an «equivalent» question MAX chose
  s.runde(LANG, "Danke. Erzählen Sie mir jetzt alles, was Sie über den Konvent wissen — Sie haben etwa zwei Minuten.");
  mt4(s.L, "Mhm."); // MAX starts → his Langantwort turn is booked
  const b = s.L.block!;
  assert.equal(b.frage, "Wie kam es zur amerikanischen Revolution?", "the question MAX ASKED is stored");
  assert.match(b.langFrage ?? "", /Erzählen Sie mir jetzt alles/);
  assert.ok(b.frageGestellt && /Steuern ohne Vertretung/.test(b.frageAntwort) && b.langGefragt && /Virginia-Plan/.test(b.langText), JSON.stringify(b));
  // RELAY HERE
  const n = blockRelayNotiz(s.L)!;
  assert.match(n, /MITTEN im Prüfungsblock/);
  assert.match(n, /fang ihn NICHT neu an/);
  assert.match(n, /«Wie kam es zur amerikanischen Revolution\?» — schon gestellt und beantwortet/);
  assert.match(n, /Langantwort gegeben/);
  assert.match(n, /Nachfragen 0 von 2/);
  assert.match(n, /Nachfrage 1 von 2/);
  assert.match(n, /Die Lernsitzung läuft weiter/);
  assert.doesNotMatch(n, /Jetzt machen wir es wie in der Prüfung|kündige in einem Satz an|ABLAUF/, "the block script (step 1 = announce) is NOT resent");
  // old rules: no position note → the page resends the full Punkt text, whose step (1) announces the block again
  const o = sitzung([blockPunkt(1, "e8:kern")], { regeln: REGELN_VOR_DALGA5 });
  assert.equal(blockRelayNotiz(o.L), null);
  assert.match(o.L.plan[0].text, /kündige in einem Satz an: «Jetzt machen wir es wie in der Prüfung\.»/);
  // the new connection restarts anyway → caught (marker + note), once per turn
  const e1 = mt4(s.L, "Jetzt machen wir es wie in der Prüfung. Wie kam es zur amerikanischen Revolution?");
  assert.ok(e1.marken.some((m) => /Neustart verhindert/.test(m)) && e1.notizen.some((x) => /Fang NICHT neu an/.test(x.text)));
  // follow-up 1 (one question), then a stacked turn → marker
  s.runde("Der Präsident kann mit dem Veto ein Gesetz stoppen, und der Kongress kann das Veto überstimmen.", "Nennen Sie ein Beispiel dafür, wie eine Gewalt die andere bremst.?");
  const e2 = mt4(s.L, "Gut. Warum brauchte man nicht alle Staaten? Und was hat das mit dem Föderalismus zu tun?");
  assert.ok(e2.marken.some((m) => /2 Fragen in einem Zug/.test(m)), JSON.stringify(e2.marken));
  assert.equal(s.L.block!.nachfragen, 1);
  // his answer to follow-up 2 → before MAX's next turn: the close note, once
  s.tr; // (transcript continues)
  const L = s.L; L.sonSprecher = "max";
  const { userText: ut, userTurnEnde: ute } = await import("../apps/web/lib/lern-ablauf.ts");
  ut(L, "Weil ein einzelner Staat sonst alles blockieren könnte."); ute(L);
  assert.equal(blockVorabNotiz(L), BLOCK_VOLL_NOTIZ);
  assert.equal(blockVorabNotiz(L), null, "once");
  assert.ok(L.block!.voll);
  // «beendet» once
  assert.equal(mt4(L, "Dieser Prüfungsblock ist beendet. Zurück zum Du.").marken.filter((m) => /zum zweiten Mal/.test(m)).length, 0);
  L.sonSprecher = "user"; L.userTurns += 1;
  assert.ok(mt4(L, "Wir wechseln jetzt wieder zum Du. Dieser Prüfungsblock ist beendet.").marken.some((m) => /zum zweiten Mal/.test(m)));
  // Prüfer: the stored question and its answer + the Langantwort — not the stacked ETH rest, not the follow-ups
  const e = pe4(s.tr, L.plan[L.idx], undefined, { blockFrage: true, block: L.block });
  // faz4 sim: the Konvent-Langantwort was graded against the Revolution question («falsch») — each answer against ITS question
  assert.match(e.inhalt, /bewerte JEDE Antwort an IHRER Frage .*PRÜFUNGSFRAGE DES BLOCKS: Wie kam es zur amerikanischen Revolution\? · LANGANTWORT-FRAGE: .*Erzählen Sie mir jetzt alles/);
  assert.doesNotMatch(e.inhalt, /Was sind die Kerninhalte/);
  assert.equal(e.fragen[0], "Wie kam es zur amerikanischen Revolution?"); assert.match(e.fragen[1], /Erzählen Sie mir jetzt alles/);
  assert.match(e.antworten[0], /Steuern ohne Vertretung/); assert.match(e.antworten[1], /Virginia-Plan/);
  // hard cap: the block closes now even with a short Langantwort (no «Langantwort fehlt» refusal → no more questions)
  const r = await s.abschliessen({ status: "unsicher", stufe: "III" });
  assert.ok(!r.abgelehnt, JSON.stringify(r).slice(0, 300));
  assert.equal(L.block!.schluessel, punktSchluessel(blockPunkt(1, "e8:kern")));
});

Deno.test("phase 4: early close while Punkte are open is caught; at the plan end it is not; every relay note says the session goes on", () => {
  const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "tanim", "t2")], { regeln: REGELN });
  s.runde();
  const e = mt4(s.L, "Mach dir keine Sorgen, wir machen das nächste Mal genau da weiter. Für heute ist Schluss. Als Kollegen können wir jetzt gern noch quatschen, wenn du magst?");
  assert.ok(e.marken.some((m) => /Abschluss zu früh — noch 2 Punkte offen/.test(m)));
  assert.match(e.notizen.map((x) => x.text).join(" "), /NICHT zu Ende/);
  assert.match(sitzungLaeuftSatz(s.L), /noch 2 von 2 Punkten offen — KEINE Bilanz/);
  s.L.planFertig = true; s.L.sonSprecher = "user"; s.L.userTurns += 1;
  assert.equal(mt4(s.L, "Für heute ist Schluss.").marken.filter((m) => /zu früh/.test(m)).length, 0);
  assert.equal(sitzungLaeuftSatz(s.L), "");
  const o = sitzung([punkt(1, "tanim", "t1")], { regeln: REGELN_VOR_DALGA5 }); o.runde();
  assert.equal(mt4(o.L, "Für heute ist Schluss.").marken.filter((m) => /zu früh/.test(m)).length, 0, "old rules: off");
});

Deno.test("phase 4 card: a Musterantwort/REDEPLAN becomes a 2–3 sentence on-screen summary (nothing read aloud, full text in the record); only ONE short sentence is read aloud; «steht nicht auf dem Bildschirm» is caught", async () => {
  const red = "heute ≈ 250+ Wörter zusammenhängend (≈ 2 Min., ohne Unterbrechung; Ziel im Examen ≈550 Wörter / 4–5 Min.), gegliedert. Inhaltlich: Also, der Verfassungskonvent trat 1787 in Philadelphia zusammen. Der Grund war einfach und finanziell. Der alte Bund durfte keine Steuern erheben. Er konnte deshalb Soldaten und Schulden nicht bezahlen. 55 Delegierte aus den Staaten berieten monatelang.";
  const k = karteKurzfassung(red);
  assert.equal(k.vorlesen, false);
  assert.doesNotMatch(k.kurz, /heute ≈|Inhaltlich|^Also/);
  assert.ok(k.kurz.split(/(?<=[.!?])\s+/).length <= 3 && k.kurz.split(/\s+/).length <= 45, k.kurz);
  assert.deepEqual(karteKurzfassung("Kern 1 ist richtig."), { vorlesen: true, kurz: "Kern 1 ist richtig." });
  // through the real close: block Punkt rated «teilweise» → summary, record, no «Lies den Satz»
  const s = sitzung([blockPunkt(1, "e8:kern"), punkt(2, "tanim", "t2")], { regeln: REGELN, verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "x" }] });
  for (let i = 0; i < 4; i++) s.runde(LANG);
  let r = await s.abschliessen({ status: "unsicher", stufe: "III" });
  for (let i = 0; i < 4 && r.abgelehnt; i++) { s.runde(LANG); r = await s.abschliessen({ status: "unsicher", stufe: "III" }); }
  assert.match(s.tr, /\[Bildschirm: Kurzfassung — Der Verfassungskonvent trat 1787 in Philadelphia zusammen\./, s.tr.slice(-600));
  assert.match(s.tr, /\[Lernheft: Richtige Antwort vollständig — heute ≈ 250\+/);
  assert.doesNotMatch(String(r.naechster_punkt ?? r.hinweis), /Lies den Satz/);
  assert.notEqual(s.L.karte, "offen");
  const e = mt4(s.L, "Das steht leider nicht auf deinem Bildschirm. Lies bitte den Satz vor.");
  assert.ok(e.marken.some((m) => /steht nicht auf dem Bildschirm/.test(m)) && e.notizen.some((x) => /SEINE ANTWORT/.test(x.text)));
});

Deno.test("phase 4 order: «unsicher» Punkt followed by the Prüfungsblock of the SAME concept → no «Nochmal» round behind the block", async () => {
  const s = sitzung([punkt(1, "tanim", "e8:tanim"), blockPunkt(2, "e8:kern"), punkt(3, "tanim", "x:tanim"), punkt(4, "tanim", "y:tanim")], { regeln: REGELN, verdicts: [{ urteil: "falsch", grund: "x" }, { urteil: "falsch", grund: "x" }] });
  for (let i = 0; i < 4; i++) s.runde();
  await s.abschliessen({ status: "unsicher" });
  assert.equal(s.L.plan.filter((p) => p.titel.startsWith("Nochmal: ")).length, 0, s.L.plan.map((p) => p.titel).join(" | "));
  assert.match(s.tr, /Punkt 1 kommt im Prüfungsblock wieder — kein Nochmal/);
  const o = sitzung([punkt(1, "tanim", "e8:tanim"), blockPunkt(2, "e8:kern"), punkt(3, "tanim", "x:tanim"), punkt(4, "tanim", "y:tanim")], { regeln: REGELN_VOR_DALGA5, verdicts: [{ urteil: "falsch", grund: "x" }, { urteil: "falsch", grund: "x" }] });
  for (let i = 0; i < 4; i++) o.runde();
  await o.abschliessen({ status: "unsicher" });
  assert.equal(o.L.plan.findIndex((p) => p.titel.startsWith("Nochmal: ")), 3, "old: Nochmal right behind the block (faz3: Punkt 4 → «Punkt 3 Nochmal»)");
});

Deno.test("phase 4 K5: the page's real tool-name pattern catches faz3 Z.350 «(punkt_abschliessen: stufe=II, …)» — it can only mark it and apologise, the audio has played", () => {
  assert.ok(WERKZEUG_LAUT.test("(punkt_abschliessen: stufe=II, eigenes_beispiel=false, frage_id=[])"));
  assert.ok(WERKZEUG_LAUT.test("sitzung_abschliessen zusammenfassung: heute zwei Punkte"));
  assert.ok(!WERKZEUG_LAUT.test("Lass uns jetzt den Punkt abschliessen."));
  assert.ok(!WERKZEUG_LAUT.test("Bevor wir aber ganz abschliessen, machen wir noch einen Sprung."));
});

// ---- DALGA 5 phase 5 (2026-12-13): page vs sim mirror, late transcript guard, split-off questions scheduled -------------------------
import { blockVorabNotiz as bvn5, maxText as mt5, punktZeigen as pz5, userText as ut5, userTurnEnde as ute5, VORAB_MAX_RUHE_MS, vorabNotiz as vn5 } from "../apps/web/lib/lern-ablauf.ts";

Deno.test("phase 5: page.tsx calls the lib in the order the sim mirror does (static: user turn → pre-notes → userTurnEnde; MAX chunk with time; relay → block position; going_away → the same relay hook; deferred card before the simulation check)", async () => {
  const src = await Deno.readTextFile(new URL("../apps/web/app/call/page.tsx", import.meta.url));
  const at = (s: string) => { const i = src.indexOf(s); assert.ok(i >= 0, `missing in page.tsx: ${s}`); return i; };
  const u = at('event.t === "user_transcript_final"');
  assert.ok(u < at("userText(L, event.text, Date.now())") && at("userText(L, event.text, Date.now())") < at("vorabNotiz(L, Date.now())") && at("vorabNotiz(L, Date.now())") < at("blockVorabNotiz(L, Date.now())") && at("blockVorabNotiz(L, Date.now())") < at("if (userTurnEnde(L))"));
  assert.ok(at("const maxEff = maxText(L, event.text, Date.now())") > at('event.t === "assistant_transcript_final"'));
  const relay = at("const brn = blockRelayNotiz(L);");
  assert.ok(relay < at("${sitzungLaeuftSatz(L)}Ihr seid bei diesem Punkt"), "block position first, Punkt text only outside a block");
  const ga = at('event.code === "going_away"');
  assert.ok(src.slice(ga, ga + 600).includes('scheduleRelayRef.current?.(0, "going_away")'), "going_away → the same scheduleRelay → the same post-relay branch");
  assert.ok(at("aufgeschobeneKarteVorEnde(L, ablaufDepsRef.current(), { wunsch })") < at("simAbschlussPruefen(L, ablaufDepsRef.current())"));
  assert.ok(src.includes("WERKZEUG_LAUT.test(event.text)"));
});

Deno.test("phase 5: a late input transcript while MAX is already speaking (Live order: MAX chunk, then his chunk) gets NO pre-note; after MAX is quiet it does", () => {
  const s = sitzung([punkt(1, "tanim", "t1"), punkt(2, "tanim", "t2")], { regeln: REGELN });
  const t = 1_900_000_000_000;
  mt5(s.L, "Was macht der Präsident?", t); ut5(s.L, "Wegen die Kontrolle.", t + 2000); ute5(s.L);
  mt5(s.L, "Mhm, also…", t + 4000); // MAX starts
  ut5(s.L, "Ja.", t + 4300); ute5(s.L); // his late chunk opens a «turn» while MAX talks
  assert.equal(vn5(s.L, t + 4300 + 350), null, "MAX spoke 650 ms ago");
  assert.equal(bvn5(s.L, t + 4650), null);
  assert.ok(vn5(s.L, t + 4000 + VORAB_MAX_RUHE_MS + 1) !== null, "quiet → the note goes");
});

Deno.test("phase 5: the split-off protocol questions are SCHEDULED in the next block (as its first follow-up, cap 1+2 kept) and the rest stays on the block's row (frage_rest)", async () => {
  const b2 = { ...blockPunkt(3, "f9:kern"), titel: "Prüfungsblock: Zweites Thema", text: blockPunkt(3, "f9:kern").text.replace(/PRÜFUNGSFRAGE \(ETH-Prüfungsprotokoll\): [^\n]+/, "PRÜFUNGSFRAGE (ETH-Prüfungsprotokoll): Was war der Connecticut-Kompromiss?") };
  const s = sitzung([blockPunkt(1, "e8:kern"), punkt(2, "tanim", "t2"), b2], { regeln: REGELN, verdicts: [{ urteil: "teilweise", grund: "" }, { urteil: "teilweise", grund: "" }, { urteil: "richtig", grund: "" }] });
  assert.equal(s.L.blockRestFragen?.length, 3);
  for (let i = 0; i < 4; i++) s.runde(LANG);
  let r = await s.abschliessen({ status: "unsicher", stufe: "III" });
  for (let k = 0; k < 6 && s.L.idx === 0; k++) { s.runde(LANG); r = await s.abschliessen({ status: "unsicher", stufe: "III" }); }
  const row = s.L.results.filter((x) => x.unitId === "e8:kern" && x.status !== "abgelehnt").at(-1) as Record<string, unknown>;
  assert.equal((row.frage_rest as string[]).length, 3, JSON.stringify(row));
  for (let k = 0; k < 8 && s.L.plan[s.L.idx]?.unitId === "t2"; k++) { s.runde(); r = await s.abschliessen({ status: "unsicher", stufe: "III" }); }
  void r;
  const cur = s.L.plan[s.L.idx];
  assert.equal(cur.unitId, "f9:kern", s.L.plan.map((p) => p.unitId).join(" "));
  assert.match(cur.text, /NACHFRAGEN \(steigend\): (Was sind die Kerninhalte|Wie kam es zur|Was ist sonst noch)[^\n]* → Nennen Sie ein Beispiel/);
  assert.match(s.tr, /Protokollfrage aus einem früheren Block eingeplant/);
  assert.equal(s.L.blockRestFragen?.length, 2);
  void pz5;
});

Deno.test("phase 5: two STACKED blocks — the first block gets no question of the second (not taught yet); the second gets one of the first", async () => {
  const b2 = { ...blockPunkt(3, "f9:kern"), titel: "Prüfungsblock: Zweites Thema" };
  const s = sitzung([blockPunkt(1, "e8:kern"), punkt(2, "tanim", "t2"), b2], { regeln: REGELN, verdicts: Array.from({ length: 12 }, () => ({ urteil: "teilweise", grund: "" })) });
  assert.equal(s.L.blockRestFragen?.length, 6, JSON.stringify(s.L.blockRestFragen));
  assert.doesNotMatch(s.tr, /Protokollfrage aus einem früheren Block eingeplant/, "block 1 must not take block 2's questions");
  for (let k = 0; k < 8 && s.L.idx === 0; k++) { s.runde(LANG); await s.abschliessen({ status: "unsicher", stufe: "III" }); }
  for (let k = 0; k < 8 && s.L.plan[s.L.idx]?.unitId === "t2"; k++) { s.runde(); await s.abschliessen({ status: "unsicher", stufe: "III" }); }
  assert.equal(s.L.plan[s.L.idx].unitId, "f9:kern");
  const m = /Protokollfrage aus einem früheren Block eingeplant — ([^\]]+)\]/.exec(s.tr);
  assert.ok(m && s.L.blockRestFragen!.every((x) => x.frage !== m[1]));
  assert.equal(s.L.blockRestFragen!.filter((x) => x.von.startsWith("e8")).length, 2);
});
