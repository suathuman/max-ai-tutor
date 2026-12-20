-- NATIVE.md §10.1 (2026-08-04) — `purge-documents` ve `voice-letter-weekly`
-- (bkz. migration 0020) `--no-verify-jwt` ile deploy edilmişti,
-- yetkilendirmesiz çağrılabiliyordu. `voice-letter-weekly` TTS üretiyor
-- (para harcıyor) — yetkilendirmesiz endpoint = herkes tetikleyebilir.
--
-- Gerçek secret DEĞERİ bu dosyada YOK (git'e commit ediliyor) — Supabase
-- Vault'ta saklanıyor (`vault.create_secret`, bu migration'dan AYRI,
-- gerçek DB'ye tek seferlik bir script'le eklendi, bkz. DESIGN-NOTES.md).
-- `cron.schedule` AYNI isimle çağrılınca pg_cron mevcut job'ı GÜNCELLİYOR
-- (yeni bir kopya YARATMIYOR) — bu yüzden burada `cron.unschedule`
-- gerekmiyor.
select cron.schedule(
  'purge-documents-hourly',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/purge-documents',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    )
  );
  $$
);

select cron.schedule(
  'voice-letter-weekly',
  '0 9 * * 0',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/voice-letter-weekly',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    )
  );
  $$
);
