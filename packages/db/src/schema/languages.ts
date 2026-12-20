// SPRACHEN.md §4 (2026-08-04) — desteklenen diller + kilitli dile ilgi.
import { boolean, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";

export const supportedLanguages = pgTable("supported_languages", {
  code: text("code").primaryKey(),
  nameNative: text("name_native").notNull(),
  nameDe: text("name_de").notNull(),
  kind: text("kind").notNull(), // 'native' | 'target' | 'both'
  tier: integer("tier").notNull().default(2),
  script: text("script").notNull().default("latin"),
  rtl: boolean("rtl").notNull().default(false),
  active: boolean("active").notNull().default(true),
  comingSoon: boolean("coming_soon").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const languageInterest = pgTable(
  "language_interest",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    clickedAt: timestamp("clicked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.language] })],
);
