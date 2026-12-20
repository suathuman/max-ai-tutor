-- 0049 — Sınav kâğıdının TAM içeriği + kural özeti (2026-10-08)
--
-- Suat: «tüm bilgi kâğıt her şeyin eksiksiz gideceği ve MAX'in bizim
-- kurallarımıza göre ekstra araştıracağı şekilde sistemi düzelt».
--
-- scripts/exam-sync.mjs bu iki alanı 2026-10-08 öğleden beri yazmaya hazırdı,
-- ama migration hiç yazılmamıştı: her aktarım "full_content_de YOK" deyip
-- alanı düşürüyordu. MAX'ın elinde maddenin ~%5'i vardı (tanım, tuzak,
-- Musterantwort, sorular); açıklama, örnekler, Aufgaben, sık sorulanlar yoktu.
--
-- Yalnız EKLEME: var olan sütun/satıra dokunulmuyor. Klasik sohbet bu iki
-- yapıyı hiç okumuyor.

-- 1) Maddenin bütün metni (Almanca alanlar + Türkçe açıklamalar, düz metin).
alter table exam_concepts add column if not exists full_content_de text;

-- 2) Derslerden bağımsız sınav bilgisi — şimdilik tek anahtar: 'kural-ozeti'
--    (uzh-prep data/max-kural-ozeti.md). Yalnız sınav oturumu okur.
create table if not exists exam_knowledge (
  key text primary key,
  content text not null,
  updated_at timestamptz not null default now()
);

alter table exam_knowledge enable row level security;
drop policy if exists "readable by all authenticated" on exam_knowledge;
create policy "readable by all authenticated" on exam_knowledge for select using (true);
