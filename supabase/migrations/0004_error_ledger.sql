-- Source: MAX.md §5 "ERROR LEDGER — sistemin kalbi" — verbatim, plus
-- guard_violations (§8.1 — table referenced there but not spelled out in §5;
-- added here per plan §4).
create type error_status as enum
  ('new','recurring','improving','resolved','disputed');

-- Kanonik hata sınıfları (§11.4'teki taksonomi)
create table error_classes (
  code          text primary key,        -- 'CASE.AKK_DAT_CONFUSION'
  category      text not null,           -- 'CASE'
  label_tr      text not null,
  label_de      text not null,
  explanation_tr text not null,          -- debriefing'de gösterilen açıklama
  l1_weight     numeric(3,2) not null default 1.0,  -- TR konuşmacı için ağırlık
  cefr_relevant text[] not null          -- ['A2','B1','B2']
);

-- Her tespit edilen hata örneği
create table error_instances (
  id            bigserial primary key,
  user_id       uuid not null references profiles(id) on delete cascade,
  session_id    uuid not null references sessions(id) on delete cascade,
  turn_id       bigint references turns(id) on delete cascade,
  class_code    text not null references error_classes(code),

  utterance     text not null,           -- kullanıcının söylediği
  correction    text not null,           -- doğrusu
  span_start    int,                     -- utterance içindeki karakter aralığı
  span_end      int,

  asr_confidence numeric(4,3) not null,
  severity      int not null check (severity between 1 and 3), -- 1=kozmetik 3=anlam bozan
  was_recast    boolean not null default false,  -- Max seansta recast etti mi
  disputed      boolean not null default false,  -- kullanıcı itiraz etti

  created_at    timestamptz not null default now()
);

create index on error_instances (user_id, class_code, created_at desc);
create index on error_instances (session_id);

-- Kullanıcının hata sınıfı bazında güncel durumu (materialized state)
create table error_profile (
  user_id       uuid not null references profiles(id) on delete cascade,
  class_code    text not null references error_classes(code),
  status        error_status not null default 'new',

  total_count   int not null default 0,
  last_14d_count int not null default 0,
  prev_14d_count int not null default 0,
  first_seen    timestamptz not null default now(),
  last_seen     timestamptz not null default now(),

  -- Max bu hatayı hedeflemeli mi, ne yoğunlukta
  targeting_priority numeric(4,2) not null default 0,
  consecutive_clean_sessions int not null default 0,

  primary key (user_id, class_code)
);

-- guard_violations — §8.1 output guard'ın logladığı I1 ihlalleri
create table guard_violations (
  id              bigserial primary key,
  user_id         uuid not null references profiles(id) on delete cascade,
  session_id      uuid not null references sessions(id) on delete cascade,
  turn_idx        int not null,
  matched_pattern text not null,   -- EXPLICIT_CORRECTION_PATTERNS içindeki hangi regex
  offending_text  text not null,
  created_at      timestamptz not null default now()
);

create index on guard_violations (user_id, created_at desc);
