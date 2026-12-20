-- Source: MAX.md §5 "CORE" — verbatim.
create table profiles (
  id                    uuid primary key references auth.users(id),
  display_name          text not null,
  native_language       text not null default 'tr',
  target_language       text not null default 'de',
  target_variant        text not null default 'de-CH-standard', -- Hochdeutsch + Helvetismen
  timezone              text not null default 'Europe/Zurich',
  created_at            timestamptz not null default now(),

  -- CEFR ölçümü
  level_self_reported   text,                    -- 'B1'
  level_measured        text,                    -- 'B1.2'
  level_numeric         numeric(3,1),            -- 1.0=A1 .. 6.0=C2, ara değer olabilir
  level_last_assessed   timestamptz,

  -- adaptasyon parametreleri (§10)
  adaptation            jsonb not null default '{
    "target_wpm": 130,
    "max_sentence_len": 18,
    "subclause_density": 0.35,
    "vocab_band_ceiling": "B2",
    "idiom_rate": 0.05
  }'::jsonb,

  settings              jsonb not null default '{
    "session_length_min": 15,
    "proactive_messages": true,
    "audio_retention_days": 30,
    "quiet_hours": ["23:30", "08:00"]
  }'::jsonb
);
