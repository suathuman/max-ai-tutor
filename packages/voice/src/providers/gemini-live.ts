// Gemini Live provider (Tier 1 birincil, MAX-LEAN.md §L3).
//
// mintEphemeralToken calls our own session-start Edge Function rather than
// Google directly — the function holds GEMINI_API_KEY server-side and does
// the quota preflight (§L9) + context-bundle assembly (§7.3) before minting.
//
// normalizeEvent doğrulandı (2026-07-29) — ai.google.dev/api/live'daki
// BidiGenerateContentServerMessage şemasına göre yazıldı (serverContent /
// toolCall / goAway alanları). Kalan belirsizlik: Live API kullanıcının
// konuşma başlangıcı/bitişi için ayrı bir server-event vermiyor (VAD sunucu
// tarafında örtük) — user_speech_start/end bu yüzden hiç üretilmiyor; ilk
// gerçek seansta gerekirse eklenecek. inputTranscription'ın delta mı
// cumulative mi olduğu da net değil, bkz. webrtc-client.ts başlığı.

import type { RealtimeProvider, NormalizedEvent } from "../provider.js";
import type { EphemeralCredentials, ProviderClientConfig, SessionConfig } from "../types.js";

export function createGeminiLiveProvider(opts: {
  sessionStartUrl: string; // e.g. `${SUPABASE_URL}/functions/v1/session-start`
}): RealtimeProvider {
  return {
    id: "gemini-live",

    async mintEphemeralToken(cfg: SessionConfig): Promise<EphemeralCredentials> {
      const res = await fetch(opts.sessionStartUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          userId: cfg.userId,
          sessionId: cfg.sessionId,
          modelId: cfg.modelId,
          continuation: cfg.continuation,
        }),
      });
      if (!res.ok) {
        throw new Error(`session-start failed: ${res.status} ${await res.text()}`);
      }
      const body = (await res.json()) as EphemeralCredentials & { notice?: string };
      return body;
    },

    buildClientConfig(cfg: SessionConfig): ProviderClientConfig {
      return {
        model: cfg.modelId, // env-driven, never hardcoded — §L6 T4
        systemInstruction: cfg.systemPrompt.cached, // L0+L1+L2, cache-eligible prefix
        sessionInstruction: cfg.systemPrompt.dynamic, // L3+L4, injected per turn context
        audio: {
          inputSampleRateHz: 16000, // §L4 — 16kHz, LEAN overrides MAX.md's 24kHz
          outputChannels: 1,
        },
      };
    },

    normalizeEvent(raw: unknown): NormalizedEvent | null {
      if (!raw || typeof raw !== "object") return null;
      const msg = raw as {
        serverContent?: {
          interrupted?: boolean;
          turnComplete?: boolean;
          generationComplete?: boolean;
          inputTranscription?: { text?: string };
          outputTranscription?: { text?: string };
          modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
        };
        toolCall?: { functionCalls?: { name?: string; args?: unknown }[] };
        goAway?: { timeLeft?: string };
      };
      const ts = Date.now();

      if (msg.goAway) {
        return { t: "error", code: "going_away", message: `session closing in ${msg.goAway.timeLeft ?? "?"}`, ts };
      }
      if (msg.toolCall?.functionCalls?.length) {
        const call = msg.toolCall.functionCalls[0];
        return { t: "tool_call", name: call.name ?? "unknown", args: call.args ?? {}, ts };
      }

      const sc = msg.serverContent;
      if (sc) {
        if (sc.interrupted) return { t: "barge_in", ts };
        // Delta/cumulative belirsizliği yüzünden her metin chunk'ı "final"
        // olarak işleniyor (canlı altyazı + transcript birikimi için) —
        // bkz. webrtc-client.ts başlık notu.
        if (sc.inputTranscription?.text) {
          return { t: "user_transcript_final", text: sc.inputTranscription.text, ts };
        }
        if (sc.outputTranscription?.text) {
          return { t: "assistant_transcript_final", text: sc.outputTranscription.text, ts };
        }
        if (sc.modelTurn?.parts?.some((p) => p.inlineData)) {
          return { t: "assistant_speech_start", ts };
        }
        if (sc.turnComplete || sc.generationComplete) {
          return { t: "assistant_speech_end", ts };
        }
      }
      return null;
    },

    costPerMinute(): { input: number; output: number } {
      // Free tier — $0, but usage_ledger still records the minutes used
      // (MAX-LEAN §L12: "free tier'da bile ölç").
      return { input: 0, output: 0 };
    },
  };
}
