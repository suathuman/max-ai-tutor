// Tier 0 chained fallback (MAX-LEAN.md §L10) — also doubles as the quota-guard
// fallback (§L9): same code path serves both "no Gemini Live available yet"
// (early skeleton validation) and "today's free-tier quota is spent".
//
// Chain: webkitSpeechRecognition -> POST /api/voice/chained-llm (server-side
// Gemini Flash call, key never touches the browser — Örtük karar 3) ->
// SpeechSynthesisUtterance, sentence by sentence. Barge-in is faked via
// utterance.cancel() when the user starts talking again.
//
// Known limits — documented, not "fixed" (§L10 kuralı):
//   - Latency 1.2-2.5s, accepted.
//   - SpeechSynthesis voices are OS-dependent (good on macOS/iOS German
//     voices, inconsistent on Android, weak on Windows).
//   - iOS Safari's webkitSpeechRecognition silently stops on connection
//     drop -> the client-side orchestrator (apps/web/lib/voice/tier0-chain.ts)
//     restarts it from its `onend` handler.
//   - No real barge-in, only simulated via cancel().
//   - No word-level timestamps -> not usable for analysis, only for the live
//     conversation itself (analysis still goes through Groq/Whisper, §L3).

import type { RealtimeProvider, NormalizedEvent } from "../provider.js";
import type { EphemeralCredentials, ProviderClientConfig, SessionConfig } from "../types.js";

export function createBrowserChainedProvider(opts: {
  chainedLlmUrl: string; // e.g. `/api/voice/chained-llm`
}): RealtimeProvider {
  return {
    id: "browser-chained",

    async mintEphemeralToken(_cfg: SessionConfig): Promise<EphemeralCredentials> {
      // No external realtime API involved — nothing to mint. Returned shape
      // kept for interface compatibility; token is unused by the client.
      return { token: "", expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() };
    },

    buildClientConfig(cfg: SessionConfig): ProviderClientConfig {
      return {
        recognitionLang: "de-DE",
        synthesisLang: "de-DE",
        chainedLlmUrl: opts.chainedLlmUrl,
        systemPrompt: cfg.systemPrompt, // forwarded to /api/voice/chained-llm per call
        economyModeNotice: "Max bugün ekonomik modda — sesi biraz garip.",
      };
    },

    normalizeEvent(raw: unknown): NormalizedEvent | null {
      if (!raw || typeof raw !== "object") return null;
      const evt = raw as { type?: string; text?: string; ts?: number; message?: string };
      const ts = evt.ts ?? Date.now();
      switch (evt.type) {
        case "recognition_start":
          return { t: "user_speech_start", ts };
        case "recognition_end":
          return { t: "user_speech_end", ts };
        case "recognition_interim":
          return { t: "user_transcript_delta", text: evt.text ?? "", ts };
        case "recognition_final":
          return { t: "user_transcript_final", text: evt.text ?? "", ts };
        case "utterance_start":
          return { t: "assistant_speech_start", ts };
        case "utterance_end":
          return { t: "assistant_speech_end", ts };
        case "utterance_text":
          return { t: "assistant_transcript_final", text: evt.text ?? "", ts };
        case "utterance_cancelled":
          return { t: "barge_in", ts };
        case "recognition_error":
          return { t: "error", code: "speech_recognition", message: evt.message ?? "", ts };
        default:
          return null;
      }
    },

    costPerMinute(): { input: number; output: number } {
      // Per-minute billing doesn't apply here — cost comes from discrete
      // Gemini Flash calls, tracked per-call in usage_ledger by the
      // /api/voice/chained-llm route itself.
      return { input: 0, output: 0 };
    },
  };
}
