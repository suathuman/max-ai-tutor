// Client-side provider factory. The provider *decision* is made server-side
// (session-start's quota preflight, §L9 — "beyin sunucuda"); this factory
// just instantiates the right client object for whichever provider id the
// server told us to use.

import type { RealtimeProvider } from "./provider.js";
import { createGeminiLiveProvider } from "./providers/gemini-live.js";
import { createBrowserChainedProvider } from "./providers/browser-chained.js";

export type { NormalizedEvent, RealtimeProvider } from "./provider.js";
export type {
  EphemeralCredentials,
  ProviderClientConfig,
  SessionConfig,
  SystemPromptLayers,
} from "./types.js";

export function createProvider(
  providerId: RealtimeProvider["id"],
  opts: { sessionStartUrl: string; chainedLlmUrl: string },
): RealtimeProvider {
  switch (providerId) {
    case "gemini-live":
      return createGeminiLiveProvider({ sessionStartUrl: opts.sessionStartUrl });
    case "browser-chained":
      return createBrowserChainedProvider({ chainedLlmUrl: opts.chainedLlmUrl });
    default:
      // openai-realtime / nova-sonic listed in §4.1 as future alternatives,
      // not implemented in Faz 1.
      throw new Error(`Provider not implemented in Faz 1: ${providerId}`);
  }
}
