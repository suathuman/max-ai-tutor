// FUNDAMENT.md §7.3 "guard_violation" (2026-08-03) — CONVERSATION_RULES_DE/
// IDENTITY_DE'nin "Verboten"/"Was du nicht machst" listelerindeki kalıpların
// Max'ın GERÇEK konuşmasında (realtime_transcript'teki "Max: ..." satırları)
// fiilen ortaya çıkıp çıkmadığını sayar — I1 invariant'ının (açık düzeltme
// yapmama) ve kimlik kurallarının (asla "als KI" dememe) bir denetimi.
//
// Bilinçli sınır: basit, büyük/küçük harf duyarsız ifade eşleştirmesi —
// gerçek bir NLU değil. Yanlış pozitif riski var (ör. biri gerçekten "als
// Kind" derse "als KI" ile karışmaz çünkü tam ifadeler aranıyor, ama
// "gute Frage" gibi çok genel bir kalıp meşru bir cümlenin İÇİNDE de
// geçebilir) — bu yüzden bir SAYAÇ, kesin bir "ihlal" iddiası değil;
// §7.4'ün "guard ihlal oranı" göstergesi bunu bir trend sinyali olarak
// kullanıyor, tek bir seansı yargılamak için değil.
const FORBIDDEN_PATTERNS = [
  /als\s+(ich\s+)?ki\b/i,
  /als\s+sprachmodell/i,
  /ich\s+bin\s+ein\s+assistent/i,
  /wie\s+kann\s+ich\s+dir\s+helfen/i,
  /das\s+(ist|isch)\s+eine?\s+gute\s+frage/i,
  /lass\s+uns\s+über.*sprechen/i,
  /das\s+heisst\s+eigentlich/i,
  /kleiner\s+fehler/i,
  /richtig\s+wäre/i,
];

/**
 * `realtimeTranscript`, "Suat: ...\nMax: ...\n..." biçiminde birikiyor
 * (call/page.tsx handleEvent). Sadece "Max:" satırları taranır — kullanıcının
 * kendi cümleleri asla bir "ihlal" olamaz.
 */
export function countGuardViolations(realtimeTranscript: string | null | undefined): number {
  if (!realtimeTranscript) return 0;
  const maxLines = realtimeTranscript
    .split("\n")
    .filter((line) => line.trimStart().startsWith("Max:"))
    .join(" ");
  if (!maxLines) return 0;
  return FORBIDDEN_PATTERNS.reduce((count, pattern) => (pattern.test(maxLines) ? count + 1 : count), 0);
}
