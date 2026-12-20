// NATIVE.md §3.2 — @max/core/voice'un `AudioCapture` arayüzünün GERÇEK
// native implementasyonu. `react-native-audio-api` kullanıyor (expo-audio
// DEĞİL — bkz. DESIGN-NOTES.md 2026-08-04: expo-audio'nun `AudioStream`'i
// mikrofon PCM yakalıyor ama kütüphanenin PLAYBACK tarafı yalnız dosya/URL
// kaynaklı, ham PCM kuyruklama YOK; react-native-audio-api hem yakalama
// (`AudioRecorder`) hem kuyruklu oynatma (`AudioBufferQueueSourceNode`) hem
// de oturum/kesinti yönetimi (`AudioManager`) sağlıyor — TEK kütüphaneyle
// §3'ün tamamı karşılanıyor, iki ayrı kütüphane arasında bölünmüyor).
//
// ⚠ Bu dosya bir CİHAZDA/simulator'de HİÇ ÇALIŞTIRILMADI — yalnız GERÇEK
// yüklü paketin TypeScript tip tanımlarına karşı tip-doğru yazıldı
// (bkz. node_modules/react-native-audio-api/lib/typescript). Gerçek
// çalışma zamanı davranışı (izin akışı, örnekleme hızı sadakati,
// donanım gecikmesi) YALNIZ gerçek cihazda doğrulanabilir.
import { AudioManager, AudioRecorder, FileFormat } from "react-native-audio-api";
import { floatTo16BitPCM } from "@max/core/voice";
import type { AudioCapture, AudioCaptureConfig } from "@max/core/voice";

// NATIVE.md §3.9 — "Aynı PCM akışından kayıt, ikinci bir mikrofon açma
// değil". `AudioCapture` arayüzü (paylaşılan, platform-bağımsız) bu
// dosya-kayıt kavramını hiç bilmiyor — `NativeAudioCapture` onu
// GENİŞLETİYOR (yapısal olarak hâlâ `AudioCapture`, ek metotlarla).
export interface NativeAudioCapture extends AudioCapture {
  /** §3.9 — aynı recorder'ın dosya çıktısını açar/kapatır (streaming'i
   * ETKİLEMEZ — `enableFileOutput`/`disableFileOutput` yalnız dosya
   * yazımını kontrol ediyor, `onAudioReady` akışı ayrı). */
  startFileRecording(): void;
  stopFileRecording(): void;
}

export function createNativeAudioCapture(): NativeAudioCapture {
  let recorder: AudioRecorder | null = null;
  const chunkCallbacks = new Set<(pcm: Int16Array, timestampMs: number) => void>();
  const amplitudeCallbacks = new Set<(rms: number, timestampMs: number) => void>();

  return {
    async start(cfg: AudioCaptureConfig): Promise<void> {
      const permission = await AudioManager.requestRecordingPermissions();
      if (permission !== "Granted") {
        throw new Error(`microphone permission not granted: ${permission}`);
      }

      recorder = new AudioRecorder();
      // NATIVE.md §3.2 — 20-40ms parça hedefi. 16000 Hz'de 20ms = 320 örnek.
      const bufferLength = Math.round(cfg.sampleRate * 0.02);
      recorder.onAudioReady({ sampleRate: cfg.sampleRate, bufferLength, channelCount: cfg.channels }, (event) => {
        const float32 = event.buffer.getChannelData(0);
        const pcmBuffer = floatTo16BitPCM(float32);
        const int16 = new Int16Array(pcmBuffer);
        const timestampMs = Date.now();

        for (const cb of chunkCallbacks) cb(int16, timestampMs);

        if (amplitudeCallbacks.size > 0) {
          let sumSquares = 0;
          for (let i = 0; i < float32.length; i++) sumSquares += float32[i] * float32[i];
          const rms = Math.sqrt(sumSquares / float32.length);
          for (const cb of amplitudeCallbacks) cb(rms, timestampMs);
        }
      });

      const result = await recorder.start();
      if (result.status !== "success") {
        throw new Error(`AudioRecorder.start failed: ${result.message}`);
      }
    },

    async stop(): Promise<void> {
      if (!recorder) return;
      recorder.clearOnAudioReady();
      await recorder.stop();
      recorder = null;
    },

    onChunk(cb) {
      chunkCallbacks.add(cb);
      return () => chunkCallbacks.delete(cb);
    },

    onAmplitude(cb) {
      amplitudeCallbacks.add(cb);
      return () => amplitudeCallbacks.delete(cb);
    },

    startFileRecording() {
      if (!recorder) return;
      // §3.9 — Opus/AAC 24kbps mono, 30sn'lik parçalar (yüklenmemiş
      // parçalar cihazda kalır, kesinti sonrası yüklenir — bkz.
      // NATIVE.md §3.9 tablosu). Kütüphane ham "aac" seçeneği sunmuyor —
      // en yakını `FileFormat.M4A` (AAC'yi MPEG-4 konteynerinde taşıyan,
      // standart sıkıştırılmış format). `rotateIntervalBytes` süre değil
      // bayt tabanlı — 24kbps'te ~30sn ≈ 90KB, kaba bir yaklaşım
      // (kütüphane doğrudan süre-tabanlı rotasyon sunmuyor).
      recorder.enableFileOutput({ format: FileFormat.M4A, rotateIntervalBytes: 90_000 });
    },

    stopFileRecording() {
      recorder?.disableFileOutput();
    },
  };
}
