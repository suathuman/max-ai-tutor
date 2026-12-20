-- FUNDAMENT.md §5/§1.2 (2026-08-03) — process-jobs (şu an yalnız
-- capture_milestone işliyor) için */2 dakikalık cron.
select cron.schedule(
  'process-jobs-2min',
  '*/2 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/process-jobs',
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  $$
);
