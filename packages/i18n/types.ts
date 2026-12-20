// SPRACHEN.md §6.4 — tr.json referans dosyasından türetilen tip. Bir
// locale'de anahtar eksikse SESSİZ fallback DEĞİL, DERLEME HATASI olsun
// (§6.4: "kullanıcı yarı Türkçe yarı İngilizce bir ekran görür ve ürün
// bozuk sanır" — bu, o riski derleme zamanında ortadan kaldırıyor).
import tr from "./locales/tr.json";

export type StringKey = keyof typeof tr;
export type Locale = Record<StringKey, string>;

// SPRACHEN.md §10 ADIM 6 (2026-08-04) — Kademe A çevirileri: sq, uk, es, it, en.
export const SUPPORTED_UI_LOCALES = ["tr", "sq", "uk", "es", "it", "en"] as const;
export type UiLocaleCode = (typeof SUPPORTED_UI_LOCALES)[number];
