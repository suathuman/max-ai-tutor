// Kullanıcı isteği (2026-09-02) — UZH Aufnahmeprüfung sözlü sınav provası.
// Bkz. migration 0040_exam_mode.sql üstündeki gerekçe.
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const examSubjects = pgTable("exam_subjects", {
  code: text("code").primaryKey(),
  nameDe: text("name_de").notNull(),
  // Sözlünün dili: Almanca dersleri 'de', İngilizce/Fransızca kendi dilinde.
  examLanguage: text("exam_language").notNull().default("de"),
  // Gerçek UZH yapısı (bkz. migration 0041): 'written_oral' | 'oral_only'
  examFormat: text("exam_format").notNull().default("oral_only"),
  // Reglement § 9-20 (bkz. migration 0042):
  // 'text_excerpt' = 20 dk önce eser listesinden metin parçası (diller)
  // 'direct' = doğrudan sözlü (Mathematik, Geschichte)
  // 'direct_or_vertiefung' = doğrudan; Vertiefung dersiyse § 20 geçerli
  oralProcedure: text("oral_procedure").notNull().default("direct"),
  prepMinutes: integer("prep_minutes").notNull().default(0),
  smkReference: text("smk_reference"),
  priority: integer("priority").notNull().default(3),
  isElective: boolean("is_elective").notNull().default(false),
  targetGrade: numeric("target_grade", { precision: 2, scale: 1 }).notNull().default("5.0"),
  // uzh-prep'teki ders kodu — eşleme tek yerde (migration 0046).
  sourceCode: text("source_code"),
  // Kayıtta bildirilecek eser sayısı: Almanca 6, Zweitsprache/Englisch 3.
  worksRequired: integer("works_required").notNull().default(3),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

// Kullanıcının kendi çalışma materyali (PDF'lerinden çıkarılan metin).
// scripts/exam-material.mjs besliyor; Max soruları BURADAN üretiyor.
export const examMaterials = pgTable(
  "exam_materials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code),

    topic: text("topic").notNull(),
    title: text("title").notNull(),
    sourceFile: text("source_file"),
    subtopicId: text("subtopic_id"),
    content: text("content").notNull(),
    sections: jsonb("sections").notNull().default([]),
    language: text("language").notNull().default("de"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("exam_materials_user_subject_topic_key").on(t.userId, t.subjectCode, t.topic),
    index("exam_materials_user_subject_idx").on(t.userId, t.subjectCode),
  ],
);

// Adayın kayıtta BİLDİRDİĞİ seçimler (Reglement § 3): dil derslerinde
// 3 eserlik Werkliste, Vertiefung dersinde 2 konu. Max bunları bilmeden
// dil sözlülerini regülasyona uygun canlandıramaz.
export const examUserConfig = pgTable(
  "exam_user_config",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code),

    works: jsonb("works").notNull().default([]),
    isVertiefung: boolean("is_vertiefung").notNull().default(false),
    vertiefungThemes: jsonb("vertiefung_themes").notNull().default([]),

    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.subjectCode] })],
);

export const examRuns = pgTable(
  "exam_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    // NULL olabilir: normal sohbete serpiştirilen kısa yoklamaların ayrı
    // bir seansı yok.
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "cascade" }),
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code),

    topic: text("topic").notNull(),
    kind: text("kind").notNull().default("full"), // 'full' | 'spot'

    subtopicId: text("subtopic_id"),
    // 'lernprobe' | 'pruefung' | 'blitz' | 'werk' | 'vertiefung' | 'lernen'
    sessionKind: text("session_kind").notNull().default("pruefung"),
    // İsviçre notu 1.0-6.0 — kullanıcının gerçekten baktığı sayı.
    grade: numeric("grade", { precision: 2, scale: 1 }),
    materialId: uuid("material_id").references(() => examMaterials.id, { onDelete: "set null" }),
    discussed: boolean("discussed").notNull().default(false),

    scoreContent: integer("score_content"),
    scoreLanguage: integer("score_language"),
    scoreStructure: integer("score_structure"),

    // {strengths:[], gaps:[], examiner_note:"", followups:[]} — ana dilde
    feedback: jsonb("feedback").notNull().default({}),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("exam_runs_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("exam_runs_subject_idx").on(t.userId, t.subjectCode, t.createdAt.desc()),
  ],
);

export const examTopicCoverage = pgTable(
  "exam_topic_coverage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code),
    topic: text("topic").notNull(),

    timesExamined: integer("times_examined").notNull().default(0),
    lastScore: integer("last_score"),
    bestScore: integer("best_score"),
    subtopicId: text("subtopic_id"),
    lastGrade: numeric("last_grade", { precision: 2, scale: 1 }),
    bestGrade: numeric("best_grade", { precision: 2, scale: 1 }),
    lastExaminedAt: timestamp("last_examined_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.subjectCode, t.topic] }),
    index("exam_topic_coverage_weak_idx").on(t.userId, t.subjectCode, t.lastScore),
  ],
);


// ─────────────────────────────────────────────────────────────────────
// Müfredat ve soru bankası — uzh-prep'ten aktarılıyor (migration 0046,
// scripts/exam-sync.mjs). GLOBAL: kullanıcıya özel değil, herkese okunur.
// ─────────────────────────────────────────────────────────────────────

export const examSyllabusTopics = pgTable(
  "exam_syllabus_topics",
  {
    subtopicId: text("subtopic_id").primaryKey(), // 'bio-cell-01'
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code),
    categoryId: text("category_id").notNull(), // sınavda sorulan başlık
    categoryDe: text("category_de").notNull(),
    titleTr: text("title_tr").notNull(),
    titleDe: text("title_de"),
    inScope: boolean("in_scope").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    index("exam_syllabus_subject_idx").on(t.subjectCode, t.sortOrder),
    index("exam_syllabus_category_idx").on(t.subjectCode, t.categoryId),
  ],
);

// konu-pdf sidecar'larındaki maddeler[] — sözlü sınavın asıl yakıtı.
export const examConcepts = pgTable(
  "exam_concepts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subtopicId: text("subtopic_id")
      .notNull()
      .references(() => examSyllabusTopics.subtopicId, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    termDe: text("term_de").notNull(),
    formula: text("formula"),
    definitionDe: text("definition_de"),
    /** ⚠ Prompt'a girer, ASLA sesli okunmaz — bkz. migration 0046 notu. */
    modelAnswerDe: text("model_answer_de"),
    modelAnswerHint: text("model_answer_hint"),
    trap: text("trap"),
    oralSentences: jsonb("oral_sentences").notNull().default([]),
    juryQuestions: jsonb("jury_questions").notNull().default([]),
    followups: jsonb("followups").notNull().default([]),
    glossary: jsonb("glossary").notNull().default([]),
    charLen: integer("char_len").notNull().default(0),
  },
  (t) => [
    unique("exam_concepts_subtopic_idx_key").on(t.subtopicId, t.idx),
    index("exam_concepts_subtopic_idx").on(t.subtopicId, t.idx),
  ],
);

export const examQuestions = pgTable(
  "exam_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code),
    subtopicId: text("subtopic_id").references(() => examSyllabusTopics.subtopicId, {
      onDelete: "cascade",
    }),
    // 'oral_card'|'eth_protocol'|'eth_subject'|'sidecar_jury'|'sbfi'|'sbfi_aufgabe'|'eth_written'|'realitaetsnah'|'generiert'
    source: text("source").notNull(),
    questionDe: text("question_de").notNull(),
    expectedSkeleton: jsonb("expected_skeleton").notNull().default([]),
    followups: jsonb("followups").notNull().default([]),
    commonError: text("common_error"),
    difficulty: integer("difficulty"),
    year: integer("year"),
    sourceRef: text("source_ref"),
    // 0051 (2026-10-20): {typ: kern|transfer|verknuepfung, verknuepft: [subtopic_id], zeichnen: bool} — üretilmiş/realitätsnah sorular
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("exam_questions_subtopic_idx").on(t.subtopicId, t.source),
    index("exam_questions_subject_idx").on(t.subjectCode, t.source),
  ],
);

// "Hiçbir şeyi atlama" şartının ölçüldüğü yer: 265 resmî program maddesi.
export const examOfficialItems = pgTable(
  "exam_official_items",
  {
    id: text("id").primaryKey(),
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code),
    blockDe: text("block_de"),
    textDe: text("text_de").notNull(),
    covers: text("covers").array().notNull().default([]),
  },
  (t) => [index("exam_official_items_subject_idx").on(t.subjectCode)],
);

// ─────────────────────────────────────────────────────────────────────
// Kullanıcıya özel: tekrar, soru kullanımı, çalışma günlüğü, plan.
// ─────────────────────────────────────────────────────────────────────

export const examConceptCoverage = pgTable(
  "exam_concept_coverage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    conceptId: uuid("concept_id")
      .notNull()
      .references(() => examConcepts.id, { onDelete: "cascade" }),
    timesExamined: integer("times_examined").notNull().default(0),
    lastGrade: numeric("last_grade", { precision: 2, scale: 1 }),
    bestGrade: numeric("best_grade", { precision: 2, scale: 1 }),
    /** uzh-prep config.json: [1,3,7,14,30,60,90] gün dizisindeki kademe. */
    reviewLevel: integer("review_level").notNull().default(0),
    lastExaminedAt: timestamp("last_examined_at", { withTimezone: true }),
    dueAt: timestamp("due_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.conceptId] }),
    index("exam_concept_due_idx").on(t.userId, t.dueAt),
  ],
);

/** "Aynı şeyleri farklı yollarla sor" — bu olmadan tekrarlar birebir aynı
 *  soruyla döner (kullanıcı isteği, 2026-09-06). */
export const examQuestionUsage = pgTable(
  "exam_question_usage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => examQuestions.id, { onDelete: "cascade" }),
    timesAsked: integer("times_asked").notNull().default(0),
    lastAskedAt: timestamp("last_asked_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.questionId] })],
);

/** "Çalıştığım gün veya ertesi gün" bağlaması buradan sorgulanıyor. */
export const examStudyLog = pgTable(
  "exam_study_log",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    subtopicId: text("subtopic_id")
      .notNull()
      .references(() => examSyllabusTopics.subtopicId, { onDelete: "cascade" }),
    studiedOn: date("studied_on").notNull(),
    // 'sidecar_mtime' | 'manual' | 'conversation' | 'uzh_prep'
    source: text("source").notNull().default("manual"),
    minutes: integer("minutes"),
    understanding: integer("understanding"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.subtopicId, t.studiedOn] }),
    index("exam_study_log_recent_idx").on(t.userId, t.studiedOn.desc()),
  ],
);

export const examSchedule = pgTable(
  "exam_schedule",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    scheduledFor: date("scheduled_for").notNull(),
    slot: integer("slot").notNull().default(0),
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code),
    subtopicId: text("subtopic_id").references(() => examSyllabusTopics.subtopicId),
    sessionKind: text("session_kind").notNull(),
    plannedMinutes: integer("planned_minutes").notNull().default(15),
    /** Ekranda gösteriliyor: "dün çalıştın", "24 gündür sorulmadı". */
    reason: text("reason"),
    status: text("status").notNull().default("pending"),
    runId: uuid("run_id").references(() => examRuns.id, { onDelete: "set null" }),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.scheduledFor, t.slot] })],
);

export const examReadinessSnapshot = pgTable(
  "exam_readiness_snapshot",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    takenOn: date("taken_on").notNull(),
    perSubject: jsonb("per_subject").notNull().default({}),
    avgGrade: numeric("avg_grade", { precision: 3, scale: 2 }),
    passes: boolean("passes"),
    conditions: jsonb("conditions").notNull().default({}),
    coverage: jsonb("coverage").notNull().default({}),
  },
  (t) => [primaryKey({ columns: [t.userId, t.takenOn] })],
);

/** exam:sync'in değişiklik algılaması — dosya başına içerik hash'i. */
export const examSyncState = pgTable("exam_sync_state", {
  sourcePath: text("source_path").primaryKey(),
  contentHash: text("content_hash").notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
  rowCounts: jsonb("row_counts").notNull().default({}),
});

/**
 * Werkliste okuma notları (migration 0047).
 *
 * MAX'ta eserlerin METNİ YOK — *Werther*, *Macbeth* elimizde değil. `werk`
 * seansı metin uydurmuyor; sınavda kullanıcının kendi notundan bir yer
 * seçiyor. Not yoksa "aklında kalan bir yeri anlat" diye açıyor.
 */
export const examWorkNotes = pgTable(
  "exam_work_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    subjectCode: text("subject_code")
      .notNull()
      .references(() => examSubjects.code, { onDelete: "cascade" }),
    /** exam_user_config.works dizisindeki sıra (0-tabanlı). */
    workIndex: integer("work_index").notNull(),
    autor: text("autor"),
    titel: text("titel"),
    note: text("note").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("exam_work_notes_user_subject_idx").on(t.userId, t.subjectCode)],
);
