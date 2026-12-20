// Source: MAX.md §5 "MEMORY (4 katman)" — verbatim column set.
// Faz 1 scope note: created now (schema-first, §18), consolidation pipeline
// that fills these is Faz 3.
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions } from "./sessions.js";

export const memoryLayer = pgEnum("memory_layer", [
  "profile",
  "episodic",
  "linguistic",
  "relational",
]);

export const memories = pgTable(
  "memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    layer: memoryLayer("layer").notNull(),

    content: text("content").notNull(), // Almanca, 1-2 cümle, Max'ın "bildiği" şey
    contentTr: text("content_tr"), // kullanıcıya gösterim için
    embedding: vector("embedding", { dimensions: 1536 }),

    importance: integer("importance").notNull().default(3), // check 1..5 — SQL migration
    confidence: numeric("confidence", { precision: 3, scale: 2 }).notNull().default("1.0"),

    sourceSession: uuid("source_session").references(() => sessions.id, {
      onDelete: "set null",
    }),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    lastReferenced: timestamp("last_referenced", { withTimezone: true }),
    referenceCount: integer("reference_count").notNull().default(0),

    // kullanıcı kontrolü
    userPinned: boolean("user_pinned").notNull().default(false), // asla silinmez, hep context'te
    userHidden: boolean("user_hidden").notNull().default(false), // Max asla kullanmaz
    expiresAt: timestamp("expires_at", { withTimezone: true }), // episodic için

    tags: text("tags").array().default([]),
  },
  (t) => [
    index("memories_user_layer_importance_idx").on(t.userId, t.layer, t.importance.desc()),
    index("memories_user_pinned_idx").on(t.userId).where(sql`${t.userPinned} = true`),
  ],
);
// NOTE: the ivfflat vector index (§5) is created in the SQL migration —
// Drizzle's pg-core doesn't yet model ivfflat index kinds declaratively.

// Açık döngüler: cevabı beklenen şeyler. Devamlılık hissinin kaynağı.
export const openLoops = pgTable(
  "open_loops",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    description: text("description").notNull(), // "libs'ten Lehrstelle cevabı bekliyor"
    questionDe: text("question_de").notNull(), // "Hast du schon von libs gehört?"
    openedSession: uuid("opened_session").references(() => sessions.id),
    dueAfter: timestamp("due_after", { withTimezone: true }), // bu tarihten önce sorma
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("open"), // open|asked|closed|stale
    askedCount: integer("asked_count").notNull().default(0),
    lastAsked: timestamp("last_asked", { withTimezone: true }),
    resolution: text("resolution"),
  },
  (t) => [index("open_loops_user_status_due_idx").on(t.userId, t.status, t.dueAfter)],
);
