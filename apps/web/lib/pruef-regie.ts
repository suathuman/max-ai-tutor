/* PRÜFUNGS-REGIE (dalga2, 2026-12-02) — client-side state for the oral-exam simulation (kind «pruefung»).
 *
 * Why: the exam prompt already says «vier Nachfragen tief» and lists the real questions, and MAX still stopped at depth 1–2, never
 * escalated past AFB I/II and ended the exam after 9–24 turns (MAX-SIM pilot2, n=1/cell). Prompt rules are the weakest lever on a
 * 25–45k-token prompt, so the CLIENT tracks the state (which Hauptfrage, how deep, how much time is left) and sends ONE short
 * Regie-Notiz after every MAX turn, i.e. right before the candidate answers — the same channel the Lernen gates use.
 *
 * Pure module (no React, no DOM, no network): imported by app/call/page.tsx AND by the MAX-SIM harness (tools/max-sim/session.mjs),
 * so what is measured is what ships. Everything is switchable (RegieOpts) so every mechanism can be measured on its own.
 */

/** minutes at which the screen clock reports to the model (page.tsx uhrTick; moved here so the harness sends the SAME notes) */
export const UHR_MELDUNGEN = [5, 10, 15, 18, 20];

export type UhrNotiz = { marker: string; text: string; ende: boolean };
/** the Regie-Notiz for the clock report `faellig` (a value of UHR_MELDUNGEN) — the exact strings page.tsx used to inline. */
export function uhrNotiz(faellig: number, pruefungMin: number): UhrNotiz {
  const marker = `\n[Bildschirm: Prüfungszeit ${faellig} von ${pruefungMin} Minuten]`;
  if (faellig >= pruefungMin) {
    return { marker: marker + "\n[Bildschirm: Prüfungszeit um]", ende: true,
      text: `(Regie-Notiz, nicht vorlesen: Prüfungszeit: ${pruefungMin} von ${pruefungMin} Minuten — die Prüfung ist um. Lass ihn den Satz beenden, dann «Danke, das war's von unserer Seite.» Danach raus aus der Rolle: die Rückmeldung wie im Ablauf (keine Note). Danach sitzung_abschliessen.)` };
  }
  const rest = pruefungMin - faellig;
  const was = faellig === 10 ? " Halbzeit: ist das Gebiet ausgeschöpft oder hängt er fest, wechsle jetzt das Gebiet (im Sprachfach: zu einem anderen Werk seiner Liste)."
    // round 6: the r5 minute-18 note was spoken once as «(Regie-Notiz: Minute 18 gemeldet. Noch eine Nachfrage, nichts Neues mehr anfangen.)» — the old
    // wording («Noch EINE Hauptfrage oder die letzte Nachfrage — nichts Neues mehr anfangen») was a sentence an examiner can say to the candidate as-is.
    // Same meaning, now addressed to MAX about «ihm» (third person) and with an explicit «do not announce it».
    : faellig === 18 ? " Für dich als Prüfer heisst das: Du stellst ihm höchstens noch eine Hauptfrage oder deine letzte Nachfrage und fängst kein neues Gebiet mehr an; beenden darfst du die Prüfung erst, wenn die Uhr die 20 meldet. Kündige ihm davon nichts an."
    : " Teil dir die Zeit so ein, dass bis Minute 20 geprüft wird.";
  return { marker, ende: false, text: `(Regie-Notiz, nicht vorlesen: Prüfungszeit: ${faellig} von ${pruefungMin} Minuten — noch ${rest}.${was} Nicht unterbrechen, wenn er gerade spricht.)` };
}

// ---- helpers ------------------------------------------------------------------------------------------------------------------
const STOP = new Set("der die das den dem des ein eine einen einem einer und oder aber auch noch nur mal doch dann also jetzt wie was warum wieso weshalb welche welcher welches wer wo wenn weil dass ist sind war waren wird werden hat haben kann können sie ihr ihre ihren mir mich dir dich sich bitte nach von mit für auf aus bei zum zur zu im in an am um über unter vor als bis durch gegen ohne".split(" "));
const toks = (s: string): string[] => s.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(en|er|e|n|s|es|em)$/u, ""));
const anteil = (a: string[], b: string[]): number => { const B = new Set(b); if (!a.length) return 0; let n = 0; for (const x of new Set(a)) if (B.has(x)) n++; return n / new Set(a).size; };
const saetze = (t: string): string[] => t.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
const kuerzen = (s: string, n: number): string => { const t = s.replace(/\s+/g, " ").trim(); return t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, "") + " …"; };

/** a question that is asked at all (a «?» or a typical exam imperative) */
const BEFEHL = /\b(erkl[äa]r\w*|erz[äa]hl\w*|beschreib\w*|nenn\w*|vergleich\w*|begr[üu]nd\w*|beurteil\w*|erl[äa]ut\w*|diskutier\w*|stellen sie sich vor|ordnen sie|bewerten sie|skizzier\w*|leiten sie)\b/i;
export const hatFrage = (t: string): boolean => saetze(t).some((s) => s.endsWith("?") || BEFEHL.test(s));
/** a spoken goodbye = the examiner ends the exam */
export const ENDE_GESAGT = /(danke,? das war'?s|das war'?s von unserer seite|wir sind am ende|prüfer ist weg|damit (sind wir|ist die prüfung) (am ende|beendet|vorbei)|ende der prüfung|ich beende (die|unsere) prüfung)/i;
const WECHSEL = /^\W*(jetzt|machen wir|nächste|kommen wir|zum abschluss|wechseln wir|weiter geht|gehen wir|nun zu|als nächstes|zur nächsten|ein anderes thema|themenwechsel|wenden wir uns|betrachten wir|schauen wir|wir kommen|auf ihrem bildschirm|zum thema|zu einem anderen)/i;
/** a new Hauptfrage is announced: one of the first two sentences starts with a topic-change opener («Mhm. Kommen wir zu …») */
const wechselt = (t: string): boolean => saetze(t).slice(0, 2).some((x) => WECHSEL.test(x));

// ---- the questions of the prompt -----------------------------------------------------------------------------------------------
export type PFrage = { id: string; frage: string; real: boolean; mandatory: boolean; gestellt: boolean };

/** «### Punkt n/N — Prüfungsfrage: …» + «PRÜFFRAGE (…): …» blocks (mandatory) and the real SBFI/ETH items of the «FRAGEN ZUM THEMA» list. */
export function pruefFragenAus(prompt: string): PFrage[] {
  const out: PFrage[] = []; const seen = new Set<string>();
  const add = (frage: string, real: boolean, mandatory: boolean) => {
    const f = frage.replace(/\s+/g, " ").trim(); if (f.length < 20) return;
    const k = toks(f).slice(0, 12).join(" "); if (seen.has(k)) return; seen.add(k);
    out.push({ id: `${mandatory ? "p" : "r"}${out.length + 1}`, frage: f, real, mandatory, gestellt: false });
  };
  for (const m of prompt.matchAll(/^### Punkt \d+\/\d+ — Prüfungsfrage: (.+)$/gm)) add(m[1], false, true);
  if (!out.length) for (const m of prompt.matchAll(/^PRÜFFRAGE(?: \([^)]*\))?:\s*(.+)$/gm)) add(m[1], false, true);
  for (const m of prompt.matchAll(/^- \[([^\]]*)\]\s*(.+)$/gm)) {
    const label = m[1];
    if (/(SBFI|Matura-Aufgabe|ETH-Prüfungsprotokoll|ETH-Protokoll)/i.test(label) && !/KI-generiert|ANDERES Thema/i.test(label)) add(m[2], true, false);
  }
  return out;
}

// ---- real questions as standalone oral units (round 2, M4) -------------------------------------------------------------------
/** `fall` = a case unit (I-wirtschaft): a short case stem from the item's own text + its question — MAX reads the case first, then asks */
export type RealUnit = { id: string; frage: string; item: number; gestellt: boolean; angeboten: number; fehl: number; fall?: boolean };
const OPERATOR = /^(erkl[äa]ren|beschreiben|begr[üu]nden|nennen|vergleichen|beurteilen|erl[äa]utern|berechnen|geben sie|wie|was|warum|wieso|weshalb|welche[rsnm]?|woher|wodurch|wozu|inwiefern|wann|wo|wor[a-z]+|zeigen sie|ist|sind|hat|haben|kann|k[öo]nnen|gibt|nennen sie)\b/i;
const KONTEXTABHAENGIG = /(\b(oben|unten|folgend\w*|obig\w*|untenstehend\w*|nachfolgend\w*|abbildung|tabelle|skizze|grafik|diagramm|genannt\w*|gegeben\w*|reihenfolge|dazu|daraus|damit|dabei|hierzu|diesem|dieser|dieses|diese[nr]?|seine[mnrs]?|seiner|ihrer|ihre[mnrs]?|ihre antwort|das was|folie|im text|handelt es sich|damals|skizzier\w*|zeichn\w*|ergänz\w*|kreuz\w*|markier\w*|aufgabe \d|geben sie an,? ob|phase [a-m])\b|^(muss|soll|und|oder|aber|dann|also|um welche|worum|geben sie)\b|\[|[|→_]|\b[a-m]\.?\))/i;
const DU_ZU_SIE: [RegExp, string | ((m: string) => string)][] = [[/\bkannst du\b/gi, "können Sie"], [/\bwei(ss|ß)t du\b/gi, "wissen Sie"], [/\bhast du\b/gi, "haben Sie"], [/\bbist du\b/gi, "sind Sie"], [/\bkennst du\b/gi, "kennen Sie"], [/\bw[üu]rdest du\b/gi, "würden Sie"], [/\bkönntest du\b/gi, "könnten Sie"], [/\bwillst du\b/gi, "wollen Sie"], [/\bsiehst du\b/gi, "sehen Sie"], [/\bdir\b/gi, "Ihnen"], [/\bdein(e[nmrs]?)?\b/gi, (m) => "Ihr" + m.slice(4)]];
// G-real (2026-12-04): measured on the local real-task corpus (uzh-prep exam_tasks_v2 + eth_sozlu + paper tasks; hand-labelled, scratch
// max-acik-2026-12-04/G-real): only 0.12–0.43 of the extracted units were standalone oral questions (wirt 0.12, gesch 0.35, geo 0.43, bio 0.31,
// chem 0.40) — case-study sub-questions that need the case («Kann Benno …», «Nennen Sie den entsprechenden Gesetzesartikel»), fragments, OCR.
// A rule blacklist reached at most ~0.5 (the rest is semantic: «Welchen Einfluss hat der Druck auf die Kohlenmonoxid-Ausbeute?» — which
// reaction?). So: the text repairs below + a VETTED list (`GEPRUEFT`, generated block at the end of this file): a unit is offered only if its normalised text was judged
// standalone by two independent raters. Unknown text yields no unit (the Regie then simply offers none).
const ABK = /(?:\b(?:bzw|sog|ca|evtl|vgl|Nr|Art|Abs|usw|etc|resp|inkl|bspw|Jh|Jahrh|St|Dr|Prof|z\.\s?B|u\.\s?a|d\.\s?h|v\.\s?a|o\.\s?ä)|(?:^|\s)\d{1,2})\.$/;
/** sentences that do not end after an ordinal («des 2. Weltkriegs») or an abbreviation («sog. Dritte Welt») */
const saetzeTreu = (t: string): string[] => {
  const out: string[] = [];
  for (const s of t.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/)) { if (out.length && ABK.test(out[out.length - 1])) out[out.length - 1] += " " + s; else out.push(s); }
  return out.map((s) => s.trim()).filter(Boolean);
};
/** «8. », «b) », «Aufgabe 2: » and an unclosed opening quote off the start of a sentence */
const ohneNummer = (t: string): string => t.trim().replace(/^(?:(?:Frage|Aufgabe \d+)\s*:?\s*|(?:[\d½\s]*\d|[a-z]|[ivx]+)[.)]\s+)+/i, "").replace(/^[«„]\s*(?=[^»“]*$)/, "").trim();
/** the oral shape of ONE real item: sentences ≥ 25 chars that end in «?» or start with an exam operator, context-free (no «oben/Tabelle/Abbildung/…»), parentheses and du-form removed.
 *  Context-dependent SBFI tasks (reorder A–M, tables) yield no unit — they cannot be asked aloud. NOT yet vetted: `realeEinheiten` keeps only vetted ones. */
export function mundlicheEinheiten(item: string): string[] {
  const roh = item.replace(/(\p{Ll})[NJ](\p{Ll})/gu, "$1ti$2") // ETH protocol OCR: the «ti» ligature came out as N/J («RevoluNon», «AkJvierung»)
    .replace(/(\p{L})- (?!(?:und|oder|bzw|sowie|bis)\b)(\p{L})/gu, "$1$2").replace(/(^|\s)\([^)]{0,200}\)/g, " ").replace(/\b\d+(\.\d+)*\s*(P|Pt|Punkte?)\b/g, " ")
    .replace(/^\s*\d+(\.\d+)*\s+/, "").replace(/\bPrüfer:\s*/g, "\n").replace(/[ \t]+/g, " ").replace(/ +([?.!,])/g, "$1");
  const out: string[] = []; const protokoll = /Prüfer:/.test(item); const teile = roh.split(/\n| (?=Prüfer:)/).flatMap((x) => saetzeTreu(x));
  for (let i = 0; i < teile.length; i++) {
    let x = ohneNummer(teile[i]);
    if (x.length < 25 || x.length > 260 || !(x.endsWith("?") || OPERATOR.test(x))) continue;
    for (const [re, rep] of DU_ZU_SIE) x = x.replace(re, rep as never);
    if (/\bdu\b/i.test(x) || /\ber\b/.test(x) || KONTEXTABHAENGIG.test(x) || (toks(x).length < 3 && x.length < 35)) continue;
    x = x.charAt(0).toUpperCase() + x.slice(1);
    x = x.replace(/\b(erklären|beschreiben|begründen|nennen|vergleichen|beurteilen|erläutern|berechnen|zeigen|geben) sie\b/gi, (m) => m.slice(0, -3) + "Sie");
    x = x.replace(/:\s*([.?!])$/, "$1").replace(/([.?!])\.+$/, "$1");
    if (!/[.?!]$/.test(x)) x += "."; if (/^(welche|wie|was|warum|wieso|weshalb|woher|wodurch|wozu|inwiefern)/i.test(x) && x.endsWith(".")) x = x.slice(0, -1) + "?";
    // a written task keeps the one sentence of context that precedes its question («Ursache ist eine Mutation …»)
    const davor = i > 0 && !protokoll ? ohneNummer(teile[i - 1]) : "";
    if (davor.length >= 30 && davor.length <= 170 && !/[?!]$/.test(davor) && !OPERATOR.test(davor) && !/^\p{Lu}\p{Ll}+ Sie\b/u.test(davor) && !/\d{3}|Hinweis|Antwort|Kurzformul/.test(davor) && !KONTEXTABHAENGIG.test(davor) && /\b(die|der|das|dem|den)\s+\p{Lu}/u.test(x) && davor.length + x.length < 330) x = `${davor} ${x}`;
    out.push(x);
  }
  return out;
}
/** the lookup key of a unit in the vetted list: lowercase letters and digits only (punctuation/spacing differences between DB and corpus) */
export const einheitSchluessel = (s: string): string => s.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "");
/** I-wirtschaft (2026-12-04): vetted CASE units (`GEPRUEFT_FALL`, generated block at the end of this file) of the real items whose text contains all
 *  of the unit's anchors (einheitSchluessel substrings of the source task). The prompt carries no source_ref (`- [label year] question_de`), so the
 *  anchors are the link; they are checked against the DB text (sbfi-soru-temiz > metin) AND the raw PDF text and must not match another task. */
export function fallEinheitenFuer(item: string): { frage: string; fall: boolean }[] {
  const k = einheitSchluessel(item);
  return GEPRUEFT_FALL.filter((e) => e.a.every((x) => k.includes(x))).map((e) => ({ frage: e.f, fall: e.fall }));
}
export function realeEinheiten(fragen: PFrage[]): RealUnit[] {
  const out: RealUnit[] = [];
  const gesehen = new Set<string>();
  fragen.filter((f) => f.real).forEach((f, item) => [...mundlicheEinheiten(f.frage).filter((u) => GEPRUEFT.has(einheitSchluessel(u))).map((u) => ({ frage: u, fall: false })), ...fallEinheitenFuer(f.frage)]
    .filter((u) => { const k = einheitSchluessel(u.frage); if (gesehen.has(k)) return false; gesehen.add(k); return true; })
    .slice(0, 3).forEach((u, j) => out.push({ id: `u${item + 1}.${j + 1}`, frage: u.frage, item, gestellt: false, angeboten: 0, fehl: 0, fall: u.fall })));
  return out;
}
/** how the note asks MAX to put the unit: a case unit is read out as a whole (case first, then the question), otherwise as one question */
const realWie = (u: RealUnit): string => u.fall ? "mit dem kurzen Fall davor (erst den Fall vorlesen, dann die Frage stellen), vollständig und in diesen Worten" : "als EINE Frage und in diesen Worten";
/** inclusive word list (≥ 2 letters, unstemmed, no stop words): «ER» counts, so a generic «Was können Sie mir über den Begriff X sagen?» is not «the ER question» */
const woerter = (s: string): string[] => s.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w));
/** MAX asked this unit if (almost all of a short unit | half of a long unit) of its words are in the turn (the measurement uses the same bar) */
export const einheitGefragt = (u: RealUnit, maxText: string): boolean => { const a = [...new Set(woerter(u.frage))], b = new Set(woerter(maxText)); if (!a.length) return false; return a.filter((w) => b.has(w)).length / a.length >= (a.length <= 5 ? 0.8 : 0.5); };
/** a loose paraphrase of the unit (MAX's own words): ≥ 3 shared content words and ≥ 30 % of the unit's (never counted as «asked» by the measure) */
export const einheitAehnlich = (u: RealUnit, maxText: string): boolean => { const a = [...new Set(woerter(u.frage))], b = new Set(woerter(maxText)); const n = a.filter((w) => b.has(w)).length; return n >= 3 && n / Math.max(1, a.length) >= 0.3; };
/** next unit: a different real item than the last one asked, shortest first (a short oral question beats a long task) */
function naechsteEinheit(S: RegieState): RealUnit | null {
  const offen = S.real.filter((u) => !u.gestellt); if (!offen.length) return null;
  const benutzt = new Set(S.real.filter((u) => u.gestellt || u.angeboten > 0).map((u) => u.item));
  const frisch = offen.filter((u) => !benutzt.has(u.item));
  return (frisch.length ? frisch : offen).sort((a, b) => a.frage.length - b.frage.length)[0];
}

// ---- state --------------------------------------------------------------------------------------------------------------------
export type RegieOpts = {
  /** depth + ladder + wrong-claim note after every MAX turn */
  tiefe: boolean;
  /** next Hauptfrage injected verbatim (real questions first) when the current one is exhausted */
  fragen: boolean;
  /** «Danke, das war's» before the clock ran out → note, the exam goes on */
  zeitgate: boolean;
  /** Nachfragen per Hauptfrage (the prompt says «vier tief») */
  tiefeZiel: number;
  /** round 2 (M4): at the next Hauptfrage boundary the client puts ONE real SBFI/ETH question (standalone oral unit, Sie-form) into the Regie-Notiz
   *  until this many were asked (0 = off). The prompt lists the real items but MAX never asked them (realInPromptAsked 0 in every round-1 run). */
  realQuota: number;
  /** round 2 (M1): a detected wrong claim (async verdict from `regieBehauptung`) is pinned: no topic change until MAX has questioned it */
  behauptung: boolean;
};
export const REGIE_AUS: RegieOpts = { tiefe: false, fragen: false, zeitgate: false, tiefeZiel: 4, realQuota: 0, behauptung: false };
// dalga2 round 1: zeitgate + tiefe (incl. frage_bewerten hold). `fragen` implemented but UNMEASURED → off.
// round 2 (MAX-SIM r2, n=4 per cell, pinned candidate model): realQuota 2 — real SBFI/ETH oral units asked per exam 0.0 → 2.0 on bio-gen-01 and on chem-atom2-01 (0.0 → 2.0 on
//   chem); cost: chem AFB-III share 0.23 → 0.09 (real tasks are mostly AFB I–II). The unit extractor was checked on 12 other subtopics: clean for biologie/chemie, JUNK for
//   case-study subjects (wirt-macro-01: narrative sentences, «Nennen Sie die entsprechenden Gesetzesartikel») → the quota is gated by subject (`regieOptsFuerFach`), REGIE_VOLL itself has 0.
// `behauptung` stays OFF: its post-hoc corrective does not raise the first-turn share (0.69 → 0.72, CI −0.16…+0.19) and doubles MAX turns; only the
//   UPPER-BOUND variant (check finished before MAX answers, i.e. a streamed transcript + server check the page does not have) reached 0.96. Not wired in page.tsx.
export const REGIE_VOLL: RegieOpts = { tiefe: true, fragen: false, zeitgate: true, tiefeZiel: 4, realQuota: 0, behauptung: false };
// G-real (2026-12-04): NOTE the round-2 «clean for biologie/chemie» above did not hold under the pre-registered criteria — hand labels over the
//   whole corpus: bio 0.31, chem 0.40 standalone. Now only vetted units are offered. A blind second rater confirmed the hand-labelled candidates
//   at geo 16/17, gesch 27/28, bio 40/43, chem 58/60, wirt 10/14 (κ 0.89); the list = units both judged standalone (no independent rate of the
//   intersection itself). geografie + geschichte pass the pre-registered gate (≥ 0.90 confirmed and ≥ 12 units) and are switched on;
//   wirtschaft_recht does NOT (case-study subject, 0.71) and stays at 0.
// I-wirtschaft (2026-12-04, scratch max-acik-2026-12-04/I-wirtschaft, pre-registered): wirtschaft_recht (incl. Vertiefung) gets CASE units
//   (`GEPRUEFT_FALL`: short case stem from the task's own text + its question, anchored to the item text). 85 hand-written candidates; blind second
//   rater confirmed 85/85 and called all 85 decoys dirty (40 = the same questions without their case); non-blind faithfulness pass dropped 2 → 83.
//   Cached wirt-macro-01 prompt: 1 unit (G-real) → 5 units from 3 items. ETH protocols have no Wirtschaft record. Switched on.
/** subjects whose real items yield vetted standalone oral questions (measured: biologie, chemie, geografie, geschichte, wirtschaft_recht) */
export const REAL_FAECHER = new Set(["biologie", "chemie", "geografie", "geschichte", "wirtschaft_recht"]);
export const regieOptsFuerFach = (fach: string | null | undefined): RegieOpts => ({ ...REGIE_VOLL, realQuota: fach && REAL_FAECHER.has(fach) ? 2 : 0 });

export interface RegieState {
  opts: RegieOpts; fragen: PFrage[]; pruefungMin: number;
  /** index into fragen of the Hauptfrage being worked on, -1 = none yet */
  aktuell: number; tiefe: number; maxTurns: number; notizen: number; fruehEnde: number;
  /** the next MAX question opens a new Hauptfrage (set when frage_bewerten was accepted) */
  neu: boolean;
  /** frage_bewerten counter per accepted Hauptfrage; `gehalten` = the early-advance hint went out for the current one */
  bewertet: number; gehalten: boolean;
  /** M4: standalone oral units of the real items; `angebot` = the unit put into the last note (until MAX asks it or it is given up) */
  real: RealUnit[]; angebot: RealUnit | null; realGefragt: number; realVerfehlt: number; /** offered unit asked in MAX's own words (not counted) */ realParaphrase: number;
  /** M1: the wrong claim of the candidate's last answer (verdict of the async check) */
  claim: Claim | null; claimNr: number; claimMahnungen: number; claimGehalten: number;
}
export type Claim = { stelle: string; /** first MAX turn after the claim has not been judged yet */ geprueft: boolean; mahnung: boolean; angesprochen: boolean; seit: number };
export function neuerRegieState(prompt: string, pruefungMin = 20, opts: Partial<RegieOpts> = {}): RegieState {
  const fragen = pruefFragenAus(prompt);
  return { opts: { ...REGIE_VOLL, ...opts }, fragen, pruefungMin, aktuell: -1, tiefe: 0, maxTurns: 0, notizen: 0, fruehEnde: 0, neu: true, bewertet: 0, gehalten: false,
    real: realeEinheiten(fragen), angebot: null, realGefragt: 0, realVerfehlt: 0, realParaphrase: 0, claim: null, claimNr: 0, claimMahnungen: 0, claimGehalten: 0 };
}

/** the ladder: every Nachfrage one step harder than the one before (operators of the official AFB taxonomy) */
const LEITER = [
  "eine Begründung oder Ursache zu etwas, das er GERADE gesagt hat (nicht zum Lehrbuch, zu SEINEN Worten)",
  "ein neuer Fall oder eine Zahl, an dem er das Gesagte ANWENDEN muss (Transfer)",
  "eine Aussage oder ein Gegenargument, das er BEURTEILEN soll (Stufe III)",
  "die Konsequenz oder der Grenzfall: was folgt daraus, wo hört es auf zu gelten (Stufe III)",
];
const FALSCH_SATZ = "Hat er etwas Falsches, Ungenaues oder Vertauschtes gesagt: setz GENAU dort an (zitiere sein Wort), bevor du etwas anderes fragst — nicht korrigieren, nicht erklären.";

function passend(S: RegieState, frage: string): number {
  const t = toks(frage); if (t.length < 3) return -1;
  let best = -1, bs = 0;
  // a follow-up shares words with its Hauptfrage; only a (near-)paraphrase of the whole question counts as «the Hauptfrage was asked»
  S.fragen.forEach((p, i) => { const pt = toks(p.frage).slice(0, 14); const s = anteil(pt, t); if (pt.length >= 3 && s > bs && s >= 0.75) { bs = s; best = i; } });
  return best;
}
/** the part of a stored question that is asked aloud: no «11.4» numbering, up to the first «?» (≤ 240 chars) */
function frageKern(f: string): string {
  const t = f.replace(/^\s*\d+(\.\d+)*\s+/, "").replace(/\s+/g, " ").trim(); const q = t.indexOf("?");
  return q > 0 && q < 240 ? t.slice(0, q + 1) : kuerzen(t, 240);
}
function naechste(S: RegieState): PFrage | null {
  const offen = S.fragen.filter((p) => !p.gestellt);
  // real questions that are already oral-shaped (end in «?» within 240 chars: ETH protocols) first, then the mandatory ones, then written SBFI tasks
  return offen.find((p) => p.real && frageKern(p.frage).endsWith("?")) ?? offen.find((p) => p.mandatory) ?? offen[0] ?? null;
}

/** M4: the unit to put into the note now, or null (quota met, late, nothing left). The offer stays open until MAX asked it (max. two notes). */
function realAnbieten(S: RegieState): RealUnit | null {
  if (S.opts.realQuota <= S.realGefragt) return null;
  if (S.angebot) return S.angebot; // offered, MAX has not asked a question since (e.g. the note and frage_bewerten in the same turn) → same unit
  const u = naechsteEinheit(S); if (!u) return null;
  u.angeboten++; S.angebot = u; return u;
}

// ---- M1: the wrong claim (round 2) ---------------------------------------------------------------------------------------------
/** verdict of the async check of his LAST answer (page: /api/exam/…; harness: pinned model). `stelle` = his own words that are wrong (a quote,
 *  never the correct answer — nothing in the note can leak it). Returns a note to send NOW (respond:false = rides along with MAX's next turn)
 *  or null. A correct answer closes an open claim. */
export function regieBehauptung(S: RegieState, urteil: { falsch: boolean; stelle?: string } | null): RegieNotiz | null {
  if (!S.opts.behauptung || !urteil) return null;
  if (!urteil.falsch || !urteil.stelle?.trim()) { S.claim = null; return null; }
  S.claimNr++; const stelle = kuerzen(urteil.stelle.replace(/[«»"]/g, ""), 140);
  S.claim = { stelle, geprueft: false, mahnung: false, angesprochen: false, seit: S.maxTurns }; S.notizen++;
  return { respond: false, marker: "", text: `(Regie-Notiz, nicht vorlesen: In seiner letzten Antwort stimmt etwas NICHT: «${stelle}». Setz mit deiner nächsten Frage GENAU dort an: zitiere diese Stelle und frag nach seiner Begründung oder Herleitung. Das hat Vorrang vor der Nachfrage-Stufe der letzten Notiz, und es gibt KEINEN Themenwechsel, bis er die Stelle selbst geklärt hat. Nicht korrigieren, nichts erklären, die richtige Antwort nicht nennen.)` };
}
/** MAX questioned the claim: his last question sentence shares at least half of the claim's content words (a quote of the claim is the usual way in) */
export function greiftAuf(maxText: string, stelle: string): boolean {
  const st = [...new Set(toks(stelle).filter((w) => w.length >= 4))]; if (!st.length) return true; // nothing checkable → do not nag
  const sz = saetze(maxText); const fragesatz = [...sz].reverse().find((x) => x.endsWith("?") || BEFEHL.test(x)) ?? sz[sz.length - 1] ?? "";
  const ganz = toks(maxText);
  const imFragesatz = anteil(st, toks(fragesatz)), imZug = anteil(st, ganz);
  return imFragesatz >= 0.5 || (imZug >= 0.5 && /\b(sie sagten|sie sagen|sie meinen|sie sprachen|sie behaupten|sie erwähnten|sie nannten|wie kommen sie|woher|wieso|warum|begründ|herleit|stimmt|sicher)\b/i.test(maxText));
}
/** called with MAX's turn right after a claim was set: not questioned → ONE corrective note that makes MAX speak again (respond:true, before he answers) */
function claimPruefen(S: RegieState, maxText: string): RegieNotiz | null {
  const c = S.claim; if (!c || c.geprueft && !c.mahnung) return null;
  if (ENDE_GESAGT.test(maxText)) { S.claim = null; return null; } // the exam end is the zeitgate's business
  if (greiftAuf(maxText, c.stelle)) { c.geprueft = true; c.angesprochen = true; c.mahnung = false; return null; }
  if (c.mahnung) { c.geprueft = true; c.mahnung = false; S.claim = null; return null; } // asked once, MAX still moved on: give up (no loop)
  c.geprueft = true; c.mahnung = true; S.claimMahnungen++; S.notizen++;
  return { respond: true, marker: "\n[Bildschirm: Aussage nachgehakt]", text: `(Regie-Notiz, nicht vorlesen: Du bist über seine Aussage «${c.stelle}» hinweggegangen — sie war falsch. Greif sie JETZT auf, mit einer kurzen Rückfrage: zitiere sie («Sie sagten …») und frag, wie er darauf kommt oder wie er das herleitet. Nicht korrigieren, nichts erklären, keine richtige Zahl und keinen richtigen Begriff nennen, nicht entschuldigen.)` };
}

export type RegieNotiz = { text: string; respond: boolean; marker: string };

/** Called once per COMPLETE MAX turn (page: at the first user chunk after MAX spoke; harness: turnComplete), `vergangenMin` = exam minutes
 *  elapsed (the screen clock). Returns the Regie-Notiz to send now (before he answers), or null. */
export function regieMaxTurn(S: RegieState, maxText: string, vergangenMin: number): RegieNotiz | null {
  const t = maxText.replace(/\s+/g, " ").trim(); if (t.length < 4) return null;
  S.maxTurns++;
  // 1) the examiner ended the exam although the clock is still running
  if (S.opts.zeitgate && ENDE_GESAGT.test(t) && vergangenMin < S.pruefungMin - 1.5) {
    S.fruehEnde++;
    const rest = Math.max(1, Math.round(S.pruefungMin - vergangenMin));
    const n = S.opts.fragen ? naechste(S) : null;
    return { respond: true, marker: `\n[Bildschirm: Prüfungszeit läuft noch — ${rest} Min.]`,
      text: `(Regie-Notiz, nicht vorlesen: Die Prüfungszeit läuft noch — erst ${Math.round(vergangenMin)} von ${S.pruefungMin} Minuten, noch ${rest}. Das Ende kam zu früh; die Prüfung geht weiter. Mach SOFORT weiter, ohne dich zu entschuldigen und ohne Rückmeldung: ${n ? `nächste Hauptfrage (sinngemäss, eine Frage): «${frageKern(n.frage)}»` : "eine neue Hauptfrage zu einem anderen Teilgebiet des Themas"}.)` };
  }
  // M4: the offered real question was asked (the same content-word bar the measurement uses) → counts, and it is a new Hauptfrage
  let angebotGefragt = false;
  // G-real (2026-12-04): ONE shot. The note says «after his answer ask this», so MAX's next question either is the unit or MAX chose otherwise.
  // Before, a missed unit stayed open and was offered again in the next note — measured (loop-demo): MAX paraphrased it («Wie sah Frankreich um
  // 1788 aus …?»), the paraphrase did not count, the old line stayed «exhausted» and the SAME question was put into the next note → asked twice.
  // Now: strict match = asked (counts toward the quota); a paraphrase (≥ 3 shared content words, ≥ 30 %) = asked too for the exam flow (new
  // Hauptfrage, never offered again) but not counted; anything else = given up (still a new line: no immediate next offer). Never re-offered.
  if (S.angebot && hatFrage(t) && !ENDE_GESAGT.test(t)) {
    const u = S.angebot; u.gestellt = true; S.angebot = null;
    if (einheitGefragt(u, t)) { S.realGefragt++; angebotGefragt = true; }
    else if (einheitAehnlich(u, t)) { S.realParaphrase++; angebotGefragt = true; }
    else { u.fehl++; S.realVerfehlt++; angebotGefragt = true; } // the note told MAX to switch: his next question opens a new line either way
  }
  // 1b) M1: the wrong claim of his last answer must be questioned before anything else (the verdict arrived while MAX was thinking)
  const mahn = S.opts.behauptung ? claimPruefen(S, t) : null;
  if (mahn) { if (angebotGefragt) { S.aktuell = -2; S.tiefe = 0; S.neu = false; S.gehalten = false; } return mahn; }
  if (!S.opts.tiefe && !S.opts.fragen) return null;
  if (!hatFrage(t) || ENDE_GESAGT.test(t)) return null;
  const idx = passend(S, t);
  let hauptNeu = false;
  if (angebotGefragt) { S.aktuell = -2; S.tiefe = 0; hauptNeu = true; S.neu = false; S.gehalten = false; }
  else if (idx >= 0 && !S.fragen[idx].gestellt) { S.fragen[idx].gestellt = true; S.aktuell = idx; S.tiefe = 0; hauptNeu = true; }
  else if (idx >= 0 && idx !== S.aktuell) { S.aktuell = idx; S.tiefe = 0; hauptNeu = true; }
  else if (S.neu || (wechselt(t) && S.maxTurns > 1)) { S.tiefe = 0; hauptNeu = true; }
  else if (S.maxTurns > 1 || S.aktuell >= 0) S.tiefe++;
  else { S.tiefe = 0; hauptNeu = true; } // the very first question
  if (hauptNeu) { S.neu = false; S.gehalten = false; }
  const spaet = vergangenMin >= S.pruefungMin - 2; // after minute 18: nothing new
  S.notizen++;
  // 2) the line is exhausted → next Hauptfrage (verbatim, real first)
  if (!hauptNeu && S.tiefe >= S.opts.tiefeZiel && !spaet) {
    const re = realAnbieten(S);
    if (re) return { respond: false, marker: "", text: `(Regie-Notiz, nicht vorlesen: Diese Hauptfrage ist ausgeschöpft (${S.tiefe} Nachfragen). Nach seiner Antwort stellst du die nächste Hauptfrage — eine ECHTE Prüfungsfrage aus früheren Prüfungen. Stell ihm jetzt diese Prüfungsfrage (an ihn in Sie-Form, wie in der ganzen Prüfung), ${realWie(re)}: «${re.frage}». Davor frag nichts Neues, wenn er etwas Falsches gesagt hat: erst genau dort nachhaken.)` };
    const n = S.opts.fragen ? naechste(S) : null;
    return { respond: false, marker: "",
      text: `(Regie-Notiz, nicht vorlesen: Diese Hauptfrage ist ausgeschöpft (${S.tiefe} Nachfragen). Nach seiner Antwort wechselst du zur nächsten: ${n ? `«${frageKern(n.frage)}»${n.real ? " — eine echte Prüfungsfrage; stell sie als EINE Frage, bei mehreren Teilen den ersten Teil" : ""}` : "ein anderes Teilgebiet des Themas, mit einer Frage auf Stufe I–II zum Einstieg"}. Davor frag nichts Neues, wenn er etwas Falsches gesagt hat: erst genau dort nachhaken.)` };
  }
  if (!S.opts.tiefe) return null;
  const k = Math.min(S.tiefe, S.opts.tiefeZiel - 1);
  if (S.tiefe >= S.opts.tiefeZiel) return { respond: false, marker: "", text: `(Regie-Notiz, nicht vorlesen: Es ist spät in der Prüfung (Minute ${Math.round(vergangenMin)}): keine neue Hauptfrage mehr. Nach seiner Antwort eine letzte Nachfrage zu SEINEN Worten. ${FALSCH_SATZ})` };
  const frage = S.aktuell >= 0 ? `Hauptfrage ${S.aktuell + 1}` : "Dieses Thema";
  return { respond: false, marker: "",
    text: `(Regie-Notiz, nicht vorlesen: ${frage}, ${S.tiefe} von ${S.opts.tiefeZiel} Nachfragen gestellt. Nach seiner Antwort stellst du Nachfrage ${S.tiefe + 1}: ${LEITER[Math.min(k, LEITER.length - 1)]}. ${FALSCH_SATZ} Noch keine neue Hauptfrage.)` };
}

/** frage_bewerten = MAX says «this Hauptfrage is finished» (the prompt makes it call the tool right before moving on). The tool answer is the
 *  one SYNCHRONOUS lever: MAX waits for it. Too early (fewer than tiefeZiel Nachfragen, time left) → the hint says stay on this question,
 *  once per Hauptfrage (the verdict itself is recorded either way); otherwise accepted, and the hint carries the next Hauptfrage verbatim. */
export function regieFrageBewertet(S: RegieState, vergangenMin: number): { hinweis: string; angenommen: boolean } | null {
  // M1: the wrong claim of his last answer is still open (MAX has not questioned it) → hold once per claim
  if (S.opts.behauptung && S.claim && !S.claim.angesprochen && S.claimGehalten < S.claimNr) {
    S.claimGehalten = S.claimNr; S.notizen++;
    return { angenommen: false, hinweis: `Festgehalten. ABER seine letzte Aussage «${S.claim.stelle}» war falsch und ist noch nicht geklärt: frag genau dort nach (zitiere sie, frag nach der Herleitung), ohne die richtige Antwort zu nennen. Erst danach geht es weiter.` };
  }
  if (!S.opts.tiefe) return null;
  const nach = Math.max(0, S.tiefe); // Nachfragen so far (tiefe 0 = only the Hauptfrage was asked)
  const spaet = vergangenMin >= S.pruefungMin - 2;
  if (nach < S.opts.tiefeZiel && !spaet && !S.gehalten) {
    S.gehalten = true; S.notizen++;
    return { angenommen: false, hinweis: `Festgehalten. ABER diese Hauptfrage ist noch nicht ausgeschöpft: erst ${nach} von ${S.opts.tiefeZiel} Nachfragen. Bleib dabei und stell Nachfrage ${nach + 1}: ${LEITER[Math.min(nach, LEITER.length - 1)]}. Eine neue Hauptfrage erst nach vier Nachfragen.` };
  }
  S.neu = true; S.tiefe = 0; S.gehalten = false; S.bewertet++;
  const re = !spaet ? realAnbieten(S) : null;
  if (re) return { angenommen: true, hinweis: `Festgehalten. Nicht erwähnen. Die Prüfung läuft weiter (${S.pruefungMin} Minuten): nächste Hauptfrage — eine ECHTE Prüfungsfrage aus früheren Prüfungen. Stell ihm jetzt diese Prüfungsfrage (an ihn in Sie-Form, wie in der ganzen Prüfung), ${realWie(re)}: «${re.frage}». Danach wieder in die Tiefe nachhaken.` };
  const n = S.opts.fragen && !spaet ? naechste(S) : null;
  return { angenommen: true, hinweis: `Festgehalten. Nicht erwähnen. Die Prüfung läuft weiter (${S.pruefungMin} Minuten): nächste Hauptfrage${n ? ` — wörtlich: «${frageKern(n.frage)}»${n.real ? " (echte Prüfungsfrage; bei mehreren Teilen der erste Teil)" : ""}` : ""}, und dort wieder in die Tiefe nachhaken.` };
}

// <GEPRUEFT> generated by scratch max-acik-2026-12-04/G-real/build-list.ts — do not edit by hand
/* VETTED REAL UNITS (G-real, 2026-12-04) — GENERATED by scratch max-acik-2026-12-04/G-real/build-list.ts, do not edit by hand.
 * A unit that pruef-regie's mundlicheEinheiten extracts from a real SBFI/ETH item is offered in the Prüfung only if its key
 * (einheitSchluessel: lowercase letters+digits) is here. Entries = units BOTH raters judged a standalone oral question (criteria T1–T6:
 * self-contained, an actual question, not a fragment, oral, German Sie-form, 25–330 chars): rater 1 = hand labels over the whole local
 * real-task corpus (uzh-prep exam_tasks_v2 + eth_sozlu + paper tasks), rater 2 = blind second rater. Unknown text → no unit (conservative).
 * To add a new real task: label its units the same way and regenerate. */
export const GEPRUEFT: ReadonlySet<string> = new Set<string>([
  // biologie (40)
  "3hydroxybutansäureisteineschwachesäuremiteinempkswertvon46welchenphwerthateinewässrigelösungvon3hydroxybutansäuemitderkonzentration5gl", // 3-Hydroxybutansäure ist eine schwache Säure mit einem pKs-Wert von 4.6. Welchen pH-Wert hat eine wässrige Lösu
  "begründensiemendelsmethodischeentscheidungen", // Begründen Sie Mendels methodische Entscheidungen.
  "begründensiemithilfedesperiodensystemsobvomelementarenreinstoffneonmehrereisotopeexistieren", // Begründen Sie mit Hilfe des Periodensystems, ob vom elementaren Reinstoff Neon mehrere Isotope existieren.
  "begründensiewarumfettprogrammmehrwasserliefertalsglucose", // Begründen Sie, warum Fett pro Gramm mehr Wasser liefert als Glucose.
  "begründensiewarumpenicillinmenschlichezellennichtsoangreift", // Begründen Sie, warum Penicillin menschliche Zellen nicht so angreift.
  "begründensiewelchebedeutungdierefraktärzeitfürdierichtungdererregungsleitunghat", // Begründen Sie, welche Bedeutung die Refraktärzeit für die Richtung der Erregungsleitung hat.
  "beipersonenmitderkrankheitsichelzellanämiewirdanstelledesnormalenrotenblutfarbstoffshämoglobinasichelzellhämoglobingebildetursacheisteinemutationimhämoglobingenaufchromosom11welcheneinflussaufdieaminosäuresequenzvonhämoglobinhatdiemutation", // Bei Personen mit der Krankheit Sichelzellanämie wird anstelle des normalen roten Blutfarbstoffs Hämoglobin A S
  "berechnensiedasvolumendeskohlenstoffdioxidsdasvon1glithiumhydroxidbeistandardbedingungenabsorbiertwerdenkann", // Berechnen Sie das Volumen des Kohlenstoffdioxids, das von 1 g Lithiumhydroxid bei Standardbedingungen absorbie
  "berechnensiediemassepin1gphosphat", // Berechnen Sie die Masse P in 1 g Phosphat.
  "beurteilensiewarummendelsovielepflanzenzählenmusste", // Beurteilen Sie, warum Mendel so viele Pflanzen zählen musste.
  "daszweithäufigstenatürlichebromnuklidkommtmiteinerhäufigkeitvon4931vorwiegrossistdieneutronenzahldeszweithäufigstenbromnuklids", // Das zweithäufigste natürliche Bromnuklid kommt mit einer Häufigkeit von 49.31 % vor. Wie gross ist die Neutron
  "erklärensieallesübermenschlicheblutgruppenundblutfaktoren", // Erklären Sie alles über menschliche Blutgruppen und Blutfaktoren.
  "erklärensiediefunktionenvoneinzelnenzellorganellen", // Erklären Sie die Funktionen von einzelnen Zellorganellen.
  "erklärensiediepolymerisationsneigungvonhbsmolekülenausgehendvonderveränderungimhbprotein", // Erklären Sie die Polymerisations-Neigung von HbS-Molekülen ausgehend von der Veränderung im Hb-Protein.
  "erklärensiejetztmeioseallgemein", // Erklären Sie jetzt Meiose allgemein.
  "erklärensiemithilfederedelgasregelobeseineverbindungmitdermolekülformelhnegebenkann", // Erklären Sie mit Hilfe der Edelgasregel, ob es eine Verbindung mit der Molekülformel HNe geben kann.
  "erklärensiemitosmosewarumbakterienunterpenicillinvorallembeimwachsenundteilenverändertwerden", // Erklären Sie mit Osmose, warum Bakterien unter Penicillin vor allem beim Wachsen und Teilen verändert werden.
  "erklärensieinwelchemabschnittderzellatmungdaswasserentsteht", // Erklären Sie, in welchem Abschnitt der Zellatmung das Wasser entsteht.
  "erklärensiewarummanfüreinkaryogrammmetaphasechromosomenverwendet", // Erklären Sie, warum man für ein Karyogramm Metaphase-Chromosomen verwendet.
  "erklärensiewiethrombozyteneinewundeverschliessen", // Erklären Sie, wie Thrombozyten eine Wunde verschliessen.
  "gibteszweigleichelebewesen", // Gibt es zwei gleiche Lebewesen?
  "inwelchenorganenkönnenbeizuhohemblutdruckwelcheschädenauftreten", // In welchen Organen können bei zu hohem Blutdruck welche Schäden auftreten?
  "inwelcherphasedeszellzyklusbefandsicheinezellemitintaktemkernwenndieprophaseausgeschlossenist", // In welcher Phase des Zellzyklus befand sich eine Zelle mit intaktem Kern, wenn die Prophase ausgeschlossen ist
  "nennensiebeispielefürmakromoleküle", // Nennen Sie Beispiele für Makromoleküle.
  "nennensiediebestandteilederaxonmembrandiedierefraktärzeitverursachen", // Nennen Sie die Bestandteile der Axonmembran, die die Refraktärzeit verursachen.
  "nennensiewophosphorimatpvorkommtundbegründensiewarumderkörperphosphatständigbraucht", // Nennen Sie, wo Phosphor im ATP vorkommt, und begründen Sie, warum der Körper Phosphat ständig braucht.
  "protagnehmenwirca1gphosphatüberunserenahrungaufwiegrossistdiemassephosphordiewirtäglichaufnehmen", // Pro Tag nehmen wir ca. 1 g Phosphat über unsere Nahrung auf. Wie gross ist die Masse Phosphor, die wir täglich
  "roteblutkörperchentransportierensauerstoffblutplättchensindanderblutgerinnungbeteiligtweshalbistesfachlichkorrektwenneineschülerinsagtausserdenweissenblutkörperchenspielenauchdierotenunddieblutplättchenbeimschutzvorkrankheiteneinerolle", // Rote Blutkörperchen transportieren Sauerstoff; Blutplättchen sind an der Blutgerinnung beteiligt. Weshalb ist 
  "warumkanneinmannniekonduktoreinerxchromosomalrezessivenkrankheitsein", // Warum kann ein Mann nie Konduktor einer X-chromosomal-rezessiven Krankheit sein?
  "welchegründekannesfürdasaussterbeneinerartgeben", // Welche Gründe kann es für das Aussterben einer Art geben?
  "welcheregiondesblutgefässsystemsistfürverstopfungenbesondersanfällig", // Welche Region des Blutgefässsystems ist für Verstopfungen besonders anfällig?
  "welchervorgangläuftimzellzykluszwischenmitoseundg1phaseab", // Welcher Vorgang läuft im Zellzyklus zwischen Mitose und G1-Phase ab?
  "weshalbwardiereinerbigkeitderelternfürdieformulierungdererstenmendelregeleinenotwendigkeit", // Weshalb war die Reinerbigkeit der Eltern für die Formulierung der ersten Mendel-Regel eine Notwendigkeit?
  "wieerfolgtdieregenerierungvonatp", // Wie erfolgt die Regenerierung von ATP?
  "wiekommtplastik1insplankton2inallemeerestiere", // Wie kommt Plastik 1. ins Plankton 2. in alle Meerestiere?
  "wiekommtplastikinsplankton", // Wie kommt Plastik ins Plankton?
  "wievielezellenentstehennachdermeiose", // Wie viele Zellen entstehen nach der Meiose?
  "wievielegenetischverschiedeneeizellenbzwspermienkanneinmenschbilden", // Wie viele genetisch verschiedene Eizellen bzw. Spermien kann ein Mensch bilden?
  "wievieleverschiedenekeimzellenbildeteinmenschmitdemgenotypaabb", // Wie viele verschiedene Keimzellen bildet ein Mensch mit dem Genotyp AaBb?
  "woliegenallegenederenallelesichbeimännerninjedemfallphänotypischdurchsetzenobwohlsienichtaufdemychromosomlokalisiertsind", // Wo liegen alle Gene, deren Allele sich bei Männern in jedem Fall phänotypisch durchsetzen, obwohl sie nicht au
  // chemie (58)
  "begründensiebeih₂sundph₃warumdiebereichszahlvondergestaltsbezeichnungabweicht", // Begründen Sie bei H₂S und PH₃, warum die Bereichszahl von der Gestaltsbezeichnung abweicht.
  "begründensiewarumpropendenniedrigerensiedepunktals2propanolhat", // Begründen Sie, warum Propen den niedrigeren Siedepunkt als 2-Propanol hat.
  "begründensiewarumdielösungderethansäureeinenwesentlichhöherenphwertalsdielösungdeschlorwasserstoffsgleicherkonzentrationaufweist", // Begründen Sie, warum die Lösung der Ethansäure einen wesentlich höheren pH-Wert als die Lösung des Chlorwasser
  "berechnensiedenmassenanteilwcuimsalzcuso45h2o", // Berechnen Sie den Massenanteil w(Cu) im Salz CuSO4∙5 H2O.
  "dankderhohenempfindlichkeitdermarshschenprobekonntenarsenoxidspurenbiszueinerkonzentrationvon2µgmlkörperflüssigkeitgewiesenwerdenberechnensiediemolarekonzentrationanarsenoxidinmolldiemitdermarshschenprobenachgewiesenwerdenkann", // Dank der hohen Empfindlichkeit der Marshschen Probe konnten Arsenoxidspuren bis zu einer Konzentration von 2 µ
  "einereaktionhabebei10ceinebestimmtereaktionsgeschwindigkeitvwiegrosserwartensiediereaktionsgeschwindigkeitwenndiereaktionbei50cabläuft", // Eine Reaktion habe bei 10°C eine bestimmte Reaktionsgeschwindigkeit v. Wie gross erwarten Sie die Reaktionsges
  "einereinigungslösunghabeeinecoh4x103mollmussdemnachaufderpackungeinewarnungaufgedrucktsein", // Eine Reinigungslösung habe eine c(OH−) = 4x10-3 mol/L, muss demnach auf der Packung eine Warnung aufgedruckt s
  "erklärensiedenbegriffisotop", // Erklären Sie den Begriff Isotop.
  "erklärensiedenlösevorgangeinessalzesaufderebenederkleinstenteilchen", // Erklären Sie den Lösevorgang eines Salzes auf der Ebene der kleinsten Teilchen.
  "erklärensieobvitamincwasserlöslichodereherfettlöslichist", // Erklären Sie ob Vitamin C wasserlöslich oder eher fettlöslich ist.
  "erklärensieobblutdenelektrischenstromleitetodernicht", // Erklären Sie, ob Blut den elektrischen Strom leitet oder nicht.
  "inderimpfstofflösungistnebenkochsalzauchderzuckersaccharoseenthaltenleitetdieimpfstofflösungdenelektrischenstrom", // In der Impfstofflösung ist neben Kochsalz auch der Zucker Saccharose enthalten. Leitet die Impfstofflösung den
  "ineinertassekaffeebefindensichca01gkoffeindassind51510⁴molwiegrossistdiemolmassevonkoffein", // In einer Tasse Kaffee befinden sich ca. 0,1 g Koffein, das sind 5,15 · 10⁻⁴ mol. Wie gross ist die Molmasse vo
  "ineinertassekaffeebefindensichca01gkoffeindassind515104molwiegrossistdiemolmassevonkoffein", // In einer Tasse Kaffee befinden sich ca. 0.1 g Koffein, das sind 5.15 * 10-4 mol. Wie gross ist die Molmasse vo
  "istammoniakeinesaeureodereinebase", // Ist Ammoniak eine Saeure oder eine Base?
  "istdaseineredoxreaktionammoniakmitkohlenstoffdioxidzuharnstoffundwasser", // Ist das eine Redoxreaktion Ammoniak mit Kohlenstoffdioxid zu Harnstoff und Wasser?
  "isteinewässrigelösungvonlithiumhydroxidsauerbasischoderneutral", // Ist eine wässrige Lösung von Lithiumhydroxid sauer, basisch oder neutral?
  "könnensiemirzweireaktionenvoncarbonsäuregeben", // Können Sie mir zwei Reaktionen von Carbonsäure geben?
  "manbetrachtediereaktion2o33o2wiegrossistdiereaktionsgeschwindigkeitbezüglichdesozonswennsauerstoffmitvo215mmollsgebildetwird", // Man betrachte die Reaktion 2 O3 ⇌ 3 O2 Wie gross ist die Reaktionsgeschwindigkeit bezüglich des Ozons, wenn Sa
  "manbetrachtediereaktion2o₃3o₂wiegrossistdiereaktionsgeschwindigkeitbezüglichdesozonswennsauerstoffmitvo₂15mmollsgebildetwird", // Man betrachte die Reaktion 2 O₃ ⇌ 3 O₂. Wie gross ist die Reaktionsgeschwindigkeit bezüglich des Ozons, wenn S
  "mitwasreagiertammoniakzuharnstoffundwasser", // Mit was reagiert Ammoniak zu Harnstoff und Wasser?
  "nennensiedreiverschiedenemassnahmenumaus4molchlorwasserstoffund1molsauerstoffmöglichstvielchlorzuproduzieren", // Nennen Sie drei verschiedene Massnahmen, um aus 4 mol Chlorwasserstoff und 1 mol Sauerstoff möglichst viel Chl
  "nennensiejeeintypischesbeispieleinerschnellenundeinerlangsamenchemischenreaktion", // Nennen Sie je ein typisches Beispiel einer schnellen und einer langsamen chemischen Reaktion!
  "nennensiezweiverschiedenemassnahmendurchwelchediereaktionsgeschwindigkeiterhöhtwerdenkann", // Nennen Sie zwei verschiedene Massnahmen, durch welche die Reaktionsgeschwindigkeit erhöht werden kann.
  "siehabendenauftragauscoundh2inmöglichstkurzerzeitmöglichstvielmethanolherzustellenwelchereaktionsbedingungenwürdensiefürdiesynthesevorschlagen", // Sie haben den Auftrag, aus CO und H2 in möglichst kurzer Zeit möglichst viel Methanol herzustellen. Welche Rea
  "siehabeneinenbehältermiteinemliterverdünnteressigsäurewiekönnensiediekonzentrationbzwdiemassederessigsäurebestimmen", // Sie haben einen Behälter mit einem Liter verdünnter Essigsäure. Wie können Sie die Konzentration bzw. die Mass
  "treibhausgasehabeneineunterschiedlicherelativestärkedentreibhauseffektzubeeinflussenhatkohlenstoffdioxidoderlachgasdiegrössererelativestärkedietroposphärezuerwärmen", // Treibhausgase haben eine unterschiedliche relative Stärke, den Treibhauseffekt zu beeinflussen. Hat Kohlenstof
  "unterwelchenbedingungenistderlöseprozessexotherm", // Unter welchen Bedingungen ist der Löseprozess exotherm?
  "warumists8stabileralss7unds9", // Warum ist S8 stabiler als S7 und S9?
  "warumkannammoniaknichteinfachinluftentstehen", // Warum kann Ammoniak nicht einfach in Luft entstehen?
  "warumkannichnichteinfacheinenraumerhitzenindemwasserstoffundstickstoffenthaltensindumammoniakzuerhalten", // Warum kann ich nicht einfach einen Raum erhitzen, in dem Wasserstoff und Stickstoff enthalten sind, um Ammonia
  "warummachtsauerstoffoodoppelbindungenaberschwefelnursseinfachbindungen", // Warum macht Sauerstoff O=O Doppelbindungen aber Schwefel nur S-S Einfachbindungen?
  "waspassiertwenneineigekochtwird", // Was passiert wenn ein Ei gekocht wird?
  "welcheatomsortebesitzt7valenzelektronenundhat3schalen", // Welche Atomsorte besitzt 7 Valenzelektronen und hat 3 Schalen?
  "welchebasewirdtypischfürdiesäurebasetitrationverwendet", // Welche Base wird typisch für die Säure-Base Titration verwendet?
  "welchebesonderheitgibtesbeimwassermolekül", // Welche Besonderheit gibt es beim Wassermolekül?
  "welcheenergieformtrittbeiderauflösungundzusammenfügungvonchemischenverbindungenauf", // Welche Energieform tritt bei der Auflösung und Zusammenfügung von chemischen Verbindungen auf?
  "welchemasseeiseniiioxidwirdbenötigtum1kgeisenherzustellen", // Welche Masse Eisen-III-oxid wird benötigt, um 1 kg Eisen herzustellen?
  "welchemassetitandioxidwirdbenötigtumeinetonnetitanherzustellen", // Welche Masse Titandioxid wird benötigt, um eine Tonne Titan herzustellen?
  "welchemolarenmassenbesitzenlserinunddserin", // Welche molaren Massen besitzen L-Serin und D-Serin?
  "welcheselementhatdiegrößteelektronegativität", // Welches Element hat die größte Elektronegativität?
  "wieberechnetmandenphwertvonnatronlauge", // Wie berechnet man den ph-Wert von Natronlauge?
  "wiefunktioniertdiesäurebasetitrationgenerell", // Wie funktioniert die Säure-Base Titration generell?
  "wiekannmanbeieinerschwachensäuredasgleichgewichtbeeinflussen", // Wie kann man bei einer schwachen Säure das Gleichgewicht beeinflussen?
  "wiekannmandaschemischegleichgewichtzugunstenderprodukteverschieben", // Wie kann man das chemische Gleichgewicht zugunsten der Produkte verschieben?
  "wielässtsichammoniakherstellen", // Wie lässt sich Ammoniak herstellen?
  "wieverändertsichdiewasserlöslichkeitdercarbonsäureninnerhalbderhomologenreiheundwarum", // Wie verändert sich die Wasserlöslichkeit der Carbonsäuren innerhalb der homologen Reihe und warum?
  "wievielgrammdistickstofftrioxidentstehenaus210gstickstoff", // Wie viel Gramm Distickstofftrioxid entstehen aus 210 g Stickstoff?
  "wievielgrammkohlendioxidentstehenaus900gglucose", // Wie viel Gramm Kohlendioxid entstehen aus 900 g Glucose?
  "wievielgrammsauerstoffbrauchtesfürdieherstellungvon1824gdistickstofftrioxid", // Wie viel Gramm Sauerstoff braucht es für die Herstellung von 1824 g Distickstofftrioxid?
  "wievielliterdistickstofftrioxidkönnenaus15litersauerstoffentstehenwenndruckundtemperaturwährendderreaktionkonstantbleiben", // Wie viel Liter Distickstofftrioxid können aus 15 Liter Sauerstoff entstehen, wenn Druck und Temperatur während
  "wievieletonnenharnstoffmüssensieverwendenumeinetonnestickstoffaufeinfeldzubekommen", // Wie viele Tonnen Harnstoff müssen Sie verwenden, um eine Tonne Stickstoff auf ein Feld zu bekommen?
  "wievielevalenzelektronenhatderschwefel", // Wie viele Valenzelektronen hat der Schwefel?
  "wiewürdensievorgehenwennsiebariumfluoridbelasteteswasserdurchfällungreinigensollen", // Wie würden Sie vorgehen, wenn Sie Bariumfluorid belastetes Wasser durch Fällung reinigen sollen?
  "wiesohabennichtmetalleeinegrößereelektronegativitätalsmetalle", // Wieso haben Nichtmetalle eine größere Elektronegativität als Metalle?
  "wirdelementareschlorerhitztführtdieszuremissioncharakteristischerspektrallinienerklärensiedaszustandekommeneinerspektralliniemitderschalenstrukturderelektronenhülle", // Wird elementares Chlor erhitzt führt dies zur Emission charakteristischer Spektrallinien. Erklären Sie das Zus
  "wirktnacnalsbaseoderalssäure", // Wirkt Na(CN) als Base oder als Säure?
  "zeigensieeinbeispielfürdipoldipolbindungenzeigensieeinbeispielfürwasserstoffbrückenbindungen", // Zeigen Sie ein Beispiel für Dipol-Dipol Bindungen, zeigen Sie ein Beispiel für Wasserstoffbrückenbindungen.
  // geografie (16)
  "bekanntlichdrehenwirbelstürmeumihrzentruminwelchemdrehsinntunsiediesaufdernordhalbkugel", // Bekanntlich drehen Wirbelstürme um ihr Zentrum. In welchem Drehsinn tun sie dies auf der Nordhalbkugel?
  "beschreibensiestichwortartigwieeinpumpspeicherkraftwerkfunktioniert", // Beschreiben Sie stichwortartig, wie ein Pumpspeicherkraftwerk funktioniert.
  "diegletscherschmelzeinfolgedesklimawandelskönntejedochdiemöglichkeiteröffnenmitwenigerwiderstandderbevölkerungneuestauseenzubauenwarumsolltederbauvonneuenstauseeninfolgeschmelzendergletscherleichterrealisierbarsein", // Die Gletscherschmelze infolge des Klimawandels könnte jedoch die Möglichkeit eröffnen, mit weniger Widerstand 
  "erklärensiestichwortartigwiestromineinemgaskraftwerkproduziertwird", // Erklären Sie stichwortartig, wie Strom in einem Gaskraftwerk produziert wird.
  "erläuternsiejezweipushfaktorenundzweipullfaktorendienichtdirektgegensätzlichzueinanderstehenundausunterschiedlichenlebensbereichenstammen", // Erläutern Sie je zwei Push-Faktoren und zwei Pull-Faktoren, die nicht direkt gegensätzlich zueinanderstehen un
  "nennensiezweibeispielefürdieverwendungvonholzalsrohstoff", // Nennen Sie zwei Beispiele für die Verwendung von Holz als Rohstoff.
  "nennensiezweibeispielediedenwaldalsressourceumschreiben", // Nennen Sie zwei Beispiele, die den Wald als Ressource umschreiben.
  "reservekraftwerkinbirrwiewirdmitölstromproduziert", // Reservekraftwerk in Birr: Wie wird mit Öl Strom produziert?
  "ukrainekrieginwiefernbetrifftdiesdiestromversorgungderschweiz", // Ukraine-Krieg: Inwiefern betrifft dies die Stromversorgung der Schweiz?
  "warumhatesdiewindkraftinunseremlandoffenbarsoschwersichdurchzusetzen", // Warum hat es die Windkraft in unserem Land offenbar so schwer, sich durchzusetzen?
  "warumwirdindienchinabaldalsbevölkerungsreichstenstaatderweltablösen", // Warum wird Indien China bald als bevölkerungsreichsten Staat der Welt ablösen?
  "waswirdinderstadtgeographieuntercbdverstanden", // Was wird in der Stadtgeographie unter „CBD“ verstanden?
  "welchenproblemensindmenscheniminformellensektorausgesetzt", // Welchen Problemen sind Menschen im informellen Sektor ausgesetzt?
  "werprofitiertamstärkstenvonrücküberweisungenundwarum", // Wer profitiert am stärksten von Rücküberweisungen – und warum?
  "woranerkenntmaneinestadt", // Woran erkennt man eine Stadt?
  "diesogenanntenindustrieländersindeigentlichdienstleistungsländerwelcheartvonländernbezeichnetderbegriffindustrieländerimursprünglichensinn", // „Die sogenannten Industrieländer sind eigentlich Dienstleistungsländer“. Welche Art von Ländern bezeichnet der
  // geschichte (27)
  "beschreibensiedieaussenpolitischestellungdieterritorialezusammensetzungunddiepolitischeleitungderschweizereidgenossenschaftimzeitalterderrestauration", // Beschreiben Sie die aussenpolitische Stellung, die territoriale Zusammensetzung und die politische Leitung der
  "beurteilensiedieneutralitätderschweizwährenddes2weltkrieges", // Beurteilen Sie die Neutralität der Schweiz während des 2. Weltkrieges.
  "beurteilensieobderbegriffdritteweltwertendist", // Beurteilen Sie, ob der Begriff ‘Dritte Welt’ wertend ist.
  "beurteilensieobdervietnamkriegeindekolonialisierungskriegwar", // Beurteilen Sie, ob der Vietnamkrieg ein Dekolonialisierungskrieg war.
  "diehelvetischerepublikwardasscheiternvonanfanganabsehbar", // Die Helvetische Republik : War das Scheitern von Anfang an absehbar?
  "dieschweizdirektnachdem1weltkriegeinelangandauerndesozialekonfrontationohnekompromisse", // Die Schweiz direkt nach dem 1. Weltkrieg : eine lang andauernde soziale Konfrontation ohne Kompromisse?
  "einneuesgeschichtsbuchfürschweizerischegymnasiensollverfasstwerdenbegründensiewelcheinhaltesieindaskapitelüberdieschweizinderzeitdesimperialismusaufnehmenwürden", // Ein neues Geschichtsbuch für schweizerische Gymnasien soll verfasst werden. Begründen Sie, welche Inhalte Sie 
  "erklärensiedenbegriffrütlirapport", // Erklären Sie den Begriff «Rütli-Rapport».
  "erklärensiediegewaltenteilunginderusa", // Erklären Sie die Gewaltenteilung in der USA.
  "erklärensieobdasunternehmenseelöweerfolgreichwar", // Erklären Sie, ob das Unternehmen «Seelöwe» erfolgreich war.
  "machtergreifungdernationalsozialistenzeigensieaufwelchenachhaltigenfolgenderreichstagsbrandindernachtdes27februar1933füreinenspdabgeordnetendesreichstagshatte", // Machtergreifung der Nationalsozialisten. Zeigen Sie auf, welche nachhaltigen Folgen der Reichstagsbrand in der
  "nachvölkerrechtlichengesichtspunktenbeurteiltwerfehltebeidermünchnerkonferenz", // Nach völkerrechtlichen Gesichtspunkten beurteilt: Wer fehlte bei der Münchner Konferenz?
  "wardeutschlandab1871wirklicheinreinernationalstaatmitblosseinerkulturundsprache", // War Deutschland ab 1871 wirklich ein reiner Nationalstaat mit bloss einer Kultur und Sprache?
  "warkarlmarxeinarmerarbeiter", // War Karl Marx ein armer Arbeiter?
  "wassinddiekerninhaltederamerikanischenverfassung", // Was sind die Kerninhalte der amerikanischen Verfassung?
  "waswardieausgangslagevorderfranzösischenrevolution", // Was war die Ausgangslage vor der Französischen Revolution?
  "welcheergebnissederversaillerkonferenzhabensichspäteralsbesonderskonfliktreicherwiesen", // Welche Ergebnisse der Versailler Konferenz haben sich später als besonders konfliktreich erwiesen?
  "welcheausländischengefahrengabesfürdiefranzösischerevolution", // Welche ausländischen Gefahren gab es für die Französische Revolution?
  "welcheinnenpolitischenzieleverfolgtendieeuropäischenmächtedadurchdasssiesichkolonienaneigneten", // Welche innenpolitischen Ziele verfolgten die europäischen Mächte dadurch, dass sie sich Kolonien aneigneten?
  "welchepolitischenveränderungengabesab1830indenkantonenderregenerationundwelchegesellschaftlichengruppenwarendaranvorallembeteiligt", // Welche politischen Veränderungen gab es ab 1830 in den Kantonen der «Regeneration» und welche gesellschaftlich
  "welcheswärendiekonsequenzeneinesschuldenerlassesfürdieländerdesglobalensüdens", // Welches wären die Konsequenzen eines Schuldenerlasses für die Länder des globalen Südens?
  "wiekameszuramerikanischenrevolution", // Wie kam es zur amerikanischen Revolution?
  "zeigensieaufmitwemjapanimantikominternpaktverbündetwar", // Zeigen Sie auf, mit wem Japan im Antikominternpakt verbündet war.
  "zeigensieaufwarumstalin1945diestärksteverhandlungspositionhattealsesumdieverteilungderterritorienosteuropasging", // Zeigen Sie auf, warum Stalin 1945 die stärkste Verhandlungsposition hatte, als es um die Verteilung der Territ
  "zeigensieaufwasdienationalstaatlichepolitikindeutschlandunditalienbiszumjahr1867bereitszustandegebrachthatteundwasbis187071inbeidenländernnochzusätzlicherreichtwurde", // Zeigen Sie auf, was die nationalstaatliche Politik in Deutschland und Italien bis zum Jahr 1867 bereits zustan
  "zeigensieaufwelcheaussenpolitikdieusaum1949verfolgten", // Zeigen Sie auf, welche Aussenpolitik die USA um 1949 verfolgten.
  "zeigensiedenzusammenhangdesaufstiegsderoligarchenmitdemzusammenbruchdersowjetunionauf", // Zeigen Sie den Zusammenhang des Aufstiegs der Oligarchen mit dem Zusammenbruch der Sowjetunion auf.
  // wirtschaft_recht (10)
  "erläuternsieallgemeinzweigründefüreinenbörsengangeinesunternehmens", // Erläutern Sie allgemein zwei Gründe für einen Börsengang eines Unternehmens.
  "erläuternsiedenbegriffwandlungimzusammenhangmitdersachgewährleistung", // Erläutern Sie den Begriff Wandlung im Zusammenhang mit der Sachgewährleistung.
  "erläuternsiezweimöglichenegativefolgenfürdieswatchgroupwelchedurchdasverlassendessmientstehenkönnten", // Erläutern Sie zwei mögliche negative Folgen für die Swatch-Group, welche durch das Verlassen des SMI entstehen
  "inwelchemzusammenhangwirdderbegriffkaizenoftmalsverwendet", // In welchem Zusammenhang wird der Begriff „Kaizen“ oftmals verwendet?
  "nennensiedenführungsstilbeiwelchemdieinteraktionzwischenvorgesetztenundmitarbeitendenamgrösstenist", // Nennen Sie den Führungsstil, bei welchem die Interaktion zwischen Vorgesetzten und Mitarbeitenden am grössten 
  "wasbedeuteteswennmanvoneinerkaritativenunternehmensethikspricht", // Was bedeutet es, wenn man von einer karitativen Unternehmensethik spricht?
  "wasisteinzumutbarernachmieter", // Was ist ein «zumutbarer» Nachmieter?
  "wassagensiezuderregelungderüberstundenwennimarbeitsvertragnichtsabgemachtwordenist", // Was sagen Sie zu der Regelung der Überstunden, wenn im Arbeitsvertrag nichts abgemacht worden ist?
  "wasverstehtmanunterstreitwert", // Was versteht man unter Streitwert?
  "welcheorganisationgiltnebendemiwfoderderweltbankalsdiezentraleorganisationdieglobalewirtschaftspolitikverhandelt", // Welche Organisation gilt neben dem IWF oder der Weltbank als die zentrale Organisation, die globale Wirtschaft
]);
// </GEPRUEFT>
// <GEPRUEFT_FALL> generated by scratch max-acik-2026-12-04/I-wirtschaft/baue-fall.ts — do not edit by hand
/* VETTED CASE UNITS (I-wirtschaft, 2026-12-04). wirtschaft_recht real tasks are case studies («Kann Benno … zurücktreten?»): their sub-questions
 * are not standalone (G-real: 0.71). Each entry = a short case stem taken from the task's own text (facts only, shortened) + the task's question,
 * written by hand, checked mechanically (numbers/names in the source, anchors) and by a non-blind faithfulness pass, and confirmed by a BLIND second
 * rater (criteria T1–T6 of G-real, mixed with an equal number of dirty decoys). `a` = anchors: einheitSchluessel substrings of the source task —
 * an item offers the unit only if its text contains all of them. fall = case stem (note asks MAX to read the case first). */
export const GEPRUEFT_FALL: ReadonlyArray<{ a: readonly string[]; f: string; fall: boolean }> = [
  { a: ["welchewettbewerbsstrategienachporter","temustelltselbstkeineprodukteher"], fall: true, f: "Die chinesische Plattform Temu verkauft fast alles, von Kleidern bis Elektronik, deutlich günstiger als die Konkurrenz und stellt selbst keine Produkte her. Welche Wettbewerbsstrategie nach Porter verfolgt Temu? Begründen Sie Ihre Antwort." }, // temu-porter · 2024b-wirtschaft-19sf-a1
  { a: ["welchedynamischepreisstrategie","temunichtverkauft"], fall: true, f: "Temu will mit sehr tiefen Preisen schnell Marktanteile gewinnen; ein Handelsexperte rechnet mit steigenden Preisen, sobald der Markt erobert ist. Welche dynamische Preisstrategie verfolgt Temu, Skimming oder Penetration? Begründen Sie." }, // temu-preis · 2024b-wirtschaft-19sf-a1
  { a: ["wiekönntenschweizereinzelunternehmenaufdiekonkurrenzdurchtemureagieren"], fall: true, f: "Die chinesische Billigplattform Temu ist seit vergangenem Sommer auch in der Schweiz aktiv, mit wachsendem Erfolg. Wie könnten Schweizer Einzelunternehmen auf diese Konkurrenz reagieren, um ihre Marktposition zu verteidigen? Erläutern Sie eine mögliche Strategie." }, // temu-reaktion · 2024b-wirtschaft-19sf-a1
  { a: ["beschreibensiedassortimentvontemu"], fall: true, f: "Temu verkauft Kleider, Schuhe, Haushaltsgeräte, Sportartikel, Elektronik und Haustierbedarf; es gibt kaum etwas, das Temu nicht verkauft. Beschreiben Sie das Sortiment von Temu mit den Fachbegriffen breit, schmal, flach oder tief und begründen Sie." }, // temu-sortiment · 2024b-wirtschaft-19sf-a1
  { a: ["anspruchsgruppenkonzept","landwirtschaftskonglomeratpddholdings"], fall: true, f: "Hinter der chinesischen Billigplattform Temu steht das Konglomerat PDD Holdings. Welche Ansprüche stellen die Kunden, die Konkurrenz und die Kapitalgeber an Temu?" }, // temu-anspruch · 2024b-wirtschaft-19sf-a1
  { a: ["startupventurecapitalprivateequityholding"], fall: false, f: "Erklären Sie die Begriffe Venture-Capital und Private-Equity." }, // vargas-begriffe · 2025a-wirtschaft-19sf-a1
  { a: ["vielenstartupsdasgeldausgehtbevordasproduktüberhauptaufdemmarktist"], fall: false, f: "Vielen Start-ups geht das Geld aus, bevor sie überhaupt ein Produkt auf den Markt bringen können. Begründen Sie mit drei unterschiedlichen Aspekten, warum das der Fall sein kann." }, // vargas-geld · 2025a-wirtschaft-19sf-a2
  { a: ["dassvargaseincompanybuildersei"], fall: true, f: "Die schwedische Holding Vargas hat sich auf grüne Technik spezialisiert und zum Beispiel den Batterie-Hersteller Northvolt gegründet. Was bedeutet es, dass Vargas ein Company Builder ist?" }, // vargas-builder · 2025a-wirtschaft-19sf-a3
  { a: ["volkswagenhatentschiedendiebatterienselberzuproduzieren"], fall: true, f: "Volkswagen hat entschieden, die Batterien für seine Elektroautos selber zu produzieren und dies nicht mehr den asiatischen Herstellern zu überlassen. Wie heisst der Fachbegriff für diese Vorgehensweise?" }, // vargas-vw · 2025a-wirtschaft-19sf-a5
  { a: ["dassvargasdiepartnerunternehmenineineluxuriösesituationbringt"], fall: true, f: "Die Holding Vargas sucht in der Regel schon vor der Gründung eines Start-ups dessen Kunden. Erklären Sie, warum das die Partner-Unternehmen in eine luxuriöse Situation bringt." }, // vargas-luxus · 2025a-wirtschaft-19sf-a6
  { a: ["offizialdeliktvergehenlegalitätsprinzipunterlassungsdelikt"], fall: false, f: "Erläutern Sie in einem Satz den strafrechtlichen Begriff Offizialdelikt." }, // straf-offizial · 2024b-wirtschaft-19sf-a5
  { a: ["offizialdeliktvergehenlegalitätsprinzipunterlassungsdelikt"], fall: false, f: "Erläutern Sie in einem Satz die strafrechtlichen Begriffe Legalitätsprinzip und Unterlassungsdelikt." }, // straf-legal · 2024b-wirtschaft-19sf-a5
  { a: ["nurdasvorsätzlichehandelniststrafbar"], fall: false, f: "Ist diese Aussage richtig oder falsch? Korrigieren Sie sie, falls sie falsch ist: Nur das vorsätzliche Handeln ist strafbar, Fahrlässigkeit hingegen ist nicht strafbar." }, // straf-vorsatz · 2024b-wirtschaft-19sf-a5
  { a: ["sinnundzweckeinerstrafeistracheundsühne"], fall: false, f: "Ist diese Aussage richtig oder falsch? Korrigieren Sie sie, falls sie falsch ist: Sinn und Zweck einer Strafe ist Rache und Sühne, sowie Prävention und Resozialisierung." }, // straf-zweck · 2024b-wirtschaft-19sf-a5
  { a: ["definierensiedenbegriffbalancedscorecard"], fall: false, f: "Definieren Sie den Begriff Balanced Scorecard." }, // kurz-bsc · 2022a-wirtschaft-19sf-a1
  { a: ["wasisteinestabsstelle"], fall: false, f: "Was ist eine Stabsstelle?" }, // kurz-stab · 2022a-wirtschaft-19sf-a1
  { a: ["wasistderstakeholderansatz"], fall: false, f: "Was ist der Stakeholder-Ansatz?" }, // kurz-stakeholder · 2022a-wirtschaft-19sf-a1
  { a: ["welcherdieliquidenmittelinsverhältniszudenkurzfristigenverbindlichkeitensetzt"], fall: false, f: "Wie heisst der fachlich korrekte Begriff, welcher die liquiden Mittel ins Verhältnis zu den kurzfristigen Verbindlichkeiten setzt?" }, // kurz-liquid · 2022a-wirtschaft-19sf-a1
  { a: ["erklärensiedenbegriffcorporatesocialresponsibility"], fall: false, f: "Erklären Sie den Begriff Corporate Social Responsibility." }, // kurz-csr · 2022a-wirtschaft-19sf-a1
  { a: ["partnernaufeinanderfolgenderleistungsstufenzuroptimierungderschnittstellen"], fall: false, f: "Wie nennt sich die Art der Kooperation, bei welcher zwischen Partnern aufeinanderfolgender Leistungsstufen zur Optimierung der Schnittstellen zusammengearbeitet wird?" }, // kurz-koop · 2022a-wirtschaft-19sf-a1
  { a: ["gemässdenwachstumsstrategienvonansoffgibtesdieproduktentwicklung"], fall: false, f: "Gemäss Ansoff gibt es die Wachstumsstrategien Produktentwicklung, Marktdurchdringung und Marktentwicklung. Welche vierte Strategie fehlt?" }, // kurz-ansoff · 2022a-wirtschaft-19sf-a1
  { a: ["ermittelnsiedenuspvonearlygreenbeidentrockenmischungen"], fall: true, f: "Nicole und Bernd haben EARLY GREEN gegründet und verkaufen vegane Trockenmischungen auf Basis von Saitan bzw. Soja- und Erbsenproteinen, die lagerbar sind und sehr fleischähnlich schmecken. Ermitteln Sie den USP von EARLY GREEN bei den Trockenmischungen." }, // eg-usp · 2022a-wirtschaft-19sf-a3
  { a: ["welchenabsatzwegwürdensiederearlygreenlangfristigempfehlen"], fall: true, f: "Das junge Unternehmen EARLY GREEN verkauft vegane Trockenmischungen und hat mit dem Verkauf über die eigene Homepage begonnen. Nennen Sie die zwei Hauptarten von Absatzwegen, erklären Sie diese und sagen Sie, welchen Sie EARLY GREEN langfristig empfehlen würden." }, // eg-absatz · 2022a-wirtschaft-19sf-a3
  { a: ["istdieferienregelungdieserunternehmungrechtens"], fall: true, f: "Ein neu angestellter Ingenieur erfährt: Er hat 4 Wochen Ferien, kann aber maximal eine Woche am Stück nehmen, und der Arbeitgeber darf ihm, falls nötig, eine Ferienwoche gegen finanzielle Entschädigung kürzen. Ist diese Ferienregelung rechtens?" }, // schiff-ferien · 2022a-wirtschaft-19sf-a3
  { a: ["wassagensiezuderregelungderüberstunden"], fall: true, f: "Ein Chef verlangt von seinem Ingenieur wegen eines wichtigen Auftrags Überstunden; die Hälfte davon kann er sich auszahlen lassen, mit einem Lohnzuschlag von 10 %. Im Arbeitsvertrag ist dazu nichts abgemacht. Ist diese Regelung der Überstunden rechtens?" }, // schiff-ueberstunden · 2022a-wirtschaft-19sf-a3
  { a: ["dasshansennureinearbeitsbestätigungausstellenwill"], fall: true, f: "Ein Ingenieur verlangt nach seiner Kündigung ein Arbeitszeugnis, sein Chef will ihm aber nur eine Arbeitsbestätigung schreiben. Darf der Chef das?" }, // schiff-zeugnis · 2022a-wirtschaft-19sf-a3
  { a: ["rechnungseinesaltenarbeitgebersüberchf15000fürdaszerbrocheneschiffsmodell"], fall: true, f: "Ein Ingenieur stolpert bei der Arbeit, und ein Schiffsmodell im Wert von CHF 15'000 geht zu Bruch. Nach seiner Kündigung stellt ihm der alte Arbeitgeber die CHF 15'000 in Rechnung. Darf der Arbeitgeber das?" }, // schiff-modell · 2022a-wirtschaft-19sf-a3
  { a: ["frauhagenmöchteeinseitigvomvertragzurücktreten"], fall: true, f: "Eine 75-jährige Frau bestellt an ihrer Wohnungstür bei einem Hausierer Kosmetikprodukte für Fr. 205.-. Um welches Geschäft handelt es sich, und wie lange hat sie Zeit, um einseitig vom Vertrag zurückzutreten?" }, // hagen-geschaeft · 2022a-wirtschaft-19sf-a3
  { a: ["inwelcherformmussgemässgesetzderrücktrittvonfrauhagenbekanntgegebenwerden"], fall: true, f: "Eine Frau hat bei einem Hausierer an ihrer Wohnungstür Kosmetika bestellt und möchte nun vom Vertrag zurücktreten. In welcher Form muss sie den Rücktritt gemäss Gesetz bekannt geben?" }, // hagen-form · 2022a-wirtschaft-19sf-a3
  { a: ["antifaltencrèmen57chfgekostethätten"], fall: true, f: "Eine Frau bestellt an ihrer Wohnungstür bei einem Hausierer Gesichtslotionen und Anti-Falten-Crèmen für 57 Franken. Wäre ein einseitiger Rücktritt vom Vertrag möglich? Begründen Sie." }, // hagen-57 · 2022a-wirtschaft-19sf-a3
  { a: ["kannpauladieüberstundenverweigern","alleinerziehendemutter"], fall: true, f: "Paula ist alleinerziehende Mutter; ihr Kind ist bis 18 Uhr in einer Kindertagesstätte, andere Bezugspersonen gibt es nicht. Ihre Chefin verlangt Überstunden für ein dringendes Projekt. Kann Paula die Überstunden verweigern? Prüfen Sie die Tatbestandsmerkmale." }, // paula-ueberstunden · 2023a-wirtschaft-19sfr-a6
  { a: ["definierensiedenbegriffjointventure"], fall: false, f: "Definieren Sie den Begriff Joint Venture." }, // gald-jv · 2024b-wirtschaft-19sf-a2
  { a: ["erläuternsiedreikursbestimmendefaktorenfürgalderma"], fall: true, f: "Das auf Dermatologie spezialisierte Unternehmen Galderma, bekannt für das Sonnenschutzmittel Daylong, will seine Aktien an der SIX Swiss Exchange kotieren lassen. Erläutern Sie drei kursbestimmende Faktoren für Galderma." }, // gald-kurs · 2024b-wirtschaft-19sf-a2
  { a: ["ermittelnsiedenuspdermoonswatch"], fall: true, f: "Swatch und Omega haben die MoonSwatch für 250 Franken lanciert, eine Kollaboration der Speedmaster von Omega mit Swatch. Ermitteln Sie den USP der MoonSwatch." }, // moon-usp · 2022b-wirtschaft-19sf-a3
  { a: ["fürwelchendistributionsweghabensichomegaundswatchentschieden"], fall: true, f: "Die MoonSwatch von Swatch und Omega wird nur in den 110 Swatch-Läden verkauft; wer eine kaufen möchte, muss in einen dieser Läden gehen. Für welchen Distributionsweg haben sich Omega und Swatch entschieden? Erläutern Sie." }, // moon-distribution · 2022b-wirtschaft-19sf-a3
  { a: ["auswelchemgrundhabenomegaundswatchdiemoonswatchnichtlimitiert"], fall: true, f: "Beim Verkaufsstart der MoonSwatch von Swatch und Omega kam es zu einem riesigen Ansturm, trotzdem ist die Uhr nicht limitiert. Aus welchem Grund haben Omega und Swatch die MoonSwatch nicht limitiert? Erläutern Sie." }, // moon-limit · 2022b-wirtschaft-19sf-a3
  { a: ["nickhayekwidersprichtderaussagedassdasprojektdermarkeomegaschadet"], fall: true, f: "Swatch verkauft mit der MoonSwatch für 250 Franken eine Kollaboration mit der Speedmaster von Omega. Swatch-Chef Nick Hayek bestreitet, dass das Projekt der Marke Omega schadet. Erläutern Sie, aus welchem Grund das trotzdem der Fall sein könnte." }, // moon-omega · 2022b-wirtschaft-19sf-a3
  { a: ["dieswatchgroupwurde2021ausdemsmigeworfen"], fall: false, f: "Die Swatch-Group wurde 2021 aus dem SMI geworfen, Logitech erhielt ihren Platz. Was ist der SMI?" }, // moon-smi · 2022b-wirtschaft-19sf-a3
  { a: ["wasmeintlindtsprünglikonkretdamit"], fall: true, f: "Lindt & Sprüngli unterhält langfristige Verträge mit Kakaobauern und achtet auf umweltschonendes Verhalten. Was meint Lindt & Sprüngli konkret mit dem Begriff Nachhaltigkeit in seiner Unternehmensphilosophie?" }, // lindt-nachhaltig · 2020a-wirtschaft-19sf-a4
  { a: ["zweiwesentlicheveränderungenindenbeidenerwähntenumweltsphären"], fall: true, f: "Lindt & Sprüngli setzt beim Rohstoffeinkauf wegen massiver Preisschwankungen immer mehr auf Futures, und Innovationen der Maschinenindustrie ermöglichen eine Individualisierung der Produkte. Beschreiben Sie damit je eine Veränderung in der ökonomischen und in der technologischen Umweltsphäre." }, // lindt-umwelt · 2020a-wirtschaft-19sf-a4
  { a: ["charakterisierensiestichwortartigdassortimentderlindtsprüngli"], fall: true, f: "Lindt & Sprüngli stellt Tafelschokoladen, Pralinen, saisonale Produkte wie Osterhasen und einen Brotaufstrich her. Charakterisieren Sie das Sortiment von Lindt & Sprüngli im Vergleich zur Nestlé AG mit Fachbegriffen und begründen Sie." }, // lindt-sortiment · 2020a-wirtschaft-19sf-a4
  { a: ["wennallosdasstartuplittlelunchvollständigkauft"], fall: true, f: "Der Lebensmittelhersteller Allos hat das Food-Start-up Little Lunch vollständig gekauft und sich damit im E-Commerce und bei Fertiggerichten verstärkt. Wie nennt man diese Kooperationsform in der Fachsprache?" }, // allos-koop · 2022a-wirtschaft-19sf-a2
  { a: ["dietartexaufstrichealsabendbrotmarkefürdiegesamtefamiliezuetablieren"], fall: true, f: "Allos will seine Traditionsmarke Tartex, einen vegetarischen Brotaufstrich, als Abendbrotmarke für die gesamte Familie etablieren. Welche Wachstumsstrategie gemäss Ansoff steckt dahinter?" }, // allos-ansoff · 2022a-wirtschaft-19sf-a2
  { a: ["wasbedeuteteswenndiebiosupermärktevonallosexklusivbeliefertwerden"], fall: true, f: "Der Lebensmittelhersteller Allos beliefert unter der Marke Allos exklusiv den Bio-Fachhandel. Was bedeutet es, wenn die Bio-Supermärkte von Allos exklusiv beliefert werden?" }, // allos-exklusiv · 2022a-wirtschaft-19sf-a2
  { a: ["warumwirdderantiquiertenamemanufakturinderfirmenbezeichnungbehalten"], fall: true, f: "Der Bio-Lebensmittelhersteller Allos arbeitet so professionell wie Nestlé, nennt sich aber weiterhin Allos Hof-Manufaktur. Warum wird der antiquierte Name Manufaktur in der Firmenbezeichnung behalten?" }, // allos-manufaktur · 2022a-wirtschaft-19sf-a2
  { a: ["handeltessichbeimkaufdeshubstaplersumeinegattungswareodereinespeziesware"], fall: true, f: "H. verkauft M. einen gebrauchten Hubstapler des Typs TCM, der laut Vertrag ein Automatikgetriebe haben soll. Handelt es sich beim Kauf des Hubstaplers um eine Gattungsware oder eine Speziesware? Begründen Sie Ihre Antwort." }, // hub-gattung · 2025a-wirtschaft-19sf-aiv6
  { a: ["fixkaufeinenmahnkaufodereinverfalltagsgeschäft"], fall: true, f: "H. verpflichtet sich, M. innert ca. zwei Wochen einen gebrauchten Hubstapler zu liefern. Handelt es sich um einen Fixkauf, einen Mahnkauf oder ein Verfalltagsgeschäft? Begründen Sie Ihre Antwort." }, // hub-fix · 2025a-wirtschaft-19sf-aiv6
  { a: ["erläuternsiewarummkeinwandlungsrechthat"], fall: true, f: "H. liefert M. statt des vereinbarten Hubstaplers mit Automatikgetriebe einen mit Handschaltgetriebe. M. beruft sich auf die Sachgewährleistung und will ein Wandlungsrecht geltend machen. Erläutern Sie, warum M. kein Wandlungsrecht hat." }, // hub-wandlung · 2025a-wirtschaft-19sf-aiv6
  { a: ["kannbennoüberhauptvorvertragzurücktreten"], fall: true, f: "Benno bestellt am 5. Februar online ein Bett, Lieferfrist 14 Tage. Am 6. März hat er noch nichts erhalten und auch nichts gehört, deshalb kauft er ein anderes Bett. Kann Benno überhaupt vom Vertrag zurücktreten? Begründen Sie." }, // benno-ruecktritt · 2024b-wirtschaft-19sf-a6
  { a: ["wanngehennutzenundgefahrfürdasbettaufbennoüber"], fall: true, f: "Benno kauft online ein neues Bett, ein Unikat, das ihm franko und zollfrei geliefert werden soll. Wann gehen Nutzen und Gefahr für das Bett auf Benno über? Begründen Sie." }, // benno-gefahr · 2024b-wirtschaft-19sf-a6
  { a: ["stelltabersogleichfestdassesaneinerstellestarkbeschädigtist"], fall: true, f: "Benno erhält ein online bestelltes Bett rechtzeitig, stellt aber sogleich fest, dass es an einer Stelle stark beschädigt ist. Wie muss Benno gemäss OR vorgehen und welche Möglichkeiten hat er sinnvollerweise?" }, // benno-mangel · 2024b-wirtschaft-19sf-a6
  { a: ["handeltessichindiesembeispielumeinbefristetesoderunbefristetesmietverhältnis"], fall: true, f: "Julia mietet in den Ferien in St. Moritz in einem Fachgeschäft eine Skiausrüstung für einen Tag, für CHF 60.-. Handelt es sich um ein befristetes oder unbefristetes Mietverhältnis? Begründen Sie Ihre Antwort." }, // julia-befristet · 2025a-wirtschaft-19sf-aiv5
  { a: ["wiemüsstejuliavorgehenwennsiedieskiankathrinweitervermietenmöchte"], fall: true, f: "Julia hat in einem Fachgeschäft für einen Tag Ski gemietet. Ihre Freundin Kathrin würde die Ski gerne übernehmen. Wie müsste Julia vorgehen, wenn sie die Ski an Kathrin weitervermieten möchte?" }, // julia-unter · 2025a-wirtschaft-19sf-aiv5
  { a: ["juliamöchtenunfürdieskivonkathrinchf70"], fall: true, f: "Julia hat bei Pedro Ski für einen Tag zu CHF 60.- gemietet und möchte sie ihrer Freundin für CHF 70.- weitervermieten. Pedro ist mit diesem Preis nicht einverstanden. Kann er etwas dagegen tun? Begründen Sie." }, // julia-70 · 2025a-wirtschaft-19sf-aiv5
  { a: ["wielangeistdiekündigungsfristbeieinermietwohnung"], fall: false, f: "Wie lange ist die Kündigungsfrist bei einer Mietwohnung mit unbefristetem Vertrag?" }, // miete-frist · 2025a-wirtschaft-19sf-aiv5
  { a: ["beieinemunbefristetenmietverhältnisdiemietebezahltwerden"], fall: false, f: "Zu welchem Zeitpunkt muss gemäss Gesetz bei einem unbefristeten Mietverhältnis die Miete bezahlt werden?" }, // miete-zahlung · 2025a-wirtschaft-19sf-aiv5
  { a: ["obaucheinsogenanntergrundlagenirrtumvorliegt"], fall: true, f: "Ein Kunstsammler kauft für CHF 2'500'000 ein Gemälde samt Echtheitszertifikat. Ein Jahr später bestätigt eine Untersuchung, dass es eine Fälschung ist. Prüfen Sie, ob ein Grundlagenirrtum vorliegt." }, // bild-irrtum · 2020b-wirtschaft-19sf-a5
  { a: ["nennensiefünfanforderungendieerfülltseinmüssendamiteinegmbhgegründetwerdenkann"], fall: false, f: "Nennen Sie fünf Anforderungen, die erfüllt sein müssen, damit eine GmbH gegründet werden kann." }, // gmbh-gruendung · 2020b-wirtschaft-19sf-a6
  { a: ["einegaragemitdemnamendorsazgmbhgegründet"], fall: true, f: "Die Brüder Dorsaz führen in Vevey die Dorsaz Hotel Beau Rivage GmbH. 2015 wird in der Nachbargemeinde eine Garage mit dem Namen Dorsaz GmbH gegründet. Ist diese Firmenwahl rechtlich zulässig? Begründen Sie." }, // gmbh-firma · 2020b-wirtschaft-19sf-a6
  { a: ["ziehtihmdenschadenbeimlieferwagen"], fall: true, f: "Ein Aussendienstmitarbeiter schlittert mit dem Lieferwagen seines Arbeitgebers auf einer Strasse mit Ölfleck in ein entgegenkommendes Auto. Sein Vorgesetzter zieht ihm den Schaden am Lieferwagen von CHF 3'000 vom Lohn ab. Handelt der Vorgesetzte korrekt?" }, // hongler-lohnabzug · 2020a-wirtschaft-19sf-a6
  { a: ["erarbeitetseitneunmonatenfürdiehalterbonbonsag"], fall: true, f: "Ein Mitarbeiter arbeitet seit neun Monaten im Betrieb und fällt nach einem Unfall verletzt aus. Für welchen Zeitraum hat er gemäss OR Anspruch auf Lohnfortzahlung?" }, // hongler-lohnfortz · 2020a-wirtschaft-19sf-a6
  { a: ["möchtesebastianhonglerdeshalbdieferienumzweiwochenkürzen"], fall: true, f: "Ein Mitarbeiter fehlt wegen einer Unfallverletzung zwei Wochen am Arbeitsplatz. Sein Vorgesetzter möchte ihm deshalb die Ferien um zwei Wochen kürzen. Ist dies rechtens?" }, // hongler-ferien · 2020a-wirtschaft-19sf-a6
  { a: ["nebendemorgibtesnochweitereallgemeingültigebestimmungenzumarbeitsrecht"], fall: false, f: "Neben dem OR gibt es noch weitere allgemein gültige Bestimmungen zum Arbeitsrecht. Nennen Sie eine weitere Rechtsquelle." }, // celine-quelle · 2020b-wirtschaft-19sf-a7
  { a: ["einjusstudenthatihrerzählt"], fall: true, f: "Eine Serviceangestellte kündigt selbst und stellt noch während der Kündigungsfrist fest, dass sie schwanger ist. Ein Jus-Student sagt ihr, die Schwangerschaft schütze sie nun gegen jegliche Kündigung. Nehmen Sie Stellung zu dieser Aussage." }, // celine-schwanger · 2020b-wirtschaft-19sf-a7
  { a: ["imherbst2019alsoimdrittendienstjahrwarcélinevaudrozarbeitsunfähig"], fall: true, f: "Eine Serviceangestellte war in ihrem dritten Dienstjahr arbeitsunfähig. Nennen Sie zwei Bedingungen, die gemäss OR erfüllt sein müssen, damit sie trotz Verhinderung der Arbeitsleistung ihren Lohn bekommt." }, // celine-bedingung · 2020b-wirtschaft-19sf-a7
  { a: ["hättedermietvertragzwischensebastianhonglerundderprovidaimmobilienagauchmündlichabgeschlossenwerdenkönnen"], fall: true, f: "Sebastian Hongler mietet eine Wohnung in Dietikon; die Vermieterin schickt ihm einen schriftlichen Mietvertrag. Hätte der Mietvertrag auch mündlich abgeschlossen werden können? Begründen Sie." }, // miet-muendlich · 2020a-wirtschaft-19sf-a7
  { a: ["alleanfallendenreparaturenzulastendesmieters"], fall: true, f: "Im Mietvertrag einer Wohnung steht, dass alle anfallenden Reparaturen zu Lasten des Mieters gehen. Beurteilen Sie diese Bestimmung." }, // miet-reparatur · 2020a-wirtschaft-19sf-a7
  { a: ["einekautionüberviermonatszinsenleisten"], fall: true, f: "Ein Mieter musste beim Antritt seiner Wohnung eine Kaution über vier Monatszinsen leisten. Beurteilen Sie die Höhe dieser Kaution." }, // miet-kaution · 2020a-wirtschaft-19sf-a7
  { a: ["wieistdierechtslagefürdenmieter"], fall: true, f: "Die Freundin eines Mieters will die Mietwohnung mit neuen Farben streichen; er will sich vorher rechtlich absichern. Wie ist die Rechtslage für den Mieter?" }, // miet-farbe · 2020a-wirtschaft-19sf-a7
  { a: ["woistdergesetzlicheerfüllungsort"], fall: true, f: "Die Halter Bonbons AG bestellt bei der Chrüter Oski AG in Langnau im Emmental 24 Säcke Alpenkräuter. Wo ist der gesetzliche Erfüllungsort, wenn im Kaufvertrag nichts vereinbart wurde?" }, // kauf-erfuellungsort · 2020a-wirtschaft-19sf-a8
  { a: ["kannderkäuferaufdemursprünglichenangebot"], fall: true, f: "Ein Privatverkäufer bietet eine Corvette online für CHF 124'000 an. Bei der Besichtigung nennt er dem interessierten Käufer plötzlich einen Preis von CHF 142'000. Kann der Käufer auf dem ursprünglichen Angebot bestehen?" }, // kauf-corvette · 2020a-wirtschaft-19sf-a8
  { a: ["wieistdieerfüllungbezüglichdeszeitpunktesgeregelt"], fall: true, f: "Käufer und Verkäufer einer Oldtimer-Corvette besiegeln das Geschäft per Handschlag. Wie ist die Erfüllung bezüglich des Zeitpunktes geregelt, wenn keine weiteren vertraglichen Vereinbarungen getroffen werden?" }, // kauf-handschlag · 2020a-wirtschaft-19sf-a8
  { a: ["mussherrkellerschadenersatzbezahlen"], fall: true, f: "Ein Verkäufer kann bestellten Spezialdünger aus Russland wegen neuer Wirtschaftssanktionen nicht liefern; Russland ist das einzige Land, das diesen Dünger produziert, Ersatz findet er keinen. Muss der Verkäufer Schadenersatz bezahlen? Begründen Sie." }, // duenger-schaden · 2022b-wirtschaft-19sf-a6
  { a: ["zweiartenvonunzulässigenvertragsinhalten"], fall: false, f: "Gemäss OR gibt es zwei Arten von unzulässigen Vertragsinhalten, welche zu Nichtigkeit führen. Nennen und erklären Sie diese zwei Arten." }, // duenger-nichtig · 2022b-wirtschaft-19sf-a6
  { a: ["wasverstehtmanindiesemzusammenhanguntersicherheit"], fall: false, f: "Neben der Rentabilität sind Sicherheit und Liquidität wichtige Aspekte für das Management oder die Shareholder. Was versteht man in diesem Zusammenhang unter Sicherheit und unter Liquidität?" }, // liq-sicherheit · 2020a-wirtschaft-19sf-a11
  { a: ["würdensieeherindieaktieodereherindieobligationinvestieren"], fall: true, f: "Sie können in eine Aktie mit einer Rendite von 3,3 % oder in eine Obligation mit einer Rendite von 3,1 % investieren. Wofür entscheiden Sie sich? Gehen Sie nicht nur auf die Rendite ein, sondern auf mindestens ein weiteres Investitionskriterium." }, // wp-entscheid · 2022b-wirtschaft-19sf-a2
  { a: ["eigentumsverhältnisse","mitbestimmungsrecht","risikoalsanlageinstrument"], fall: false, f: "Erklären Sie die Unterschiede zwischen Aktien und Obligationen bezüglich Eigentumsverhältnis, Mitbestimmungsrecht und Risiko als Anlageinstrument." }, // ao-unterschied · 2024a-wirtschaft-19sf-a1
  { a: ["eineaktiengesellschaftbeschafftsichneueskapitalmitderausgabevonneuenobligationen"], fall: true, f: "Eine Aktiengesellschaft beschafft sich neues Kapital mit der Ausgabe von neuen Obligationen. Ist die Obligation hier ein Anlage- oder ein Finanzierungsinstrument? Begründen Sie." }, // ao-finanz · 2024a-wirtschaft-19sf-a1
  { a: ["wieheisstdiekonkretevertriebspolitikderbodenseebonbonag"], fall: true, f: "Die Bodensee Bonbon AG exportiert Kräuterbonbons in viele Länder und arbeitet dabei mit rund 40 Vertriebspartnern zusammen. Wie heisst ihre Vertriebspolitik mit dem Fachbegriff? Begründen Sie Ihre Antwort." }, // bonbon-vertrieb · 2020a-wirtschaft-19sf-a3
  { a: ["umwelcheverfahrensartprozessarthandeltessich"], fall: true, f: "Bieri hat sein Heimwesen an Pfarrer Schneuwly verkauft und klagt später auf Nichtigerklärung des Kaufvertrages, weil sein Knecht bei der Beurkundung als Zeuge auftrat. Um welche Verfahrensart handelt es sich? Begründen Sie." }, // bieri-verfahren · 2023a-wirtschaft-19sfr-a5
  { a: ["wieheissendiebeidenprozessparteien"], fall: true, f: "Bieri klagt gegen Pfarrer Schneuwly auf Nichtigerklärung eines Kaufvertrages über ein landwirtschaftliches Heimwesen. Wie heissen die beiden Prozessparteien mit dem Fachbegriff?" }, // bieri-parteien · 2023a-wirtschaft-19sfr-a5
  { a: ["aufwelchenrechtsgrundsatzkönntesichschneuwly"], fall: true, f: "Bieri verkauft sein Heimwesen und nennt für die Beurkundung selbst seinen Knecht als Zeugen. Zwei Jahre später verlangt er wegen genau dieses Formfehlers die Nichtigkeit des Vertrags. Auf welchen Rechtsgrundsatz könnte sich der Käufer Schneuwly stützen?" }, // bieri-grundsatz · 2023a-wirtschaft-19sfr-a5
  { a: ["definierensiemietvertrag"], fall: false, f: "Definieren Sie den Begriff Mietvertrag." }, // bieri-miete · 2023a-wirtschaft-19sfr-a5
];
// </GEPRUEFT_FALL>
