-- TURNS-WHISPER.md §9.2 (2026-08-03) — transcribe-turns-5min cron'unun
-- yerini transcribe-measure alıyor, iş job_queue'dan geliyor artık.
select cron.unschedule('transcribe-turns-5min');

select cron.schedule(
  'process-job-queue-2min',
  '*/2 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/transcribe-measure',
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  $$
);
