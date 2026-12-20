// "Gerçek metrik motoru" (2026-08-02) — MAX.md §12'nin deterministik
// (LLM'siz) formülleri. Kaynak dosya `packages/analysis/src/metrics.ts`
// öneriyordu — burada BİLİNÇLİ bir sapma var: bu mantık yalnız
// transcribe-turns Edge Function'ı (Deno) içinde çalışıyor, Next.js
// tarafında hiç kullanılmıyor. Yeni bir pnpm paketi açmak yerine projenin
// zaten kurduğu "_shared/" Deno modül deseni (quota.ts, prompts.ts ile
// aynı) kullanıldı.
//
// KAPSAM NETLEŞTİRMESİ (önemli, §8.8 — uydurma veri yasağı): MAX.md
// §12.1'in TAM `RawMetrics` arayüzü ~30 alan istiyor — bunların çoğu
// (pronAccuracy/pronFluency/pronProsody, clauseComplexity,
// cefrDistribution/cefrWeightedMean, clarificationRequests,
// maxSimplificationCount) bu sistemde GERÇEKTEN ÖLÇÜLEMİYOR: telaffuz
// için gerçek ses-fonem analizi yok (Faz 5/Azure işi, zaten §5.5'te
// belgeli), gerçek Almanca sözdizimi ayrıştırıcısı yok, CEFR-etiketli
// kelime listesi yok. Bu alanları uydurmak yerine, yalnız GERÇEKTEN
// Groq'un kelime zaman damgalarından hesaplanabilen alt küme burada:
// MLR, duraklama oranı, WPM, gerçek gecikme, uzun duraklama sayısı, ve
// MTLD (lemmatization OLMADAN — yüzey biçimi üzerinden, dürüstçe daha
// az kesin ama hâlâ gerçek bir hesaplama, aşağıda belgeli).
export interface Word {
  w: string;
  start: number; // saniye, seans-içi mutlak
  end: number;
}

export interface RealMetrics {
  durationSec: number;
  userSpeakingSec: number;
  userWords: number;
  userTurns: number;
  wpm: number;
  meanLengthOfRun: number;
  pauseRatio: number;
  longPauseCount: number; // 1s+ iç duraklama
  meanResponseLatencyMs: number | null; // Max bitişi → kullanıcı başlangıcı, veri yoksa null
  mtld: number;
  // Şeffaflık için: bu metriklerin nereden geldiğini rapor tarafında
  // hatırlatmak amacıyla — gerçek bir ölçüm sınırı, gizlenmiyor.
  mtldNote: "yüzey biçimi (lemmatization yok)";
  // TURNS-WHISPER.md §5 (2026-08-03) — discourse HARİÇ, yalnız ceza alan
  // iki sınıf (hesitation+l1) 100 kelimeye oranlanmış. discourseMarkerCount
  // ayrıca rapor edilir ama skorlamaya GİRMEZ (akıcılık işareti, ceza değil).
  fillerPer100: number;
  discourseMarkerCount: number;
  hesitationCount: number;
  l1FillerCount: number;
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

// MAX.md §12.1 — verbatim mantık, `Word.start/end` saniye cinsinden.
export function meanLengthOfRun(words: Word[], pauseThreshold = 0.25): number {
  const runs: number[] = [];
  let current = 0;
  for (let i = 0; i < words.length; i++) {
    current++;
    const gap = i < words.length - 1 ? words[i + 1].start - words[i].end : Infinity;
    if (gap >= pauseThreshold) {
      runs.push(current);
      current = 0;
    }
  }
  return runs.length ? mean(runs) : 0;
}

// MAX.md §12.1 — verbatim mantık. `lemmatize` burada KİMLİK fonksiyonu
// (yalnız küçük harfe çevirme) — gerçek Almanca lemmatization (Snowball
// stemmer) yeni bir bağımlılık gerektirirdi, bu turun kapsamı dışında
// bırakıldı. Sonuç hâlâ gerçek bir MTLD hesaplaması, yalnız çekim
// eklerini (der/die/das gibi) ayrı kelime sayması nedeniyle biraz daha
// düşük çıkabilir — `mtldNote` alanıyla rapor tarafında açıkça belirtiliyor.
export function mtld(tokens: string[], ttrThreshold = 0.72): number {
  const lemmatize = (w: string) => w.toLowerCase();
  const pass = (arr: string[]) => {
    let factors = 0;
    let start = 0;
    for (let i = 0; i < arr.length; i++) {
      const seg = arr.slice(start, i + 1);
      const ttr = new Set(seg.map(lemmatize)).size / seg.length;
      if (ttr <= ttrThreshold) {
        factors++;
        start = i + 1;
      }
    }
    const partial = arr.length - start;
    if (partial > 0) {
      const seg = arr.slice(start);
      const ttr = new Set(seg.map(lemmatize)).size / seg.length;
      factors += (1 - ttr) / (1 - ttrThreshold);
    }
    return factors > 0 ? arr.length / factors : arr.length;
  };
  if (tokens.length === 0) return 0;
  return (pass(tokens) + pass([...tokens].reverse())) / 2;
}

export interface TurnForMetrics {
  speaker: "user" | "max";
  startMs: number;
  endMs: number;
  words: Word[] | null; // yalnız user turn'leri için dolu
  discourseMarkerCount?: number;
  hesitationCount?: number;
  l1FillerCount?: number;
}

export function computeRealMetrics(turns: TurnForMetrics[], durationSec: number): RealMetrics | null {
  const userTurns = turns.filter((t) => t.speaker === "user");
  const allWords = userTurns.flatMap((t) => t.words ?? []);
  if (allWords.length === 0) return null;

  const userSpeakingSec = userTurns.reduce((sum, t) => sum + (t.endMs - t.startMs) / 1000, 0);
  const wpm = userSpeakingSec > 0 ? allWords.length / (userSpeakingSec / 60) : 0;

  // Duraklama oranı: turn İÇİNDEKİ kelime aralarındaki toplam sessizlik /
  // kullanıcının toplam konuşma süresi. Turn'ler arası (Max'ın konuştuğu)
  // boşluklar dahil EDİLMİYOR — bu pauseRatio'nun tanımı gereği.
  let silentSec = 0;
  let longPauseCount = 0;
  for (const t of userTurns) {
    const words = t.words ?? [];
    for (let i = 0; i < words.length - 1; i++) {
      const gap = words[i + 1].start - words[i].end;
      if (gap > 0) silentSec += gap;
      if (gap >= 1) longPauseCount++;
    }
  }
  const pauseRatio = userSpeakingSec > 0 ? Math.min(1, silentSec / userSpeakingSec) : 0;

  // Gerçek gecikme: bu user turn'ünden HEMEN ÖNCEKİ max turn'ünün bitişi
  // ile bu turn'ün başlangıcı arasındaki fark — turnLog'daki gerçek
  // Date.now() zaman damgalarından (bkz. call/page.tsx) geliyor.
  const latencies: number[] = [];
  for (let i = 0; i < turns.length; i++) {
    if (turns[i].speaker !== "user") continue;
    const prevMax = [...turns.slice(0, i)].reverse().find((t) => t.speaker === "max");
    if (prevMax) {
      const gap = turns[i].startMs - prevMax.endMs;
      if (gap >= 0) latencies.push(gap);
    }
  }
  const meanResponseLatencyMs = latencies.length ? mean(latencies) : null;

  // TURNS-WHISPER.md §5 — discourse HARİÇ, yalnız hesitation+l1 (ceza alan
  // iki sınıf) 100 kelimeye oranlanıyor.
  const discourseMarkerCount = userTurns.reduce((s, t) => s + (t.discourseMarkerCount ?? 0), 0);
  const hesitationCount = userTurns.reduce((s, t) => s + (t.hesitationCount ?? 0), 0);
  const l1FillerCount = userTurns.reduce((s, t) => s + (t.l1FillerCount ?? 0), 0);
  const fillerPer100 = allWords.length > 0 ? ((hesitationCount + l1FillerCount) / allWords.length) * 100 : 0;

  return {
    durationSec,
    userSpeakingSec: Math.round(userSpeakingSec * 10) / 10,
    userWords: allWords.length,
    userTurns: userTurns.length,
    wpm: Math.round(wpm * 10) / 10,
    meanLengthOfRun: Math.round(meanLengthOfRun(allWords) * 10) / 10,
    pauseRatio: Math.round(pauseRatio * 1000) / 1000,
    longPauseCount,
    meanResponseLatencyMs: meanResponseLatencyMs !== null ? Math.round(meanResponseLatencyMs) : null,
    mtld: Math.round(mtld(allWords.map((w) => w.w)) * 10) / 10,
    mtldNote: "yüzey biçimi (lemmatization yok)",
    fillerPer100: Math.round(fillerPer100 * 10) / 10,
    discourseMarkerCount,
    hesitationCount,
    l1FillerCount,
  };
}

// MAX.md §12.4 — geçerlilik kuralları. `maskedWordRatio` (ASR'nin düşük
// güvenle transkribe ettiği kelime oranı) burada Groq'un `conf` alanından
// hesaplanıyor — gerçek bir sinyal, uydurma değil.
export function meetsReliabilityGates(durationSec: number, userWords: number, maskedWordRatio: number): boolean {
  return durationSec >= 240 && userWords >= 120 && maskedWordRatio <= 0.15;
}
