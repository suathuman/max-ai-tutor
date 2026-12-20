-- "Kapanış düzeltmesi" — FEATURE_CLOSING_NOTE'un çoklu-seans frekans
-- kısıtı ("en fazla 3 seansta 1") modelin kendi başına göremediği bir
-- bütçe. session-start bunun yerine seans oluşturulurken BİR KERE zar
-- atıp sonucu buraya yazıyor; relay reconnect'lerinde (aynı sessionId)
-- bu değer tekrar okunuyor, tekrar atılmıyor — prompt seans ortasında
-- değişmesin diye (bkz. behavior-extensions.ts üstündeki not).
alter table sessions
  add column closing_note_eligible boolean not null default false;
