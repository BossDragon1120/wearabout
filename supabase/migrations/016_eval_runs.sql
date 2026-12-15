-- Consistency evals: one row per run when the team re-scores the same photo with the same inputs.
-- group_id ties the runs of one test together; label names the variant being tested (e.g. 'baseline').
-- Written only by the wear-about function (service role).
create table if not exists public.eval_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  group_id uuid not null,
  user_id uuid references auth.users(id) on delete cascade,
  fit_id uuid,
  label text not null default 'baseline',
  run_index integer not null,
  score numeric,
  checks jsonb,          -- {"occasion_fit":[1,0,1,1,1], ...}
  ms integer,
  input_tokens integer,
  output_tokens integer,
  praise text,
  nudge text
);
create index if not exists eval_runs_group_idx on public.eval_runs (group_id);
alter table public.eval_runs enable row level security;
