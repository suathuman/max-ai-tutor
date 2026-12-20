// Source: MAX.md §16.5 "Ses yakalama" — verbatim getUserMedia settings, plus
// MAX-LEAN.md §L4 override: 16 kHz (not MAX.md's 24 kHz) — Live API input
// wants 16kHz PCM anyway, and Whisper was trained at 16kHz; higher helps
// neither ASR nor analysis, just inflates the file.
//
// Chunk upload: 30-second pieces uploaded to Supabase Storage as they're
// recorded, so a dropped connection doesn't lose the whole session (§16.5).
//
// Kapsam değişikliği (2026-07-31, 7 maddelik geliştirme önerisi madde 3):
// önceden hem kullanıcı hem Max kanalı kaydediliyordu (startDualRecording),
// hedef R2 idi. R2 hiç gerçekten kurulmamıştı (env değişkenleri boş —
// bkz. DESIGN-NOTES.md), presign her zaman sessizce başarısız oluyordu.
// Şimdi: SADECE kullanıcı kanalı (Max'ın sesi zaten metin olarak var,
// tekrar üretilebilir — depolama yarıya iniyor), hedef bu projenin zaten
// bir kez kullandığı Supabase Storage (voice-letters bucket'ıyla aynı
// desen). Yükleme artık presigned PUT değil — chunk byte'ları doğrudan
// Next.js sunucusundan geçip service-role client'la Storage'a yazılıyor
// (basitlik/bant genişliği takası, bilinçli — bkz. DESIGN-NOTES.md).

import { captureException } from "../monitoring/sentry";

const CHUNK_MS = 30_000;
const SAMPLE_RATE = 16_000; // §L4

export interface RecordingHandle {
  stop: () => void;
}

async function uploadChunk(sessionId: string, index: number, blob: Blob) {
  const form = new FormData();
  form.append("sessionId", sessionId);
  form.append("index", String(index));
  form.append("chunk", blob, `${index}.webm`);
  try {
    const res = await fetch("/api/audio/upload", { method: "POST", body: form });
    if (!res.ok) console.error("audio chunk upload failed", await res.text());
  } catch (err) {
    console.error("audio chunk upload failed", err);
  }
}

export async function getUserAudioStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true, // ZORUNLU — yoksa Max'ın sesi ASR'a sızar (§16.5)
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      sampleRate: SAMPLE_RATE,
    },
  });
}

/** Kullanıcı kanalını 30sn'lik parçalar halinde kaydedip yükler (§16.5).
 *
 * Kök neden bulundu ve düzeltildi (2026-08-02, gerçek bir görüşmenin
 * transcribe-turns ile işlenmesinde ortaya çıktı): TEK bir MediaRecorder'ı
 * `start(CHUNK_MS)` (timeslice) ile çalıştırmak, yalnız İLK `ondataavailable`
 * blob'una geçerli bir WebM/EBML başlığı (`1A 45 DF A3`) veriyor — sonraki
 * her blob, aynı sürekli akışın devam küme (cluster) parçası, TEK BAŞINA
 * geçerli bir WebM dosyası DEĞİL (tarayıcıların hepsinde aynı davranış).
 * Bu, gerçek bir 11.5 dakikalık görüşmede doğrulandı: 23 chunk'tan yalnız
 * chunk 0000 gerçek EBML başlığıyla başlıyordu, 0001-0022 `ffprobe`
 * tarafından "EBML header parsing failed" ile reddedildi — Groq da aynı
 * nedenle bu chunk'ları transkribe edemedi (23 istekten yalnız 1'i kelime
 * döndürdü). Sıralı `<audio>` oynatma (raporda dinleme) bunu fark
 * ettirmemişti çünkü tarayıcılar ardışık blob'ları genelde tolere ediyor —
 * ama bağımsız bir dosya olarak (Groq'a tek tek göndermek gibi) İŞLEMİYOR.
 *
 * Düzeltme: HER 30 saniyede bir YENİ bir MediaRecorder örneği başlatılıyor
 * (aynı stream üzerinde) — `stop()` çağrıldığında (timeslice VERİLMEDEN)
 * tarayıcı o ana kadarki tüm veriyi TEK, TAM, kendi EBML başlığına sahip
 * bir blob olarak veriyor. Böylece her chunk gerçekten bağımsız, geçerli
 * bir WebM dosyası oluyor. */
export function startSessionRecording(sessionId: string, userStream: MediaStream): RecordingHandle {
  // Kayıt/upload akışı asıl konuşma döngüsünü ASLA çökertmemeli. Bulundu:
  // 2026-07-30, MediaRecorder.start() NotSupportedError fırlatınca tüm
  // connect() akışı catch'e düşüp bağlantıyı baştan reddediyordu.
  const mimeType = "audio/webm;codecs=opus";
  if (!MediaRecorder.isTypeSupported(mimeType) || userStream.getAudioTracks().length === 0) {
    console.warn("recorder: skipping (unsupported mimeType or no audio tracks)");
    return { stop: () => {} };
  }

  let index = 0;
  let stopped = false;
  let currentRecorder: MediaRecorder | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function startOneChunk() {
    if (stopped) return;
    try {
      const recorder = new MediaRecorder(userStream, { mimeType, audioBitsPerSecond: 32_000 });
      currentRecorder = recorder;
      const myIndex = index;
      index += 1;
      recorder.ondataavailable = (event) => {
        if (event.data.size === 0) return;
        void uploadChunk(sessionId, myIndex, event.data);
      };
      recorder.start(); // timeslice YOK — stop() tek, tam bir blob verir (bkz. üstteki not)
      timer = setTimeout(() => {
        if (recorder.state !== "inactive") recorder.stop();
        if (!stopped) startOneChunk();
      }, CHUNK_MS);
    } catch (err) {
      console.warn("recorder: failed to start chunk", err);
      captureException(err, { tags: { source: "recorder:start_chunk" } });
    }
  }

  try {
    startOneChunk();
  } catch (err) {
    console.warn("recorder: failed to start", err);
    captureException(err, { tags: { source: "recorder:start" } });
    return { stop: () => {} };
  }

  return {
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (currentRecorder && currentRecorder.state !== "inactive") currentRecorder.stop();
    },
  };
}
