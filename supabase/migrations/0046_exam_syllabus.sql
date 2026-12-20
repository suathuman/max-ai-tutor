-- Kullanıcı isteği (2026-09-06): "uzh projemize bak, sözlülerin hepsini 4 ayda
-- hazırlanıp geçebileceğimiz şekilde plan yap, Max'ın sözlü kısmı mantığını
-- buna göre çok geliştir." + "biten konu bir daha sorulmamazlık etmesin,
-- aynı şeyleri farklı yollarla sorsun".
--
-- Bu migration, ~/UZH/uzh-prep'teki hazır veriyi (müfredat,
-- kavram kartları, gerçek ETH sözlü protokolleri, resmî program maddeleri,
-- Werkliste) MAX'a taşıyacak şemayı kuruyor. O veri kullanıcının diskinde;
-- Edge Function'lar diski göremediği için kopyalanması ZORUNLU.
--
-- ─────────────────────────────────────────────────────────────────────
-- ÖNCE KRİTİK DÜZELTME
--
-- exam_topic_coverage'ın birincil anahtarı serbest metin `topic`
-- ("Atommodelle"). uzh-prep'in kararlı anahtarı ise `konuId`
-- ("chem-atom-01") ve onun baslikDe'si "Atommodelle und Bausteine des
-- Atoms" — yani ikisi ASLA eşleşmez. exam_runs ve exam_topic_coverage şu an
-- 0 satır; bugün düzeltmek bedava, ilk gerçek seanstan sonra veri göçü
-- gerektirirdi. `topic` görüntü etiketi olarak kalıyor, eşleşme
-- subtopic_id üzerinden yapılacak.
-- ─────────────────────────────────────────────────────────────────────

-- 1) Ders tablosuna kaynak eşlemesi ve eser sayısı ---------------------

alter table exam_subjects
  -- uzh-prep'teki ders kodu. Eşleme TEK YERDE dursun diye kolon:
  -- geographie→geografie, wirtschaft→wirtschaft_recht, diğer yedisi aynı.
  add column source_code text,
  -- Kayıtta bildirilecek eser sayısı. HATA DÜZELTMESİ: scripts/exam-config.mjs
  -- üç dil dersi için de "tam 3 eser" diyor, ama werkliste.json'daki
  -- kurallar.deutsch Almanca için 6 eser istiyor (I-IV blokları, blok başına
  -- en fazla 2, en az 2 roman + 2 dram). Zweitsprache/Englisch 3.
  add column works_required integer not null default 3;

update exam_subjects set source_code = code;
update exam_subjects set source_code = 'geographie' where code = 'geografie';
update exam_subjects set source_code = 'wirtschaft' where code = 'wirtschaft_recht';
update exam_subjects set works_required = 6 where code = 'deutsch';

-- 2) Müfredat — GLOBAL (kullanıcıya özel değil) ------------------------
-- Kaynak: uzh-prep/modules/<ders>/content.json — 88 kategori / 368 alt konu
-- (354'ü kapsam içi, 14'ü kapsamDisi).

create table exam_syllabus_topics (
  subtopic_id text primary key,              -- 'bio-cell-01', 'chem-atom-01'
  subject_code text not null references exam_subjects(code),
  category_id text not null,                 -- kategori (sınavda sorulan başlık)
  category_de text not null,
  title_tr text not null,
  title_de text,
  in_scope boolean not null default true,    -- content.json'daki kapsamDisi'nin tersi
  sort_order integer not null default 0
);

create index exam_syllabus_subject_idx on exam_syllabus_topics (subject_code, sort_order);
create index exam_syllabus_category_idx on exam_syllabus_topics (subject_code, category_id);

-- Kavramlar: konu-pdf sidecar'larındaki maddeler[]. Sözlü sınavın asıl
-- yakıtı — kavram başına tanım, model cevap, jüri soruları, takip soruları
-- ve bilinen tuzak.
create table exam_concepts (
  id uuid primary key default gen_random_uuid(),
  subtopic_id text not null references exam_syllabus_topics(subtopic_id) on delete cascade,
  idx integer not null,                      -- sidecar'daki sıra
  term_de text not null,
  formula text,
  definition_de text,
  -- ⚠ model_answer_de PROMPT'A GİRER AMA ASLA SESLİ OKUNMAZ. Üç işi var:
  -- eksik parçayı görmek, sıradaki takip sorusunu seçmek, öğretme fazında
  -- cevabı kullanıcının ağzından yeniden kurmak. Bkz. exam-mode prompt'u
  -- ve evals/exam-no-model-answer.
  model_answer_de text,
  model_answer_hint text,                    -- musterantwort.ipucu (Türkçe koçluk notu)
  trap text,                                 -- tuzak: jürinin kovaladığı yaygın hata
  oral_sentences jsonb not null default '[]'::jsonb,   -- sozluCumleler
  jury_questions jsonb not null default '[]'::jsonb,   -- juriSorulari
  followups jsonb not null default '[]'::jsonb,        -- nachfrage {tip, de, cevapDe}
  glossary jsonb not null default '[]'::jsonb,         -- begriffe
  char_len integer not null default 0,       -- prompt bütçesi için
  unique (subtopic_id, idx)
);

create index exam_concepts_subtopic_idx on exam_concepts (subtopic_id, idx);

-- Soru bankası: oral_cards.json + eth_sozlu.json + sidecar jüri/SBFI
-- soruları. Aynı kavramı FARKLI YOLLARDAN sorabilmek için kaynak çeşitliliği
-- şart (kullanıcı isteği).
create table exam_questions (
  id uuid primary key default gen_random_uuid(),
  subject_code text not null references exam_subjects(code),
  subtopic_id text references exam_syllabus_topics(subtopic_id) on delete cascade,
  -- 'oral_card' | 'eth_protocol' | 'eth_subject' | 'sidecar_jury' | 'sbfi'
  -- 'eth_subject' konuya değil DERSE ait genel izlenimler — asla birebir
  -- soru olarak sorulmaz, yalnız jürinin tonunu vermek için kullanılır.
  source text not null,
  question_de text not null,
  expected_skeleton jsonb not null default '[]'::jsonb,
  followups jsonb not null default '[]'::jsonb,
  common_error text,
  difficulty integer,
  year integer,
  source_ref text,                           -- 'eth-a25-sam.pdf', '2020b-chemie-15sf-a1'
  created_at timestamptz not null default now()
);

create index exam_questions_subtopic_idx on exam_questions (subtopic_id, source);
create index exam_questions_subject_idx on exam_questions (subject_code, source);

-- Resmî program maddeleri — "hiçbir şeyi atlama" şartının ölçüldüğü yer.
create table exam_official_items (
  id text primary key,
  subject_code text not null references exam_subjects(code),
  block_de text,
  text_de text not null,
  covers text[] not null default '{}'        -- kapsayan alt konu id'leri
);

create index exam_official_items_subject_idx on exam_official_items (subject_code);

alter table exam_syllabus_topics enable row level security;
alter table exam_concepts enable row level security;
alter table exam_questions enable row level security;
alter table exam_official_items enable row level security;
drop policy if exists "readable by all authenticated" on exam_syllabus_topics;
drop policy if exists "readable by all authenticated" on exam_concepts;
drop policy if exists "readable by all authenticated" on exam_questions;
drop policy if exists "readable by all authenticated" on exam_official_items;
create policy "readable by all authenticated" on exam_syllabus_topics for select using (true);
create policy "readable by all authenticated" on exam_concepts for select using (true);
create policy "readable by all authenticated" on exam_questions for select using (true);
create policy "readable by all authenticated" on exam_official_items for select using (true);

-- 3) Mevcut tabloları subtopic_id'ye bağla ----------------------------

alter table exam_materials
  add column subtopic_id text references exam_syllabus_topics(subtopic_id);
alter table exam_runs
  add column subtopic_id text references exam_syllabus_topics(subtopic_id),
  -- 'lernprobe' | 'pruefung' | 'blitz' | 'werk' | 'vertiefung'
  add column session_kind text not null default 'pruefung';
alter table exam_topic_coverage
  add column subtopic_id text references exam_syllabus_topics(subtopic_id);

-- Aynı alt konu için iki kapsama satırı olmasın (topic metni değişse bile).
create unique index exam_topic_coverage_subtopic_idx
  on exam_topic_coverage (user_id, subtopic_id) where subtopic_id is not null;
create index exam_runs_subtopic_idx on exam_runs (user_id, subtopic_id, created_at desc);

-- 4) Kullanıcıya özel tablolar ----------------------------------------

-- Kavram bazında aralıklı tekrar. Aralıklar uzh-prep/data/config.json'daki
-- GERÇEK değerlerden geliyor (1,3,7,14,30,60,90 gün) — uydurulmadı.
create table exam_concept_coverage (
  user_id uuid not null references profiles(id) on delete cascade,
  concept_id uuid not null references exam_concepts(id) on delete cascade,
  times_examined integer not null default 0,
  last_grade numeric(2,1),
  best_grade numeric(2,1),
  review_level integer not null default 0,   -- intervalsDays dizisindeki kademe
  last_examined_at timestamptz,
  due_at timestamptz,                        -- vadesi gelen kavram Kurzfragen'e girer
  primary key (user_id, concept_id)
);

create index exam_concept_due_idx on exam_concept_coverage (user_id, due_at);

-- "Aynı şeyleri farklı yollarla sor" — hangi sorunun ne zaman sorulduğu.
-- Bu olmadan tekrarlar birebir aynı soruyla döner.
create table exam_question_usage (
  user_id uuid not null references profiles(id) on delete cascade,
  question_id uuid not null references exam_questions(id) on delete cascade,
  times_asked integer not null default 0,
  last_asked_at timestamptz,
  primary key (user_id, question_id)
);

-- "Çalıştığım gün veya ertesi gün" bağlaması bu tablodan sorgulanıyor.
-- source: 'sidecar_mtime' | 'manual' | 'conversation' | 'uzh_prep'
create table exam_study_log (
  user_id uuid not null references profiles(id) on delete cascade,
  subtopic_id text not null references exam_syllabus_topics(subtopic_id) on delete cascade,
  studied_on date not null,
  source text not null default 'manual',
  minutes integer,
  understanding integer,
  primary key (user_id, subtopic_id, studied_on)
);

create index exam_study_log_recent_idx on exam_study_log (user_id, studied_on desc);

-- Günün planı (üretilmiş, önbelleklenmiş). reason ekranda gösteriliyor.
create table exam_schedule (
  user_id uuid not null references profiles(id) on delete cascade,
  scheduled_for date not null,
  slot integer not null default 0,
  subject_code text not null references exam_subjects(code),
  subtopic_id text references exam_syllabus_topics(subtopic_id),
  session_kind text not null,
  planned_minutes integer not null default 15,
  reason text,
  status text not null default 'pending',    -- pending | done | skipped
  run_id uuid references exam_runs(id) on delete set null,
  generated_at timestamptz not null default now(),
  primary key (user_id, scheduled_for, slot)
);

-- §19 geçme projeksiyonunun günlük anlık görüntüsü (eğilim için).
create table exam_readiness_snapshot (
  user_id uuid not null references profiles(id) on delete cascade,
  taken_on date not null,
  per_subject jsonb not null default '{}'::jsonb,
  avg_grade numeric(3,2),
  passes boolean,
  conditions jsonb not null default '{}'::jsonb,
  coverage jsonb not null default '{}'::jsonb,
  primary key (user_id, taken_on)
);

-- exam:sync'in değişiklik algılaması: dosya başına içerik hash'i.
create table exam_sync_state (
  source_path text primary key,
  content_hash text not null,
  imported_at timestamptz not null default now(),
  row_counts jsonb not null default '{}'::jsonb
);

alter table exam_concept_coverage enable row level security;
alter table exam_question_usage enable row level security;
alter table exam_study_log enable row level security;
alter table exam_schedule enable row level security;
alter table exam_readiness_snapshot enable row level security;
drop policy if exists "own rows" on exam_concept_coverage;
drop policy if exists "own rows" on exam_question_usage;
drop policy if exists "own rows" on exam_study_log;
drop policy if exists "own rows" on exam_schedule;
drop policy if exists "own rows" on exam_readiness_snapshot;
create policy "own rows" on exam_concept_coverage for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on exam_question_usage for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on exam_study_log for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on exam_schedule for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on exam_readiness_snapshot for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- exam_sync_state kullanıcıya özel değil (yerel içe aktarma defteri) ve
-- yalnız service-role tarafından yazılıyor: RLS açık, politika yok.
alter table exam_sync_state enable row level security;
