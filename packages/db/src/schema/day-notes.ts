// Source: MAX-GELISTIRME.md §7.6 "Gün içi kurtarma".
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const dayNotes = pgTable("day_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  audioUrl: text("audio_url"),
  transcript: text("transcript").notNull(),
  language: text("language"),
  targetDe: text("target_de"),
  usedInSession: uuid("used_in_session").references(() => sessions.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
