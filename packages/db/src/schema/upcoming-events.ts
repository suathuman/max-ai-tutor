// Source: MAX-GELISTIRME.md §7.4 "Gerçek olay provası ve sonrası".
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";

export const upcomingEvents = pgTable("upcoming_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  orgName: text("org_name"),
  occursAt: timestamp("occurs_at", { withTimezone: true }).notNull(),
  notes: text("notes"),
  rehearsedAt: timestamp("rehearsed_at", { withTimezone: true }),
  debriefedAt: timestamp("debriefed_at", { withTimezone: true }),
  outcome: text("outcome"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
