-- Source: MAX-GELISTIRME.md §7.1 "Belge modu" — verbatim column set.
-- check(image_stored = false): görüntü saklamayı DB seviyesinde imkânsız
-- kılar (§7.1 "kod değişse bile kural duruyor").
create table documents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  session_id    uuid references sessions(id) on delete cascade,

  kind          text not null,
  extracted_text text not null,
  summary_de    text,
  language      text not null default 'de',

  image_stored  boolean not null default false check (image_stored = false),

  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default (now() + interval '24 hours')
);

create index on documents (expires_at);
create index on documents (user_id, session_id) where session_id is null;

alter table documents enable row level security;
create policy "own rows" on documents
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
