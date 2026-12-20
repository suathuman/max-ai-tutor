-- "Ses kaydından gerçek metrik motoruna" (PART III, kanka-senle-bir-proje
-- planı) — Groq Whisper ile kelime-bazlı transkripsiyon, turns tablosunun
-- gerçekten doldurulması, MAX.md §12'nin MLR/duraklama/gecikme/MTLD
-- metriklerinin canlanması.
--
-- Kök mimari karar (Plan ajanının incelemesiyle bulundu): bu iş session-end'in
-- SENKRON zincirine EKLENMİYOR — o zincir artık tek-atımlık (bir kere
-- status='ended' yazılınca retry hiç girmiyor), 20-30 ek Groq çağrısı bu
-- zinciri zaman aşımına sokup TÜM analizi kaybettirebilir. Bunun yerine
-- session-end yalnızca analysis_status='pending' yazıyor, AYRI bir cron
-- (aşağıda) birkaç dakikada bir bu durumdaki seansları işliyor.
alter table sessions add column analysis_status text
  check (analysis_status in ('pending', 'complete', 'failed'));
comment on column sessions.analysis_status is
  'transcribe-turns Edge Function''un durumu — NULL: bu özellik öncesi/atlandı, pending: sırada, complete/failed: işlendi.';

-- 0020_crons.sql ile aynı desen: fonksiyon "--no-verify-jwt" ile deploy
-- edilecek. 2 dakika gecikme, chunk yüklemelerinin (canlı seans sırasında
-- 30sn'de bir yükleniyor) bitmesi için makul bir tampon.
select cron.schedule(
  'transcribe-turns-5min',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/transcribe-turns',
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  $$
);
