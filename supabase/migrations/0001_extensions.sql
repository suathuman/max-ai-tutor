-- MAX-LEAN.md §L7: pg_cron + pg_net replace n8n for async orchestration.
-- pgvector is needed for memories.embedding (§5), pgcrypto for gen_random_uuid().
create extension if not exists vector;
create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists pgcrypto;
