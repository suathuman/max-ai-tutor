-- Kullanıcı isteği (2026-09-04): "günlük 15 kelime sistemini Fransızca için
-- de kur, ayrıca sisteme İngilizce ekle (A2)."
--
-- Bunu yaparken iki GERÇEK BUG bulundu:
--
-- 1) Seansın hangi dilde geçtiği HİÇBİR YERDE kaydedilmiyordu. languageMode
--    session-start'a geliyor, prompt'u belirliyor, sonra kayboluyordu.
--    Sonuç: analyze-session ve coach-report her seansı ALMANCA sanıyor.
--    Fransızca bir sohbetten "kullandığın basit Almanca kelimenin daha iyi
--    karşılığı" çıkarmaya çalışıyordu — tanım gereği çöp.
--
-- 2) Daha kötüsü: error_classes/error_profile ALMANCA dilbilgisi
--    taksonomisi. Fransızca/İngilizce seanslar da bu profile yazılsaydı
--    kullanıcının aylardır biriken gerçek Almanca hata profili (haftalık
--    odak, fosilleşme alarmı, /progress'teki "üzerinde çalışılanlar")
--    yabancı dildeki hatalarla kirlenirdi. Artık dil bilindiği için bu
--    adımlar Almanca olmayan seanslarda atlanıyor.
--
-- Kolon 'de-CH' | 'de-DE' | 'fr' | 'en' değerlerini alıyor (ana ekrandaki
-- toggle ile birebir). Eski satırlar için varsayılan 'de-CH' — o dönemde
-- Fransızca/İngilizce modu henüz yoktu, yani bu bir tahmin değil, gerçek.

alter table sessions
  add column language_mode text not null default 'de-CH';

create index sessions_user_language_idx
  on sessions (user_id, language_mode, started_at desc);

comment on column sessions.language_mode is
  'Seansın geçtiği dil (ana ekran toggle''ı). Analiz hattı buna bakarak dile özgü davranıyor — bkz. migration 0043.';
