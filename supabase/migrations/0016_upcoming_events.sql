-- Source: MAX-GELISTIRME.md §7.4 "Gerçek olay provası ve sonrası".
create table upcoming_events (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  kind          text not null,
  title         text not null,
  org_name      text,
  occurs_at     timestamptz not null,
  notes         text,
  rehearsed_at  timestamptz,
  debriefed_at  timestamptz,
  outcome       text,
  created_at    timestamptz not null default now()
);

create index on upcoming_events (user_id, occurs_at);

alter table upcoming_events enable row level security;
create policy "own rows" on upcoming_events
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
