// Source: MAX.md §5 "SRS — sohbete gömülü tekrar" — verbatim column set.
// Faz 1 scope note: created now, FSRS/production tracking logic is Faz 4.
import { index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const srsItemType = pgEnum("srs_item_type", [
  "lexeme",
  "collocation",
  "structure",
  "phrase",
]);

export const srsItems = pgTable(
  "srs_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    itemType: srsItemType("item_type").notNull(),

    target: text("target").notNull(), // 'sich kümmern um'
    glossTr: text("gloss_tr").notNull(), // 'ile ilgilenmek'
    exampleDe: text("example_de").notNull(),
    cefrBand: text("cefr_band").notNull(),

    // FSRS state
    stability: numeric("stability", { precision: 8, scale: 3 }).notNull().default("0"),
    difficulty: numeric("difficulty", { precision: 4, scale: 2 }).notNull().default("5"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull().defaultNow(),
    lastReview: timestamp("last_review", { withTimezone: true }),
    reviewCount: integer("review_count").notNull().default(0),
    lapseCount: integer("lapse_count").notNull().default(0),

    // edinme durumu — asıl önemli olan
    exposures: integer("exposures").notNull().default(0), // Max kaç kez kullandı
    productions: integer("productions").notNull().default(0), // kullanıcı kaç kez KENDİ üretti
    firstProduction: timestamp("first_production", { withTimezone: true }),
    state: text("state").notNull().default("passive"), // passive|emerging|active|mastered

    origin: text("origin").notNull(), // 'user_gap'|'max_introduced'|'error_derived'|'phrase_bank_seed'
    originSession: uuid("origin_session").references(() => sessions.id),
    // "Kalıp bankası" — bu kalıbın üretildiği farklı konu bağlamları
    // (ör. ["angeln","business"]). 3 farklı bağlamda üretim → state='active'.
    distinctContexts: jsonb("distinct_contexts").notNull().default([]),
  },
  (t) => [index("srs_items_user_due_idx").on(t.userId, t.dueAt)],
);
// NOTE: partial index "where state != 'mastered'" (§5) added in SQL migration.
