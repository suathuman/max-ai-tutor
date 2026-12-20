// Source: FUNDAMENT.md §2 "PERSONA KATMANI" + §2.7 "Ses seçimi" (2026-08-03).
// Kürasyonlu (LLM'e ürettirilmemiş) persona arketipleri — kişiselleştirilen
// isim/ses/hayat olayları, sabit biyografi/kişilik/fikirler/konuşma tarzı.
import { boolean, integer, jsonb, pgTable, text } from "drizzle-orm/pg-core";

export const personaTemplates = pgTable("persona_templates", {
  id: text("id").primaryKey(), // 'young_male'|'young_female'|'mid_male'|'mid_female'
  displayLabel: text("display_label").notNull(),
  gender: text("gender").notNull(), // check (gender in ('male','female')) — SQL migration
  age: integer("age").notNull(),
  ageBand: text("age_band").notNull(), // 'young'|'mid'

  bioDe: text("bio_de").notNull(),
  personalityDe: text("personality_de").notNull(),
  opinionsDe: jsonb("opinions_de").notNull(), // string[]
  speechDe: text("speech_de").notNull(),

  lifeSeedsDe: jsonb("life_seeds_de").notNull(), // string[]
  relationships: jsonb("relationships").notNull(), // {role,name,note}[]

  voiceId: text("voice_id").notNull(), // Gemini Live prebuilt voice adı
  voiceSampleUrl: text("voice_sample_url"),

  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const voiceOptions = pgTable("voice_options", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(), // 'gemini-live'
  providerVoice: text("provider_voice").notNull(),
  gender: text("gender").notNull(),
  labelTr: text("label_tr").notNull(),
  sampleUrl: text("sample_url"),
  sortOrder: integer("sort_order").notNull().default(0),
});
