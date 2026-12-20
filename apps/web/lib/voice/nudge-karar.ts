// NUDGE GATES (2026-12-02). Pure. Evidence (sessions.metrics.latencyLog, 40 sessions): 11 of 37 nudges were followed by `interrupted`
// within ~100 ms — a clientContent with turnComplete:true "unconditionally interrupts generation" (Google 3.1 Live docs), so a nudge sent
// while the model is about to answer CANCELS the answer. Three of the stalls had: tool_resp (+0 ms) → idle nudge ≈10 s later ("he says
// nothing", although he had just answered) → interrupted → silence. bcaed65d / 79c5e4d8: idle nudge, 1–3 s later the reply nudge → two cancels.
export const NUDGE_MIN_ABSTAND_MS = 8_000;
/** No server generation signal (modelTurn / outputTranscription / generationComplete / turnComplete) for this long before a reply nudge. */
export const NUDGE_MODELL_RUHE_MS = 3_000;

export type NudgeLage = {
  now: number;
  letzterNudge: number;
  /** Suat's transcript is newer than the model's last audio (an answer is owed). */
  antwortOffen: boolean;
  /** Last toolResponse sent (0 = none). */
  letzteToolAntwort: number;
  /** Last server generation signal (0 = none). */
  letztesModellSignal: number;
  /** REPLY_NUDGE_MS / REPLY_NUDGE_LONG_MS currently in force. */
  replyNach: number;
};

/** «he said something, you did not react» note. */
export function replyNudgeErlaubt(l: NudgeLage): boolean {
  if (l.now - l.letzterNudge < NUDGE_MIN_ABSTAND_MS) return false; // the previous nudge's generation may still be starting
  if (l.letzteToolAntwort > 0 && l.now - l.letzteToolAntwort < l.replyNach) return false; // the model answers a tool response by itself
  if (l.letztesModellSignal > 0 && l.now - l.letztesModellSignal < NUDGE_MODELL_RUHE_MS) return false;
  return true;
}

/** «he says nothing / open question» notes: while an answer of his is unanswered the reply nudge and the stall relay are responsible. */
export function idleNudgeErlaubt(l: NudgeLage): boolean {
  if (l.antwortOffen) return false;
  return l.now - l.letzterNudge >= NUDGE_MIN_ABSTAND_MS;
}
