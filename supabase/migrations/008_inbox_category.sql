-- A picture sent to the inbox can say which Visual category it belongs to (for PesaDrama: its theme).
begin;
alter table public.visual_inbox add column if not exists category text not null default '' check (char_length(category) <= 100);
drop function if exists public.send_to_visual_inbox(uuid, text, text, text);
create or replace function public.send_to_visual_inbox(p_token uuid, p_name text, p_mime text, p_data text, p_category text default '')
returns void language plpgsql security definer set search_path = ''
as $$
declare owner uuid;
begin
  select user_id into owner from public.inbox_tokens where token = p_token;
  if owner is null then raise exception 'unknown token'; end if;
  if (select count(*) from public.visual_inbox where user_id = owner) >= 60 then raise exception 'inbox is full'; end if;
  insert into public.visual_inbox (user_id, name, mime, data, category) values (owner, left(coalesce(p_name, ''), 200), p_mime, p_data, left(btrim(coalesce(p_category, '')), 100));
end
$$;
revoke all on function public.send_to_visual_inbox(uuid, text, text, text, text) from public;
grant execute on function public.send_to_visual_inbox(uuid, text, text, text, text) to anon, authenticated;
commit;
