// 2026-10-20 — ücretli anahtarla (GEMINI_API_KEY) yapılan METİN çağrıları usage_ledger'a (uzh-cb: «Gemini kredisi
// birkaç sent düştü, ledger yalnız Live'ı görüyor»). Her çağrı 2 satır: token_in + token_out (düşünme token'ı çıktıya
// dahil — Google öyle faturalıyor). Fiyat: ai.google.dev/gemini-api/docs/pricing, 2026-10-20'de okundu (USD / 1M token,
// Standard tier, tanıtım fiyatı 31.12.2026'ya kadar; 1.1.2027'de 3.8 Flash 1.50/7.50 olur → tabloyu güncelle).
// Model yanıttaki `modelVersion`'dan okunur (gemini-flash-latest takma adı somut modele çözülür, faturalama da öyle);
// tabloda yoksa cost_usd=0 ve provider sonuna «?» — maliyet tahmin edilmez, eksik fiyat ledger'da görünür kalır.
// ASLA fırlatmaz: ölçüm, asıl işi bloklamamalı.
import { getServiceClient } from "./supabase-client.ts";

/** METİN ÇAĞRILARI YALNIZ ÜCRETSİZ ANAHTARLA (2026-10-24, Suat: «ücretli anahtar yalnız Live'da yedek»). Sıra: MAX_FREE_KEY →
 *  MAX_FREE_KEY_2; ücretli GEMINI_API_KEY metin için ASLA kullanılmaz (kota dolarsa çağrı başarısız olur, Claude yolu asıl yol). */
export function geminiTextKeys(): string[] {
  // 2026-11-23 (Suat: «iki ücretsiz bir arada, en son ücretli»): ücretli GEMINI_API_KEY sona eklendi — yalnız iki ücretsiz de
  // başarısızsa (text-model.ts 402/403/429/5xx → sıradaki). Ölçüm 11-23: ücretsiz-1 402 «prepayment depleted».
  return [...new Set([Deno.env.get("MAX_FREE_KEY"), Deno.env.get("MAX_FREE_KEY_2"), Deno.env.get("MAX_FREE_KEY_3"), Deno.env.get("MAX_FREE_KEY_4"), Deno.env.get("GEMINI_API_KEY")].filter((k): k is string => Boolean(k)))];
}
export function geminiTextKey(): string | undefined {
  return geminiTextKeys()[0];
}

interface TextPrice { in: number; out: number }
const PRICES: Record<string, TextPrice> = {
  "gemini-3.8-flash": { in: 0.75, out: 3.75 },
};
/** Google Search grounding: ayda 5 000 istek bedava, sonra 14 $ / 1 000 — sayıyoruz ama fiyatlamıyoruz (kotanın içindeyiz). */

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  toolUsePromptTokenCount?: number;
}

export function geminiTextCost(model: string, u: GeminiUsageMetadata | undefined) {
  const tin = (u?.promptTokenCount ?? 0) + (u?.toolUsePromptTokenCount ?? 0);
  const tout = (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0);
  const p = PRICES[model];
  const r5 = (x: number) => Math.round(x * 100000) / 100000;
  return { tin, tout, priced: !!p, usdIn: p ? r5((tin * p.in) / 1e6) : 0, usdOut: p ? r5((tout * p.out) / 1e6) : 0 };
}

type Ledger = { from(t: string): { insert(rows: unknown): PromiseLike<{ error: unknown }> } };

/** service: 'analysis' | 'exam-report' | 'exam-assess' | 'sprachfehler' | 'coach-report' | 'french-course' | 'life-engine' | 'voice-letter' … */
export async function ledgerGemini(a: {
  service: string;
  requestedModel: string;
  data: { modelVersion?: string; usageMetadata?: GeminiUsageMetadata } | null | undefined;
  sessionId?: string | null;
  userId?: string | null;
  supabase?: Ledger;
}): Promise<void> {
  try {
    const userId = a.userId ?? Deno.env.get("MAX_USER_ID");
    if (!userId || !a.data) return;
    const model = a.data.modelVersion ?? a.requestedModel;
    const c0 = geminiTextCost(model, a.data.usageMetadata);
    // 2026-10-24: metin çağrıları yalnız ücretsiz anahtarla (geminiTextKeys) → maliyet 0; token sayısı yine yazılır.
    const c = { ...c0, usdIn: 0, usdOut: 0 };
    const provider = `${model}:free`;
    const base = { user_id: userId, session_id: a.sessionId ?? null, service: a.service, provider };
    const sb = a.supabase ?? (getServiceClient() as unknown as Ledger);
    const { error } = await sb.from("usage_ledger").insert([
      { ...base, units: c.tin, unit_type: "token_in", cost_usd: c.usdIn },
      { ...base, units: c.tout, unit_type: "token_out", cost_usd: c.usdOut },
    ]);
    if (error) console.error("gemini usage_ledger insert failed (non-fatal)", a.service, error);
  } catch (err) {
    console.error("gemini usage_ledger failed (non-fatal)", a.service, String(err).slice(0, 200));
  }
}
