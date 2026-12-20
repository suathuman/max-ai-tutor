-- Kullanıcı isteği (2026-09-02): "UZH Aufnahmeprüfung'a gireceğim, birçok
-- dersten sözlüye gireceğim; Max beni komisyon önünde sözlüye girebilecek
-- kapasitede hazırlasın — ama gene arkadaş gibi."
--
-- Tasarım kararı: Max KİMLİĞİNİ DEĞİŞTİRMİYOR. Sözlü sınav bir SİMÜLASYON —
-- Max araya girip "şimdi 10 dakika prof gibi davranıyorum, sonra normale
-- dönüyoruz" diyor, sınav bitince rolden çıkıp arkadaş olarak geri bildirim
-- veriyor. Bu, kullanıcının "gene arkadaş şeklinde" şartının prompt
-- tarafındaki karşılığı (bkz. _shared/exam-mode.ts).
--
-- İçerik NEREDEN geliyor: UZH müfredatını uydurmuyoruz (§8.8 "uydurma yok").
-- Sorular (a) dersin standart kapsamı, (b) kullanıcının KENDİ yüklediği
-- çalışma materyali (documents tablosu, zaten var) üzerinden üretiliyor.
-- exam_topic_coverage hangi konunun ne kadar yoklandığını tutuyor —
-- "zayıf konular" listesi buradan çıkıyor, tahminden değil.

create table exam_subjects (
  code text primary key,
  name_de text not null,
  -- Sözlünün DİLİ. Almanca dersleri 'de'; İngilizce/Fransızca sözlüleri
  -- kendi dillerinde yapılıyor (kullanıcı bu iki dersi de saydı).
  exam_language text not null default 'de',
  sort_order integer not null default 0,
  active boolean not null default true
);

insert into exam_subjects (code, name_de, exam_language, sort_order) values
  ('deutsch',          'Deutsch',              'de', 10),
  ('mathematik',       'Mathematik',           'de', 20),
  ('biologie',         'Biologie',             'de', 30),
  ('chemie',           'Chemie',               'de', 40),
  ('geschichte',       'Geschichte',           'de', 50),
  ('geografie',        'Geografie',            'de', 60),
  ('wirtschaft_recht', 'Wirtschaft und Recht', 'de', 70),
  ('englisch',         'Englisch',             'en', 80),
  ('franzoesisch',     'Französisch',          'fr', 90);

alter table exam_subjects enable row level security;
drop policy if exists "readable by all authenticated" on exam_subjects;
create policy "readable by all authenticated" on exam_subjects for select using (true);


-- Bir sözlü provası. session_id NULL olabilir: "ikisi de" kararı gereği
-- normal sohbete serpiştirilen konu yoklamaları da buraya yazılıyor, ama
-- onların ayrı bir seansı yok.
create table exam_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  session_id uuid references sessions(id) on delete cascade,
  subject_code text not null references exam_subjects(code),

  topic text not null,
  -- 'full' = komisyon önü tam prova, 'spot' = normal sohbetteki kısa yoklama
  kind text not null default 'full',

  -- 0-100. Sözlüde gerçekten notlanan üç eksen.
  score_content integer,     -- konu hakimiyeti
  score_language integer,    -- dil (akademik kayıt, terminoloji, akıcılık)
  score_structure integer,   -- yapı: giriş-gelişme-sonuç, argüman kurma

  -- {strengths:[], gaps:[], examiner_note:"", followups:[]} — ana dilde
  feedback jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now()
);

create index exam_runs_user_created_idx on exam_runs (user_id, created_at desc);
create index exam_runs_subject_idx on exam_runs (user_id, subject_code, created_at desc);

alter table exam_runs enable row level security;
drop policy if exists "own rows" on exam_runs;
create policy "own rows" on exam_runs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());


-- Hangi konu kaç kez yoklandı, en son kaç aldı. "Bir sonraki provada hangi
-- konu" kararı buradan çıkıyor: az yoklanan + düşük puanlı olan önce.
create table exam_topic_coverage (
  user_id uuid not null references profiles(id) on delete cascade,
  subject_code text not null references exam_subjects(code),
  topic text not null,

  times_examined integer not null default 0,
  last_score integer,
  best_score integer,
  last_examined_at timestamptz,

  primary key (user_id, subject_code, topic)
);

create index exam_topic_coverage_weak_idx
  on exam_topic_coverage (user_id, subject_code, last_score);

alter table exam_topic_coverage enable row level security;
drop policy if exists "own rows" on exam_topic_coverage;
create policy "own rows" on exam_topic_coverage
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
