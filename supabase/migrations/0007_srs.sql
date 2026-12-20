-- Source: MAX.md §5 "SRS — sohbete gömülü tekrar" — verbatim.
create type srs_item_type as enum ('lexeme','collocation','structure','phrase');

create table srs_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  item_type     srs_item_type not null,

  target        text not null,        -- 'sich kümmern um'
  gloss_tr      text not null,        -- 'ile ilgilenmek'
  example_de    text not null,
  cefr_band     text not null,

  -- FSRS state
  stability     numeric(8,3) not null default 0,
  difficulty    numeric(4,2) not null default 5,
  due_at        timestamptz not null default now(),
  last_review   timestamptz,
  review_count  int not null default 0,
  lapse_count   int not null default 0,

  -- edinme durumu — asıl önemli olan
  exposures     int not null default 0,   -- Max kaç kez kullandı
  productions   int not null default 0,   -- kullanıcı kaç kez KENDİ üretti
  first_production timestamptz,
  state         text not null default 'passive',  -- passive|emerging|active|mastered

  origin        text not null,        -- 'user_gap'|'max_introduced'|'error_derived'
  origin_session uuid references sessions(id)
);

create index on srs_items (user_id, due_at) where state != 'mastered';
