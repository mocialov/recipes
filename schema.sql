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

-- Favourites shared by all logged-in users (user_id records who added it)
create table if not exists public.favorites (
  recipe_id  integer primary key references public.recipes(id) on delete cascade,
  user_id    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.favorites enable row level security;

drop policy if exists "own favorites" on public.favorites;
drop policy if exists "shared favorites" on public.favorites;
create policy "shared favorites" on public.favorites
  for all to authenticated using (true) with check (true);

grant select, insert, delete on public.favorites to authenticated;

-- Searchable ingredient text (lowercase), kept in sync by a trigger
alter table public.recipes add column if not exists ingredients_text text;

create or replace function public.recipes_set_ingredients_text() returns trigger
language plpgsql as $$
begin
  new.ingredients_text := (
    select lower(string_agg(i->>'text', ' | '))
    from jsonb_array_elements(coalesce(new.data->'ingredients', '[]'::jsonb)) g,
         jsonb_array_elements(coalesce(g->'items', '[]'::jsonb)) i);
  return new;
end $$;

drop trigger if exists recipes_ingredients_text on public.recipes;
create trigger recipes_ingredients_text before insert or update of data on public.recipes
  for each row execute function public.recipes_set_ingredients_text();

update public.recipes set data = data where ingredients_text is null;
