// NATIVE.md §5.1 — tasarım token'ları, TEK GERÇEK KAYNAK.
// Source of truth for VALUES: apps/web/styles/tokens.css (PAPIER.md).
// Bu dosya CSS'i üretmiyor (apps/web zaten kendi tokens.css'ini
// KORUYOR, dokunulmadı) — yalnız aynı değerlerin RN tarafında
// kullanılabilecek TS/sayısal karşılığı. İki dosya elle senkron
// tutuluyor (§5.1'in "üretiliyor" dediği otomatik CSS↔TS derleme adımı
// bu turda YAPILMADI — küçük, durağan bir token seti için bir derleme
// betiği yazmak bu aşamada aşırı mühendislik olurdu; token sayısı
// arttıkça ya da sık değiştikçe yeniden değerlendirilmeli).
//
// ⚠ RN'de rem yok — her şey sayı (dp). 1rem = 16px kuralıyla çevrildi
// (NATIVE.md §5.1'in kendi uyarısı).

export const color = {
  backdrop: "#E4DFD4",
  ground: "#EFEAE0",
  surface: "#F6F2EA",
  surfaceRaised: "#FBF8F2",
  hairline: "#D2CCBE",

  ink: "#1E1C18", // 14.19:1
  inkMuted: "#565045", // ~6.3:1
  inkFaint: "#A39C8E", // 2.27:1 — YAPISAL, asla metin

  // Dolgu/kontur rengi — asla metin rengi değil (PAPIER.md §1 problem 2)
  max: "#694517", // 7.11:1
  you: "#3C8C95", // 3.26:1
  maxDim: "#A08A63",
  youDim: "#8FB2B6",

  sever: "#96331F", // 6.28:1
  selection: "#CFE3E4",

  // "Ekranı dinlendirme" katmanı (MAX-GELISTIRME.md §2.2) — NATIVE.md
  // §3.5'e göre native'de muhtemelen GEREKSİZ hale geliyor (arka planda
  // ses zaten çalışıyor, ekranı kapatabiliyorsun) ama token korunuyor,
  // ürün kararı ayrı.
  restGround: "#0A0908",
  restInk: "#8A8177", // restGround üzerinde 5.20:1

  ghostOpacity: 0.32,
  stackOpacity: 1,
} as const;

// 1rem = 16px
export const space = {
  s1: 4,
  s2: 8,
  s3: 12,
  s4: 16,
  s6: 24,
  s8: 32,
  s12: 48,
  s16: 64,
} as const;

export const radius = {
  r1: 1,
  r2: 2,
  r3: 4,
} as const;

// rem → px (×16). RN'de fontSize doğrudan bu sayılar.
export const type = {
  display: 52, // 3.25rem
  title: 34, // 2.125rem
  body: 26, // 1.625rem
  label: 20, // 1.25rem
  micro: 16, // 1rem
} as const;

// Unitless çarpanlar — RN'de lineHeight = fontSize * bu değer.
export const lineHeight = {
  tight: 1.1,
  snug: 1.35,
  normal: 1.55,
} as const;

// ⚠ CSS'te em (font-size'a göreli), RN'de letterSpacing MUTLAK px.
// Kullanım yerinde `type.label * trackingEm.label` gibi çarpılmalı —
// burada doğrudan px vermiyoruz çünkü aynı oran farklı fontSize'larda
// farklı px değeri üretir.
export const trackingEm = {
  label: 0.06,
  tight: -0.02,
} as const;

// ms — Reanimated'de doğrudan withTiming({ duration: motion.base }) gibi kullanılır.
export const motion = {
  instant: 90,
  fast: 180,
  base: 240,
  slow: 320,
  signature: 380,
} as const;

// cubic-bezier katsayıları — Reanimated: Easing.bezier(...ease)
export const easing = {
  ease: [0.22, 1, 0.36, 1] as const,
  easeIn: [0.4, 0, 1, 1] as const,
};

// NATIVE.md §5.5 — 402×874 masaüstü çerçevesi native'de GEREKSİZ
// (uygulama zaten telefon boyutunda), o token'lar buraya taşınmadı.
// chrome-h/gutter kavramsal olarak hâlâ geçerli (Shell mantığı korunuyor).
export const layout = {
  chromeH: 76,
  gutter: space.s8,
} as const;
