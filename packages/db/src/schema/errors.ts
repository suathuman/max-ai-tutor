// Source: MAX.md §5 "ERROR LEDGER — sistemin kalbi" — verbatim column set.
// Faz 1 scope note: these tables are created now (schema-first, §18) but stay
// empty until Faz 2's analysis pipeline exists.
import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions, turns } from "./sessions.js";

export const errorStatus = pgEnum("error_status", [
  "new",
  "recurring",
  "improving",
  "resolved",
  "disputed",
]);

// Kanonik hata sınıfları (§11.4'teki taksonomi)
export const errorClasses = pgTable("error_classes", {
  code: text("code").primaryKey(), // 'CASE.AKK_DAT_CONFUSION'
  category: text("category").notNull(), // 'CASE'
  labelTr: text("label_tr").notNull(),
  labelDe: text("label_de").notNull(),
  explanationTr: text("explanation_tr").notNull(), // debriefing'de gösterilen açıklama
  l1Weight: numeric("l1_weight", { precision: 3, scale: 2 }).notNull().default("1.0"),
  cefrRelevant: text("cefr_relevant").array().notNull(), // ['A2','B1','B2']
});

// Her tespit edilen hata örneği
export const errorInstances = pgTable(
  "error_instances",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    // 2026-08-03 düzeltmesi: CASCADE değil SET NULL — bkz. migration 0031
    // üstündeki not (turns yeniden işlenirken silinip yeniden yazılıyor,
    // CASCADE gerçek hata kayıtlarını da sessizce siliyordu).
    turnId: bigint("turn_id", { mode: "number" }).references(() => turns.id, {
      onDelete: "set null",
    }),
    classCode: text("class_code")
      .notNull()
      .references(() => errorClasses.code),

    utterance: text("utterance").notNull(), // kullanıcının söylediği
    correction: text("correction").notNull(), // doğrusu
    spanStart: integer("span_start"), // utterance içindeki karakter aralığı
    spanEnd: integer("span_end"),

    asrConfidence: numeric("asr_confidence", { precision: 4, scale: 3 }).notNull(),
    severity: integer("severity").notNull(), // check between 1 and 3 — SQL migration
    wasRecast: boolean("was_recast").notNull().default(false),
    disputed: boolean("disputed").notNull().default(false),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("error_instances_user_class_idx").on(t.userId, t.classCode, t.createdAt.desc()),
    index("error_instances_session_idx").on(t.sessionId),
  ],
);

// Kullanıcının hata sınıfı bazında güncel durumu (materialized state)
export const errorProfile = pgTable(
  "error_profile",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    classCode: text("class_code")
      .notNull()
      .references(() => errorClasses.code),
    status: errorStatus("status").notNull().default("new"),

    totalCount: integer("total_count").notNull().default(0),
    last14dCount: integer("last_14d_count").notNull().default(0),
    prev14dCount: integer("prev_14d_count").notNull().default(0),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),

    // Max bu hatayı hedeflemeli mi, ne yoğunlukta
    targetingPriority: numeric("targeting_priority", { precision: 4, scale: 2 })
      .notNull()
      .default("0"),
    consecutiveCleanSessions: integer("consecutive_clean_sessions").notNull().default(0),

    // MAX-GELISTIRME.md §7.5 — fosilleşme alarmı
    fossilizationFlaggedAt: timestamp("fossilization_flagged_at", { withTimezone: true }),
    explicitTeachingCount: integer("explicit_teaching_count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.classCode] })],
);

// FUNDAMENT.md §3.2 (2026-08-03) — ana dile göre hedefleme ağırlığı.
// error_classes.l1Weight KALIYOR (fallback) — spesifik bir (classCode,
// nativeLanguage) satırı yoksa ona düşülür.
export const errorClassWeights = pgTable(
  "error_class_weights",
  {
    classCode: text("class_code")
      .notNull()
      .references(() => errorClasses.code),
    nativeLanguage: text("native_language").notNull(),
    l1Weight: numeric("l1_weight", { precision: 3, scale: 2 }).notNull(),
    note: text("note"),
  },
  (t) => [primaryKey({ columns: [t.classCode, t.nativeLanguage] })],
);
