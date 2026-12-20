// 2026-10-27 (Suat via uzh-a4, Bulgu 3): lange oder mehrteilige MAX-Frage soll auf dem Bildschirm stehen bleiben, nummeriert.
// Sie wurde nur gesprochen; MAX wiederholte sie länger, Suat: «I'm waiting for you». Reine Textfunktion (DE/EN/FR).

const AUFGABE_RE = /(?<![\p{L}])(erklär\p{L}*|nenn\p{L}*|beschreib\p{L}*|übersetz\p{L}*|fass\p{L}*|vergleich\p{L}*|begründ\p{L}*|sag\p{L}*|erzähl\p{L}*|translate|explain|describe|tell me|say|compare|give me|traduis|explique|décris|raconte|dis-moi)(?![\p{L}])/iu;
const MIN_WOERTER = 25;
const MIN_TEILE_KURZ = 15;
const MAX_TEILE = 6;
const MAX_ZEICHEN = 240;

export function frageTeile(text: string): string[] | null {
  const saetze = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const istAufgabe = (s: string) => s.trim().endsWith("?") || AUFGABE_RE.test(s);
  const ersterIdx = saetze.findIndex(istAufgabe);
  if (ersterIdx < 0) return null;
  let letzterIdx = ersterIdx;
  saetze.forEach((s, i) => { if (i >= ersterIdx && istAufgabe(s)) letzterIdx = i; });
  // Lange Erklärung mit zufälligem «sag…» am Anfang soll nicht als Frage erscheinen: höchstens die letzten 4 Sätze.
  const teile = saetze.slice(Math.max(ersterIdx, letzterIdx - 3), letzterIdx + 1);
  const aufgaben = teile.filter(istAufgabe).length;
  const woerter = teile.join(" ").split(/\s+/).length;
  if (!(woerter > MIN_WOERTER || (aufgaben >= 2 && woerter >= MIN_TEILE_KURZ))) return null;
  return teile.slice(0, MAX_TEILE).map((s) => (s.length > MAX_ZEICHEN ? s.slice(0, MAX_ZEICHEN - 1) + "…" : s));
}
