-- NATIVE.md §9 (2026-08-04) — RLS taraması: neredeyse TÜM tablolarda RLS
-- ZATEN açık, gerçek "own rows" politikalarıyla (bu migration'dan ÖNCE,
-- ayrı bir zamanda kurulmuş — bu turda YALNIZ gerçek bir bilgi_şeması
-- taramasıyla BULUNDU, icat edilmedi). Kalan 4 gerçek boşluk:
--   - error_class_weights: RLS YOK (SPRACHEN.md ADIM 1'de eklenen
--     target_language kolonu dışında bu tabloya hiç dokunulmamıştı;
--     error_classes gibi herkese-açık-okunur olmalı, unutulmuş).
--   - pause_profile: RLS YOK (doc'un §9.3 listesinde var, gerçekte yok).
--   - persona_templates: RLS YOK (herkese-açık-okunur olmalı).
--   - voice_options: RLS YOK (herkese-açık-okunur olmalı).
--
-- ⚠ DOĞRULAMA SIRASINDA BULUNAN ve DÜZELTİLEN bir hata: doc'un §9.3'ü
-- `quota_counters`'ın `using (user_id = auth.uid())` alması gerektiğini
-- söylüyor — ama gerçek şema kontrol edilince bu tabloda (ve
-- `quota_events`'te) HİÇ `user_id` kolonu olmadığı görüldü (`id, day,
-- metric, value, updated_at` — proje-geneli/tek-kiracılı bir kota
-- sayacı, kullanıcı bazlı değil). Doc'un varsayımı bu noktada GERÇEKLE
-- uyuşmuyor — `user_id` OLMAYAN bir tabloya `user_id = auth.uid()`
-- politikası yazmak ya SQL hatası verirdi ya da (kolon başka bir ad
-- taşısaydı) yanlışlıkla tüm satırları herkese açardı. Bu yüzden
-- `quota_counters`/`quota_events` BİLEREK DOKUNULMADI — RLS zaten açık,
-- politika yok, yalnız service-role erişebiliyor, bu proje-geneli bir
-- sistem tablosu için doğru/güvenli varsayılan.

alter table error_class_weights enable row level security;
drop policy if exists "readable by all authenticated" on error_class_weights;
create policy "readable by all authenticated" on error_class_weights for select using (true);

alter table pause_profile enable row level security;
drop policy if exists "own rows" on pause_profile;
create policy "own rows" on pause_profile
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

alter table persona_templates enable row level security;
drop policy if exists "readable by all authenticated" on persona_templates;
create policy "readable by all authenticated" on persona_templates for select using (true);

alter table voice_options enable row level security;
drop policy if exists "readable by all authenticated" on voice_options;
create policy "readable by all authenticated" on voice_options for select using (true);
