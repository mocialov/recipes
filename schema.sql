-- Run once in the Supabase SQL editor.
create table if not exists public.recipes (
  id    integer primary key,
  title text    not null,
  data  jsonb   not null
);

alter table public.recipes enable row level security;

-- Only logged-in users can read; nobody can write through the API.
drop policy if exists "recipes readable by logged-in users" on public.recipes;
create policy "recipes readable by logged-in users"
  on public.recipes for select to authenticated using (true);
