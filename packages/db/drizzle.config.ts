import { defineConfig } from "drizzle-kit";

// NOTE: schema.ts here is a Drizzle *description* of the hand-written SQL
// migrations under supabase/migrations/ (the SQL is authoritative — Faz 0
// applies it via `supabase db push`). `drizzle-kit generate` is for future
// schema-diff convenience once the codebase, not the hand-written SQL, is
// the source of truth for a given change.
export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.SUPABASE_DB_URL ?? "",
  },
});
