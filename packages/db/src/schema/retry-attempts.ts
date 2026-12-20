// Source: MAX-GELISTIRME.md §7.3 "İkinci deneme" — verbatim column set.
import { bigint, bigserial, boolean, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { lexicalGaps } from "./lexical-gaps.js";

export const retryAttempts = pgTable(
  "retry_attempts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    gapId: bigint("gap_id", { mode: "number" })
      .notNull()
      .references(() => lexicalGaps.id, { onDelete: "cascade" }),
    attemptText: text("attempt_text").notNull(),
    targetHit: boolean("target_hit").notNull(),
    audioUrl: text("audio_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("retry_attempts_user_created_idx").on(t.userId, t.createdAt)],
);
