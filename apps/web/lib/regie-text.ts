// REGIE-TEXT FILTER (dalga3, 2026-12-04). Pure — no imports, no clock. Shared by the caption composer (screen) and
// regieZeileBereinigen (transcript + relay hand-over, lib/lern-ablauf.ts).
//
// The live model sometimes SPEAKS a stage-direction note in the format of the notes it receives («Regie-Notiz: Er schweigt.
// Sag dieselbe Frage kürzer oder gib einen Anstoss.» — MAX-SIM r7a/r12; r2a ×2; r5a). Measured over 5,803 cached MAX turns
// (C-olcum 2026-12-04): 4 turns, all four real leaks. Starting point: the prototype regie-filter-v3.mjs.
//
// PRINCIPLE (review F, 2026-12-04): losing a REAL question or feedback from screen / transcript / relay is worse than leaving a
// leaked note visible. So this version is narrower than the prototype:
//  - every marker is anchored at a SENTENCE start («Regie-Notiz:», «(Regie-Notiz», «nicht vorlesen:», «kein Gesprächsbeitrag:/—»,
//    «[Bildschirm:»); a closed «(Regie-Notiz …)» / «[Bildschirm: …]» bracket is removed wherever it is;
//  - a sentence-initial short «Regie:» only counts when what follows reads like a note («Regie: Er schweigt.»), so credit lines
//    («Regie: Fassbinder hat das Stück inszeniert.») stay;
//  - after a marker, at most 3 following sentences go, and only those that are clearly part of a note: third-person narration about
//    the candidate («Er schweigt.», «Der Kandidat …») or an instruction to MAX in the wording of the note templates («Sag dieselbe
//    Frage kürzer …», «Stell eine Nachfrage», «gib einen Anstoss», «Max, …»). Ordinary imperatives to the student («Erkläre bitte
//    die Mitose.», «Sag mir mehr.») and feedback («Seine Antwort war falsch.») stay;
//  - line breaks of the remaining text are kept (numbered «Frage 1: …\nFrage 2: …» stays two lines);
//  - only [ \t] around the anchors (no \s* that backtracks over long newline runs).

const VORFILTER = /Regie|vorlesen|Gesprächsbeitrag|Bildschirm/i;
/** Cheap pre-check (also for a fragment + the last few characters before it): can this text contain a marker at all? */
export const regieVerdacht = (t: string) => VORFILTER.test(t);

/** Marker at the start of a (trimmed) sentence. */
const ANKER = /^[\(\[]?[ \t]*(?:Regie-Notiz(?:en)?[ \t]*[:,]|nicht vorlesen[ \t]*:|kein Gesprächsbeitrag[ \t]*[:—–]|Bildschirm[ \t]*:)/i;
/** Short form «Regie: …» at the start of a sentence — a marker only when the rest reads like a note. */
const REGIE_KURZ = /^[\(\[]?[ \t]*Regie[ \t]*:[ \t]*/i;
/** A bracketed note that opens anywhere in a sentence («…dargestellt?(Regie-Notiz, …»). */
const KLAMMER_AUF = /[\(\[][ \t]*(?:Regie-Notiz|Bildschirm[ \t]*:)/i;
/** Closed bracketed note anywhere in the turn. */
const KLAMMER = /[\(\[][ \t]*(?:Regie-Notiz|Regie[ \t]*:|Bildschirm[ \t]*:|nicht vorlesen[ \t]*:|kein Gesprächsbeitrag)[^\)\]\n]*[\)\]]/gi;
/** Streaming only: a bracketed note that has opened but not closed yet — everything after it is the note so far. */
const KLAMMER_OFFEN = /[\(\[][ \t]*(?:Regie-Notiz|Bildschirm[ \t]*:|nicht vorlesen[ \t]*:|kein Gesprächsbeitrag)[^\)\]]*$/i;
/** Streaming only: the turn so far ENDS in an unmistakable bracketed-note opener being spelled out («(Regie-», «(Regie-No», «[Bildsch»).
 *  Never a bare «Regie», «Re», «R» or «(» (review F: a turn may end that way). */
const OFFEN_ANFANG = /[\(\[][ \t]*(?:Regie-(?:N(?:o(?:t(?:i(?:z)?)?)?)?)?|Bildsch(?:i(?:r(?:m)?)?)?)$/i;
/** Third-person narration about the candidate (the language of the notes MAX receives). */
const ERZAEHLUNG = /^(?:«)?(?:(?:Er|Sie)[ \t]+(?:schweigt|zögert|stockt|überlegt|denkt[ \t]+(?:noch[ \t]+)?nach|sagt[ \t]+nichts|antwortet[ \t]+nicht|bleibt[ \t]+still|ist[ \t]+still|hat[ \t]+gerade|hat[ \t]+eben|wollte|fragt[ \t]+nach|versteht[ \t]+(?:es[ \t]+)?nicht|kommt[ \t]+nicht[ \t]+weiter)\b|Der[ \t]+(?:Kandidat|Benutzer|Prüfling|Schüler|Student)\b)/;
/** Instructions to MAX in the wording of the note templates — never a generic imperative to the student. */
const ANWEISUNG = /^(?:«)?(?:Sag[ \t]+(?:dieselbe|die[ \t]+gleiche|die[ \t]+selbe|deine|die)[ \t]+Frage\b|Sag[ \t]+(?:es|sie)[ \t]+(?:kürzer|einfacher|nochmal|noch[ \t]+einmal|anders)\b|Stell[ \t]+(?:dieselbe|die[ \t]+gleiche|die[ \t]+Frage|eine[ \t]+Nachfrage|jetzt|die[ \t]+nächste)\b|Frag[ \t]+(?:nach|ihn|sie[ \t]+nach)\b|(?:Oder[ \t]+)?[Gg]ib[ \t]+(?:ihm[ \t]+|ihr[ \t]+)?einen[ \t]+(?:kleinen[ \t]+)?Anstoss\b|Gib[ \t]+(?:ihm|ihr)\b|Max,[ \t]|Lass[ \t]+ihn\b|Warte[ \t]+(?:auf[ \t]+seine|bis[ \t]+er)\b|Kündige\b|Wiederhole[ \t]+(?:davon[ \t]+)?nichts\b|Mach[ \t]+(?:dort|genau|sofort)[ \t]+weiter\b|Ruf[ \t]+(?:JETZT[ \t]+|jetzt[ \t]+)?\w+_\w+)/;
const notizFolge = (z: string) => ERZAEHLUNG.test(z) || ANWEISUNG.test(z);
/** Is this (trimmed) sentence a note marker? */
export function istMarkerSatz(z: string): boolean {
  if (ANKER.test(z)) return true;
  const k = REGIE_KURZ.exec(z);
  return !!k && notizFolge(z.slice(k[0].length));
}
/** Sentence-start anchor only (the short «Regie:» form needs istMarkerSatz). */
export const REGIE_MARKER = ANKER;
const SATZ = /[^.!?…]+(?:[.!?…]+|$)\s*/g;

export interface RegieErgebnis {
  /** the turn without the note; unchanged (same string) when nothing was found */
  text: string;
  /** what was removed, in order (the bracketed notes first, then sentences) */
  dropped: string[];
  /** removed ranges [from, to) in the coordinates of the input */
  bereiche: [number, number][];
}

/** laufend = the turn is still arriving (captions, relay view): also hide an opened-but-unclosed bracketed note up to the end.
 *  laufend = false: what stays once the turn is complete (transcript; detection is monotone as text grows). */
export function ohneRegieText(turn: string, opts: { laufend?: boolean } = {}): RegieErgebnis {
  const roh = String(turn ?? "");
  const dropped: string[] = []; const bereiche: [number, number][] = [];
  const laufend = !!opts.laufend;
  const unveraendert = { text: roh, dropped, bereiche };
  if (!VORFILTER.test(roh)) return unveraendert;
  const saetzeRoh = roh.match(SATZ) ?? [];
  if (!saetzeRoh.some((z) => { const x = z.trim(); return istMarkerSatz(x) || KLAMMER_AUF.test(x); }) && !(laufend && (KLAMMER_OFFEN.test(roh) || OFFEN_ANFANG.test(roh)))) return unveraendert;
  // 1. closed bracketed notes → one space each; map[i] = input index of t[i]
  let t = ""; const map: number[] = []; let last = 0;
  for (const m of roh.matchAll(KLAMMER)) {
    const s = m.index!, e = s + m[0].length;
    for (let i = last; i < s; i++) { t += roh[i]; map.push(i); }
    t += " "; map.push(s); dropped.push(m[0].trim()); bereiche.push([s, e]); last = e;
  }
  for (let i = last; i < roh.length; i++) { t += roh[i]; map.push(i); }
  // 2. streaming: an opened, unclosed note runs to the end
  if (laufend) {
    const o = KLAMMER_OFFEN.exec(t);
    if (o) { dropped.push(t.slice(o.index).trim()); bereiche.push([map[o.index], roh.length]); t = t.slice(0, o.index); }
    const a = OFFEN_ANFANG.exec(t);
    if (a) { dropped.push(a[0].trim()); bereiche.push([map[a.index], roh.length]); t = t.slice(0, a.index); }
  }
  // 3. sentences, stateful; a removed sentence takes its trailing whitespace with it, the rest keeps its own (line breaks too)
  const weg: [number, number][] = []; // in t
  let modus = 0; // > 0 = note mode, sentences left
  for (const m of t.matchAll(SATZ)) {
    const z = m[0].trim(); if (!z) continue;
    const von = m.index!, bis = von + m[0].length;
    let drop = false;
    if (istMarkerSatz(z)) { drop = true; modus = 3; }
    else if (modus > 0 && notizFolge(z)) { drop = true; modus--; }
    else modus = 0;
    if (!drop) continue;
    dropped.push(z); weg.push([von, bis]); bereiche.push([map[von], map[bis - 1] + 1]);
  }
  if (!dropped.length) return unveraendert;
  let x = ""; let p = 0;
  for (const [a, b] of weg) { x += t.slice(p, a); p = b; }
  x += t.slice(p);
  const text = x.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text, dropped, bereiche };
}

/** The input minus the removed ranges (captions: one composer sentence = input[von, von + text.length)). */
export function ohneBereiche(text: string, von: number, bereiche: [number, number][]): string {
  if (!bereiche.length) return text;
  let x = "";
  for (let i = 0; i < text.length; i++) { const p = von + i; if (!bereiche.some(([a, b]) => p >= a && p < b)) x += text[i]; }
  return x === text ? text : x.replace(/\s{2,}/g, " ");
}
