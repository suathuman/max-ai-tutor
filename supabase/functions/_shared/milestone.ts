// FUNDAMENT.md §5 (2026-08-03) — "Kilometre taşı kesiti". Hangi seans
// sayısında bir kesit alınacağını ve o kesidin nasıl seçileceğini belirler.
export const MILESTONE_SESSIONS: Record<number, string> = {
  1: "first",
  7: "week1",
  30: "month1",
  90: "month3",
  180: "month6",
};

export interface TurnForClip {
  speaker: "user" | "max";
  startMs: number;
  endMs: number;
}

/**
 * §5.5 — rastgele değil, kullanıcının kesintisiz konuştuğu en uzun bölümün
 * ortasından 20 saniye. `turns` yoksa (transcribe-measure bu seansı hiç
 * işlememişse — çoğu milestone seansı kısa olabilir, örn. 1. seans) çağıran
 * taraf bunun yerine `pickFallbackWindow`'u kullanmalı.
 */
export function pickClipFromTurns(turns: TurnForClip[]): { startMs: number; endMs: number } {
  const userTurns = turns.filter((t) => t.speaker === "user");
  const longest = userTurns.reduce((a, b) => ((b.endMs - b.startMs) > (a.endMs - a.startMs) ? b : a));
  const mid = (longest.startMs + longest.endMs) / 2;
  return { startMs: Math.max(0, mid - 10_000), endMs: mid + 10_000 };
}

/** §5.5 fallback — turns yoksa, seansın %40-60 arası. */
export function pickFallbackWindow(durationSec: number): { startMs: number; endMs: number } {
  const durationMs = durationSec * 1000;
  const mid = durationMs * 0.5;
  return { startMs: Math.max(0, mid - 10_000), endMs: Math.min(durationMs, mid + 10_000) };
}

const CHUNK_MS = 30_000; // recorder.ts ile aynı

/** Hedef zaman penceresinin ortasına düşen chunk dosya adını seçer —
 *  gerçek bir alt-kırpma YOK (Deno'da ffmpeg yok, §5.6'nın kendi notu:
 *  bilinçli bir sadeleştirme, tüm chunk (~30sn) kopyalanıyor, 20sn'lik
 *  kesin bir kırpma değil). */
export function pickChunkForWindow(files: { name: string }[], windowStartMs: number, windowEndMs: number): { name: string } | null {
  if (files.length === 0) return null;
  const midMs = (windowStartMs + windowEndMs) / 2;
  const targetIndex = Math.floor(midMs / CHUNK_MS);
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));
  const exact = sorted.find((f) => (parseInt(f.name.replace(/\D/g, ""), 10) || 0) === targetIndex);
  return exact ?? sorted[Math.min(targetIndex, sorted.length - 1)];
}
