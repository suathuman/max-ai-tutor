-- Source: MAX-GELISTIRME.md §7.6 "Gün içi kurtarma". audio_url bilinçli
-- olarak KULLANILMIYOR bu implementasyonda — R2 henüz kurulmadı ve not
-- yakalama zaten tarayıcının kendi konuşma tanımayla (Web Speech API,
-- tier0-chain.ts'teki aynı mekanizma) metne çevriliyor, ayrıca ses dosyası
-- saklamaya gerek yok. Kolon yine de planla uyumlu kalsın diye duruyor,
-- hep null.
create table day_notes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references profiles(id) on delete cascade,
  audio_url       text,
  transcript      text not null,
  language        text,
  target_de       text,
  used_in_session uuid references sessions(id),
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default (now() + interval '48 hours')
);

create index on day_notes (user_id, expires_at);

alter table day_notes enable row level security;
create policy "own rows" on day_notes
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
