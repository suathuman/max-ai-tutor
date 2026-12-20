-- Source: MAX.md §5 "SESSIONS" — verbatim, with one deliberate change:
-- opener_event_id is created WITHOUT its FK to max_life_events here, because
-- that table doesn't exist yet (created in 0006). The FK constraint is added
-- via ALTER TABLE at the end of 0006_max_life.sql — see the note there.
create type session_status as enum
  ('live','ended','processing','analyzed','failed','discarded');

create type session_mode as enum
  ('free','debate','roleplay','narrative','coffee','assessment');

create table sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references profiles(id) on delete cascade,
  status            session_status not null default 'live',
  mode              session_mode not null default 'free',

  started_at        timestamptz not null default now(),
  ended_at          timestamptz,
  duration_sec      int,
  end_reason        text,   -- 'user_hangup' | 'timeout' | 'network' | 'error'

  -- Life Engine'in bu seans için verdiği açılış (FK: bkz. 0006 sonu)
  opener_event_id   uuid,
  planned_topics    jsonb default '[]'::jsonb,

  -- provider
  provider          text not null,
  provider_session  text,

  -- ham veri
  audio_url         text,          -- R2 key, kullanıcı sesi
  audio_url_max     text,          -- R2 key, Max sesi (opsiyonel)
  realtime_transcript jsonb,       -- provider'ın verdiği, hızlı gösterim için
  analysis_transcript jsonb,       -- Deepgram, kelime bazlı (§11.1)

  -- hesaplanmış metrikler (§12)
  metrics           jsonb,
  scores            jsonb,

  cost_usd          numeric(10,4),
  created_at        timestamptz not null default now()
);

create index on sessions (user_id, started_at desc);
create index on sessions (status) where status in ('processing','failed');

-- Konuşma sırası (turn) — metrik hesabının temeli
create table turns (
  id            bigserial primary key,
  session_id    uuid not null references sessions(id) on delete cascade,
  idx           int not null,
  speaker       text not null check (speaker in ('user','max')),
  start_ms      int not null,
  end_ms        int not null,
  text          text not null,
  word_count    int not null,

  -- sadece user turn'leri için
  words         jsonb,       -- [{w, start_ms, end_ms, conf}]
  mean_conf     numeric(4,3),
  pause_count   int,         -- 250ms+ iç duraklama
  filler_count  int,
  selfrepair_count int,
  latency_ms    int,         -- önceki max turn bitişinden bu turn başına

  unique (session_id, idx)
);

create index on turns (session_id, idx);
