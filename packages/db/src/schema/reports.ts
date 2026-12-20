// Source: MAX.md §5 "REPORTS" + "COST TRACKING (§17)" — verbatim column set.
// usage_ledger is the one table in this file that Faz 1 actively writes to
// (MAX-LEAN §L12: "usage_ledger her çağrıda yazıyor — free tier'da bile").
// `reports` stays empty until Faz 2 (daily) / Faz 5 (monthly).
import { bigserial, index, jsonb, numeric, pgTable, text, timestamp, uuid, date } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // check in ('daily','monthly') — SQL migration
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "cascade" }),
    periodStart: date("period_start"),
    periodEnd: date("period_end"),

    scores: jsonb("scores").notNull(), // {fluency, grammar, vocabulary, pronunciation, comprehension}
    rolling: jsonb("rolling"), // 7-session rolling averages
    deltas: jsonb("deltas"), // önceki döneme göre değişim
    bodyTr: text("body_tr").notNull(), // markdown, kullanıcıya gösterilen
    highlights: jsonb("highlights"), // {wins:[], focus:[], new_words:[]}

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reports_user_kind_created_idx").on(t.userId, t.kind, t.createdAt.desc())],
);

export const usageLedger = pgTable(
  "usage_ledger",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "set null" }),
    service: text("service").notNull(), // 'realtime'|'asr'|'llm'|'tts'|'pronunciation'
    provider: text("provider").notNull(),
    units: numeric("units", { precision: 12, scale: 4 }).notNull(),
    unitType: text("unit_type").notNull(), // 'minute'|'token_in'|'token_out'
    costUsd: numeric("cost_usd", { precision: 10, scale: 5 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("usage_ledger_user_created_idx").on(t.userId, t.createdAt.desc())],
);
