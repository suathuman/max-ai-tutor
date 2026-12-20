// Source: MAX-GELISTIRME.md §7.9 "Haftalık sesli mektup" — verbatim column set.
import { index, integer, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";

export const voiceLetters = pgTable(
  "voice_letters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    scriptDe: text("script_de").notNull(),
    audioUrl: text("audio_url").notNull(), // R2 key
    durationSec: integer("duration_sec").notNull(),
    variant: text("variant").notNull(),
    listenedAt: timestamp("listened_at", { withTimezone: true }),
    listenPct: numeric("listen_pct", { precision: 4, scale: 3 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("voice_letters_user_created_idx").on(t.userId, t.createdAt.desc())],
);
