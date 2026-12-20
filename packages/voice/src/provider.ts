// Source: MAX.md §4.1 "Provider abstraction (zorunlu)" — interface kept verbatim.
// One extension: 'browser-chained' added to `id` — §4.1 predates MAX-LEAN.md's
// Tier 0 chained fallback (§L10), which needs a provider id of its own to fit
// the same abstraction. Noted in DECISIONS.md.
import type { EphemeralCredentials, ProviderClientConfig, SessionConfig } from "./types.js";

export interface RealtimeProvider {
  readonly id: "gemini-live" | "openai-realtime" | "nova-sonic" | "browser-chained";

  mintEphemeralToken(cfg: SessionConfig): Promise<EphemeralCredentials>;
  buildClientConfig(cfg: SessionConfig): ProviderClientConfig;

  /** Provider event'lerini normalize edilmiş forma çevirir */
  normalizeEvent(raw: unknown): NormalizedEvent | null;

  /** dakika başına USD */
  costPerMinute(): { input: number; output: number };
}

export type NormalizedEvent =
  | { t: "user_speech_start"; ts: number }
  | { t: "user_speech_end"; ts: number }
  | { t: "user_transcript_delta"; text: string; ts: number }
  | { t: "user_transcript_final"; text: string; ts: number }
  | { t: "assistant_speech_start"; ts: number }
  | { t: "assistant_speech_end"; ts: number }
  /** playAt (2026-10-09): bu parçanın SESİNİN çalmaya başlayacağı an (epoch ms). Altyazı cümleleri
   *  buna göre zamanlanır; yoksa olay geldiği an gösterilir. */
  | { t: "assistant_transcript_final"; text: string; ts: number; playAt?: number; msPerChar?: number }
  | { t: "barge_in"; ts: number }
  | { t: "tool_call"; name: string; args: unknown; ts: number }
  | { t: "error"; code: string; message: string; ts: number };
