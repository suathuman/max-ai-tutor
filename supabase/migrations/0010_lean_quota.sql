-- Source: MAX-LEAN.md §L9 "Kota koruma katmanı" — spec only gives a TS
-- interface (QuotaState); these tables are the plan's concretization
-- (plan §2 "§L9 için tablo tasarımı").
create table quota_counters (
  id          bigserial primary key,
  day         date not null default (now() at time zone 'Europe/Zurich')::date,
  metric      text not null,      -- 'live_minutes' | 'gemini-2.5-pro' | 'gemini-flash' | 'groq-whisper'
  value       numeric not null default 0,
  updated_at  timestamptz not null default now(),
  unique (day, metric)
);

create table quota_events (
  id           bigserial primary key,
  provider     text not null,
  occurred_at  timestamptz not null default now(),
  detail       text
);

create index on quota_events (occurred_at desc);
