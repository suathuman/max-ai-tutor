-- Source: MAX-GELISTIRME.md §7.3 "İkinci deneme" — verbatim column set.
-- KRİTİK: bu tablo metriklere/hata defterine YAZMAZ (sessions/turns/
-- error_instances hiç dokunulmaz) — bkz. §7.3 "Metrik geçerliliği" uyarısı.
-- audio_url bilinçli olarak KULLANILMIYOR (day_notes ile aynı gerekçe:
-- R2 kurulmadı, Web Speech API metne çeviriyor, ses dosyası saklanmıyor).
create table retry_attempts (
  id            bigserial primary key,
  user_id       uuid not null references profiles(id) on delete cascade,
  gap_id        bigint not null references lexical_gaps(id) on delete cascade,
  attempt_text  text not null,
  target_hit    boolean not null,
  audio_url     text,
  created_at    timestamptz not null default now()
);

create index on retry_attempts (user_id, created_at);

alter table retry_attempts enable row level security;
create policy "own rows" on retry_attempts
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
