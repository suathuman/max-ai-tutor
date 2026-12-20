// Supporting types for RealtimeProvider (§4.1). Not given verbatim in the spec —
// designed from usage context: §3.3 (session-start sequence), §7.3 (context
// bundle), §L5 (session relay / continuation), §L6 T4 (model id from env, not
// hardcoded).

export interface SystemPromptLayers {
  /** L0+L1+L2 — stable per user, provider-side cacheable (§7.1). */
  cached: string;
  /** L3+L4 — new per session (§7.1). */
  dynamic: string;
}

export interface SessionConfig {
  userId: string;
  sessionId: string;
  systemPrompt: SystemPromptLayers;
  /** Read from env, never hardcoded — preview model ids rotate (MAX-LEAN §L6 T4). */
  modelId: string;
  /** Set when this connection is a silent session-relay handoff (§L5). */
  continuation?: {
    carryoverText: string;
  };
}

export interface EphemeralCredentials {
  token: string;
  expiresAt: string; // ISO timestamp
  iceServers?: RTCIceServer[];
}

/** Provider-specific client config (Gemini Live audio/model settings, or
 * SpeechRecognition/SpeechSynthesis settings for the Tier 0 chain). Shape is
 * intentionally loose — each provider module knows how to consume its own. */
export type ProviderClientConfig = Record<string, unknown>;
