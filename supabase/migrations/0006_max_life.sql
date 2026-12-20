-- Source: MAX.md §5 "MAX'IN HAYATI" — verbatim.
create table max_life_events (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,

  headline_de   text not null,       -- "Mein Velo wurde geklaut"
  detail_de     text not null,       -- 3-5 cümle, Max sorulursa anlatır
  emotion       text not null,       -- 'annoyed'|'excited'|'tired'|'amused'|'worried'
  category      text not null,       -- 'work'|'social'|'hobby'|'mundane'|'opinion'

  occurred_on   date not null,
  usable_from   timestamptz not null,
  expires_at    timestamptz not null,

  used_in_session uuid references sessions(id),
  used_at       timestamptz,

  -- devam eden hikaye zinciri
  parent_event  uuid references max_life_events(id),
  arc_id        uuid,

  -- kullanıcının hangi ilgi alanına köprü kuruyor
  hooks_to      text[] default '{}'  -- ['fishing','business']
);

create index on max_life_events (user_id, usable_from) where used_in_session is null;

-- Max'ın o günkü ruh hali
create table max_state (
  user_id       uuid primary key references profiles(id) on delete cascade,
  mood          text not null default 'neutral',
  energy        int not null default 3 check (energy between 1 and 5),
  updated_at    timestamptz not null default now(),
  -- aranızdaki devam eden espriler
  running_jokes jsonb not null default '[]'::jsonb
);

-- Deferred FK from 0003_sessions_turns.sql: max_life_events didn't exist yet
-- when sessions was created, so opener_event_id was left as a plain uuid.
-- Add the real constraint now that both tables exist (§5's original single-
-- file schema had this as a same-file forward reference; split across
-- migrations, it has to be added here instead).
alter table sessions
  add constraint sessions_opener_event_id_fkey
  foreign key (opener_event_id) references max_life_events(id);
