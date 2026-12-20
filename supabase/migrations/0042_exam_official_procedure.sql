-- Kullanıcı isteği (2026-09-04): "UZH Aufnahmeprüfung'u sürekli araştırarak
-- yapıyı ekle, sözlü beni tam hazırlayacak yapıda olsun."
--
-- Kaynak: "Reglement über die Aufnahmeprüfung an die Universität Zürich"
-- (rud.uzh.ch, 1.2.2021 yürürlükte, §9 Abs.3 değişikliği 1.2.2024).
-- PDF indirilip tam metni okundu (2026-09-04). 0040/0041'in "her ders
-- düz sözlü" varsayımı ÜÇ DERSTE YANLIŞMIŞ:
--
--   §7 Abs.2  Sözlü sınav ders başına 20 dakika.
--   §7 Abs.3  Sözlüler için EN FAZLA DÖRT adaylık gruplar oluşturuluyor.
--   §8        Sözlüde hiçbir yardımcı araç yok.
--
--   §9/§10/§12 (Deutsch, Französisch, Englisch) — sözlü bir EDEBİYAT
--     sınavı: aday kayıtta bir "Werkliste" veriyor (farklı yazarlardan,
--     en az iki türden 3 eser). Sınavdan 20 DAKİKA ÖNCE bu eserlerin
--     birinden bir METİN PARÇASI alıyor. Sınav o metinle başlıyor, ama
--     listedeki diğer eserlere de uzanabiliyor.
--   §13 (Mathematik) / §17 (Geschichte) — doğrudan sözlü, hazırlık yok.
--   §14/§15/§18/§19 (Biologie, Chemie, Geografie, Wirtschaft und Recht) —
--     doğrudan sözlü; AMA bu ders adayın "Vertiefung" dersiyse §20 geçerli.
--   §20 Vertiefung — dört seçmeliden BİRİNDE zorunlu. O derste SMK
--     Ergänzungsfach yönergesinden İKİ KONU seçilip kayıtta bildiriliyor.
--     Sınavdan 20 dakika önce bu konulara dair bir "Aufgabenstellung"
--     veriliyor; sınav ondan başlayıp dersin tüm içeriğine uzanabiliyor.
--
--   §6 İçerik: SMK'nın "Richtlinien für die schweizerische
--     Maturitätsprüfung" (1.1.2012) yönergesi. Ders başına bölüm numarası
--     smk_reference'a yazıldı — Max'ın kapsamı bilmesi için.

alter table exam_subjects
  -- 'text_excerpt' | 'direct' | 'direct_or_vertiefung'
  add column oral_procedure text not null default 'direct',
  -- Sınavdan kaç dakika önce hazırlık materyali veriliyor (0 = yok).
  add column prep_minutes integer not null default 0,
  -- SMK yönergesindeki bölüm — dersin resmî kapsamı.
  add column smk_reference text;

-- Diller: 20 dk önce eser listesinden metin parçası (§9/§10/§12)
update exam_subjects set oral_procedure = 'text_excerpt', prep_minutes = 20,
  smk_reference = 'SMK: Bereich Sprachen, Grundlagen- und Schwerpunktfach'
  where code in ('deutsch', 'franzoesisch', 'englisch');

-- Doğrudan sözlü, hazırlık yok (§13, §17)
update exam_subjects set oral_procedure = 'direct', prep_minutes = 0,
  smk_reference = 'SMK: Bereich Mathematik' where code = 'mathematik';
update exam_subjects set oral_procedure = 'direct', prep_minutes = 0,
  smk_reference = 'SMK: Geistes- und Sozialwissenschaften, Kapitel 5.4' where code = 'geschichte';

-- Seçmeli dörtlü: Vertiefung dersiyse 20 dk hazırlık (§14/§15/§18/§19 + §20)
update exam_subjects set oral_procedure = 'direct_or_vertiefung',
  smk_reference = 'SMK: Naturwissenschaften, Kapitel 4.4 (Vertiefung: Ergänzungsfach 8.4)' where code = 'biologie';
update exam_subjects set oral_procedure = 'direct_or_vertiefung',
  smk_reference = 'SMK: Naturwissenschaften, Kapitel 4.5 (Vertiefung: Ergänzungsfach 8.5)' where code = 'chemie';
update exam_subjects set oral_procedure = 'direct_or_vertiefung',
  smk_reference = 'SMK: Geistes- und Sozialwissenschaften, Kapitel 5.5 (Vertiefung: Ergänzungsfach 8.9)' where code = 'geografie';
update exam_subjects set oral_procedure = 'direct_or_vertiefung',
  smk_reference = 'SMK: Kapitel 7.3 (Vertiefung: Ergänzungsfach 8.10)' where code = 'wirtschaft_recht';


-- Adayın kayıtta BİLDİRDİĞİ seçimler. Bunlar kullanıcıya özel ve sınavın
-- gidişatını doğrudan belirliyor — Max bilmeden dil sözlülerini doğru
-- canlandıramaz (hangi üç eseri seçtiğini bilmiyorsa metin parçası
-- veremez).
create table exam_user_config (
  user_id uuid not null references profiles(id) on delete cascade,
  subject_code text not null references exam_subjects(code),

  -- Dil dersleri: [{autor, titel, gattung}] — kayıtta verilen Werkliste
  -- (§10: farklı yazarlardan, en az iki türden 3 eser).
  works jsonb not null default '[]'::jsonb,

  -- Bu ders adayın Vertiefung dersi mi (§20 — dört seçmeliden tam biri).
  is_vertiefung boolean not null default false,
  -- Vertiefung için kayıtta bildirilen İKİ konu.
  vertiefung_themes jsonb not null default '[]'::jsonb,

  updated_at timestamptz not null default now(),
  primary key (user_id, subject_code)
);

alter table exam_user_config enable row level security;
drop policy if exists "own rows" on exam_user_config;
create policy "own rows" on exam_user_config
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Vertiefung tam olarak BİR derste olabilir (§20). Kısmi unique index bunu
-- veritabanı seviyesinde garanti ediyor — iki derste birden işaretlemek
-- sessizce yanlış bir sınav kurgusu üretirdi.
create unique index exam_user_config_one_vertiefung_idx
  on exam_user_config (user_id) where is_vertiefung;
