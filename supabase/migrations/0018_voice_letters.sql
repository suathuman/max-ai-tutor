-- Source: MAX-GELISTIRME.md §7.9 "Haftalık sesli mektup" — verbatim column
-- set. Kapsam notu: max_life_events şu an hiç dolmuyor (Life Engine cron'u
-- Faz 3, bkz. packages/db/src/schema/max-life.ts üstündeki not) — script
-- üretimi bu yüzden gerçekte var olan verilere (open_loops, konu/hata
-- trendi) dayanıyor, life event hikayesi varsa eklenir yoksa atlanır
-- (bkz. supabase/functions/voice-letter-weekly/index.ts).
alter table max_life_events
  add column used_in_letter uuid;

create table voice_letters (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  script_de     text not null,
  audio_url     text not null,          -- R2 key (diğer audio_url kolonlarıyla aynı sözleşme)
  duration_sec  int not null,
  variant       text not null,          -- profiles.target_variant ile aynı sözleşme (enum yok, plain text)
  listened_at   timestamptz,
  listen_pct    numeric(4,3),
  created_at    timestamptz not null default now()
);

create index on voice_letters (user_id, created_at desc);

alter table voice_letters enable row level security;
create policy "own rows" on voice_letters
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table max_life_events
  add constraint max_life_events_used_in_letter_fkey
  foreign key (used_in_letter) references voice_letters(id);
