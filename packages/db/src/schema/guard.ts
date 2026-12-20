// Source: MAX.md §8.1 "Recast motoru — Katman 2: Output guard". The table
// itself isn't spelled out in §5, only referenced ("olay guard_violations
// tablosuna loglanır") — added to the schema per plan §4.
import { bigserial, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const guardViolations = pgTable("guard_violations", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  sessionId: uuid("session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" }),
  turnIdx: integer("turn_idx").notNull(),
  matchedPattern: text("matched_pattern").notNull(), // hangi EXPLICIT_CORRECTION_PATTERNS girişi
  offendingText: text("offending_text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
