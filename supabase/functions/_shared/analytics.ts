// FUNDAMENT.md §7.1/§7.3 (2026-08-03) — Deno tarafı PostHog capture. Aynı
// tasarım kararı `apps/web/lib/analytics/capture.ts` ile: resmi `posthog-node`
// SDK'sı DEĞİL, düz `fetch` ile genel HTTP capture uç noktası (posthog.com/
// docs/api/capture) — Deno bundle izolasyonu yüzünden npm SDK'ları zaten
// mümkün olmayan bir seçenek (bkz. prompts.ts başlık yorumu, aynı kısıt).
//
// Olay adı/payload sözleşmesi apps/web/lib/analytics/events.ts'teki
// `AnalyticsEvents`'in BİREBİR aynısı olmalı — Deno bundle izolasyonu bu tipi
// paylaşmayı engellediği için burada elle (ama aynı disiplinle: sadece sayı/
// kategori, asla serbest metin) yeniden tanımlandı.
export interface DenoAnalyticsEvents {
  analysis_completed: { status: "complete" | "partial" | "failed"; duration_ms: number; steps_failed: number };
  measurement_completed: { masked_ratio: number; scoring_version: number };
  callback_delivered: { seq: number };
  guard_violation: { pattern_count: number };
  quota_fallback_triggered: { provider: string };
}

export function captureServerEvent<E extends keyof DenoAnalyticsEvents>(
  distinctId: string,
  event: E,
  properties: DenoAnalyticsEvents[E],
): void {
  const apiKey = Deno.env.get("POSTHOG_API_KEY");
  if (!apiKey) return; // gerçek anahtar henüz yok — sessiz no-op
  const host = Deno.env.get("POSTHOG_HOST") ?? "https://us.i.posthog.com";
  try {
    fetch(`${host}/capture/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        event,
        distinct_id: distinctId,
        properties,
        timestamp: new Date().toISOString(),
      }),
    }).catch((err) => console.error(`analytics capture failed (non-fatal): ${event}`, err));
  } catch (err) {
    console.error(`analytics capture threw (non-fatal): ${event}`, err);
  }
}
