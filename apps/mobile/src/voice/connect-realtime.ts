// NATIVE.md §3 — native'in `connectRealtime`'ı. `apps/web/lib/voice/
// webrtc-client.ts`'in mimarisiyle AYNI (WS bağlantısı, setup mesajı,
// mikrofon→PCM→gönder, gelen PCM'i çal, event normalize) ama audio I/O
// tarafı `@max/core/voice`'un `AudioCapture`/`AudioPlayback` arayüzü
// üzerinden (bu dosyanın kendi audio-capture.ts/audio-playback.ts
// implementasyonları) — NATIVE.md §3.2'nin öngördüğü ayrım BURADA
// gerçekten uygulandı.
//
// ⚠ Cihazda test EDİLMEDİ (bkz. audio-capture.ts'in aynı uyarısı).
import {
  GEMINI_INPUT_SAMPLE_RATE,
  DEFAULT_VOICE_NAME,
  buildSetupMessage,
  buildAudioChunkMessage,
  buildBeginConversationMessage,
  parseServerMessage,
  arrayBufferToBase64,
  base64ToInt16Array,
} from "@max/core/voice";
import type { AudioPlayback } from "@max/core/voice";
import { createProvider } from "@max/voice";
import type { NormalizedEvent } from "@max/voice/provider";
import { createNativeAudioCapture, type NativeAudioCapture } from "./audio-capture";
import { createNativeAudioPlayback } from "./audio-playback";
import { configureVoiceSession, deactivateVoiceSession } from "./audio-session";

// packages/core/api'nin SessionStartResponse'u — @max/voice'un
// EphemeralCredentials'ı session-start'ın GERÇEK yanıt şeklini
// yansıtmıyor (voiceId/systemPrompt/provider alanları eksik, bkz.
// DESIGN-NOTES.md HAFTA 3 girişi) — o yüzden session-start burada
// doğrudan, gerçek sözleşmesiyle çağrılıyor; provider yalnızca
// `normalizeEvent` için kullanılıyor.
import type { SessionStartResponse } from "@max/core/api";

export interface NativeRealtimeConnection {
  ready: Promise<void>;
  pause(): void;
  resume(): void;
  close(): void;
}

export interface AudioAmplitudeHandles {
  capture: NativeAudioCapture;
  playback: AudioPlayback;
}

export async function connectRealtimeNative(opts: {
  sessionStartUrl: string;
  userId: string;
  sessionId: string;
  modelId: string;
  onEvent: (event: NormalizedEvent) => void;
  /** live modda İz'i beslemek için — bağlantı kurulduktan SONRA gerçek
   * capture/playback nesnelerine erişim (webrtc-client.ts'in `analysers`
   * dönüşüyle aynı amaç). */
  onAudioReady?: (handles: AudioAmplitudeHandles) => void;
  isContinuation?: boolean;
  voiceName?: string;
}): Promise<NativeRealtimeConnection> {
  // chainedLlmUrl yalnız 'browser-chained' dalında kullanılıyor — burada
  // gemini-live isteniyor, boş string zararsız (hiç okunmuyor).
  const provider = createProvider("gemini-live", { sessionStartUrl: opts.sessionStartUrl, chainedLlmUrl: "" });

  const res = await fetch(opts.sessionStartUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: opts.userId, sessionId: opts.sessionId, modelId: opts.modelId }),
  });
  if (!res.ok) throw new Error(`session-start failed: ${res.status} ${await res.text()}`);
  const session = (await res.json()) as SessionStartResponse;
  if (!session.token) throw new Error("session-start returned no token");

  await configureVoiceSession();

  const capture: NativeAudioCapture = createNativeAudioCapture();
  const playback: AudioPlayback = createNativeAudioPlayback();
  opts.onAudioReady?.({ capture, playback });

  const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${session.token}`;
  const socket = new WebSocket(wsUrl);
  let resolveReady: () => void;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  let paused = false;

  socket.addEventListener("open", () => {
    const setupMessage = buildSetupMessage({
      modelId: opts.modelId,
      voiceName: opts.voiceName ?? session.voiceId ?? DEFAULT_VOICE_NAME,
      systemPromptCached: session.systemPrompt.cached,
      systemPromptDynamic: session.systemPrompt.dynamic,
    });
    socket.send(JSON.stringify(setupMessage));

    void capture.start({ sampleRate: GEMINI_INPUT_SAMPLE_RATE, channels: 1 });
    capture.onChunk((pcm) => {
      if (paused || socket.readyState !== WebSocket.OPEN) return;
      // packages/core (dom lib yok) ile RN'nin lib tanımı arasındaki
      // ArrayBuffer/ArrayBufferLike uyuşmazlığı (Trace.tsx/webrtc-
      // client.ts'teki AYNI durum) — Int16Array.from ile tazeden inşa.
      const pcmCopy = Int16Array.from(pcm);
      socket.send(JSON.stringify(buildAudioChunkMessage(arrayBufferToBase64(pcmCopy.buffer), GEMINI_INPUT_SAMPLE_RATE)));
    });
  });

  function handleServerMessage(raw: string) {
    const parsed = parseServerMessage(raw);
    if (!parsed) {
      console.error("gemini-live message parse failed", raw);
      return;
    }
    if (parsed.setupComplete) {
      resolveReady();
      if (!opts.isContinuation) {
        socket.send(JSON.stringify(buildBeginConversationMessage()));
      }
    }
    for (const audioBase64 of parsed.audioChunksBase64) playback.enqueue(base64ToInt16Array(audioBase64));

    const normalized = provider.normalizeEvent(parsed.rawPayload);
    if (normalized) opts.onEvent(normalized);
  }

  socket.addEventListener("message", (ev) => {
    // NATIVE.md §3: RN'nin WebSocket'i web'in aksine (Blob) genelde
    // metni doğrudan string olarak teslim ediyor — yine de her ihtimale
    // karşı tip kontrol ediliyor, tanınmayan tip sessizce yutulmuyor.
    if (typeof ev.data === "string") {
      handleServerMessage(ev.data);
    } else {
      console.error("gemini-live: beklenmeyen frame tipi (RN WebSocket)", typeof ev.data);
    }
  });

  socket.addEventListener("error", (ev) => {
    console.error("gemini-live socket error (native)", ev);
    opts.onEvent({ t: "error", code: "socket_error", message: "WebSocket error", ts: Date.now() });
  });
  socket.addEventListener("close", (ev) => {
    if (ev.code === 1000) return;
    opts.onEvent({ t: "error", code: "socket_closed", message: `closed: ${ev.code} ${ev.reason}`, ts: Date.now() });
  });

  return {
    ready,
    pause() {
      paused = true;
      playback.flush();
    },
    resume() {
      paused = false;
    },
    close() {
      void capture.stop();
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
      void deactivateVoiceSession();
    },
  };
}
