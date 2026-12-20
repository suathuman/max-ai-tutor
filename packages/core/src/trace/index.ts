// NATIVE.md §4 (2026-08-04) — İz'in (Trace) SAF matematiği,
// `apps/web/components/Trace/Trace.tsx`'ten AYNEN çıkarıldı (sabitler ve
// formüller birebir aynı — web'in GERÇEK, çalışan değerleri, uydurulmadı).
//
// ⚠ BİLİNÇLİ TASARIM KARARI: `apps/web/components/Trace/Trace.tsx`
// BUNA BAĞLANMADI — Canvas tabanlı, her gün kullanılan, GÖRSEL olarak
// hassas bir bileşen; bugünkü ses hattı refactor'ünün (webrtc-client.ts)
// aksine burada PAYLAŞILAN kod riski, PAYLAŞILAN ALGORİTMA'nın getirisini
// aşıyor — iki platform zaten AYRI render backend'i kullanıyor (Canvas 2D
// vs Skia), "protokol iki yerde sapmasın" gerekçesi (WS mesajları gibi)
// burada geçerli değil. Bunun yerine: BU dosya native'in Skia bileşeni
// için TEK kaynak, web'inkiyle aynı sabit/formülleri BAĞIMSIZ olarak
// (ayrı dosyada, ayrı kopya) uyguluyor — ikisi görsel olarak aynı sonucu
// üretmeli ama kod olarak paylaşılmıyor.

export type TraceMode = "idle" | "ghost" | "live" | "record" | "stack";

export interface TraceSeries {
  you: number[];
  max: number[];
}

// §8.3 — beş modun sabit yükseklikleri.
export const MODE_HEIGHT: Record<TraceMode, number> = {
  idle: 84,
  ghost: 84,
  live: 260,
  record: 150,
  stack: 28,
};

export const FRAME_INTERVAL_MS = 1000 / 30; // §8.5 — 30 FPS, 60 değil
export const COLUMNS_PER_SEC = 20; // §8.2 — 20 sütun/s
export const RING_SECONDS = 40; // §8.5 — 40s × 20 col/s = 800 sütun, sabit bellek
export const RING_CAPACITY = RING_SECONDS * COLUMNS_PER_SEC;

// MAX-GELISTIRME.md §4.3 — sütun genişliği ekrana göre hesaplanır,
// ~20sn efektif pencere hedeflenir.
export function columnStepFor(widthPx: number): number {
  return Math.max(1, Math.floor(widthPx / RING_CAPACITY));
}

/**
 * Perceptual amplitude -> piksel yüksekliği. LOGARİTMİK (§8.2).
 * 0.75 üssünü değiştirme; 1.0 fazla düz, 0.5 fazla dramatik.
 */
export function ampToPx(rms: number, halfHeight: number): number {
  const FLOOR_DB = -50;
  const db = 20 * Math.log10(Math.max(rms, 1e-5));
  const norm = Math.max(0, Math.min(1, (db - FLOOR_DB) / -FLOOR_DB));
  const eased = Math.pow(norm, 0.75);
  return Math.max(1, eased * halfHeight);
}

/** RMS (root mean square) — Float32 zaman-alanı örneklerinden (-1..1). */
export function rmsFromFloatSamples(samples: Float32Array | number[]): number {
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) sumSquares += samples[i] * samples[i];
  return Math.sqrt(sumSquares / samples.length);
}

export interface TraceBar {
  x: number;
  /** 1 = mid'in üstü (Max), -1 = mid'in altı (You). */
  side: 1 | -1;
  widthPx: number;
  heightPx: number;
}

/**
 * `record`/`ghost`/`stack` ortak statik seri düzeni — Canvas'ın
 * `drawStaticSeries`'iyle BİREBİR aynı x/px matematiği, ama çizim
 * çağrısı YOK, yalnız dikdörtgen açıklamaları döndürüyor (Skia VEYA
 * Canvas 2D ikisi de bu listeyi tüketebilir).
 */
export function layoutStaticSeries(series: TraceSeries, width: number, height: number): TraceBar[] {
  const halfHeight = height / 2;
  const n = Math.max(series.you.length, series.max.length, 1);
  const bars: TraceBar[] = [];

  series.max.forEach((s, i) => {
    const x = (i / (n - 1)) * width;
    bars.push({ x, side: 1, widthPx: 2, heightPx: ampToPx(s, halfHeight) });
  });
  series.you.forEach((s, i) => {
    const x = (i / (n - 1)) * width;
    bars.push({ x, side: -1, widthPx: 2, heightPx: ampToPx(s, halfHeight) });
  });
  return bars;
}

/**
 * `live` modunun akan sütun düzeni — ring buffer'daki son N örnekten
 * ekrana sığan kısmı, sağdan sola akacak x konumlarıyla birlikte.
 * `side`: 1 = mid üstü (Max), -1 = mid altı (You) — iki taraf için
 * AYRI çağrılır (web'in `drawLive`'ındaki iki ayrı döngüyle aynı).
 */
export function layoutLiveColumns(
  cols: number[],
  width: number,
  height: number,
  colStep: number,
  side: 1 | -1,
): TraceBar[] {
  const halfHeight = height / 2;
  const visibleCols = Math.ceil(width / colStep);
  const startIdx = Math.max(0, cols.length - visibleCols);
  const barW = Math.max(1, colStep - (colStep > 1 ? 1 : 0));
  const bars: TraceBar[] = [];
  for (let i = startIdx; i < cols.length; i++) {
    const x = width - (cols.length - i) * colStep;
    bars.push({ x, side, widthPx: barW, heightPx: ampToPx(cols[i], halfHeight) });
  }
  return bars;
}
