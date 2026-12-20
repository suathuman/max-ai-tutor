// NATIVE.md §3.2/§3.3 (2026-08-04) — platform arayüzleri, doc'un
// kendi tanımıyla BİREBİR. Web ve native AYRI implementasyon yazıyor,
// aynı arayüz — böylece bu paketteki ses hattı mantığı (HAFTA 2/3'te
// eklenecek `RealtimeSession` orkestratörü) her iki platformda da
// çalışabiliyor.
//
// ⚠ Web tarafı BUGÜN bu arayüze BAĞLANMADI (bkz. DESIGN-NOTES.md
// 2026-08-04 HAFTA 2 girişi) — mevcut `apps/web/lib/voice/webrtc-
// client.ts` hâlâ kendi AudioContext mantığını doğrudan kullanıyor,
// GERÇEKTEN ÇALIŞAN, her gün kullanılan tek özellik riske atılmadı.
// Bu arayüz şimdilik SADECE native tarafın (apps/mobile) gerçek
// implementasyonu için sözleşme.

export interface AudioCaptureConfig {
  sampleRate: 16000;
  channels: 1;
}

export interface AudioCapture {
  start(cfg: AudioCaptureConfig): Promise<void>;
  stop(): Promise<void>;
  /** Ham PCM parçaları — Int16, little-endian. */
  onChunk(cb: (pcm: Int16Array, timestampMs: number) => void): () => void;
  /** İz için genlik — 20 Hz yeterli. */
  onAmplitude(cb: (rms: number, timestampMs: number) => void): () => void;
}

export interface AudioPlayback {
  /** Gelen PCM'i kuyruğa ekle. */
  enqueue(pcm: Int16Array): void;
  /** Barge-in: kuyruğu temizle, sesi ANINDA kes. */
  flush(): void;
  /** Max'ın sesi için genlik — izin üst yarısı. */
  onAmplitude(cb: (rms: number) => void): () => void;
  readonly queuedMs: number;
}

// §3.3 kuyruk yönetimi sabitleri.
export const PLAYBACK_TARGET_BUFFER_MS = { min: 120, max: 200 } as const;
export const PLAYBACK_CHOPPY_BELOW_MS = 80;
export const PLAYBACK_LAGGY_ABOVE_MS = 300;
