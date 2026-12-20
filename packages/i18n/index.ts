// SPRACHEN.md §6 — arayüz i18n. Yalnız ~80 UI string'i kapsar (nav,
// ekran başlıkları, onboarding, izinler, hata/boş haller, ayarlar,
// rapor bölüm başlıkları). Kapsam DIŞI (bkz. §6.2, buraya eklenmez):
// Almanca veri etiketleri (Fluss/Grammatik/...), Max'ın konuştuğu hiçbir
// şey, LLM'in ürettiği rapor nesri, Almanca hata sınıfı adları.
import tr from "./locales/tr.json";
import en from "./locales/en.json";
import sq from "./locales/sq.json";
import uk from "./locales/uk.json";
import es from "./locales/es.json";
import it from "./locales/it.json";
import type { Locale, StringKey, UiLocaleCode } from "./types.js";

export type { Locale, StringKey, UiLocaleCode } from "./types.js";
export { SUPPORTED_UI_LOCALES } from "./types.js";

const locales: Record<UiLocaleCode, Locale> = { tr, en, sq, uk, es, it };

// tr.json referans — her locale bu anahtar setinin TAMAMINI içermeli
// (types.ts'in StringKey'i zaten derlemede zorunlu kılıyor, bu yalnız
// çalışma zamanında yeni eklenen bir locale dosyası kazayla eksik
// bırakılırsa erken uyarı için).
function assertComplete(code: UiLocaleCode, locale: Locale) {
  const refKeys = Object.keys(tr) as StringKey[];
  const missing = refKeys.filter((k) => !(k in locale));
  if (missing.length > 0) {
    throw new Error(`@max/i18n: locale '${code}' eksik anahtarlar: ${missing.join(", ")}`);
  }
}
for (const code of Object.keys(locales) as UiLocaleCode[]) {
  assertComplete(code, locales[code]);
}

export function getLocale(code: UiLocaleCode): Locale {
  return locales[code] ?? locales.tr;
}

// {query}, {phrase} gibi yer tutucuları değiştirir.
export function t(code: UiLocaleCode, key: StringKey, vars?: Record<string, string | number>): string {
  const raw = getLocale(code)[key];
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}
