// Source: MAX.md §5 "CORE" — profiles table, verbatim column set.
import { jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(), // references auth.users(id) — FK added in SQL migration
  displayName: text("display_name").notNull(),
  nativeLanguage: text("native_language").notNull().default("tr"),
  targetLanguage: text("target_language").notNull().default("de"),
  targetVariant: text("target_variant").notNull().default("de-CH-standard"),
  // SPRACHEN.md §1/§4 (2026-08-04) — arayüz dili, varsayılan native_language
  // ile aynı ama ayrı ayarlanabilir; dialect_measurement de-CH'nin ölçüm
  // dürüstlüğü ayarı (§2.3) — 'as_is' mevcut kullanıcının davranışını AYNEN
  // koruyor.
  uiLanguage: text("ui_language").notNull().default("tr"),
  dialectMeasurement: text("dialect_measurement").notNull().default("as_is"),
  timezone: text("timezone").notNull().default("Europe/Zurich"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),

  // CEFR ölçümü
  levelSelfReported: text("level_self_reported"),
  levelMeasured: text("level_measured"),
  levelNumeric: numeric("level_numeric", { precision: 3, scale: 1 }),
  levelLastAssessed: timestamp("level_last_assessed", { withTimezone: true }),

  // adaptasyon parametreleri (§10)
  adaptation: jsonb("adaptation")
    .notNull()
    .default({
      target_wpm: 130,
      max_sentence_len: 18,
      subclause_density: 0.35,
      vocab_band_ceiling: "B2",
      idiom_rate: 0.05,
    }),

  settings: jsonb("settings")
    .notNull()
    .default({
      session_length_min: 15,
      proactive_messages: true,
      audio_retention_days: 30,
      quiet_hours: ["23:30", "08:00"],
    }),

  // FUNDAMENT.md §2 (2026-08-03) — persona katmanı. Varsayılan
  // ('young_male'/'Max'/'male') mevcut kullanıcının davranışını AYNEN
  // koruyor — bkz. migration 0032 üstündeki not.
  personaId: text("persona_id").default("young_male"),
  personaName: text("persona_name").default("Max"),
  voiceGender: text("voice_gender").default("male"),
});
