// MAX-GELISTIRME.md §5.8 /settings — gerçekten bir şeyi değiştiren kontroller
// için tek kaynak. localStorage tabanlı, language-mode.ts'teki desenle aynı.
// Faz 1/bu tur kapsamında GERÇEKTEN etkisi olmayan ayarlar (bildirim,
// sessiz saatler, ses kaydı saklama süresi — R2 henüz kurulmadı) burada
// YOK; kullanıcıyı yanıltan sahte toggle koymamak §D8/§8.8'in ruhu.

const CAPTIONS_DEFAULT_KEY = "max_captions_default";
const SHOW_REST_CONTROL_KEY = "max_show_rest_control";
const SHOW_TALK_RATIO_KEY = "max_show_talk_ratio";
const DOCUMENT_CONSENT_KEY = "max_document_consent";

function readBool(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") return fallback;
  const v = window.localStorage.getItem(key);
  return v === null ? fallback : v === "true";
}

function writeBool(key: string, value: boolean) {
  window.localStorage.setItem(key, String(value));
}

export const getCaptionsDefault = () => readBool(CAPTIONS_DEFAULT_KEY, false); // §16.3: varsayılan KAPALI
export const setCaptionsDefault = (v: boolean) => writeBool(CAPTIONS_DEFAULT_KEY, v);

export const getShowRestControl = () => readBool(SHOW_REST_CONTROL_KEY, true); // §2.2: varsayılan görünür
export const setShowRestControl = (v: boolean) => writeBool(SHOW_REST_CONTROL_KEY, v);

export const getShowTalkRatio = () => readBool(SHOW_TALK_RATIO_KEY, false); // §5.2: opt-in
export const setShowTalkRatio = (v: boolean) => writeBool(SHOW_TALK_RATIO_KEY, v);

// §7.1 "Belge modu" ilk kullanımda açık onay — tek ekran, kalıcı.
export const getDocumentConsent = () => readBool(DOCUMENT_CONSENT_KEY, false);
export const setDocumentConsent = (v: boolean) => writeBool(DOCUMENT_CONSENT_KEY, v);
