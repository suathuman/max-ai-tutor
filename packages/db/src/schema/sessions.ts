// Source: MAX.md §5 "SESSIONS" — session_status/session_mode enums, sessions,
// turns tables, verbatim column set.
//
// Note on opener_event_id: SQL references max_life_events(id), which is a
// forward reference in the original spec's single-file schema. Our migrations
// split this across 0003 (sessions) and 0006 (max_life), so the FK constraint
// is added via ALTER TABLE in 0006, after max_life_events exists. To avoid a
// circular TS import between sessions.ts and max-life.ts, this column is
// declared as a plain uuid here (no .references()) — the FK itself is real,
// it just lives in the SQL migration, not in this Drizzle description.
import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";

export const sessionStatus = pgEnum("session_status", [
  "live",
  "ended",
  "processing",
  "analyzed",
  "failed",
  "discarded",
]);

export const sessionMode = pgEnum("session_mode", [
  "free",
  "debate",
  "roleplay",
  "narrative",
  "coffee",
  "assessment",
]);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    status: sessionStatus("status").notNull().default("live"),
    mode: sessionMode("mode").notNull().default("free"),

    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationSec: integer("duration_sec"),
    endReason: text("end_reason"), // 'user_hangup' | 'timeout' | 'network' | 'error'

    // Life Engine'in bu seans için verdiği açılış — bkz. dosya üstü not
    openerEventId: uuid("opener_event_id"),
    plannedTopics: jsonb("planned_topics").default([]),

    // provider
    // Seansın geçtiği dil (ana ekran toggle'ı): 'de-CH'|'de-DE'|'fr'|'en'.
    // Analiz hattı buna bakarak dile özgü davranıyor — bkz. migration 0043.
    languageMode: text("language_mode").notNull().default("de-CH"),

    provider: text("provider").notNull(),
    providerSession: text("provider_session"),

    // ham veri
    audioUrl: text("audio_url"), // R2 key, kullanıcı sesi
    audioUrlMax: text("audio_url_max"), // R2 key, Max sesi (opsiyonel)
    realtimeTranscript: jsonb("realtime_transcript"),
    analysisTranscript: jsonb("analysis_transcript"),

    // hesaplanmış metrikler (§12)
    metrics: jsonb("metrics"),
    scores: jsonb("scores"),

    costUsd: numeric("cost_usd", { precision: 10, scale: 4 }),
    // "Kapanış düzeltmesi" — bkz. supabase/functions/_shared/behavior-extensions.ts
    // üstündeki not. Seans oluşturulurken bir kere zar atılır, sabit kalır.
    closingNoteEligible: boolean("closing_note_eligible").notNull().default(false),
    // "Ses kaydı" — session-audio bucket'ındaki chunk'lar 7 gün sonra
    // purge-session-audio tarafından silinir, bu alan o zaman set edilir.
    audioDeletedAt: timestamp("audio_deleted_at", { withTimezone: true }),
    // TURNS-WHISPER.md (2026-08-03) — transcribe-measure Edge Function'ın
    // durumu (migration 0029, dünkü analysis_status'ün yerini aldı).
    // session-end 'pending'|'skipped' yazar, job_queue'ya iş ekler; ayrı bir
    // cron birkaç dakikada bir işler.
    measurementStatus: text("measurement_status").notNull().default("pending"), // pending|running|complete|failed|skipped
    measurementError: text("measurement_error"),
    // 1 = LLM holistik (eski/varsayılan), 2 = gerçek metrik motoru
    // (BANDS/SCORE_WEIGHTS). /progress trend grafiğinde bu sınırda kesikli
    // çizgi gösterilir — sessizce birleştirilmez.
    scoringVersion: integer("scoring_version").notNull().default(1),
    asrMaskedRatio: numeric("asr_masked_ratio", { precision: 4, scale: 3 }),
    // MediaRecorder.start()'ın hemen ardından Date.now() — Whisper'in kayıt-
    // göreli zaman damgalarını epoch'a hizalamak için KRİTİK.
    recordingStartedAt: timestamp("recording_started_at", { withTimezone: true }),
    // session-end'in LLM holistik yargısı (eski sessions.scores'un taşındığı
    // yer) — formülün göremediği şeyleri yakalıyor, ama barlar/trend artık
    // scores'tan (gerçek metrik, scoringVersion=2 olduğunda) geliyor.
    llmImpression: jsonb("llm_impression"),
    // PART V (2026-08-02) "Eski/yeni kayıt kıyası" — transcribe-measure bu
    // seansı işlerken bir chunk'ı ayrı, 7 günlük purge'ün DOKUNMADIĞI
    // session-highlights bucket'ına kopyalarsa buraya o dosyanın key'i yazılır.
    highlightAudioKey: text("highlight_audio_key"),
    // FUNDAMENT.md §1.4 (2026-08-03) — analyze_session (7 LLM alt-adımı)
    // job'ının durumu. measurement_status'tan (Whisper) AYRI.
    analysisStatus: text("analysis_status").notNull().default("pending"), // pending|running|complete|partial|failed
    analysisError: text("analysis_error"),
    analysisCompletedAt: timestamp("analysis_completed_at", { withTimezone: true }),
    // FUNDAMENT.md §5.3 — kilometre taşı kesiti.
    milestoneClipUrl: text("milestone_clip_url"),
    milestoneKind: text("milestone_kind"), // 'first'|'week1'|'month1'|'month3'|'month6'
    // FUNDAMENT.md §7 (2026-08-03) — sağlık göstergesi/analitik, PostHog'a
    // bağımlı olmadan gerçek DB'den de hesaplanabilsin diye.
    mandatoryCallbackIssued: boolean("mandatory_callback_issued").notNull().default(false),
    guardViolationCount: integer("guard_violation_count").notNull().default(0),
    reportFirstOpenedAt: timestamp("report_first_opened_at", { withTimezone: true }),
    talkRatioPct: numeric("talk_ratio_pct", { precision: 5, scale: 2 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("sessions_user_started_idx").on(t.userId, t.startedAt.desc()),
    index("sessions_status_idx").on(t.status),
  ],
);

export const turns = pgTable(
  "turns",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    speaker: text("speaker").notNull(), // check (speaker in ('user','max')) — SQL migration
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    text: text("text").notNull(),
    wordCount: integer("word_count").notNull(),

    // sadece user turn'leri için
    words: jsonb("words"), // [{w, start_ms, end_ms, conf}]
    meanConf: numeric("mean_conf", { precision: 4, scale: 3 }),
    pauseCount: integer("pause_count"), // 250ms+ iç duraklama
    fillerCount: integer("filler_count"), // geriye uyum: hesitationCount + l1FillerCount
    selfrepairCount: integer("selfrepair_count"),
    latencyMs: integer("latency_ms"), // önceki max turn bitişinden bu turn başına

    // TURNS-WHISPER.md (2026-08-03, migration 0029)
    persona: text("persona"), // §6.3 (üçüncü sesler)
    source: text("source").notNull().default("whisper"), // 'whisper' (user) | 'realtime' (max)
    segmentConf: numeric("segment_conf", { precision: 4, scale: 3 }), // avg_logprob tabanlı segment güveni
    discourseMarkerCount: integer("discourse_marker_count").notNull().default(0), // ceza YOK — akıcılık işareti
    hesitationCount: integer("hesitation_count").notNull().default(0), // ceza
    l1FillerCount: integer("l1_filler_count").notNull().default(0), // ceza
  },
  (t) => [unique("turns_session_idx_unique").on(t.sessionId, t.idx), index("turns_session_idx_idx").on(t.sessionId, t.idx)],
);
