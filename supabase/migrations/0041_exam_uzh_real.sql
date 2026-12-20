-- Kullanıcı isteği (2026-09-04): "sana her dersten çalıştığım konuları
-- atacağım, Max bu konulardan bana sözlü yapsın, üstüne tartışalım, UZH
-- seviyesinde olsun, her dersten en az 5 alacağımız şekilde".
--
-- 0040 dersleri TAHMİNLE kurmuştu. Bu migration onları GERÇEK UZH
-- Aufnahmeprüfung yapısıyla değiştiriyor (uzh.ch/de/studies/application/
-- bachelor/entrancexamination + .../requirements, 2026-09-04'te okundu):
--
--   Yazılı VE sözlü : Erstsprache (Deutsch), Zweitsprache (Französisch),
--                     Englisch, Mathematik
--   SADECE sözlü    : Geschichte + seçmeli 4 ders
--                     (Biologie/Physik/Chemie/Geografie/Wirtschaft und Recht
--                      beşlisinden dördü — kullanıcı Physik'i almıyor)
--   Toplam 9 ders. Sözlü sınav süresi 20 DAKİKA. Seviye: "Umfang und Inhalt
--   entsprechen im Wesentlichen der schweizerischen Maturitätsprüfung".
--   Seçilen 4 seçmeliden BİRİNDE "Vertiefung" (derinleşme) isteniyor.
--
-- GEÇME KURALI (aynı kaynak) — hedef belirlemenin dayanağı:
--   9 dersin ortalaması >= 4.0 · 2'nin altında not YOK ·
--   3'ün altında en fazla BİR · 4'ün altında en fazla ÜÇ.
-- Kullanıcının hedefi bunun epey üstü: her dersten >= 5.
--
-- Bu yüzden puanlama 0-100'den İSVİÇRE 1-6 NOT ÖLÇEĞİNE taşınıyor —
-- kullanıcının gerçekten baktığı sayı bu. 0-100'lük üç boyut (içerik/dil/
-- yapı) ayrıntı olarak kalıyor, nota onlar besleniyor.

alter table exam_subjects
  add column exam_format text not null default 'oral_only',  -- 'written_oral' | 'oral_only'
  add column priority integer not null default 3,            -- kullanıcının kendi önceliklendirmesi (1 en acil)
  add column is_elective boolean not null default false,     -- seçmeli dörtlüden mi
  add column target_grade numeric(2,1) not null default 5.0; -- "en az 5"

update exam_subjects set exam_format = 'written_oral', is_elective = false, priority = 2 where code = 'deutsch';
update exam_subjects set exam_format = 'written_oral', is_elective = false, priority = 1 where code = 'franzoesisch';
update exam_subjects set exam_format = 'written_oral', is_elective = false, priority = 3 where code = 'englisch';
update exam_subjects set exam_format = 'written_oral', is_elective = false, priority = 1 where code = 'mathematik';
update exam_subjects set exam_format = 'oral_only',    is_elective = false, priority = 2 where code = 'geschichte';
update exam_subjects set exam_format = 'oral_only',    is_elective = true,  priority = 2 where code = 'chemie';
update exam_subjects set exam_format = 'oral_only',    is_elective = true,  priority = 3 where code = 'biologie';
update exam_subjects set exam_format = 'oral_only',    is_elective = true,  priority = 3 where code = 'geografie';
update exam_subjects set exam_format = 'oral_only',    is_elective = true,  priority = 3 where code = 'wirtschaft_recht';

-- Sıralama artık kullanıcının önceliğine göre (ekran görüntüsündeki düzen).
update exam_subjects set sort_order = 10 where code = 'mathematik';
update exam_subjects set sort_order = 20 where code = 'franzoesisch';
update exam_subjects set sort_order = 30 where code = 'deutsch';
update exam_subjects set sort_order = 40 where code = 'geschichte';
update exam_subjects set sort_order = 50 where code = 'chemie';
update exam_subjects set sort_order = 60 where code = 'englisch';
update exam_subjects set sort_order = 70 where code = 'biologie';
update exam_subjects set sort_order = 80 where code = 'geografie';
update exam_subjects set sort_order = 90 where code = 'wirtschaft_recht';


-- Kullanıcının KENDİ çalışma materyali. Max soruları buradan üretiyor —
-- uydurma bir müfredattan değil (§8.8). Kullanıcı "hep atacağım" dediği
-- için tekrar tekrar beslenebilir olmalı: scripts/exam-material.mjs.
create table exam_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  subject_code text not null references exam_subjects(code),

  topic text not null,              -- 'Plattentektonik'
  title text not null,              -- dosyadan/kullanıcıdan gelen başlık
  source_file text,                 -- hangi PDF'ten geldi (izlenebilirlik)
  -- Materyalin tam metni. Sözlü sınav prompt'una BU giriyor: Max sadece
  -- burada gerçekten yazan şeyi sorabiliyor.
  content text not null,
  -- Materyalin kendi bölüm başlıkları (içindekiler) — alt konu seçimi için.
  sections jsonb not null default '[]'::jsonb,
  language text not null default 'de',

  created_at timestamptz not null default now(),
  unique (user_id, subject_code, topic)
);

create index exam_materials_user_subject_idx on exam_materials (user_id, subject_code);

alter table exam_materials enable row level security;
drop policy if exists "own rows" on exam_materials;
create policy "own rows" on exam_materials
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());


-- İsviçre notu (1.0-6.0, yarım kademeli). 0-100'lük üç boyut ayrıntı
-- olarak kalıyor; kullanıcının baktığı sayı bu kolon.
alter table exam_runs
  add column grade numeric(2,1),
  add column material_id uuid references exam_materials(id) on delete set null,
  -- Sınavdan SONRAKİ tartışma gerçekten oldu mu (kullanıcı açıkça istedi).
  add column discussed boolean not null default false;

alter table exam_topic_coverage
  add column last_grade numeric(2,1),
  add column best_grade numeric(2,1);
