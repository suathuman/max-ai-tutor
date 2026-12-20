# MAX — AI Voice Learning Partner

> A real-time voice tutor that talks with you like a study partner: it explains topics, quizzes you, simulates oral exams and tracks what you actually know.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js_15-000000?logo=nextdotjs&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-000020?logo=expo&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![Gemini Live](https://img.shields.io/badge/Gemini_Live-8E75B2?logo=googlegemini&logoColor=white)

Website: [maxtutor.ch](https://maxtutor.ch) · [site source](https://github.com/suathuman/maxtutor-site)

## What it does

- **Live voice sessions** — low-latency spoken conversation (barge-in, silence detection, session relay when a voice connection drops).
- **Learning mode** — step-by-step lessons per subject, with on-screen material and visuals synced to what MAX is saying.
- **Exam mode** — simulates oral and written exams, grades answers against a rubric and is designed not to reveal model answers (checked by an eval in `evals/`).
- **Progress & forecast** — per-topic mastery, readiness forecast and session reports.
- **Languages** — German-first, with Turkish and a French course module.
- **Cost-aware architecture** — three cost tiers (free → paid), quota guards and provider abstraction so the voice/LLM backend can be swapped.

## Architecture

```
apps/
  web/        Next.js 15 app (call screen, exam, progress, reports, settings)
  mobile/     Expo / React Native client
packages/
  core/       shared domain logic (pass rules, quota guard, design tokens)
  db/         typed database schema
  voice/      voice provider abstraction
  prompts/    versioned system prompts (identity, exam, learning)
  i18n/       translations
supabase/
  functions/  Edge functions: session start/end, exam assessment, life engine, jobs
  migrations/ 50+ SQL migrations with row-level security
evals/        prompt evaluations
tests/        unit + regression tests (real session fixtures)
```

Monorepo managed with **pnpm workspaces + Turborepo**.

## Getting started

```bash
pnpm install
cp .env.example .env.local      # fill in Supabase + model keys
supabase start && supabase db reset
pnpm dev
```

Replace `YOUR_PROJECT_REF` in `package.json` and the cron migrations with your own Supabase project ref. The author's personal user profile seed is not included.

## Design documents

`MAX.md` (product spec), `MAX-LEAN.md` (low-cost architecture), `DECISIONS.md`, `DESIGN-NOTES.md`, `COSTS.md`.

## Status

In active development. Design documents are written in Turkish; code, prompts and comments are mixed German/Turkish/English.

---
Made by [Suat Human](https://github.com/suathuman)

<sub>Developed with the support of Claude Code.</sub>
