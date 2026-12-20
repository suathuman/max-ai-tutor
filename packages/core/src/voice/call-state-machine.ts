// Source: MAX.md §16.4 "State machine" — verbatim state graph:
//
// idle
//  └─(tap Anrufen)→ requesting_permission
//       └─(granted)→ connecting ──(token+ICE)──> live
//       └─(denied)→ error_permission
//  live
//   ├─(user tap end)→ ending → uploading → processing → idle
//   ├─(network lost)→ reconnecting ─(15s içinde)→ live
//   │                             └─(timeout)→ ending (partial save)
//   └─(provider error)→ error_session → ending (partial save)
//
// Reconnect kuralı (§16.4): 15 saniyelik pencerede yeniden bağlanma denenir.
// Başarılıysa Max devam eder ve HİÇBİR ŞEY söylemez. Başarısızsa seans o ana
// kadarki haliyle kaydedilir (partial save) — kısmi seans da değerlidir.
//
// NATIVE.md §1.3 (2026-08-04) — apps/web/lib/state/call-state-machine.ts'ten
// AYNEN taşındı. Saf bir reducer, hiçbir platform API'sine dokunmuyor —
// web'de de native'de de birebir aynı davranış.

export type CallState =
  | "idle"
  | "requesting_permission"
  | "connecting"
  | "live"
  | "reconnecting"
  | "ending"
  | "uploading"
  | "processing"
  | "error_permission"
  | "error_session";

export type CallEvent =
  | { type: "START" }
  | { type: "PERMISSION_GRANTED" }
  | { type: "PERMISSION_DENIED" }
  | { type: "CONNECTED" }
  | { type: "USER_HANGUP" }
  | { type: "NETWORK_LOST" }
  | { type: "RECONNECTED" }
  | { type: "RECONNECT_TIMEOUT" } // 15s penceresi doldu, partial save
  | { type: "PROVIDER_ERROR" }
  | { type: "UPLOAD_DONE" }
  | { type: "PROCESSING_DONE" }
  | { type: "RESET" };

export const RECONNECT_WINDOW_MS = 15_000;

export function callStateReducer(state: CallState, event: CallEvent): CallState {
  switch (state) {
    case "idle":
      return event.type === "START" ? "requesting_permission" : state;

    case "requesting_permission":
      if (event.type === "PERMISSION_GRANTED") return "connecting";
      if (event.type === "PERMISSION_DENIED") return "error_permission";
      return state;

    case "connecting":
      if (event.type === "CONNECTED") return "live";
      if (event.type === "PROVIDER_ERROR") return "error_session";
      return state;

    case "live":
      if (event.type === "USER_HANGUP") return "ending";
      if (event.type === "NETWORK_LOST") return "reconnecting";
      if (event.type === "PROVIDER_ERROR") return "error_session";
      return state;

    case "reconnecting":
      if (event.type === "RECONNECTED") return "live"; // Max hiçbir şey söylemez
      if (event.type === "RECONNECT_TIMEOUT") return "ending"; // partial save
      if (event.type === "USER_HANGUP") return "ending";
      return state;

    case "error_session":
      return event.type === "USER_HANGUP" || event.type === "PROCESSING_DONE" ? "ending" : state;

    case "ending":
      return "uploading"; // recorder.ts chunk upload'ları tamamlar

    case "uploading":
      return event.type === "UPLOAD_DONE" ? "processing" : state;

    case "processing":
      return event.type === "PROCESSING_DONE" ? "idle" : state;

    case "error_permission":
      return event.type === "RESET" ? "idle" : state;

    default:
      return state;
  }
}
