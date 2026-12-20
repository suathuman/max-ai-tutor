-- Source: MAX-LEAN.md §L7 — verbatim (n8n retry mekanizmasının yerine).
create table job_queue (
  id          bigserial primary key,
  job_type    text not null,
  payload     jsonb not null,
  status      text not null default 'pending',  -- pending|running|done|failed
  attempts    int not null default 0,
  max_attempts int not null default 3,
  next_run_at timestamptz not null default now(),
  last_error  text,
  created_at  timestamptz not null default now()
);

create index on job_queue (status, next_run_at) where status = 'pending';
