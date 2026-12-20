// TURNS-WHISPER.md §7 (2026-08-03) — MAX.md §12.2'nin BANDS/scoreMetric/
// SCORE_WEIGHTS'i artık GERÇEKTEN çalışıyor (girdi var: turns tablosu dolu).
//
// KAPSAM NETLEŞTİRMESİ (§8.8 — uydurma veri yasağı, bu projenin tüm
// oturumlar boyunca tekrarlanan disiplini): MAX.md §12.2'nin BANDS tablosu
// yalnız B1 için verilmiş (verbatim aşağıda) — "diğer seviyeler" hiçbir
// yerde somutlaştırılmamış. Gerçek kullanıcı profili zaten B1 (canlı DB'de
// doğrulandı), bu yüzden pratikte bir sorun değil; başka bir seviye
// olsaydı da B1 bantlarını UYDURMADAN yeni sayılar icat etmek yerine, tek
// gerçek/belgeli tabloyu (B1) dürüstçe bir yaklaşık olarak kullanmak,
// rastgele sayılar uydurmaktan daha az kötü — kod içinde açıkça belirtiliyor.
//
// Ayrıca SCORE_WEIGHTS'in 10 alt-metriğinden yalnız 6'sı bu sistemde
// GERÇEKTEN ölçülebilir: mlr, wpm, pauseRatio, fillerPer100, latencyMs,
// errorsPer100, mtld (selfRepairPer100, clauseComplexity, cefrWeightedMean
// ÖLÇÜLEMİYOR — gerçek self-repair tespiti, sözdizimi ayrıştırıcı, CEFR
// kelime listesi yok). pronunciation ve comprehension eksenleri TAMAMEN
// ölçülemiyor (telaffuz analizi yok, comprehension sinyali yok) — bu
// eksenler SKORLANMIYOR (icat edilmiyor), ağırlıkları kalan üç eksene
// (fluency/grammar/vocabulary) redistributeWeights ile yeniden dağıtılıyor.
export type Band = [number, number, number]; // [zayıf, hedef, güçlü]

export const BANDS: Record<string, Record<string, Band>> = {
  B1: {
    wpm: [85, 125, 165],
    mlr: [3.5, 6.5, 10.0],
    pauseRatio: [0.35, 0.2, 0.1], // ters yönlü
    fillerPer100: [12, 6, 2], // ters (hesitation+l1, discourse HARİÇ — §5)
    latencyMs: [2200, 1100, 500], // ters
    errorsPer100: [14, 7, 3], // ters
    mtld: [30, 48, 70],
  },
};

export function getBands(levelSelfReported: string | null | undefined): Record<string, Band> {
  return BANDS[levelSelfReported ?? "B1"] ?? BANDS.B1;
}

export function scoreMetric(value: number, band: Band): number {
  const [weak, target, strong] = band;
  const inverted = weak > strong;
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  let t: number;
  if (!inverted) {
    t = value <= target ? 0.5 * clamp01((value - weak) / (target - weak)) : 0.5 + 0.5 * clamp01((value - target) / (strong - target));
  } else {
    t = value >= target ? 0.5 * clamp01((weak - value) / (weak - target)) : 0.5 + 0.5 * clamp01((target - value) / (target - strong));
  }
  return Math.round(t * 100);
}

// MAX.md §12.2 verbatim ağırlıklar — yalnız GERÇEKTEN ölçülebilen alt-
// anahtarlar burada tutuluyor (pronAccuracy/prosody, clauseComplexity,
// accuracyUnderComplexity, cefrWeightedMean, firstTimeWords,
// circumlocutionPenalty, selfRepairPer100, clarificationRate,
// simplificationRate, l1Fallback — hiçbiri için gerçek bir BAND/sinyal yok,
// dahil EDİLMEDİ, uydurulmadı).
const SCORE_WEIGHTS = {
  fluency: { mlr: 0.3, wpm: 0.2, pauseRatio: 0.2, fillerPer100: 0.1, latencyMs: 0.1 },
  grammar: { errorsPer100: 0.55 },
  vocabulary: { mtld: 0.35 },
};

const OVERALL_WEIGHTS = { fluency: 0.3, grammar: 0.25, vocabulary: 0.2 }; // pronunciation(0.15)+comprehension(0.10) redistribute

/** §7.3 verbatim — eksik metrik durumunda ağırlık dağıtımı. */
function redistributeWeights(weights: Record<string, number>, available: string[]): Record<string, number> {
  const total = available.reduce((s, k) => s + (weights[k] ?? 0), 0);
  if (total === 0) return weights;
  return Object.fromEntries(available.map((k) => [k, (weights[k] ?? 0) / total]));
}

export interface ScorableMetrics {
  wpm?: number | null;
  meanLengthOfRun?: number | null;
  pauseRatio?: number | null;
  fillerPer100?: number | null; // hesitation+l1 (discourse HARİÇ)
  meanResponseLatencyMs?: number | null;
  errorsPer100Words?: number | null;
  mtld?: number | null;
}

export interface Scores {
  fluency?: number;
  grammar?: number;
  vocabulary?: number;
  overall?: number;
}

const METRIC_KEY_TO_BAND: Record<string, string> = {
  mlr: "mlr",
  wpm: "wpm",
  pauseRatio: "pauseRatio",
  fillerPer100: "fillerPer100",
  latencyMs: "latencyMs",
  errorsPer100: "errorsPer100",
  mtld: "mtld",
};

const METRIC_KEY_TO_VALUE: Record<string, keyof ScorableMetrics> = {
  mlr: "meanLengthOfRun",
  wpm: "wpm",
  pauseRatio: "pauseRatio",
  fillerPer100: "fillerPer100",
  latencyMs: "meanResponseLatencyMs",
  errorsPer100: "errorsPer100Words",
  mtld: "mtld",
};

function axisScore(weights: Record<string, number>, m: ScorableMetrics, bands: Record<string, Band>): number | null {
  const available = Object.keys(weights).filter((k) => {
    const v = m[METRIC_KEY_TO_VALUE[k]];
    return typeof v === "number" && bands[METRIC_KEY_TO_BAND[k]];
  });
  if (available.length === 0) return null;
  const redistributed = redistributeWeights(weights, available);
  let sum = 0;
  for (const k of available) {
    const value = m[METRIC_KEY_TO_VALUE[k]] as number;
    const band = bands[METRIC_KEY_TO_BAND[k]];
    sum += redistributed[k] * scoreMetric(value, band);
  }
  return Math.round(sum);
}

/** Yalnız gerçekten ölçülebilen eksenler (fluency/grammar/vocabulary)
 *  döner — pronunciation/comprehension hiç anahtar olarak dönmez (§8.8). */
export function computeScores(m: ScorableMetrics, levelSelfReported: string | null | undefined): Scores {
  const bands = getBands(levelSelfReported);
  const fluency = axisScore(SCORE_WEIGHTS.fluency, m, bands);
  const grammar = axisScore(SCORE_WEIGHTS.grammar, m, bands);
  const vocabulary = axisScore(SCORE_WEIGHTS.vocabulary, m, bands);

  const scores: Scores = {};
  if (fluency !== null) scores.fluency = fluency;
  if (grammar !== null) scores.grammar = grammar;
  if (vocabulary !== null) scores.vocabulary = vocabulary;

  const availableAxes = (["fluency", "grammar", "vocabulary"] as const).filter((k) => scores[k] !== undefined);
  if (availableAxes.length > 0) {
    const redistributed = redistributeWeights(OVERALL_WEIGHTS, availableAxes);
    scores.overall = Math.round(availableAxes.reduce((sum, k) => sum + redistributed[k] * (scores[k] ?? 0), 0));
  }
  return scores;
}
