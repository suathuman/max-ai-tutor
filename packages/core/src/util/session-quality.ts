// Kök neden bulundu (2026-08-02, kullanıcı bildirdi — /progress'te 4 sıfır
// skor): çok kısa bir seans (13sn, kullanıcı hiç konuşmadan AUFLEGEN'e
// bastı) gerçek {fluency:0,...} skorlarıyla kaydolmuştu — LLM'in dürüst
// kararıydı ("değerlendirilecek konuşma yok"), ama arayüz bunu "en kötü
// performans" gibi gösteriyordu. `/call/done`'da zaten aynı kavram vardı
// (`tooShort = durationSec < 240`, "Kısa bir sohbetti, ölçüme girmiyor")
// ama SADECE o ekranda uygulanıyordu — ana ekran, /progress ve
// /reports/[id] bu süzgeci hiç kullanmıyordu. Bu, üçünün de kullandığı
// tek, tutarlı kaynak.
export const MEASURABLE_MIN_DURATION_SEC = 240;

export function isSessionMeasurable(durationSec: number | null | undefined): boolean {
  return typeof durationSec === "number" && durationSec >= MEASURABLE_MIN_DURATION_SEC;
}
