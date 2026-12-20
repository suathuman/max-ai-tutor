// FUNDAMENT.md §7.1/§7.6 (2026-08-03) — PostHog kurulumu. Resmi `posthog-js`/
// `posthog-node` SDK'ları YERİNE düz `fetch` ile PostHog'un genel HTTP
// capture uç noktasına POST atıyoruz (bkz. posthog.com/docs/api/capture) —
// bilinçli bir seçim: (1) build pipeline'a hiç dokunmuyor; (2) hem
// tarayıcıda hem Next.js server bileşenlerinde (RSC) hem Deno Edge
// Function'larda hem de (NATIVE.md §1.3, 2026-08-04) React Native'de AYNI
// kod çalışıyor (fetch her ortamda var).
//
// NATIVE.md için TEK değişiklik: anahtar hem Next.js'in `NEXT_PUBLIC_`
// hem Expo'nun `EXPO_PUBLIC_` önekiyle aranıyor — ikisi de bundler'ın
// derleme zamanında statik olarak inline ettiği, güvenli (anon-key
// muadili) önekler. Web'in mevcut davranışı BİREBİR korunuyor
// (NEXT_PUBLIC_POSTHOG_KEY hâlâ birinci öncelik).
import type { AnalyticsEventName, AnalyticsEvents } from "./analytics-events.js";

const POSTHOG_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || process.env.EXPO_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

function getKey(): string | undefined {
  return process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.EXPO_PUBLIC_POSTHOG_KEY || undefined;
}

/**
 * §7.2 uyarısı burada uygulanıyor: `properties` tipi `AnalyticsEvents`'ten
 * geliyor — orada serbest metin alanı YOK, bu yüzden bu fonksiyona
 * transkript/hafıza/cümle içeriği geçirmek bir TİP HATASI olur, çalışma
 * zamanı kontrolüne bağlı kalmıyoruz.
 */
export function captureEvent<E extends AnalyticsEventName>(
  distinctId: string,
  event: E,
  properties: AnalyticsEvents[E],
): void {
  const apiKey = getKey();
  if (!apiKey) return; // henüz gerçek anahtar yok — sessiz no-op (§L9 deseniyle tutarlı: analitik asla seansı bloklamaz)
  try {
    void fetch(`${POSTHOG_HOST}/capture/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // keepalive: tarayıcıda sayfa/bileşen kapanırken isteğin yarıda
      // kesilmemesi için (ör. session_ended, sayfa navigasyonundan hemen önce).
      // RN'nin fetch'i keepalive'ı yok sayar — zararsız, hata vermiyor.
      keepalive: true,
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
