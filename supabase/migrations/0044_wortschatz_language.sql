-- Kullanıcı isteği (2026-09-04): "günlük 15 kelime sistemini Fransızca için
-- de kur." Liste artık üç dilde üretilebiliyor, ama tablo dili bilmiyordu.
--
-- Neden gerekli:
--  1) "Son 8 seansta verilen kelimeleri tekrar verme" listesi dilleri
--     karıştırıyordu — Fransızca prompt'a Almanca kelimeler "bunları
--     verme" diye gidiyordu. Zararsız ama gürültü, ve gerçek tekrarları
--     gizliyordu (aynı Fransızca kelime iki gün üst üste gelebilirdi).
--  2) /progress ekranı ve ileride "kelime geçmişi" dil başına ayrılabilsin.
--
-- Eski satırlar 'de': o dönemde yalnız Almanca seans vardı, bu bir tahmin
-- değil gerçek.

alter table word_suggestions
  add column language text not null default 'de';

create index word_suggestions_user_lang_created_idx
  on word_suggestions (user_id, language, created_at desc);

alter table grammar_reports
  add column language text not null default 'de';

comment on column word_suggestions.language is
  'Kelimenin dili: de | fr | en. Tekrar önleme ve gösterim dil başına ayrılıyor — bkz. migration 0044.';
