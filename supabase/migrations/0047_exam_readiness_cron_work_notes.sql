-- Plan "7+" adımı: gecelik hazırlık anlık görüntüsü + Werkliste okuma notları.
--
-- 1) exam_readiness_snapshot (0046'da oluşturuldu) hiç YAZILMIYORDU. /exam
--    anlık durumu gösteriyor ama "geçen aya göre daha mı hazırım?" sorusunun
--    cevabı hiçbir yerde tutulmuyordu. Gecelik bir job_queue kaydı bunu
--    dolduruyor; işi process-jobs (*/2 dk) alıyor, ayrı bir cron gerekmiyor.
--
-- 2) exam_work_notes: MAX'ta Werther'in, Macbeth'in METNİ YOK. `werk` seansı
--    metin uydurmuyor — ya kullanıcının kendi notundan bir yer seçiyor ya da
--    "aklında kalan bir yeri anlat" diye açıyor. Bu tablo o notların yeri.

-- ── 1) Gecelik hazırlık anlık görüntüsü ─────────────────────────────────
-- 03:10 UTC: gecelik yedeğin (02:00) sonrasında, kullanıcının uyanık
-- olmadığı bir saatte. Aynı gün için ikinci bir kayıt açılmıyor (upsert
-- user_id+taken_on üzerinde), o yüzden tekrar tetiklenmesi zararsız.
select cron.schedule(
  'exam-readiness-nightly',
  '10 3 * * *',
  $$
  insert into job_queue (job_type, payload)
  select 'exam_readiness', jsonb_build_object('userId', p.id)
  from profiles p
  where exists (select 1 from exam_topic_coverage c where c.user_id = p.id)
    -- Aynı gün zaten sıraya girmişse tekrar ekleme (cron iki kez atarsa).
    and not exists (
      select 1 from job_queue j
      where j.job_type = 'exam_readiness'
        and j.payload->>'userId' = p.id::text
        and j.created_at > now() - interval '12 hours'
    );
  $$
);

-- ── 2) Werkliste okuma notları ──────────────────────────────────────────
create table exam_work_notes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles(id) on delete cascade,
  subject_code text not null references exam_subjects(code) on delete cascade,
  -- exam_user_config.works dizisindeki eserin sırası (0-tabanlı). Eser
  -- listesi kayıtta kilitleniyor, o yüzden indeks kararlı.
  work_index   int not null,
  autor        text,
  titel        text,
  -- Kullanıcının kendi notu: özet, alıntı, karakter listesi — ne yapıştırırsa.
  -- MAX bunu sınavda metin yerine kullanıyor.
  note         text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index on exam_work_notes (user_id, subject_code);

alter table exam_work_notes enable row level security;

-- 0046'daki konvansiyon: tek "own rows" politikası, dört komutu da kapsıyor.
drop policy if exists "own rows" on exam_work_notes;
create policy "own rows" on exam_work_notes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
