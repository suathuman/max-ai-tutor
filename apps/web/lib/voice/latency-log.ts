// 2026-10-22 — Cevap gecikmesi zaman çizelgesi. Suat: «benden sonra hep 20–30 saniyede cevap veriyo».
// Ayrı ayrı ölçüldü, hepsi hızlı: ücretsiz anahtar 45k token'lık turda 0,6–0,9 sn ilk ses (12 ardışık turda
// yavaşlama yok), VAD sonrası ~1,5 sn, BLOCKING araç cevabından sese ~0,6 sn, turnComplete:false notu cevabı
// iptal etmiyor. Gerçek seanstaki 7–51 sn'lik boşluklar bunlarla açıklanmıyor → adım adım kayıt.
// Her olay: t (epoch ms), e (tür), c (bağlantı sırası: 0 ilk, devirde +1), isteğe bağlı d (kısa ayrıntı).
// Aynı bağlantıda arka arkaya gelen aynı tür, ayrıntısız olaylar (döküm/ses parçaları) tek aralığa birleşir:
// t = ilk, t2 = son, n = adet. session-end bunu metrics.latencyLog'a yazar (ara kayıtta da).

export type LatencyEventType =
  | "setup_sent" | "setup_complete"
  | "user_tx" | "max_tx" | "audio"
  | "turn_complete" | "gen_complete" | "interrupted"
  | "tool_call" | "tool_resp"
  | "client_content" | "nudge"
  | "prompt_tokens" | "go_away" | "close" | "close_reason" | "relay_grund" | "unmute"
  | "stumm" | "diag" | "stummtest" | "relay_start" | "relay_ready" | "relay_switch" | "relay_fail"
  | "hold" | "hold_played" | "hold_dropped" | "playback_flushed"
  // 2026-10-24 (uzh-prep tepki süresi: MAX'ın sesi bitti → Suat'ın ilk sesi, hedef ≤3 sn; tur içi >3 sn duraklamalar).
  // İstemci ölçümü: max_audio_end = çalma kuyruğunun planlanan bitişi; user_speech_start/end = mikrofon RMS (MAX çalmıyorken),
  // 256 ms'lik parçalar → ±0,3 sn. end, son sesli parçanın zamanıyla yazılır (700 ms sessizlikten sonra).
  | "max_audio_end" | "user_speech_start" | "user_speech_end";

export interface LatencyEvent {
  t: number;
  e: LatencyEventType;
  c: number;
  d?: string | number;
  t2?: number;
  n?: number;
}

// ~35 dk'lık seansta birleştirmeden sonra birkaç bin satır; üst sınır gövdeyi makul tutar.
const MAX_EVENTS = 8000;
const MERGEABLE = new Set<LatencyEventType>(["user_tx", "max_tx", "audio"]);

let events: LatencyEvent[] = [];
let connectionSeq = -1;

export function resetLatencyLog() {
  events = [];
  connectionSeq = -1;
}

/** connectRealtime her bağlantı için bir kez çağırır (ilk 0, her devir +1). */
export function nextLatencyConnection(): number {
  connectionSeq += 1;
  return connectionSeq;
}

export function getLatencyLog(): LatencyEvent[] | undefined {
  return events.length ? events.slice() : undefined;
}

export function logLatency(e: LatencyEventType, c: number, d?: string | number, at?: number) {
  const t = at ?? Date.now();
  const last = events[events.length - 1];
  if (d === undefined && MERGEABLE.has(e) && last && last.e === e && last.c === c) {
    last.t2 = t;
    last.n = (last.n ?? 1) + 1;
    return;
  }
  if (events.length >= MAX_EVENTS) return;
  events.push(d === undefined ? { t, e, c } : { t, e, c, d: typeof d === "string" ? d.slice(0, e === "diag" ? 120 : 60) : d });
}
