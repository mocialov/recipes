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

-- Per-user favourites
create table if not exists public.favorites (
  user_id    uuid    not null default auth.uid() references auth.users(id) on delete cascade,
  recipe_id  integer not null references public.recipes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

alter table public.favorites enable row level security;

drop policy if exists "own favorites" on public.favorites;
create policy "own favorites" on public.favorites
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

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
