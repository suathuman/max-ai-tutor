-- 0050 — Öğrenme birimleri, birim ilerlemesi, şemalar (2026-10-09)
--
-- Suat: «her terimi daha detaylı anlatmalı … öğrettikten sonra tekrar konuştursun, sözlü seviyesinde
-- test etsin, eksiksem yine anlatsın … hiçbir madde, alt başlık, Begriff eksik kalmasın … görsel çıksın».
--
-- Bir kavram (exam_concepts = bir kâğıt maddesi) artık BİRİMLERE bölünür (exam-sync, uzh-prep kâğıdından):
-- Begriff, açıklama adımı grubu, karşılaştırma, örnek, Aufgabe, tuzak, soru varyasyonu, Prüfungsantwort.
-- İlerleme birim birim tutulur (offen → unsicher → sitzt → gefestigt); Lernen kalan birimden sürer.
-- Yalnız EKLEME: var olan tablolara dokunulmaz.

create table if not exists exam_units (
  id text primary key,                                   -- '<concept_id>:<anahtar>' (kararlı)
  concept_id uuid not null references exam_concepts(id) on delete cascade,
  subtopic_id text references exam_syllabus_topics(subtopic_id) on delete cascade,
  idx integer not null,                                  -- öğretim sırası
  art text not null,                                     -- vor | begriff | schritt | vergleich | beispiel | aufgabe | falle | frage | kern
  phase text not null default 'lernen',                  -- lernen (öğretilir) | pruefung (soru varyasyonu)
  titel text not null,
  inhalt text not null,                                  -- öğretilecek içerik (Almanca + gerektiğinde Türkçe)
  pruef_frage text,                                      -- sözlü sınama sorusu (varsa)
  erwartet text,                                         -- beklenen cevap / çekirdek noktalar
  operator text,                                         -- definieren | erklaeren | begruenden | vergleichen | anwenden | beurteilen
  visual_id text                                         -- exam_visuals.id (varsa)
);
create index if not exists exam_units_concept_idx on exam_units (concept_id, idx);

create table if not exists exam_unit_progress (
  user_id uuid not null references profiles(id) on delete cascade,
  unit_id text not null references exam_units(id) on delete cascade,
  status text not null default 'offen',                  -- offen | unsicher | sitzt | gefestigt
  versuche integer not null default 0,
  zuletzt timestamptz,
  sitzt_am timestamptz,
  gefestigt_am timestamptz,
  notiz text,
  primary key (user_id, unit_id)
);

create table if not exists exam_visuals (
  id text primary key,                                   -- '<concept_id>:sema' / ':beispiel-1' …
  concept_id uuid references exam_concepts(id) on delete cascade,
  titel text not null,
  svg text not null
);

alter table exam_units enable row level security;
alter table exam_unit_progress enable row level security;
alter table exam_visuals enable row level security;
drop policy if exists "readable by all authenticated" on exam_units;
create policy "readable by all authenticated" on exam_units for select using (true);
drop policy if exists "readable by all authenticated" on exam_visuals;
create policy "readable by all authenticated" on exam_visuals for select using (true);
drop policy if exists "own rows" on exam_unit_progress;
create policy "own rows" on exam_unit_progress for all using (user_id = auth.uid()) with check (user_id = auth.uid());
