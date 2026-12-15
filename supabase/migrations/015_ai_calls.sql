-- One row per Claude call: how long it took, tokens read and written, and how much came from the prompt cache.
-- Written only by the wear-about function (service role). Used to measure changes like prompt caching.
create table if not exists public.ai_calls (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete cascade,
  action text not null,            -- 'guess' or 'analyze'
  model text,
  mode text,                       -- 'schema' (structured output) or 'text' (plain JSON fallback)
  ms integer,
  ok boolean not null default true,
  input_tokens integer,
  output_tokens integer,
  cache_read_tokens integer not null default 0,
  cache_write_tokens integer not null default 0,
  error text
);
create index if not exists ai_calls_created_idx on public.ai_calls (created_at desc);
-- No policies: nobody can read or write this table from the app. Only the function (service role) and the SQL editor can.
alter table public.ai_calls enable row level security;
