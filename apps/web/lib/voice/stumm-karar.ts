// MODEL-SILENT ESCALATION (2026-12-02). Pure — no imports, no clock; webrtc-client.ts passes the times in (like hold-karar.ts).
// Problem (measured in sessions.metrics.latencyLog): the socket stays OPEN but the model produces nothing — no audio, no
// max_tx, no gen_complete — after Suat's answer. bcaed65d (3.4 min): user_tx 170.9 s, nudges idle 181.6 / reply 184.6 /
// reply 197.6, none answered, no close, no go_away; Suat hung up. 822f68a2 (unanswered user_tx at 891, 920, 930 s → end),
// df4b66ea (3084 s), c22893b8 (95/102/113 s) the same. The watchdog nudged and then did nothing more.
// RULE: after a nudge went unanswered for STUMM_NACH_NUDGE_MS (and Suat is quiet), open a NEW connection through the existing
// relay machinery (reason «stumm»). The carryover already holds Suat's last line as «[Suat sagte]»; the first message on the new
// connection is the nach_relay note («react ONLY to his last statement, repeat NOTHING» — the 79c5e4d8 replay fix).
// Why 10 s after the nudge: measured on 13 sessions with a latencyLog, healthy turns answer 0–8 s after the last user_tx
// (91c82897 max 6.8 s, 8e119185 6.0 s); the REPLY nudge itself comes 6.5 s (12 s in long phase) after Suat's last voice, and
// when a nudge works the model answers it in 1.7–6.4 s (2a797df9, 79c5e4d8, c7b4f977, c22893b8). So at nudge + 10 s the
// model has had > 1.5× the slowest healthy answer to the nudge AND ≥ 16.5 s since Suat's last word in total.
// 2026-12-02 (2nd pass) 10 s → 8 s. Reply-nudge answers in the 40-session sample (n=8 that were answered): 1.7 3.4 3.7 4.1 4.9 6.2 6.4
// and ONE 11.6 s (2a797df9); the rest were stalls (≥18 s or never). 8 s is 1.25× the slowest quick answer. FALSE-FIRE RISK: the 11.6 s
// borderline answer would (and at 10 s also did) trigger a relay — cost ≈ a 3-6 s reconnect and the late answer is lost; accepted because
// the visible «Max yeniden bağlanıyor…» note (first reply nudge) already tells Suat what is going on. Saves ~2 s of ~24 s dead air.
export const STUMM_NACH_NUDGE_MS = 8_000;
/** A tool that has been pending this long is treated as stuck (webrtc-client always answers a tool within TOOL_TIMEOUT_MS; this is the backstop). */
export const STUMM_TOOL_HAENGT_MS = 12_000;
/** Suat must have been quiet this long (his input transcript arrives 2–5 s after his voice ends — it has to land first,
 *  otherwise the carryover would miss his last line). */
export const STUMM_RUHE_MS = 4_000;
/** Minimum distance between two stall relays of one session (loop guard). */
export const STUMM_MIN_ABSTAND_MS = 25_000;
/** Stall relays for ONE unanswered utterance; the connection after the last one that is silent too → visible message. */
export const STUMM_MAX_VERSUCHE = 2;
/** The old connection is dead weight: do not wait for a sentence boundary (isBusy() is true up to 15 s after user_tx). */
export const STUMM_GRENZE_WARTE_MS = 1_500;

export type StummLage = {
  now: number;
  /** First user transcript since the model's last activity (0 = nothing unanswered). */
  unbeantwortetSeit: number;
  /** Last model audio / max_tx / gen_complete. */
  letzteModellAktivitaet: number;
  /** Last nudge (reply / idle / open_question / nach_relay) on this connection. */
  letzterNudge: number;
  /** max(mic voice, user transcript). */
  letzteNutzerAktivitaet: number;
  nutzerSpricht: boolean;
  modellSpricht: boolean;
  toolPending: number;
  pausiert: boolean;
  /** Deliberate silent phase (Vorbereitung / Redeplan). */
  stillHalten: boolean;
  relayLaeuft: boolean;
  /** Stall relays already done for this unanswered utterance (carried across connections). */
  versuch: number;
  /** When the last stall relay was requested (0 = never). */
  letzterStummAt: number;
  hinweisGezeigt: boolean;
  /** When toolPending went 0→>0 (0/undefined = unknown). A tool pending longer than STUMM_TOOL_HAENGT_MS no longer blocks the escalation. */
  toolPendingSeit?: number;
};
export type StummEntscheid = "warten" | "relay" | "hinweis";

export function stummEntscheid(l: StummLage): StummEntscheid {
  if (l.unbeantwortetSeit <= 0 || l.unbeantwortetSeit <= l.letzteModellAktivitaet) return "warten";
  if (l.pausiert || l.stillHalten || l.relayLaeuft || l.nutzerSpricht || l.modellSpricht) return "warten";
  if (l.toolPending > 0 && !(l.toolPendingSeit && l.now - l.toolPendingSeit > STUMM_TOOL_HAENGT_MS)) return "warten";
  if (l.letzterNudge < l.unbeantwortetSeit) return "warten"; // the existing nudge goes first
  if (l.now - l.letzterNudge < STUMM_NACH_NUDGE_MS) return "warten";
  if (l.now - l.letzteNutzerAktivitaet < STUMM_RUHE_MS) return "warten";
  if (l.letzterStummAt > 0 && l.now - l.letzterStummAt < STUMM_MIN_ABSTAND_MS) return "warten";
  if (l.versuch >= STUMM_MAX_VERSUCHE) return l.hinweisGezeigt ? "warten" : "hinweis";
  return "relay";
}

/** Visible message (Turkish UI) when the new connections are silent too. */
export const STUMM_HINWEIS = "Max cevap vermiyor — bir şey söyle ya da kapatıp yeniden ara.";

/** Shown at the FIRST unanswered reply nudge (≈6.5 s after Suat's last word) — the stall relay follows ~8 s later if it stays silent. */
export const NACHFRAGE_HINWEIS = "Max yeniden bağlanıyor…";
