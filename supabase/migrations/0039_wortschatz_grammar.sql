-- Kullanıcı isteği (2026-09-02): "hergün 30 dk konuşuyorum ama hep aynı
-- konuşmaları yapıyorum". İki yeni seans çıktısı:
--   1) Her sohbetten sonra 15 kelimelik bir liste — kullanıcının AKLINA
--      GELMEYEN ya da kullandığı BASİT kelimenin yerine geçebilecek daha
--      kaliteli, gündelik hayatta gerçekten kullanılan karşılıklar,
--      anlamlarıyla birlikte. Elle yazıp ezberlemek için.
--   2) Gramerini nasıl geliştireceğine dair detaylı rapor.
-- İkisi de /progress (Fortschritt) ekranında gösteriliyor.
--
-- Neden lexical_gaps'e eklenmedi: lexical_gaps SADECE kullanıcının bir
-- kelimeyi BULAMADIĞI anları kaydeder (kanıta dayalı, transkriptte izi
-- var). Buradaki liste ise büyük ölçüde ÖNERİ — "bunu da diyebilirdin".
-- İkisini aynı tabloya koymak "söyleyemediklerim defteri"nin kanıt
-- değerini bozardı, o yüzden ayrı tablo.

create type word_suggestion_kind as enum (
  'upgrade',  -- kullandığı basit kelimenin daha iyi karşılığı (replaces dolu)
  'gap',      -- konuşurken bulamadığı kelime (lexical_gaps ile aynı an)
  'new'       -- konuştuğu konuya doğal olarak ait, ama hiç kullanmadığı kelime
);

create table word_suggestions (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade,

  rank integer not null,                 -- 1..15, listedeki sıra (upgrade'ler önce)
  kind word_suggestion_kind not null,

  target text not null,                  -- öğrenilecek olan: 'sich kümmern um'
  article text,                          -- 'der'|'die'|'das' — isimse, yoksa null
  plural text,                           -- 'die Fälle' — isimse, yoksa null
  gloss text not null,                   -- anlamı, KULLANICININ ANA DİLİNDE
  example_de text not null,              -- kendi sohbetine yakın bir örnek cümle
  example_gloss text,                    -- örnek cümlenin ana dildeki karşılığı

  -- kind='upgrade' ise: neyin yerine geçiyor
  replaces text,                         -- 'machen'
  replaces_context text,                 -- o kelimeyi kullandığı gerçek cümle

  cefr_band text not null default 'B1',
  register text,                         -- 'Alltag'|'formell'|'umgangssprachlich'

  srs_item_id uuid references srs_items(id) on delete set null,
  created_at timestamptz not null default now(),

  unique (session_id, rank)
);

create index word_suggestions_user_created_idx
  on word_suggestions (user_id, created_at desc);
create index word_suggestions_session_idx
  on word_suggestions (session_id, rank);

alter table word_suggestions enable row level security;
drop policy if exists "own rows" on word_suggestions;
create policy "own rows" on word_suggestions
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());


-- Seans başına TEK gramer raporu (session_id unique) — job retry'da
-- ikinci bir satır yazılmasın diye upsert hedefi.
create table grammar_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade unique,

  headline text not null,                -- tek cümlelik teşhis, ana dilde
  body text not null,                    -- detaylı düz metin/markdown, ana dilde
  -- [{class_code, label_de, you_said, correct, rule, drill}] — somut,
  -- transkriptten alıntılı odak maddeleri.
  focus jsonb not null default '[]'::jsonb,
  next_session_goal text,                -- sonraki sohbette bilinçli denenecek TEK şey

  model text,
  created_at timestamptz not null default now()
);

create index grammar_reports_user_created_idx
  on grammar_reports (user_id, created_at desc);

alter table grammar_reports enable row level security;
drop policy if exists "own rows" on grammar_reports;
create policy "own rows" on grammar_reports
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
