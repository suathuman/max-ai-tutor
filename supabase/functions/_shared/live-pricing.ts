// 2026-10-11 — Gemini Live gerçek maliyeti. Fiyatlar: ai.google.dev/gemini-api/docs/pricing
// (paid tier, USD / 1M token, 2026-10-11'de okundu). Fiyat değişirse yalnız bu tablo güncellenir.
// Kur: USD_TO_CHF env (varsayılan 0.80) — fatura CHF geldiği için yaklaşık; AI Studio'daki tutarla
// karşılaştırıp gerekirse env'den düzelt.

export interface LiveUsageTotals {
  model: string | null;
  turns: number;
  inText: number;
  inAudio: number;
  inOther: number;
  outText: number;
  outAudio: number;
  /** 2026-10-17: ücretsiz anahtarla (MAX_FREE_KEY) sunulan turların payı — yukarıdaki toplamların İÇİNDE; fiyatı 0. */
  free?: { turns: number; inText: number; inAudio: number; inOther: number; outText: number; outAudio: number };
}

interface Price {
  inText: number;
  inAudio: number;
  inOther: number;
  outText: number;
  outAudio: number;
}

const LIVE_3X: Price = { inText: 0.75, inAudio: 3.0, inOther: 1.0, outText: 4.5, outAudio: 12.0 };

const LIVE_25: Price = { inText: 0.5, inAudio: 3.0, inOther: 3.0, outText: 2.0, outAudio: 12.0 };

const PRICES: Record<string, Price> = {
  "gemini-3.1-flash-live-preview": LIVE_3X,
  "gemini-3.8-live": LIVE_3X,
  "gemini-2.5-flash-native-audio-preview-09-2025": LIVE_25,
  "gemini-2.5-flash-native-audio-preview-12-2025": LIVE_25,
  "gemini-2.5-flash-native-audio-latest": LIVE_25,
};

export interface LiveCost {
  usd: number;
  chf: number;
  priced: boolean;
  usage: LiveUsageTotals;
  /** Girdi maliyetinin yüzde kaçı metin bağlamı (sistem talimatı + materyal) — tasarruf takibi için. */
  textInputSharePct: number;
}

export function computeLiveCost(usage: LiveUsageTotals): LiveCost {
  const p = usage.model ? PRICES[usage.model] : undefined;
  const rate = Number(Deno.env.get("USD_TO_CHF") ?? 0.8);
  if (!p) return { usd: 0, chf: 0, priced: false, usage, textInputSharePct: 0 };
  const M = 1_000_000;
  const f = usage.free ?? { turns: 0, inText: 0, inAudio: 0, inOther: 0, outText: 0, outAudio: 0 }; // ücretsiz katman: 0 $
  const parts = {
    inText: ((usage.inText - f.inText) * p.inText) / M,
    inAudio: ((usage.inAudio - f.inAudio) * p.inAudio) / M,
    inOther: ((usage.inOther - f.inOther) * p.inOther) / M,
    outText: ((usage.outText - f.outText) * p.outText) / M,
    outAudio: ((usage.outAudio - f.outAudio) * p.outAudio) / M,
  };
  const usd = Object.values(parts).reduce((a, b) => a + b, 0);
  return {
    usd: Math.round(usd * 100000) / 100000,
    chf: Math.round(usd * rate * 1000) / 1000,
    priced: true,
    usage,
    textInputSharePct: usd > 0 ? Math.round((parts.inText / usd) * 100) : 0,
  };
}
