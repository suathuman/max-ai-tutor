-- Source: MAX-GELISTIRME.md §10 "VERİ MODELİ". Additive only — nothing
-- dropped or renamed (§19.1 geri alma kuralı). First slice: what Sprint 2/4
-- screens need right now (lexical_gaps for §7.2 "söyleyemediklerim", error_profile
-- fossilization columns for §7.5). Remaining §10.1 tables (documents,
-- retry_attempts, upcoming_events, day_notes, topic_profile, voice_letters)
-- land in later migrations as their features are built.

create type gap_kind as enum
  ('circumlocution','l1_insertion','long_search','abandoned','explicit_ask');

create table lexical_gaps (
  id            bigserial primary key,
  user_id       uuid not null references profiles(id) on delete cascade,
  session_id    uuid not null references sessions(id) on delete cascade,
  turn_id       bigint references turns(id) on delete cascade,

  kind          gap_kind not null,
  attempted     text not null,
  target_de     text,
  target_tr     text,
  context_de    text not null,
  confidence    numeric(3,2) not null,

  srs_item_id   uuid references srs_items(id) on delete set null,
  resolved_at   timestamptz,

  created_at    timestamptz not null default now()
);

create index on lexical_gaps (user_id, created_at desc);
create index on lexical_gaps (user_id) where resolved_at is null;

alter table lexical_gaps enable row level security;
create policy "own rows" on lexical_gaps
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- §7.5 Fosilleşme alarmı
alter table error_profile
  add column fossilization_flagged_at timestamptz,
  add column explicit_teaching_count  int not null default 0;
