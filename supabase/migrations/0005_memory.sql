-- Source: MAX.md §5 "MEMORY (4 katman)" — verbatim.
create type memory_layer as enum ('profile','episodic','linguistic','relational');

create table memories (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  layer         memory_layer not null,

  content       text not null,        -- Almanca, 1-2 cümle, Max'ın "bildiği" şey
  content_tr    text,                 -- kullanıcıya gösterim için
  embedding     vector(1536),

  importance    int not null default 3 check (importance between 1 and 5),
  confidence    numeric(3,2) not null default 1.0,

  source_session uuid references sessions(id) on delete set null,
  first_seen    timestamptz not null default now(),
  last_referenced timestamptz,
  reference_count int not null default 0,

  -- kullanıcı kontrolü
  user_pinned   boolean not null default false,  -- asla silinmez, hep context'te
  user_hidden   boolean not null default false,  -- Max asla kullanmaz
  expires_at    timestamptz,                     -- episodic için

  tags          text[] default '{}'
);

create index on memories using ivfflat (embedding vector_cosine_ops);
create index on memories (user_id, layer, importance desc);
create index on memories (user_id) where user_pinned = true;

-- Açık döngüler: cevabı beklenen şeyler. Devamlılık hissinin kaynağı.
create table open_loops (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  description   text not null,       -- "libs'ten Lehrstelle cevabı bekliyor"
  question_de   text not null,       -- "Hast du schon von libs gehört?"
  opened_session uuid references sessions(id),
  due_after     timestamptz,         -- bu tarihten önce sorma
  expires_at    timestamptz not null,
  status        text not null default 'open',  -- open|asked|closed|stale
  asked_count   int not null default 0,
  last_asked    timestamptz,
  resolution    text
);

create index on open_loops (user_id, status, due_after);
