// RELAY / REPEAT FIX (2026-11-24). Suat: «2 max oturumu yaptım tekrarlar eksikler var kontrol et».
// Pure helpers (no React, no socket) so the scheduler, the post-relay note and the repeat matcher can be tested with
// replayed session data (tests/relay-devir.test.ts).
//
// Measured in sessions 79c5e4d8 and d6c2d9cf (2026-11-24, latencyLog + turnLog):
//  1. RELAY TIMER LEAK. 79c5e4d8 had 10 relays in 41 min, not 5. Each relay_switch has a child relay exactly 8.0 min
//     later (13.0→21.0, 17.7→25.7, 21.4→29.4, 25.8→33.8, 28.3→36.3, 29.8→37.8): several 8-minute chains ran in
//     parallel, because call/page.tsx scheduleRelay() overwrote relayTimerRef without clearing the timer already in it.
//     Whatever armed the second timer, the result is the same: an orphan the urgent paths can no longer cancel.
//     FIX: RelayZeitgeber owns exactly ONE timer — arm() always cancels the previous one, and a fired callback whose
//     generation is no longer current does nothing.
//  2. REPLAY AFTER RELAY. The first MAX turn on a new connection replayed his own earlier sentences (13.25 min: «die
//     wasserliebenden Köpfe gegen aussen …» from Punkt 1, then the last question twice; 36.66 min likewise). It was not
//     a user turn that triggered it but the new connection's idle watchdog (nudge «idle» 0.17–0.23 min after
//     relay_switch): the fresh connection did not know that MAX's question was still open, used the 10-s idle window and
//     sent «keep going» — with nothing new in context the model continued the carryover, i.e. repeated it.
//     FIX: the old connection's watchdog state is handed over; the first post-relay nudge says explicitly what to do and
//     forbids repeating anything from the carryover.
//  3. FALSE «FRÜHERE SITZUNG» ALARMS. 7 of the alarms in 79c5e4d8 matched on generic words only («würde, passieren»,
//     «nennt, diese», «Beispiel, Alltag», «fällt, Beispiel»), because the match ratio was taken over the SMALLER word set
//     (a 3-word old question matched any long new one). Every alarm also injects a Regie note, so false alarms add noise.
//     FIX: generic question words are stop words, and a match needs ≥ 3 shared distinctive words AND half of the LARGER set.

/* ---------- 1. relay timer: one owner ---------- */
export type ZeitApi = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (h: unknown) => void;
  now: () => number;
};

export class RelayZeitgeber {
  private handle: unknown = null;
  private gen = 0;
  private armedAt = 0;
  private delay = 0;
  constructor(private api: ZeitApi) {}
  /** Arms the ONE relay timer; any timer armed before is cancelled. `run` is only called if this arm is still current. */
  arm(delayMs: number, run: () => void): void {
    this.cancel();
    const g = ++this.gen;
    this.armedAt = this.api.now();
    this.delay = Math.max(0, delayMs);
    this.handle = this.api.setTimeout(() => {
      if (g !== this.gen) return; // a newer arm (or cancel) replaced this one
      this.handle = null;
      run();
    }, this.delay);
  }
  cancel(): void {
    if (this.handle !== null) this.api.clearTimeout(this.handle);
    this.handle = null;
    this.gen++;
  }
  /** Pause: cancel and return the remaining budget (for resume). */
  pause(): number {
    const rest = this.handle !== null ? Math.max(0, this.delay - (this.api.now() - this.armedAt)) : 0;
    this.cancel();
    return rest;
  }
  get armed(): boolean { return this.handle !== null; }
}

/* ---------- 2. watchdog state across a relay ---------- */
export type IdleZustand = {
  /** MAX's last turn asked something and Suat has not answered yet (he may be thinking). */
  offeneFrage: boolean;
  /** Suat spoke after MAX's last audio and MAX has not reacted yet. */
  antwortOffen: boolean;
  /** DALGA 1b · D5: MAX's last questions on the old connection (letzteMaxFragen) — named as «schon gestellt». Absent = old note. */
  letzteFragen?: string[];
  /** 2026-12-02 (stumm-karar.ts): the old connection was SILENT on an open socket — the new one gets the post-relay note at once. */
  sofort?: boolean;
  /** Stall relays made for the current unanswered utterance (loop guard across connections). */
  stummVersuch?: number;
};

/** First nudge on a NEW connection (instead of the generic «keep going»). Never asks to repeat; names the one next move. */
export function nachRelayNotiz(z: IdleZustand): string {
  const kopf = "(Regie-Notiz, kein Gesprächsbeitrag: Die Verbindung wurde gerade erneuert. Alles, was im Verlauf mit «MAX HAT SCHON GESAGT» markiert ist, hast DU schon gesagt — wiederhole davon NICHTS: kein Lob, keine Bestätigung, keine Frage noch einmal, auch nicht umformuliert."
    + (z.letzteFragen?.length ? ` ${schonGestelltSatz(z.letzteFragen)}` : "");
  if (z.antwortOffen) return `${kopf} Er hat zuletzt etwas gesagt (unten im Verlauf als «Suat sagte»), und du hast noch nicht reagiert. Reagiere jetzt NUR auf diese letzte Äusserung und mach mit dem nächsten NEUEN Schritt weiter.)`;
  if (z.offeneFrage) return `${kopf} Deine letzte Frage ist noch offen — er denkt vermutlich nach. Sag höchstens einen ganz kurzen Satz wie «Lass dir ruhig Zeit.» und warte dann auf seine Antwort.)`;
  return `${kopf} Mach mit dem nächsten NEUEN Schritt des aktuellen Punkts weiter, der noch nicht im Verlauf steht.)`;
}

/** DALGA 1b · D5 (TESHIS K4: Teezoll 5,0 → 9,2 dk across a relay, Reihenfolge-III 27,1 → 29,1): MAX's last `k` questions (≥ 5 words)
 *  in the transcript, oldest first — answered or not. */
export function letzteMaxFragen(transcript: string, k = 3): string[] {
  const out: string[] = [];
  for (const z of String(transcript || "").slice(-8000).split("\n")) if (z.startsWith("Max: "))
    for (const s of z.slice(5).split(/(?<=[.!?])\s+/)) if (s.trim().endsWith("?") && s.trim().split(/\s+/).length >= 5) out.push(s.trim().slice(0, 200));
  return out.slice(-k);
}
export const schonGestelltSatz = (fragen: string[]) =>
  `SCHON GESTELLT (deine letzten Fragen — keine davon noch einmal, auch nicht umformuliert; ist die letzte noch offen, wartest du auf seine Antwort): ${fragen.map((f) => `«${f}»`).join(" · ")}`;
/** DALGA 1b · D5: in-session repetition stopper. n = how often the same question was asked in the Punkt. Before (frueh = false): note
 *  at the 3rd asking, STOPP at the 4th (chem-stoff-02: Thermometer 6×). DALGA 1b: note at the FIRST repeat (2nd asking), STOPP at the 3rd. */
/** DALGA 2 round 2: the Regie-Notiz for a question that was already asked in an EARLIER session when it must be replaced AT ONCE (respond:true):
 *  no apology, no repeat, ONE new question on the same Punkt, a step higher. */
export function fruehFrageSofortNotiz(satz: string): string {
  return `(Regie-Notiz, nicht vorlesen: Diese Frage («${satz.slice(0, 80)}») hattet ihr schon in einer FRÜHEREN Sitzung. Frag sie NICHT noch einmal und entschuldige dich nicht: stell JETZT eine andere Frage zum selben Punkt — eine Stufe höher (Anwendung oder Urteil), mit anderer Struktur und anderen Wörtern. Eine Frage, dann schweig.)`;
}
export function wiederholungStufe(n: number, frueh: boolean): "keine" | "notiz" | "stopp" {
  const notizAb = frueh ? 2 : 3, stoppAb = frueh ? 3 : 4;
  return n >= stoppAb ? "stopp" : n >= notizAb ? "notiz" : "keine";
}

/** DALGA 1b · D5: the Regie note for a repeated question. «notiz» (with frueh: the FIRST repeat) — new level or next Punkt, never give
 *  the answer away (D13 / «Lösung vorgesagt»); only the STOPP lets MAX say the answer himself and close «unsicher». frueh = false:
 *  the texts before DALGA 1b, byte for byte. */
export function wiederholungNotiz(stufe: "notiz" | "stopp", n: number, satz: string, frueh: boolean): string {
  const q = satz.slice(0, 80);
  if (stufe === "stopp") return `(Regie-Notiz, nicht vorlesen: STOPP. Du hast diese Frage ${n}× gestellt («${q}») — das ist ein Fehler. Sag JETZT die richtige Antwort in einem Satz selbst und rufe SOFORT punkt_abschliessen mit status «unsicher» auf (grund: Wiederholung). Kein weiteres Wort zu dieser Frage, keine umformulierte Fassung.)`;
  if (frueh) return `(Regie-Notiz, nicht vorlesen: Diese Frage hast du gerade schon gestellt («${q}»). Stell sie NICHT noch einmal, auch nicht umformuliert — neue Stufe oder nächster Punkt: eine Frage höherer Stufe (Anwendung, Beurteilung, neuer Fall) oder punkt_abschliessen. Nicht die Antwort verraten.)`;
  return `(Regie-Notiz, nicht vorlesen: Du hast diese Frage jetzt ${n}× gestellt («${q}»). Stell sie NICHT noch einmal. Sag die richtige Antwort jetzt SELBST in einem Satz, er wiederholt sie EINMAL, dann punkt_abschliessen — oder geh zu einer NEUEN Frage auf höherer Stufe (Anwendung, Beurteilung).)`;
}

/** The post-relay note is valid only for the FIRST silence of the new connection: as soon as Suat speaks or MAX produces
 *  audio on it, or after NACH_RELAY_MAX_MS, the ordinary nudges apply again. Otherwise the note would arrive minutes later
 *  (d6c2d9cf: first idle nudge on connection 3 came 6.7 min after its relay) and tell MAX to react to an old «Suat sagte». */
export const NACH_RELAY_MAX_MS = 60_000;
export function nachRelayAktiv(seitMs: number, nowMs: number, aktivitaetSeitRelay: boolean): boolean {
  return !aktivitaetSeitRelay && nowMs - seitMs <= NACH_RELAY_MAX_MS;
}

/** After a relay the idle window starts with the open-question window if a question was open (the 10-s window nudged
 *  13 s after relay_switch in 79c5e4d8 while Suat was still thinking about MAX's question). */
export function nachRelayFenster(z: IdleZustand | undefined, idleMs: number, offeneFrageMs: number): number {
  return z?.offeneFrage ? Math.max(idleMs, offeneFrageMs) : idleMs;
}

/* ---------- 3. question repeat matcher ---------- */
/** Moved here from call/page.tsx (unchanged) so the page and the tests use one list. */
export const FRAGE_WORT_STOP = /^(eine?[mnrs]?|der|die|das|den|dem|des|und|oder|aber|noch|mal|jetzt|dann|also|bitte|doch|denn|genau|eigentlich|kannst|könnten|können|sie|du|dir|mir|ihnen|wie|was|warum|wieso|welche[mnrs]?|ist|sind|hat|haben|wird|werden|nicht|auch|mit|für|von|bei|aus|zum|zur|im|in|an|auf|es|sich|man|uns|experte|experten|prüfung|prüfungskommission|kommission|sollst|stell|frage|nochmal|okay|würdest|sagen|dazu|gehört|lass|lassen)$/;

/** Generic question words: they say nothing about WHICH question it is (79c5e4d8 false alarms). Lower-case, ≥ 4 letters. */
export const FRAGE_GENERISCH = /^(würde[nst]?|wäre[nst]?|passiert|passieren|nennt|nennen|nenne|nennst|diese[mnrs]?|dieser|beispiel[es]?|alltag|fällt|fallen|weitere[mnrs]?|noch|kurz|zusammengefasst|zusammen|sagen|sag[est]?|genau|überleg|überlege|denk|denke|denken|stell|stelle|vorstellen|erzähl|erzähle|erzählen|beschreib|beschreibe|beschreiben|erklär|erkläre|erklären|bitte|meiner|deiner|ihrer|unsere?|etwas|einmal|wofür|womit|woran|wodurch|worum|damit|dabei|dafür|wenn|dass|weil|dann|denn|schon|jetzt|heute|gerade|wirklich|ganz|mehr|viel|viele|wichtig|eigentlich|einfach|selbst|immer|andere[mnrs]?|nächste[mnrs]?|letzte[mnrs]?|meinst|findest|glaubst|weisst|kennst|hast|habe|haben|machen|macht|kommt|geht|gibt|heisst|heißt|nennt)$/;

export function frageWorteStreng(satz: string, stop: RegExp): Set<string> {
  return new Set((satz.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).filter((x) => !stop.test(x) && !FRAGE_GENERISCH.test(x)));
}

/** In-session counting keeps the RULE BEFORE 2026-11-24 (unchanged behaviour of the 3×/4× stopper): stop words only, ratio over
 *  the SMALLER set ≥ 0.6. Measured on 79c5e4d8: the strict rule would split the drawing question (old 4× → 3× + 2×) and fire later. */
export function frageWorteAlt(satz: string, stop: RegExp): Set<string> {
  return new Set((satz.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).filter((x) => !stop.test(x)));
}
export function gleicheFrageImGespraech(a: Set<string>, b: Set<string>): boolean {
  const gemeinsam = [...a].filter((x) => b.has(x)).length;
  return gemeinsam / Math.max(1, Math.min(a.size, b.size)) >= 0.6;
}

/** EARLIER-SESSION questions only: same question? ≥ 3 shared distinctive words AND ≥ half of the LARGER word set (identical or near-identical wording). */
export function gleicheFrage(a: Set<string>, b: Set<string>): boolean {
  const gemeinsam = [...a].filter((x) => b.has(x)).length;
  return gemeinsam >= 3 && gemeinsam / Math.max(1, Math.max(a.size, b.size)) >= 0.5;
}

/* ---------- 4. questions already answered before the relay (2026-11-27) ----------
   24fd9c8c: after the 8,23-min relay MAX asked «Warum glaubst du, hat London die Zölle auf Tee belassen …» again, although Suat
   had answered it at 6,1 min (in the previous Punkt) — nothing told the new connection it was done. The note now lists MAX's
   questions from the carried-over stretch (last 8000 characters, as summarizeForCarryover) that Suat answered afterwards. */
export function beantworteteFragenSeitPunkt(transcript: string, max = 8): string[] {
  const zeilen = String(transcript || "").slice(-8000).split("\n");
  const out: string[] = [];
  let offen: string[] = [];
  for (const z of zeilen) {
    if (z.startsWith("Max: ")) {
      for (const s of z.slice(5).split(/(?<=[.!?])\s+/)) if (s.trim().endsWith("?") && s.trim().split(/\s+/).length >= 5) offen.push(s.trim());
    } else if (z.startsWith("Suat: ") && z.slice(6).trim().split(/\s+/).length >= 4) {
      for (const f of offen) if (!out.includes(f)) out.push(f);
      offen = [];
    }
  }
  return out.slice(-max);
}

/* ---------- 5. DALGA 5 (2026-12-13, session 900321ea): verbatim replay ----------
   Measured (gesch-usa-02 Lernen, 25 min, Suat hung up): MAX's 58–63-word block «Du meinst, der Kongress kann das Veto mit einer
   Zweidrittelmehrheit überstimmen … Du hast die doppelte Begrenzung der Macht also gut verstanden. Wollen wir weitermachen?»
   (said once on connection 1 at 11.8 min) came back word for word at 20.97, 24.08 and 24.83 min on connections 2 and 3.
   Rebuilt payloads (scratch beweis/payloads.ts, the real functions on the real transcript): the block is in NO Regie note and NO
   tool answer of those connections — it is only in the relay carryover (systemPrompt «BISHERIGER VERLAUF», session-relay.ts
   summarizeForCarryover), labelled «[MAX HAT SCHON GESAGT — nicht wiederholen]». Every replay followed an injection on an idle
   model (two punkt_abschliessen rejections + two notes at 20.59–20.79; the STOPP note at 23.91; the next-Punkt tool answer at 24.56):
   the label does not hold — the model copies the most «closing-like» stretch of its own carried-over text.
   (a) carryoverKompakt: MAX's earlier turns travel as a SHORT gist (first words + his questions), never as whole sentences; only
       MAX's last turn stays complete (it may hold the open question). Unprefixed paragraph lines of a MAX turn («Du hast»,
       «Kommen wir» — the caption composer splits turns) are MAX's too: 6 of them went out unlabelled at the 14.0-min relay.
   (b) woertlicheWiederholung: the screen measures each finished MAX turn against his earlier turns (longest shared run of words,
       du/Sie forms and fillers ignored — «Du meinst» = «Sie meinen»), so a replay is caught on the connection where it happens. */
const MAX_ZEILE = /^Max: /;
const HITAP_WORT = new Set(["du", "sie", "dir", "dich", "ihnen", "dein", "deine", "deinen", "ihre", "ihren", "meinst", "meinen", "hast", "haben", "denk", "denken", "mhm", "also", "aber", "und"]);
export const WOERTLICH_MIN = 20; // 20 eski Lernen oturumunda 15–19 kelimelik eşleşmeler kalıp soru başlarıydı («stell dir vor, du bist ein Experte …»); 900321ea: 52–63
const woertlichFolge = (t: string) => (String(t || "").toLowerCase().normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !HITAP_WORT.has(w));
/** Longest run of identical words shared by `neu` and `alt` (du/Sie and fillers ignored). */
export function laengsteGemeinsameFolge(neu: string, alt: string): { n: number; text: string } {
  const A = woertlichFolge(neu), B = woertlichFolge(alt);
  if (!A.length || !B.length) return { n: 0, text: "" };
  let best = 0, end = 0; const prev = new Array<number>(B.length + 1).fill(0);
  for (let i = 1; i <= A.length; i++) {
    let diag = 0;
    for (let j = 1; j <= B.length; j++) { const tmp = prev[j]; prev[j] = A[i - 1] === B[j - 1] ? diag + 1 : 0; if (prev[j] > best) { best = prev[j]; end = i; } diag = tmp; }
  }
  return { n: best, text: A.slice(end - best, end).join(" ") };
}
/** MAX turns of a transcript (a turn = «Max: » lines + their unprefixed paragraph lines, up to the next «Suat: »). */
export function maxTurne(transcript: string): string[] {
  const out: string[] = []; let cur: string[] | null = null;
  for (const z of String(transcript || "").split("\n")) {
    if (z.startsWith("Suat: ")) { if (cur) out.push(cur.join(" ")); cur = null; continue; }
    if (z.startsWith("[")) continue; // screen lines do not end MAX's turn
    if (MAX_ZEILE.test(z)) { (cur ??= []).push(z.slice(5)); continue; }
    if (cur && z.trim()) cur.push(z.trim());
  }
  if (cur) out.push(cur.join(" "));
  return out.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
}
/** The finished MAX turn `turn` repeats ≥ min words of one of his earlier turns (`transcriptVorher` = transcript before this turn). */
export function woertlicheWiederholung(turn: string, transcriptVorher: string, min = WOERTLICH_MIN): { n: number; text: string } | null {
  let best = { n: 0, text: "" };
  for (const alt of maxTurne(transcriptVorher)) { const r = laengsteGemeinsameFolge(turn, alt); if (r.n > best.n) best = r; }
  return best.n >= min ? best : null;
}
export const woertlichNotiz = (n: number, text: string) =>
  `(Regie-Notiz, nicht vorlesen: Du hast eben ${n} Wörter WÖRTLICH aus einem früheren Beitrag wiederholt («${text.split(" ").slice(0, 10).join(" ")} …»). Das hat er schon gehört. Kein Lob, keine Bestätigung, kein «Wollen wir weitermachen?»: stell die nächste NEUE Frage dieses Punkts — oder, wenn keine mehr offen ist, ruf punkt_abschliessen auf.)`;
/** (a) The relay carryover without MAX's earlier sentences word for word. Last 8000 characters as before; Suat's lines and screen
 *  lines unchanged; MAX's last turn complete; every earlier MAX turn → «[MAX HAT SCHON GESAGT — Inhalt, nicht wiederholen] <first
 *  words> … Fragen: «…»». */
export function carryoverKompakt(transcript: string): string {
  const zeilen = String(transcript || "").slice(-8000).split("\n");
  // group: MAX turn = «Max: » line + following unprefixed non-screen lines (until Suat/next Max line)
  type Block = { max: boolean; zeilen: string[] };
  const bl: Block[] = [];
  let inMax = false;
  for (const z of zeilen) {
    if (MAX_ZEILE.test(z)) { const last = bl[bl.length - 1]; if (last?.max && inMax) last.zeilen.push(z.slice(5)); else bl.push({ max: true, zeilen: [z.slice(5)] }); inMax = true; continue; }
    if (z.startsWith("Suat: ")) { bl.push({ max: false, zeilen: [`[Suat sagte] ${z.slice(6)}`] }); inMax = false; continue; }
    if (z.startsWith("[")) { bl.push({ max: false, zeilen: [z] }); continue; } // a screen line inside a MAX turn does not end it
    if (inMax && z.trim()) { const last = [...bl].reverse().find((b) => b.max); last?.zeilen.push(z.trim()); continue; }
    if (z.trim()) bl.push({ max: false, zeilen: [z] });
  }
  const letzteMax = bl.map((b, i) => (b.max ? i : -1)).filter((i) => i >= 0).pop() ?? -1;
  const verlauf = bl.map((b, i) => {
    if (!b.max) return b.zeilen.join("\n");
    const voll = b.zeilen.join(" ").replace(/\s+/g, " ").trim();
    if (i === letzteMax) return `[MAX HAT SCHON GESAGT — nicht wiederholen] ${voll}`;
    // DALGA 5 phase 2: his questions travel too, but only as their first words (≤ 10) — no earlier MAX run ≥ 12 words survives
    const kopf = voll.split(/\s+/).slice(0, 8).join(" ");
    // only the turn's LAST question, first 8 words (two adjacent questions made a 16-word run at the 14.0-min relay)
    const fragen = voll.split(/(?<=[.!?])\s+/).filter((s) => s.trim().endsWith("?") && s.trim().split(/\s+/).length >= 5).slice(-1)
      .map((f) => { const w = f.trim().split(/\s+/); return w.length > 8 ? `${w.slice(0, 8).join(" ")} …?` : f.trim(); });
    return `[MAX HAT SCHON GESAGT — Inhalt, nicht wiederholen] ${kopf} …${fragen.length ? ` Fragen: ${fragen.map((f) => `«${f}»`).join(" ")}` : ""}`;
  }).join("\n");
  const st = lernStand(String(transcript || ""));
  return st ? `${st}\n${verlauf}` : verlauf;
}

/* DALGA 5 phase 2: with MAX's sentences gone the new connection no longer saw WHAT was taught and corrected — it would teach again.
   lernStand = a short, NON-verbatim summary from the WHOLE transcript (not only the last 8000 characters): Punkte with their screen
   verdict, per Punkt the terms MAX explained (term list, not sentences), what MAX corrected (terms of the corrected statement) and the
   open question (first words). Built from screen markers and term lists only, so no MAX sentence can travel through it. */
const TERM_STOP = new Set(["Okay", "Also", "Genau", "Richtig", "Jetzt", "Und", "Aber", "Das", "Die", "Der", "Den", "Dem", "Des", "Ein", "Eine", "Einen", "Wenn", "Weil", "Dann",
  "Wie", "Was", "Warum", "Wer", "Wo", "Welche", "Welches", "Welcher", "Kannst", "Erklär", "Erkläre", "Stell", "Sag", "Du", "Sie", "Ihr", "Wir", "Es", "Er", "Mhm", "Gut", "Super",
  "Beispiel", "Frage", "Punkt", "Prüfung", "Bildschirm", "Satz", "Antwort", "Mal", "Noch", "Hier", "Dabei", "Damit", "Deshalb", "Denk", "Lies", "Ganz", "Sehr", "Kommen", "Wollen",
  "Lass", "Nun", "Schauen", "Hallo", "Heute", "Ende", "Moment", "Minuten", "Erzählen", "Prüfungsblock", "Alles", "Klar", "Stimmt", "Zweitens", "Erstens", "Schritt", "Weiter", "Thema", "Bei", "Für", "Mit", "Von", "Zum", "Zur", "Im", "In", "Am", "Auf", "Ist", "Sind", "Hat", "Haben", "Kann", "Wird", "Werden", "Nicht", "Kein", "Keine", "Nein", "Ja"]);
const KORR = /\b(stimmt (so )?nicht|nicht ganz|nicht richtig|falsch|eigentlich|sondern|verwechselt|richtig ist|ein punkt stimmt nicht|genauer gesagt|du meinst|achtung)\b|\bstimmt es\b.*\baber\b/i;
function terme(t: string, max: number): string[] {
  const out: string[] = [];
  for (const w of String(t).match(/\b[A-ZÄÖÜ][\p{L}-]{3,}\b/gu) ?? []) if (!TERM_STOP.has(w) && !out.includes(w)) { out.push(w); if (out.length >= max) break; }
  return out;
}
export function lernStand(transcript: string): string {
  const z = String(transcript || "").split("\n");
  type P = { titel: string; status?: string; erklaert: string[]; korrigiert: string[]; n: Map<string, number> };
  const ps: P[] = []; let cur: P | null = null; let offen = ""; let maxTurn: string[] = [];
  const turnFertig = () => {
    if (!cur || !maxTurn.length) { maxTurn = []; return; }
    const t = maxTurn.join(" ");
    for (const s of t.split(/(?<=[.!?])\s+/)) {
      if (s.trim().endsWith("?")) continue;
      const tl = terme(s, 6);
      if (KORR.test(s)) { for (const w of tl) if (!cur.korrigiert.includes(w) && cur.korrigiert.length < 8) cur.korrigiert.push(w); }
      else for (const w of tl) cur.n.set(w, (cur.n.get(w) ?? 0) + 1);
    }
    const q = t.split(/(?<=[.!?])\s+/).filter((s) => s.trim().endsWith("?")).pop();
    offen = q ? q.trim().split(/\s+/).slice(0, 8).join(" ") + (q.trim().split(/\s+/).length > 8 ? " …?" : "") : offen;
    maxTurn = [];
  };
  for (const l of z) {
    const mp = /^\[Bildschirm: Punkt (\d+) von \d+ — (.+)\]$/.exec(l);
    if (mp) { turnFertig(); cur = { titel: `Punkt ${mp[1]}: ${mp[2].slice(0, 60)}`, erklaert: [], korrigiert: [], n: new Map() }; ps.push(cur); offen = ""; continue; }
    const ma = /^\[Bildschirm: Punkt (\d+) abgeschlossen — ([^\]·]+)/.exec(l);
    if (ma) { turnFertig(); const p = ps.find((x) => x.titel.startsWith(`Punkt ${ma[1]}:`)); if (p) p.status = ma[2].trim(); continue; }
    if (l.startsWith("Max: ")) { maxTurn.push(l.slice(5)); continue; }
    if (l.startsWith("Suat: ")) { turnFertig(); if (l.slice(6).trim().split(/\s+/).length >= 4) offen = ""; continue; }
    if (l.startsWith("[")) continue;
    if (maxTurn.length && l.trim()) maxTurn.push(l.trim());
  }
  turnFertig();
  if (!ps.length) return "";
  // the terms MAX used most in each Punkt (frequency, then first use) — the gist of what he explained there
  for (const p of ps) p.erklaert = [...p.n].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w]) => w);
  const zeilen = ps.slice(-6).map((p) => `- ${p.titel}${p.status ? ` (${p.status})` : " (läuft)"}${p.erklaert.length ? ` · schon erklärt: ${p.erklaert.join(", ")}` : ""}${p.korrigiert.length ? ` · schon korrigiert (nicht noch einmal korrigieren): ${p.korrigiert.join(", ")}` : ""}`);
  return `[STAND BIS HIER — vom System zusammengefasst, nicht wörtlich, nicht vorlesen; erkläre das schon Erklärte NICHT neu, sondern bau darauf auf]\n${zeilen.join("\n")}${offen ? `\n- offene Frage an ihn: «${offen}»` : ""}`;
}
/** (b) for the screen: MAX's LAST turn in `transcript` against all his earlier turns. */
export function letzterMaxTurnWoertlich(transcript: string, min = WOERTLICH_MIN): { n: number; text: string } | null {
  const t = maxTurne(transcript); if (t.length < 2) return null;
  const neu = t[t.length - 1]; let best = { n: 0, text: "" };
  for (const alt of t.slice(0, -1)) { const r = laengsteGemeinsameFolge(neu, alt); if (r.n > best.n) best = r; }
  return best.n >= min ? best : null;
}
/** The carryover as it was until DALGA 5 (session-relay.ts summarizeForCarryover, byte for byte): last 8000 characters, «Max: » lines
 *  labelled, «Suat: » lines labelled, everything else (incl. MAX's unprefixed paragraph lines) unchanged. */
export function carryoverAlt(transcript: string): string {
  return transcript.slice(-8000).split("\n").map((z) =>
    z.startsWith("Max: ") ? `[MAX HAT SCHON GESAGT — nicht wiederholen] ${z.slice(5)}`
    : z.startsWith("Suat: ") ? `[Suat sagte] ${z.slice(6)}` : z).join("\n");
}
