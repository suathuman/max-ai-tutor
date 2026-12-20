-- "Life Engine" — MAX.md §1 invariant I4 "Max her seansa anlatacak bir
-- şeyle gelir". max_life_events tablosu 0006'da tanımlanmıştı ama hiç
-- doldurulmuyordu — bu cron haftada bir kez dolduruyor.
--
-- 0020_crons.sql ile aynı desen: fonksiyon "--no-verify-jwt" ile deploy
-- edildiği için yetkilendirme başlığı gerekmiyor. Pazartesi 05:00 UTC.
select cron.schedule(
  'life-engine-weekly',
  '0 5 * * 1',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/life-engine',
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  $$
);
