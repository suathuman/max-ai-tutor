// 2026-10-11 — Gerçek maliyet ölçümü. Gemini Live her model turunun sonunda
// `usageMetadata` gönderiyor; promptTokenCount o turda YENİDEN faturalanan
// bağlamın tamamı (sistem talimatı + materyal + geçmiş — 2026-10-11 testinde
// doğrulandı, önbellek indirimi yok). Burada seans boyunca modaliteye göre
// toplanıyor; CHF hesabı sunucuda (session-end, _shared/live-pricing.ts).
// Devir (relay) sırasında iki bağlantı da sayılır — ikisi de faturalanıyor.

export interface LiveUsageTotals {
  model: string | null;
  turns: number;
  inText: number;
  inAudio: number;
  inOther: number;
  outText: number;
  outAudio: number;
  /** 2026-10-14 — örtük önbellek (varsa): cachedContentTokenCount toplamı. Live indirim veriyorsa burada görünür. */
  inCached?: number;
  /** 2026-10-17 — ücretsiz anahtarla sunulan turlar (toplamların İÇİNDE; session-end bunları 0 $ fiyatlar). Tur başına katman burada sayılır. */
  free?: { turns: number; inText: number; inAudio: number; inOther: number; outText: number; outAudio: number };
  /** 2026-10-17 — hangi anahtar yuvası kaç tur sundu (free / free2 / paid). Anahtarın kendisi asla. */
  tierTurns?: Record<string, number>;
}

interface ModalityCount {
  modality?: string;
  tokenCount?: number;
}

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  cachedContentTokenCount?: number;
  responseTokenCount?: number;
  toolUsePromptTokenCount?: number;
  thoughtsTokenCount?: number;
  promptTokensDetails?: ModalityCount[];
  responseTokensDetails?: ModalityCount[];
  toolUsePromptTokensDetails?: ModalityCount[];
}

const empty = (): LiveUsageTotals => ({ model: null, turns: 0, inText: 0, inAudio: 0, inOther: 0, outText: 0, outAudio: 0 });

let totals = empty();

export function resetLiveUsage() {
  totals = empty();
}

export function getLiveUsage(): LiveUsageTotals | undefined {
  return totals.turns > 0 ? { ...totals, ...(totals.free ? { free: { ...totals.free } } : {}) } : undefined;
}

function addIn(details: ModalityCount[] | undefined, fallback: number) {
  if (!details?.length) {
    totals.inText += fallback;
    return;
  }
  for (const d of details) {
    const n = d.tokenCount ?? 0;
    if (d.modality === "TEXT") totals.inText += n;
    else if (d.modality === "AUDIO") totals.inAudio += n;
    else totals.inOther += n;
  }
}

export function recordLiveUsage(meta: GeminiUsageMetadata | undefined, modelId: string, keyTier?: "free" | "free2" | "free3" | "free4" | "paid") {
  if (!meta) return;
  const once = { inText: totals.inText, inAudio: totals.inAudio, inOther: totals.inOther, outText: totals.outText, outAudio: totals.outAudio };
  totals.model = modelId;
  totals.turns += 1;
  addIn(meta.promptTokensDetails, meta.promptTokenCount ?? 0);
  if (meta.cachedContentTokenCount) totals.inCached = (totals.inCached ?? 0) + meta.cachedContentTokenCount;
  addIn(meta.toolUsePromptTokensDetails, meta.toolUsePromptTokenCount ?? 0);
  const out = meta.responseTokensDetails;
  if (out?.length) {
    for (const d of out) {
      if (d.modality === "AUDIO") totals.outAudio += d.tokenCount ?? 0;
      else totals.outText += d.tokenCount ?? 0;
    }
  } else {
    totals.outAudio += meta.responseTokenCount ?? 0;
  }
  // Düşünme tokenları metin çıktısı fiyatından faturalanır.
  totals.outText += meta.thoughtsTokenCount ?? 0;
  if (keyTier) totals.tierTurns = { ...(totals.tierTurns ?? {}), [keyTier]: ((totals.tierTurns ?? {})[keyTier] ?? 0) + 1 }; // yuva başına tur
  if (keyTier && keyTier !== "paid") {
    const f = (totals.free ??= { turns: 0, inText: 0, inAudio: 0, inOther: 0, outText: 0, outAudio: 0 });
    f.turns += 1;
    for (const k of ["inText", "inAudio", "inOther", "outText", "outAudio"] as const) f[k] += totals[k] - once[k];
  }
}
