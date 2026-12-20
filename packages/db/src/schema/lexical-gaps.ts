// Source: MAX-GELISTIRME.md §7.2 "Söyleyemediklerim defteri" — verbatim column set.
import { bigserial, bigint, index, integer, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./profiles.js";
import { sessions, turns } from "./sessions.js";
import { srsItems } from "./srs.js";

export const gapKind = pgEnum("gap_kind", [
  "circumlocution",
  "l1_insertion",
  "long_search",
  "abandoned",
  "explicit_ask",
]);

export const lexicalGaps = pgTable(
  "lexical_gaps",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    // 2026-08-03 düzeltmesi: CASCADE değil SET NULL — bkz. migration 0031 üstündeki not.
    turnId: bigint("turn_id", { mode: "number" }).references(() => turns.id, { onDelete: "set null" }),

    kind: gapKind("kind").notNull(),
    attempted: text("attempted").notNull(),
    targetDe: text("target_de"),
    targetTr: text("target_tr"),
    contextDe: text("context_de").notNull(),
    confidence: numeric("confidence", { precision: 3, scale: 2 }).notNull(),

    srsItemId: uuid("srs_item_id").references(() => srsItems.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),

    // TURNS-WHISPER.md §8 (2026-08-03) — turnId eşleşirse ses oynatma penceresi.
    audioStartMs: integer("audio_start_ms"),
    audioEndMs: integer("audio_end_ms"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("lexical_gaps_user_created_idx").on(t.userId, t.createdAt.desc())],
);

// TURNS-WHISPER.md §6 (2026-08-03) — "Duraklama haritası": hangi kelime
// türünden önce takılıyorsun. transcribe-measure her seansı işlerken bu
// seansın satırlarını silip yeniden yazar (idempotent).
export const pauseProfile = pgTable(
  "pause_profile",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    beforePos: text("before_pos").notNull(), // 'article'|'verb'|'noun'|'prep'|'adjective'|'conjunction'|'other'
    pauseCount: integer("pause_count").notNull(),
    meanPauseMs: numeric("mean_pause_ms", { precision: 8, scale: 2 }).notNull(),
    maxPauseMs: integer("max_pause_ms").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.sessionId, t.beforePos] }),
    index("pause_profile_user_pos_idx").on(t.userId, t.beforePos),
  ],
);
