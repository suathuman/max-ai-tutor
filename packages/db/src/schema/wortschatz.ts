// Kullanıcı isteği (2026-09-02) — bkz. migration 0039_wortschatz_grammar.sql
// üstündeki gerekçe. Her sohbetten sonra: 15 kelimelik öneri listesi +
// detaylı gramer raporu, ikisi de /progress'te gösteriliyor.
import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";
import { srsItems } from "./srs.js";

export const wordSuggestionKind = pgEnum("word_suggestion_kind", [
  "upgrade", // kullandığı basit kelimenin daha iyi karşılığı
  "gap", // konuşurken bulamadığı kelime
  "new", // konuya ait ama hiç kullanmadığı kelime
]);

export const wordSuggestions = pgTable(
  "word_suggestions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),

    rank: integer("rank").notNull(),
    kind: wordSuggestionKind("kind").notNull(),

    target: text("target").notNull(),
    article: text("article"),
    plural: text("plural"),
    gloss: text("gloss").notNull(), // kullanıcının ANA DİLİNDE
    exampleDe: text("example_de").notNull(),
    exampleGloss: text("example_gloss"),

    replaces: text("replaces"),
    replacesContext: text("replaces_context"),

    // Kelimenin dili: de | fr | en (bkz. migration 0044).
    language: text("language").notNull().default("de"),
    cefrBand: text("cefr_band").notNull().default("B1"),
    register: text("register"),

    srsItemId: uuid("srs_item_id").references(() => srsItems.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("word_suggestions_session_rank_key").on(t.sessionId, t.rank),
    index("word_suggestions_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("word_suggestions_session_idx").on(t.sessionId, t.rank),
  ],
);

export const grammarReports = pgTable(
  "grammar_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    // Seans başına TEK rapor — job retry'da ikinci satır yazılmasın diye
    // upsert hedefi (SQL'de unique constraint).
    sessionId: uuid("session_id")
      .notNull()
      .unique()
      .references(() => sessions.id, { onDelete: "cascade" }),

    headline: text("headline").notNull(),
    body: text("body").notNull(),
    // [{class_code, label_de, you_said, correct, rule, drill}]
    focus: jsonb("focus").notNull().default([]),
    nextSessionGoal: text("next_session_goal"),
    language: text("language").notNull().default("de"),
    // Yalnız A1/A2 (fr/en): bir üst seviyeye hazır mı — migration 0045.
    levelReady: boolean("level_ready"),
    levelNote: text("level_note"),

    model: text("model"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("grammar_reports_user_created_idx").on(t.userId, t.createdAt.desc())],
);
