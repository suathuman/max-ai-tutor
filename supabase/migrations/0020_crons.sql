-- §7.1 "Belge modu" saatlik purge + §7.9 "Haftalık sesli mektup" Pazar cron'u.
-- current_setting('app.settings.service_role_key') Supabase'in hosted
-- Postgres'te otomatik sağladığı bir GUC — resmi pg_cron+pg_net örneği bu
-- şekilde (gerçek anahtar hiçbir migration dosyasına yazılmıyor).
--
-- DST notu: pg_cron UTC çalışır, Supabase projesinin saat dilimi ayarı da
-- UTC. "Pazar 10:00" Europe/Zurich kışın (CET, UTC+1) 09:00 UTC, yazın
-- (CEST, UTC+2) 08:00 UTC eder. DST-farkında bir cron pg_cron'da native
-- desteklenmiyor — 09:00 UTC sabit seçildi (kışın tam, yazın 1 saat erken).
-- Düşük riskli, kritik olmayan haftalık bir iş için kabul edilebilir bir
-- yaklaşıklık (bkz. DESIGN-NOTES.md).
-- Bu iki fonksiyon "supabase functions deploy --no-verify-jwt" ile deploy
-- edilecek, bu yüzden cron çağrısı yetkilendirme başlığı göndermeden
-- çalışabiliyor. İkisi de yalnızca tek kullanıcının kendi verisine
-- dokunuyor, dışarıdan anlamlı bir girdi kabul etmiyor.
select cron.schedule(
  'purge-documents-hourly',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/purge-documents',
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  $$
);

select cron.schedule(
  'voice-letter-weekly',
  '0 9 * * 0',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/voice-letter-weekly',
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  $$
);
