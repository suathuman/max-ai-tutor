// Source: MAX.md §5 "MAX'IN HAYATI" — verbatim column set.
// Faz 1 scope note: created now, Life Engine cron that fills max_life_events
// is Faz 3. Faz 1 only reads a single static opener, not this table.
import { index, integer, jsonb, pgTable, text, timestamp, uuid, date } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const maxLifeEvents = pgTable(
  "max_life_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),

    headlineDe: text("headline_de").notNull(), // "Mein Velo wurde geklaut"
    detailDe: text("detail_de").notNull(), // 3-5 cümle, Max sorulursa anlatır
    emotion: text("emotion").notNull(), // 'annoyed'|'excited'|'tired'|'amused'|'worried'
    category: text("category").notNull(), // 'work'|'social'|'hobby'|'mundane'|'opinion'

    occurredOn: date("occurred_on").notNull(),
    usableFrom: timestamp("usable_from", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),

    usedInSession: uuid("used_in_session").references(() => sessions.id),
    usedAt: timestamp("used_at", { withTimezone: true }),
    usedInLetter: uuid("used_in_letter"), // §7.9 — voice_letters.id (dairesel import'tan kaçınmak için FK burada tanımsız, SQL migration'da var)

    // devam eden hikaye zinciri
    parentEvent: uuid("parent_event"),
    arcId: uuid("arc_id"),

    // kullanıcının hangi ilgi alanına köprü kuruyor
    hooksTo: text("hooks_to").array().default([]), // ['fishing','business']
  },
  (t) => [index("max_life_events_user_usable_idx").on(t.userId, t.usableFrom)],
);
// NOTE: partial index "where used_in_session is null" (§5) added in SQL migration.

// Max'ın o günkü ruh hali
export const maxState = pgTable("max_state", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  mood: text("mood").notNull().default("neutral"),
  energy: integer("energy").notNull().default(3), // check between 1 and 5 — SQL migration
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // aranızdaki devam eden espriler
  runningJokes: jsonb("running_jokes").notNull().default([]),
});
