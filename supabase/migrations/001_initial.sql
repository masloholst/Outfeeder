create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique(user_id, name)
);

create table if not exists public.outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  image_path text not null,
  status text not null default 'outfits' check (status in ('outfits', 'in_progress', 'analyzed')),
  sort_order integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_outfit_id uuid not null references public.outfits(id) on delete restrict,
  category_id uuid not null references public.categories(id) on delete restrict,
  image_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.categories enable row level security;
alter table public.outfits enable row level security;
alter table public.items enable row level security;

create policy "categories_owner_all" on public.categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "outfits_owner_all" on public.outfits
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "items_owner_all" on public.items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('outfits', 'outfits', false), ('item-crops', 'item-crops', false)
on conflict (id) do update set public = excluded.public;

create policy "outfits_storage_owner_all" on storage.objects
  for all using (
    bucket_id = 'outfits'
    and (storage.foldername(name))[1] = auth.uid()::text
  ) with check (
    bucket_id = 'outfits'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "crop_storage_owner_all" on storage.objects
  for all using (
    bucket_id = 'item-crops'
    and (storage.foldername(name))[1] = auth.uid()::text
  ) with check (
    bucket_id = 'item-crops'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
