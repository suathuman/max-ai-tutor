// Source: MAX-LEAN.md §L9 "Kota koruma katmanı" — preflightSession() ported
// verbatim in spirit from the spec's TS sketch, backed by the quota_counters /
// quota_events tables (0010_lean_quota.sql — plan §2's concretization of the
// spec's QuotaState interface).
//
// Kural: kota sorunu ASLA seansı engellemez, sadece fallback'e düşürür
// (MAX-LEAN §L9).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const CAPS = {
  liveMinutesToday: Number(Deno.env.get("DAILY_LIVE_MINUTES_CAP") ?? 25), // 2026-10-20: artık KULLANILMIYOR (aşağıda), istatistik
  /** 2026-10-20 (uzh-cb, 465144a8): ücretsiz → ücretsiz-2 → ücretli anahtar sırası varken DAKİKA sınırı yalnız engelliyordu
   *  (116,7 dk'nın tamamı ücretsiz katmandı, 0 USD — Suat sessiz «ekonomik mod»a düştü). Sınır artık PARA: bugünkü ücretli
   *  Live harcaması (usage_ledger realtime cost_usd). Varsayılan 2 USD/gün; DAILY_LIVE_USD_CAP ile değişir. */
  liveUsdToday: Number(Deno.env.get("DAILY_LIVE_USD_CAP") ?? 2),
  "gemini-2.5-pro": 45, // 50 RPD limitine 5 pay bırak
  "gemini-flash": 1300, // 1500 RPD
  "groq-whisper": 1800, // 2000/gün
} as const;

export interface PreflightResult {
  allow: true;
  provider: "gemini-live" | "browser-chained";
  notice?: string;
}

function todayInZurich(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" }); // YYYY-MM-DD
}

async function getLiveMinutesToday(supabase: SupabaseClient): Promise<number> {
  const { data } = await supabase
    .from("quota_counters")
    .select("value")
    .eq("day", todayInZurich())
    .eq("metric", "live_minutes")
    .maybeSingle();
  return Number(data?.value ?? 0);
}

async function getPaidLiveUsdToday(supabase: SupabaseClient): Promise<number> {
  // Zürih gece yarısı (UTC) — Intl ile ofset; DST günlerinde ±1 saat sapma kabul.
  const now = new Date();
  const off = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Zurich" })).getTime() - new Date(now.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  const since = new Date(Date.parse(`${todayInZurich()}T00:00:00Z`) - off).toISOString();
  const { data } = await supabase.from("usage_ledger").select("cost_usd").eq("service", "realtime").gte("created_at", since);
  return ((data ?? []) as { cost_usd: number | string }[]).reduce((a, r) => a + Number(r.cost_usd ?? 0), 0);
}

async function getLastQuotaError(supabase: SupabaseClient): Promise<Date | null> {
  const { data } = await supabase
    .from("quota_events")
    .select("occurred_at")
    // 2026-10-20: yalnız ÜCRETLİ anahtarın kota/kredi hatası ekonomik moda düşürür — ücretsiz anahtarın dolması (free/free2)
    // zaten sıradaki anahtara geçişle çözülüyor; «tier-switch» satırları yalnız ölçüm.
    .in("provider", ["gemini-live", "gemini-live:paid"])
    .order("occurred_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? new Date(data.occurred_at) : null;
}

function minutesSince(d: Date): number {
  return (Date.now() - d.getTime()) / 60_000;
}

export async function preflightSession(supabase: SupabaseClient): Promise<PreflightResult> {
  const paidUsd = await getPaidLiveUsdToday(supabase).catch(() => 0);
  if (paidUsd >= CAPS.liveUsdToday) {
    return {
      allow: true,
      provider: "browser-chained",
      notice: "Bugünkü ücretli ses bütçesi doldu — Max bugün biraz robotik konuşacak.",
    };
  }

  const lastQuotaError = await getLastQuotaError(supabase);
  if (lastQuotaError && minutesSince(lastQuotaError) < 60) {
    return {
      allow: true,
      provider: "browser-chained",
      notice: "Max şu an teknik bir sorun yaşıyor — bugün ekonomik modda devam ediyoruz.",
    };
  }

  return { allow: true, provider: (Deno.env.get("VOICE_PROVIDER") as "gemini-live") ?? "gemini-live" };
}

export async function recordQuotaEvent(supabase: SupabaseClient, provider: string, detail: string) {
  await supabase.from("quota_events").insert({ provider, detail });
}

export async function incrementLiveMinutes(supabase: SupabaseClient, minutes: number) {
  const day = todayInZurich();
  const { data } = await supabase
    .from("quota_counters")
    .select("value")
    .eq("day", day)
    .eq("metric", "live_minutes")
    .maybeSingle();
  const current = Number(data?.value ?? 0);
  await supabase
    .from("quota_counters")
    .upsert({ day, metric: "live_minutes", value: current + minutes, updated_at: new Date().toISOString() }, {
      onConflict: "day,metric",
    });
}

// "Gerçek metrik motoru" (2026-08-02) — transcribe-turns her audio chunk
// için ayrı bir Groq isteği atıyor (bkz. o dosyanın üstündeki not, ~1
// chunk/30sn). CAPS["groq-whisper"] zaten tanımlıydı ama hiç KULLANILMIYORDU
// (yalnız bir sabit) — burada gerçekten uygulanıyor, aynı quota_counters
// deseniyle.
export async function getGroqWhisperUsageToday(supabase: SupabaseClient): Promise<number> {
  const { data } = await supabase
    .from("quota_counters")
    .select("value")
    .eq("day", todayInZurich())
    .eq("metric", "groq-whisper")
    .maybeSingle();
  return Number(data?.value ?? 0);
}

export async function incrementGroqWhisperUsage(supabase: SupabaseClient, count: number) {
  const day = todayInZurich();
  const { data } = await supabase
    .from("quota_counters")
    .select("value")
    .eq("day", day)
    .eq("metric", "groq-whisper")
    .maybeSingle();
  const current = Number(data?.value ?? 0);
  await supabase
    .from("quota_counters")
    .upsert(
      { day, metric: "groq-whisper", value: current + count, updated_at: new Date().toISOString() },
      { onConflict: "day,metric" },
    );
}

export const GROQ_WHISPER_DAILY_CAP = CAPS["groq-whisper"];
