-- RLS deseni: her user_id kolonlu tabloda "own rows" politikası.
-- MVP tek kullanıcı ama şema multi-tenant hazır (§18). Service-role çağrılar
-- (Edge Functions) RLS'i zaten bypass eder, bu politikalar gelecekteki
-- multi-tenant / kullanıcı tarafı erişimi için.

alter table profiles enable row level security;
create policy "own row" on profiles
  using (auth.uid() = id) with check (auth.uid() = id);

alter table sessions enable row level security;
create policy "own rows" on sessions
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table turns enable row level security;
create policy "own rows via session" on turns
  using (exists (select 1 from sessions s where s.id = turns.session_id and s.user_id = auth.uid()));

alter table error_instances enable row level security;
create policy "own rows" on error_instances
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table error_profile enable row level security;
create policy "own rows" on error_profile
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table guard_violations enable row level security;
create policy "own rows" on guard_violations
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table memories enable row level security;
create policy "own rows" on memories
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table open_loops enable row level security;
create policy "own rows" on open_loops
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table max_life_events enable row level security;
create policy "own rows" on max_life_events
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table max_state enable row level security;
create policy "own row" on max_state
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table srs_items enable row level security;
create policy "own rows" on srs_items
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table reports enable row level security;
create policy "own rows" on reports
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table usage_ledger enable row level security;
create policy "own rows" on usage_ledger
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- error_classes: global reference data. RLS açık, herkes okuyabilir, yazma yok
-- (sadece service-role, migration/seed üzerinden yazar).
alter table error_classes enable row level security;
create policy "readable by all authenticated" on error_classes
  for select using (true);

-- job_queue / quota_counters / quota_events: sadece service-role erişir.
-- RLS açık, hiçbir permissive policy yok — service-role zaten RLS'i bypass eder.
alter table job_queue enable row level security;
alter table quota_counters enable row level security;
alter table quota_events enable row level security;
