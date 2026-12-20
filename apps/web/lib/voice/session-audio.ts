// Seans ses parçalarını çalınabilir "segment"lere çevirir (2026-08-18).
//
// Depoda İKİ farklı chunk biçimi var ve ikisi de desteklenmek zorunda:
//
//   1) Eski (2026-08-02 öncesi kayıtlar — bugünkü tüm demo verisi):
//      Tek bir MediaRecorder timeslice ile çalışmış. EBML başlığı YALNIZ
//      0000.webm'de; 0001+ doğrudan Cluster ile başlıyor ve tek başına
//      çalınamaz (DEMUXER_ERROR_COULD_NOT_OPEN).
//   2) Yeni (recorder.ts'in 2026-08-02 düzeltmesi): her 30 sn'de yeni bir
//      MediaRecorder → her chunk kendi başlığına sahip, bağımsız bir dosya.
//
// Bu yüzden "her chunk'ı tek tek çal" da, "hepsini körlemesine birleştir" de
// yanlış: birincisi eski veride patlıyor, ikincisi yeni veride yalnız ilk
// 30 saniyeyi çalıyor (art arda gelen tam WebM dosyaları çöp olarak görülür).
// Doğrusu: başlıklı bir chunk + onu izleyen başlıksızlar = bir segment.
// Eski veride tek segment (kesintisiz), yeni veride chunk başına bir segment.

/** WebM/EBML sihirli baytları: 1A 45 DF A3 */
const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];

function hasEbmlHeader(buf: ArrayBuffer): boolean {
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  return head.length === 4 && EBML_MAGIC.every((b, i) => head[i] === b);
}

export interface AudioSegment {
  /** Segmentin başladığı chunk indeksi — zaman kaydırması bundan hesaplanır. */
  startIndex: number;
  /** Tek başına çalınabilir, geçerli bir WebM blob URL'i. */
  url: string;
}

async function fetchChunk(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`chunk ${res.status}`);
  return res.arrayBuffer();
}

/** Tüm seansı baştan sona çalmak için: sırayla çalınacak segmentler. */
export async function buildAllSegments(urls: string[]): Promise<AudioSegment[]> {
  const buffers = await Promise.all(urls.map(fetchChunk));
  const segments: AudioSegment[] = [];
  let current: { startIndex: number; parts: ArrayBuffer[] } | null = null;

  buffers.forEach((buf, i) => {
    // İlk chunk başlıksız olsa bile (bozuk yükleme) bir segment açıyoruz —
    // aksi halde tüm ses sessizce yutulurdu.
    if (hasEbmlHeader(buf) || current === null) {
      if (current) segments.push(toSegment(current));
      current = { startIndex: i, parts: [buf] };
    } else {
      current.parts.push(buf);
    }
  });
  if (current) segments.push(toSegment(current));
  return segments;
}

/** Belirli bir ana atlamak için: `chunkIndex`'i İÇEREN tek segment.
 *  Yeni biçimde tek chunk indirir; eski biçimde başlıklı chunk'a kadar
 *  geriye yürür (pratikte 0'a). */
export async function buildSegmentAt(urls: string[], chunkIndex: number): Promise<AudioSegment | null> {
  if (chunkIndex < 0 || chunkIndex >= urls.length) return null;

  const collected: ArrayBuffer[] = [];
  let start = chunkIndex;
  for (let i = chunkIndex; i >= 0; i--) {
    const buf = await fetchChunk(urls[i]);
    collected.unshift(buf);
    start = i;
    if (hasEbmlHeader(buf)) break;
  }
  return toSegment({ startIndex: start, parts: collected });
}

function toSegment({ startIndex, parts }: { startIndex: number; parts: ArrayBuffer[] }): AudioSegment {
  return { startIndex, url: URL.createObjectURL(new Blob(parts, { type: "audio/webm" })) };
}

/** Segmentin başlangıcına göre saniye cinsinden kaydırma. */
export function offsetWithinSegment(absoluteMs: number, segment: AudioSegment, chunkMs: number): number {
  return Math.max(0, (absoluteMs - segment.startIndex * chunkMs) / 1000);
}
