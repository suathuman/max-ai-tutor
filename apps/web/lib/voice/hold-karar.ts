// LONG-PHASE HOLD DECISION (2026-11-20, Kademe 2). Pure — no imports, no clock; webrtc-client.ts passes the times in.
// The long-answer buffer (webrtc-client LONG_HOLD_*) holds MAX's early audio for LONG_HOLD_MS when he starts within
// LONG_HOLD_WINDOW_MS after Suat's voice. OLD rule ("alt"): ANY mic peak after the hold started drops the whole MAX turn —
// the transcript still says MAX said it. 07a32c1e: 3 of 14 holds dropped (2348 s, 2448 s, 3014 s); the two timed
// «Ich höre dich nicht» complaints (2359 s, 2456 s) come ~10 s after the first two drops (latency-log).
// NEW rule ("echt"): drop only on REAL speech — a server input transcript arrived after the hold started, or the voiced mic
// time during the hold reached HOLD_ECHT_SPRACHE_MS. Otherwise the turn plays when LONG_HOLD_MS is up.
export type HoldRegel = "alt" | "echt";
/** Switch: "alt" = the behaviour before 2026-11-20. */
export const HOLD_REGEL: HoldRegel = "echt";
/** ≥ 600 ms voiced inside the 1.2 s hold = speech, not a peak. 07a32c1e: the 2348 s drop came from one voiced stretch of
 *  ~0.25 s (user_speech_start +0.31 s → end +0.56 s, then silence until +5.7 s); the mic frames are ~256 ms, so 600 ms
 *  needs ≥ 3 voiced frames. */
export const HOLD_ECHT_SPRACHE_MS = 600;
export type Hold = { startedAt: number; voiceMs: number };
export type HoldLage = { now: number; lastUserVoiceMs: number; lastUserTxMs: number; holdMs: number };
export type HoldEntscheid = "warten" | "abspielen" | "verwerfen";

export function holdEntscheid(h: Hold, l: HoldLage, regel: HoldRegel = HOLD_REGEL): HoldEntscheid {
  if (regel === "alt") {
    if (l.lastUserVoiceMs > h.startedAt) return "verwerfen";
  } else if (l.lastUserTxMs > h.startedAt || h.voiceMs >= HOLD_ECHT_SPRACHE_MS) return "verwerfen";
  return l.now - h.startedAt >= l.holdMs ? "abspielen" : "warten";
}

/** One mic frame while the hold runs: voiced frames add their duration. */
export function holdStimme(h: Hold, frameMs: number, stimmhaft: boolean): void {
  if (stimmhaft) h.voiceMs += frameMs;
}

/** DALGA 7 (e014a94d): two MAX turns dropped after 0.77 s of voice, no transcript came, nobody spoke — 33 s and 32 s of dead air until the
 *  ordinary open-question nudge. Dropped turn over and quiet for this long → MAX is asked to say it now. */
export const NACHHOL_RUHE_MS = 5_000;
export function nachholenFaellig(l: { verworfenAt: number; now: number; lastUserVoiceMs: number; lastUserTxMs: number; modelAktiv: boolean; micAktiv: boolean }): boolean {
  if (!l.verworfenAt || l.modelAktiv || l.micAktiv || l.lastUserTxMs > l.verworfenAt) return false;
  return l.now - Math.max(l.verworfenAt, l.lastUserVoiceMs) >= NACHHOL_RUHE_MS;
}
export const NACHHOL_NOTIZ = "(Regie-Notiz, nicht vorlesen: Dein letzter Beitrag wurde NICHT abgespielt, er hat nichts davon gehört und wartet. Sag ihn JETZT, in höchstens drei Sätzen mit EINER Frage am Schluss. Erwähne die Panne nicht.)";
/** The dropped turn is marked in the transcript: «Max: (nicht abgespielt) …» on MAX's line after Suat's last line.
 *  Returns null when that line does not exist yet (the page marks the next MAX line then). */
export const NICHT_ABGESPIELT = "(nicht abgespielt) ";
export function nichtAbgespieltMarkieren(transcript: string): string | null {
  const suat = transcript.lastIndexOf("\nSuat: ");
  const max = transcript.lastIndexOf("\nMax: ");
  if (max < 0 || max < suat) return null;
  const at = max + "\nMax: ".length;
  if (transcript.startsWith(NICHT_ABGESPIELT, at)) return transcript;
  return transcript.slice(0, at) + NICHT_ABGESPIELT + transcript.slice(at);
}
export const NICHT_ABGESPIELT_NOTIZ = "(Regie-Notiz, nicht vorlesen: Dein letzter Satz wurde nicht abgespielt (er sprach weiter) — er hat ihn NICHT gehört. Lass ihn ausreden; brauchst du ihn noch, sag das Wichtige daraus danach kurz noch einmal.)";
