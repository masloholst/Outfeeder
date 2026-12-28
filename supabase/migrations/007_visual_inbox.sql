-- An inbox for pictures made elsewhere (PesaDrama, ComfyUI). They are sent with a secret token,
-- wait here, and the owner's app moves them into Visual the next time it opens.
begin;
create table if not exists public.inbox_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token uuid not null unique default gen_random_uuid()
);
alter table public.inbox_tokens enable row level security;
-- No policies: nobody reads tokens through the API.

create table if not exists public.visual_inbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 200),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  data text not null check (char_length(data) <= 8000000),
  created_at timestamptz not null default now()
);
alter table public.visual_inbox enable row level security;
drop policy if exists "visual_inbox_owner_read" on public.visual_inbox;
drop policy if exists "visual_inbox_owner_delete" on public.visual_inbox;
create policy "visual_inbox_owner_read" on public.visual_inbox for select to authenticated using ((select auth.uid()) = user_id);
create policy "visual_inbox_owner_delete" on public.visual_inbox for delete to authenticated using ((select auth.uid()) = user_id);
create index if not exists visual_inbox_user_idx on public.visual_inbox (user_id);

create or replace function public.send_to_visual_inbox(p_token uuid, p_name text, p_mime text, p_data text)
returns void language plpgsql security definer set search_path = ''
as $$
declare owner uuid;
begin
  select user_id into owner from public.inbox_tokens where token = p_token;
  if owner is null then raise exception 'unknown token'; end if;
  if (select count(*) from public.visual_inbox where user_id = owner) >= 60 then raise exception 'inbox is full'; end if;
  insert into public.visual_inbox (user_id, name, mime, data) values (owner, left(coalesce(p_name, ''), 200), p_mime, p_data);
end
$$;
revoke all on function public.send_to_visual_inbox(uuid, text, text, text) from public;
grant execute on function public.send_to_visual_inbox(uuid, text, text, text) to anon, authenticated;
commit;
