// Source: MAX-GELISTIRME.md §7.1 "Belge modu" — verbatim column set.
// image_stored her zaman false (DB check constraint bunu zorluyor) —
// görüntü hiç yazılmıyor, bkz. apps/web/app/api/documents/route.ts.
import { boolean, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "cascade" }),

    kind: text("kind").notNull(),
    extractedText: text("extracted_text").notNull(),
    summaryDe: text("summary_de"),
    language: text("language").notNull().default("de"),

    imageStored: boolean("image_stored").notNull().default(false),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("documents_expires_idx").on(t.expiresAt)],
);
