-- "Ses kaydı" 7 günlük saklama — purge-documents-hourly ile aynı desen,
-- --no-verify-jwt ile deploy edildiği için yetkilendirme başlığı gerekmiyor.
-- Gecelik, 02:00 UTC.
select cron.schedule(
  'purge-session-audio-nightly',
  '0 2 * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/purge-session-audio',
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  $$
);
