-- Source: MAX.md §5 "REPORTS" + "COST TRACKING (§17)" — verbatim.
create table reports (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  kind          text not null check (kind in ('daily','monthly')),
  session_id    uuid references sessions(id) on delete cascade,
  period_start  date,
  period_end    date,

  scores        jsonb not null,     -- {fluency, grammar, vocabulary, pronunciation, comprehension}
  rolling       jsonb,              -- 7-session rolling averages
  deltas        jsonb,              -- önceki döneme göre değişim
  body_tr       text not null,      -- markdown, kullanıcıya gösterilen
  highlights    jsonb,              -- {wins:[], focus:[], new_words:[]}

  created_at    timestamptz not null default now()
);

create index on reports (user_id, kind, created_at desc);

create table usage_ledger (
  id            bigserial primary key,
  user_id       uuid not null references profiles(id) on delete cascade,
  session_id    uuid references sessions(id) on delete set null,
  service       text not null,       -- 'realtime'|'asr'|'llm'|'tts'|'pronunciation'
  provider      text not null,
  units         numeric(12,4) not null,
  unit_type     text not null,       -- 'minute'|'token_in'|'token_out'
  cost_usd      numeric(10,5) not null,
  created_at    timestamptz not null default now()
);

create index on usage_ledger (user_id, created_at desc);
