// Ana ekrandaki toggle (app/(main)/language-toggle.tsx) ile /call ekranı
// arasında paylaşılan sabit — route group'lar arası dolaylı import yerine
// ortak bir yerde tutuluyor.
export const LANGUAGE_MODE_KEY = "max_language_mode";
// Kullanıcı isteği (2026-09-04): "Fransızca da ekle ama A1'im, ona göre
// konuşsun." 'fr' bir Almanca VARYANTI değil, ayrı bir hedef dil —
// prompt tarafında da öyle ele alınıyor (bkz. _shared/prompts.ts
// LANGUAGE_MODE_DIRECTIVES.fr).
export type LanguageMode = "de-CH" | "de-DE" | "fr" | "en";

const VALID: LanguageMode[] = ["de-CH", "de-DE", "fr", "en"];

export function getStoredLanguageMode(): LanguageMode {
  if (typeof window === "undefined") return "de-CH";
  const stored = window.localStorage.getItem(LANGUAGE_MODE_KEY);
  return VALID.includes(stored as LanguageMode) ? (stored as LanguageMode) : "de-CH";
}

// /call ekranındaki mono rozet.
export const LANGUAGE_BADGE: Record<LanguageMode, string> = {
  "de-CH": "CH",
  "de-DE": "HD",
  fr: "FR",
  en: "EN",
};

// Sesin TELAFFUZ dili (Live API speechConfig.language_code).
//
// Kullanıcı bildirdi (2026-09-11): "hochdeutsch ta isvicre almancasina
// falanda kayiyo". Asıl sebep prompt katmanındaydı (persona speech_de +
// paylaşılan örnekler Züridütsch yazılmıştı, bkz. migration 0048), ama
// alan boş bırakıldığında Live API dili TUR BAŞINA kendi tespit ediyor —
// gemini-messages.ts'in başındaki voiceConfig notuyla aynı sınıf hata.
// 'de-DE' verildiğinde çıkış fonetiği standart Almanca'ya sabitleniyor,
// yani Hochdeutsch modunda ses katmanı da kaymayı desteklemiyor.
//
// de-CH BİLEREK boş: 'de-CH' Live API'de doğrulanmadı ve geçersiz bir
// değer bağlantıyı 1007 ile düşürür. Dialekt modunda register'ı prompt
// taşıyor; test edilmeden buraya bir değer yazma.
export const SPEECH_LANGUAGE_CODE: Partial<Record<LanguageMode, string>> = {
  "de-DE": "de-DE",
  fr: "fr-FR",
  en: "en-US",
};
