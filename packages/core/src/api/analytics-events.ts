// FUNDAMENT.md §7.3 (2026-08-03) — olay listesi, birebir. Tek bir yerde
// tanımlı tutulan bir union + payload map, iki şeyi yapısal olarak garanti
// ediyor: (1) elle yazılmış, birbirinden sapabilecek olay adları yok, (2)
// §7.2'nin "asla transkript/hafıza/cümle içeriği gitmez" kuralı — bu
// dosyadaki HİÇBİR payload alanı serbest metin değil, hepsi sayı/kategori/
// enum. Yeni bir olay eklerken bu kural ihlal edilirse (ör. "sentence:
// string" gibi bir alan) kod incelemesinde tek bakışta görülür — hepsi burada.
//
// NATIVE.md §1.3 (2026-08-04) — apps/web/lib/analytics/events.ts'ten AYNEN
// taşındı.
export interface AnalyticsEvents {
  // YAŞAM DÖNGÜSÜ
  app_opened: { source: "icon" | "notification" | "direct" };
  // variant: 2026-09-04'ten beri 'fr' (A1) ve 'en' (A2) de olabilir.
  session_started: { mode: string; variant: "de-CH" | "de-DE" | "fr" | "en"; is_short: boolean };
  session_ended: { duration_sec: number; end_reason: string; turn_count?: number };
  session_abandoned: { duration_sec: number };

  // ÖLÇÜM
  analysis_completed: { status: "complete" | "partial" | "failed"; duration_ms: number; steps_failed: number };
  measurement_completed: { masked_ratio: number; scoring_version: number };

  // ETKİLEŞİM
  report_opened: { session_age_hours: number };
  report_section_expanded: { section: string };
  progress_opened: Record<string, never>;
  retry_attempted: { hit: boolean };
  error_disputed: { class_code: string };
  voice_letter_played: { pct: number };
  day_note_recorded: Record<string, never>;

  // DAVRANIŞ (agrega, seans sonu)
  talk_ratio_bucket: { bucket: "<45" | "45-55" | "55-75" | ">75" };
  callback_delivered: { seq: number };
  guard_violation: { pattern_count: number };

  // SİSTEM
  quota_fallback_triggered: { provider: string };
  /** Kullanıcı isteği/bildirimi (2026-09-03) — Gemini Live kotası seans
   *  ORTASINDA doldu (ws close 1011). quota_fallback_triggered'dan farkı:
   *  o, seans BAŞLARKEN zaten ekonomik moda düşüldüğünü söyler; bu,
   *  kullanıcının canlı bir aramada sessizliğe düştüğü andır. */
  quota_exhausted: { at_sec: number };
  connection_dropped: { at_sec: number; recovered: boolean };
  relay_performed: { seq: number; success: boolean };
}

export type AnalyticsEventName = keyof AnalyticsEvents;
