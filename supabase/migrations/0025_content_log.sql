-- §"Girdi diyeti" — kullanıcının uygulama dışında tükettiği gerçek zamanlı
-- Almanca içerik (podcast/video/makale). Max sohbette doğal olarak
-- değinir, ödev/görev çerçevesi YOK (bkz. session-start contentLogDirective).
create table content_log (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  kind          text not null,        -- 'podcast'|'video'|'artikel'
  title         text not null,
  url           text,
  consumed_at   timestamptz not null default now(),
  discussed_in  uuid references sessions(id),
  created_at    timestamptz not null default now()
);

create index on content_log (user_id, created_at desc);

alter table content_log enable row level security;
create policy "own rows" on content_log
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
