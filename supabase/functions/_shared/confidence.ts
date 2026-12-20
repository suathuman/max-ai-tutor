// TURNS-WHISPER.md §3.2 (2026-08-03) — "KELİME BAZLI GÜVEN SKORU YOK".
// MAX.md §11.3 Deepgram varsayımıyla yazılmıştı (`word.confidence`), ama
// Groq Whisper kelime başına confidence DÖNDÜRMÜYOR. Adaptasyon: iki
// katmanlı güven — (1) segment-bazlı bir vekil (avg_logprob/no_speech_prob/
// compression_ratio'dan), (2) Gemini Live'ın GERÇEK realtime transkriptiyle
// çapraz doğrulama (iki bağımsız ASR — MAX.md §11.3'ün istediği asıl şey).
export interface WhisperSegment {
  start: number;
  end: number;
  avg_logprob: number;
  no_speech_prob: number;
  compression_ratio: number;
}

/** Segment-level confidence proxy. avg_logprob tipik aralık: -1.0 (kötü) .. -0.1 (çok iyi). */
export function segmentConfidence(seg: WhisperSegment): number {
  const norm = Math.max(0, Math.min(1, (seg.avg_logprob + 1.0) / 0.9));
  const speechOk = 1 - seg.no_speech_prob;
  const repeatPenalty = seg.compression_ratio > 2.4 ? 0.5 : 1.0; // halüsinasyon sinyali (tekrar)
  return norm * speechOk * repeatPenalty;
}

export const SEGMENT_CONF_THRESHOLD = 0.55;

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.,!?;:„"»«]/g, "")
    .replace(/ß/g, "ss") // İsviçre yazımı (MAX-DESIGN §7.2)
    .trim();
}

/** Kelime seviyesinde: Whisper kelimesi realtime transkriptte de var mı? */
export function crossValidate<T extends { word: string }>(whisperWords: T[], realtimeText: string): (T & { agreed: boolean })[] {
  const rtTokens = new Set(normalize(realtimeText).split(/\s+/).filter(Boolean));
  return whisperWords.map((w) => ({ ...w, agreed: rtTokens.has(normalize(w.word)) }));
}

export { normalize as normalizeWord };
