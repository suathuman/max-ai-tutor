// 2026-10-20 — ücretli Gemini METİN çağrıları usage_ledger'a (sunucu tarafı; anahtar istemciye gitmez).
// Fiyat tablosu ve kurallar supabase/functions/_shared/gemini-usage.ts ile AYNI — biri değişirse öbürü de.
// Model yanıttaki `modelVersion`'dan; tabloda yoksa cost_usd=0 ve provider sonuna «?» (tahmin yok). ASLA fırlatmaz.
import { getDb, schema } from "@max/db";

const PRICES: Record<string, { in: number; out: number }> = {
  "gemini-3.8-flash": { in: 0.75, out: 3.75 }, // USD / 1M, Standard, tanıtım fiyatı ≤ 31.12.2026 (sonra 1.50/7.50)
};

export interface GeminiUsageData {
  modelVersion?: string;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; toolUsePromptTokenCount?: number };
}

/** METİN ÇAĞRILARI YALNIZ ÜCRETSİZ ANAHTARLA (2026-10-24, Suat: «ücretli anahtar yalnız Live'da yedek»). Ücretli
 *  GEMINI_API_KEY web rotalarında kullanılmaz; kota dolarsa çağrı başarısız olur. Edge karşılığı: _shared/gemini-usage.ts. */
export function geminiTextKey(): string | undefined {
  return geminiTextKeys()[0];
}

/** 2026-11-23 (Suat: «iki ücretsizi bir araya, en son ücretli»): metin anahtar sırası ücretsiz-1 → ücretsiz-2 → ücretli.
 *  Bu söz 10-24 kararını («ücretli yalnız Live'da») değiştiriyor: ücretli yalnız iki ücretsiz de başarısızsa denenir.
 *  Ölçüm 11-23: ücretsiz-1 402 «prepayment credits are depleted» (projesinde billing açık). Eski kod yalnız onu deniyordu →
 *  Claude düşerse web metin çağrılarının hepsi (ekonomik mod, çeviri, Websuche, gün notu) başarısızdı. */
export function geminiTextKeys(): string[] {
  const k = [process.env.MAX_FREE_KEY || process.env.GEMINI_API_KEY_FREE, process.env.MAX_FREE_KEY_2, process.env.MAX_FREE_KEY_3, process.env.MAX_FREE_KEY_4, process.env.GEMINI_API_KEY];
  return [...new Set(k.filter((x): x is string => Boolean(x)))];
}

/** generateContent'i anahtar sırasıyla dener. 401/402/403 (kredi/erişim) ve 429/5xx (kota/yük) → sıradaki anahtar; 400 vb.
 *  istek hatası → dur (başka anahtar düzeltmez). Bir turda her anahtar bir kez; tur yalnız geçici hatalarda (429/5xx) tekrar.
 *  Anahtar URL'ye yazılmaz (x-goog-api-key başlığı, loglara düşmez). */
export async function geminiGenerate(model: string, body: unknown, o: { turlar?: number; beklemeMs?: number; sureMs?: number; yedekModel?: string } = {}): Promise<Response | null> {
  const keys = geminiTextKeys();
  const turlar = o.turlar ?? 1;
  const olu = new Set<string>(); // 401/402/403 veren anahtar sonraki turda denenmez (kredi hatası tur içinde geçmez)
  let res: Response | null = null;
  for (let tur = 0; tur < turlar; tur++) {
    let gecici = false;
    /* 2026-11-23 ölçüldü: flash-latest ücretsiz-2'de 503/asılı, flash-lite-latest 200 → çok turluysa SON tur yedek modelle. */
    const m = turlar > 1 && tur === turlar - 1 ? (o.yedekModel ?? "gemini-flash-lite-latest") : model;
    for (const key of keys) {
      if (olu.has(key)) continue;
      /* 2026-11-23 ölçüldü: ücretsiz-2 yoğunlukta («high demand») isteği 90 sn+ asılı tuttu → süre sınırı; aşılırsa geçici hata gibi sıradaki. */
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(o.sureMs ?? 25_000),
        });
      } catch { gecici = true; continue; }
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) { gecici = true; continue; }
      if (res.status === 401 || res.status === 402 || res.status === 403) { olu.add(key); continue; }
      return res;
    }
    if (!gecici || tur === turlar - 1) break;
    await new Promise((r) => setTimeout(r, (o.beklemeMs ?? 400) * (tur + 1)));
  }
  return res;
}

export async function ledgerGemini(a: {
  service: string;
  requestedModel: string;
  data: GeminiUsageData | null | undefined;
  sessionId?: string | null;
  userId?: string | null;
}): Promise<void> {
  try {
    const userId = a.userId || process.env.MAX_USER_ID;
    if (!userId || !a.data) return;
    const model = a.data.modelVersion ?? a.requestedModel;
    const u = a.data.usageMetadata;
    const tin = (u?.promptTokenCount ?? 0) + (u?.toolUsePromptTokenCount ?? 0);
    const tout = (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0); // düşünme token'ı çıktı fiyatından
    const p = PRICES[model];
    void p; // 2026-10-24: yalnız ücretsiz anahtar (geminiTextKey) → maliyet 0; token sayısı yine yazılır.
    const base = { userId, sessionId: a.sessionId || null, service: a.service, provider: `${model}:free` };
    await getDb().insert(schema.usageLedger).values([
      { ...base, units: String(tin), unitType: "token_in", costUsd: "0" },
      { ...base, units: String(tout), unitType: "token_out", costUsd: "0" },
    ]);
  } catch (err) {
    console.error("gemini usage_ledger failed (non-fatal)", a.service, String(err).slice(0, 200));
  }
}

// 2026-10-20 — Claude çağrıları da usage_ledger'a (Suat: aylık 100 USD Anthropic kredisi; harcama ölçülsün).
// Fiyatlar supabase/functions/_shared/claude-text.ts CLAUDE_PRICES ile AYNI (platform.claude.com pricing, 2026-10-20).
const CLAUDE_PRICES: Record<string, { in: number; out: number; inLong?: number; outLong?: number }> = {
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-4-5-20251001": { in: 1, out: 5 }, // sitzt-richter (RICHTER_MODEL)
  "claude-haiku-5-5": { in: 0.1, out: 0.5, inLong: 0.5, outLong: 2.5 }, // istem >100K token → uzun fiyat
};

export async function ledgerClaude(a: {
  service: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  sessionId?: string | null;
  userId?: string | null;
}): Promise<void> {
  try {
    const userId = a.userId || process.env.MAX_USER_ID;
    if (!userId) return;
    const p = CLAUDE_PRICES[a.model];
    const long = !!p && a.inputTokens > 100_000 && p.inLong !== undefined;
    const usd = (n: number, rate: number) => (p ? (Math.round(((n * rate) / 1e6) * 100000) / 100000).toFixed(5) : "0");
    const base = { userId, sessionId: a.sessionId || null, service: a.service, provider: `${a.model}${p ? "" : "?"}` };
    await getDb().insert(schema.usageLedger).values([
      { ...base, units: String(a.inputTokens), unitType: "token_in", costUsd: usd(a.inputTokens, long ? p!.inLong! : p?.in ?? 0) },
      { ...base, units: String(a.outputTokens), unitType: "token_out", costUsd: usd(a.outputTokens, long ? p!.outLong! : p?.out ?? 0) },
    ]);
  } catch (err) {
    console.error("claude usage_ledger failed (non-fatal)", a.service, String(err).slice(0, 200));
  }
}
