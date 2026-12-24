-- Projects: separate sets of outfits, items and categories.
-- Rows without a project_id are the main project, so all existing data stays where it is.
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

alter table public.projects enable row level security;

drop policy if exists "projects_owner_all" on public.projects;
create policy "projects_owner_all" on public.projects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- "on delete restrict": a project that still has photos or items can't be deleted by mistake.
alter table public.categories
  add column if not exists project_id uuid references public.projects(id) on delete restrict;
alter table public.outfits
  add column if not exists project_id uuid references public.projects(id) on delete restrict;
alter table public.items
  add column if not exists project_id uuid references public.projects(id) on delete restrict;

-- Category names are unique within a project instead of across the whole account.
alter table public.categories drop constraint if exists categories_user_id_name_key;
create unique index if not exists categories_user_project_name_key
  on public.categories (user_id, coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), name);

create index if not exists outfits_project_id_idx on public.outfits (project_id);
create index if not exists items_project_id_idx on public.items (project_id);
create index if not exists categories_project_id_idx on public.categories (project_id);
