// Source: "Girdi diyeti" — kullanıcının uygulama dışında tükettiği gerçek
// zamanlı Almanca içerik. session-start bunu contentLogDirective olarak
// day_notes ile aynı ambient-context desenle enjekte ediyor.
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const contentLog = pgTable(
  "content_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    url: text("url"),
    consumedAt: timestamp("consumed_at", { withTimezone: true }).notNull().defaultNow(),
    discussedIn: uuid("discussed_in").references(() => sessions.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("content_log_user_created_idx").on(t.userId, t.createdAt.desc())],
);
