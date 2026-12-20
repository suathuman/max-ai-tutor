// NATIVE.md §3.3 — @max/core/voice'un `AudioPlayback` arayüzünün GERÇEK
// native implementasyonu. `react-native-audio-api`'nin `AudioBufferQueueSource
// Node.enqueueBuffer`/`clearBuffers`'ı TAM OLARAK doc'un istediği "kuyruğa
// ekle" / "kuyruğu temizle, sesi ANINDA kes" (barge-in) semantiğiyle
// örtüşüyor — web tarafındaki elle `nextPlaybackTime` takibinin YERİNE
// kütüphanenin kendi gapless kuyruklaması kullanılıyor.
//
// ⚠ Cihazda/simulator'de test EDİLMEDİ — bkz. audio-capture.ts'in aynı uyarısı.
import { AudioContext, type AudioBufferQueueSourceNode } from "react-native-audio-api";
import { int16ToFloat32, GEMINI_OUTPUT_SAMPLE_RATE } from "@max/core/voice";
import type { AudioPlayback } from "@max/core/voice";

export function createNativeAudioPlayback(): AudioPlayback {
  const ctx = new AudioContext({ sampleRate: GEMINI_OUTPUT_SAMPLE_RATE });
  const queueSource: AudioBufferQueueSourceNode = ctx.createBufferQueueSource();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.6;
  queueSource.connect(analyser);
  analyser.connect(ctx.destination);
  queueSource.start();

  // §3.3'ün `queuedMs`'i — her enqueueBuffer'da eklenen süre, onBufferEnded'de düşülüyor.
  const pendingDurationsMs = new Map<string, number>();
  let queuedMs = 0;

  queueSource.onBufferEnded = (event) => {
    const durationMs = pendingDurationsMs.get(event.bufferId);
    if (durationMs !== undefined) {
      queuedMs = Math.max(0, queuedMs - durationMs);
      pendingDurationsMs.delete(event.bufferId);
    }
  };

  const amplitudeCallbacks = new Set<(rms: number) => void>();
  const timeDomainBuf = new Float32Array(analyser.fftSize);
  let amplitudePollHandle: ReturnType<typeof setInterval> | null = null;

  function ensureAmplitudePolling() {
    if (amplitudePollHandle || amplitudeCallbacks.size === 0) return;
    // §3.2 — "İz için genlik 20 Hz yeterli."
    amplitudePollHandle = setInterval(() => {
      analyser.getFloatTimeDomainData(timeDomainBuf);
      let sumSquares = 0;
      for (let i = 0; i < timeDomainBuf.length; i++) sumSquares += timeDomainBuf[i] * timeDomainBuf[i];
      const rms = Math.sqrt(sumSquares / timeDomainBuf.length);
      for (const cb of amplitudeCallbacks) cb(rms);
    }, 50);
  }

  return {
    enqueue(pcm: Int16Array) {
      const float32 = int16ToFloat32(pcm);
      const buffer = ctx.createBuffer(1, float32.length, GEMINI_OUTPUT_SAMPLE_RATE);
      // packages/core (dom lib yok) ile RN'nin kendi lib tanımı arasında
      // Float32Array<ArrayBuffer> vs Float32Array<ArrayBufferLike> tip
      // uyuşmazlığı (webrtc-client.ts'teki AYNI durum) — Float32Array.from
      // ile burada tazeden kesinleştiriliyor.
      buffer.copyToChannel(Float32Array.from(float32), 0);

      const bufferId = queueSource.enqueueBuffer(buffer);
      const durationMs = buffer.duration * 1000;
      pendingDurationsMs.set(bufferId, durationMs);
      queuedMs += durationMs;
    },

    flush() {
      queueSource.clearBuffers();
      pendingDurationsMs.clear();
      queuedMs = 0;
    },

    onAmplitude(cb) {
      amplitudeCallbacks.add(cb);
      ensureAmplitudePolling();
      return () => {
        amplitudeCallbacks.delete(cb);
        if (amplitudeCallbacks.size === 0 && amplitudePollHandle) {
          clearInterval(amplitudePollHandle);
          amplitudePollHandle = null;
        }
      };
    },

    get queuedMs() {
      return queuedMs;
    },
  };
}
