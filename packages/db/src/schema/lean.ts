// Source: MAX-LEAN.md §L7 (job_queue, verbatim SQL) + §L9 (quota_counters /
// quota_events — spec only gives a TS interface, `QuotaState`; the tables
// here are the plan's concretization of it, see plan §2 "§L9 için tablo
// tasarımı").
import { bigserial, integer, jsonb, numeric, pgTable, text, timestamp, unique, date } from "drizzle-orm/pg-core";

export const jobQueue = pgTable("job_queue", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  jobType: text("job_type").notNull(),
  payload: jsonb("payload").notNull(),
  status: text("status").notNull().default("pending"), // pending|running|done|failed
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull().defaultNow(),
  lastError: text("last_error"),
  // TURNS-WHISPER.md (2026-08-03, migration 0029) — çift işlemeyi engeller
  // (locked_at) + tamamlanma zaman damgası.
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});
// NOTE: partial index "(status, next_run_at) where status = 'pending'" (§L7)
// + unique "(job_type, payload->>'sessionId') where status in (pending,running)"
// (idempotency, 0029) added in SQL migration.

export const quotaCounters = pgTable(
  "quota_counters",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    day: date("day").notNull(),
    metric: text("metric").notNull(), // 'live_minutes' | 'gemini-2.5-pro' | 'gemini-flash' | 'groq-whisper'
    value: numeric("value").notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("quota_counters_day_metric_unique").on(t.day, t.metric)],
);

export const quotaEvents = pgTable("quota_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  provider: text("provider").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  detail: text("detail"),
});
