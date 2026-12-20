// Source: MAX-GELISTIRME.md §7.8 "Konu tavanı haritası" — bkz. migration
// 0014 başlığındaki not: depth_score basitleştirilmiş bir formülle
// hesaplanıyor (gerçek turns-seviyesi metrik motoru yok).
import { integer, numeric, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";

export const topicProfile = pgTable(
  "topic_profile",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    topic: text("topic").notNull(),
    sessionCount: integer("session_count").notNull().default(0),
    totalWords: integer("total_words").notNull().default(0),

    meanMlr: numeric("mean_mlr", { precision: 6, scale: 2 }),
    meanClause: numeric("mean_clause", { precision: 4, scale: 3 }),
    meanCefr: numeric("mean_cefr", { precision: 4, scale: 2 }),
    gapRate: numeric("gap_rate", { precision: 5, scale: 2 }),

    depthScore: numeric("depth_score", { precision: 5, scale: 2 }),
    lastSeen: timestamp("last_seen", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.topic] })],
);
