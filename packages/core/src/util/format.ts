// MAX-DESIGN.md §7.4 — de-CH biçimlendirme, tek kaynak. Bileşen içinde
// doğrudan toLocaleString/Intl çağırma, buradan import et.
//
// NATIVE.md §1.3 (2026-08-04) — apps/web/lib/format.ts'ten AYNEN taşındı.
// Intl API RN'de Hermes ile birlikte gelmiyor, expo-localization veya
// Hermes'in intl desteği (SDK 47+ varsayılan olarak açık) gerekiyor —
// bkz. NATIVE.md §2.1 kütüphane doğrulamaları.
const LOCALE = "de-CH";

export const fmtInt = (n: number) => new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(n);
// 1000 -> "1'000"

export const fmtDec = (n: number, d = 1) =>
  new Intl.NumberFormat(LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
// 6.2 -> "6.2"

// Kök neden bulundu (2026-07-31): Intl.DateTimeFormat('de-CH', ...) zaten
// sondaki noktayı kendisi ekliyor ("30.07.") — burada ayrıca "." eklemek
// "30.07.." çift nokta hatası veriyordu (bkz. /reports listesi).
export const fmtDateShort = (d: Date) =>
  new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "2-digit" }).format(d);
// -> "30.07."

export const fmtTime = (d: Date) =>
  new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
// -> "22:14"

export const fmtWeekday = (d: Date) =>
  new Intl.DateTimeFormat("de-CH", { weekday: "long" }).format(d).toUpperCase();
// -> "DIENSTAG" (Almanca, uppercase güvenli — §7.3)

export const fmtDuration = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};
// 1024 -> "17:04"
