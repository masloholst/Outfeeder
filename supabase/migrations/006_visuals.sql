-- Pictures kept in the Visual section for breaking down, apart from Inspo.
-- Their files are in the outfits bucket, under the owner's folder like every other picture.
create table if not exists public.visuals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete restrict,
  image_path text not null,
  created_at timestamptz not null default now()
);

alter table public.visuals enable row level security;

drop policy if exists "visuals_owner_all" on public.visuals;
create policy "visuals_owner_all" on public.visuals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists visuals_user_project_idx on public.visuals (user_id, project_id);
