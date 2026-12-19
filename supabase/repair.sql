-- REVIEW BEFORE USE: compare every policy/function below with the live Supabase database before running. Do not run blindly on production.
-- FIN4 repair for the EXISTING schema.
-- Confirmed columns: messages.sender_id (NOT user_id).
-- Run once in Supabase SQL Editor. Does not drop tables or delete existing data.

-- Server owner permissions.
drop policy if exists "fin4_servers_delete_owner" on public.servers;
create policy "fin4_servers_delete_owner"
on public.servers for delete to authenticated
using (owner_id = auth.uid());

-- Channel management by the server owner.
drop policy if exists "fin4_channels_create_owner" on public.channels;
create policy "fin4_channels_create_owner"
on public.channels for insert to authenticated
with check (
  exists (
    select 1 from public.servers s
    where s.id = server_id and s.owner_id = auth.uid()
  )
);

drop policy if exists "fin4_channels_update_owner" on public.channels;
create policy "fin4_channels_update_owner"
on public.channels for update to authenticated
using (
  exists (
    select 1 from public.servers s
    where s.id = server_id and s.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.servers s
    where s.id = server_id and s.owner_id = auth.uid()
  )
);

drop policy if exists "fin4_channels_delete_owner" on public.channels;
create policy "fin4_channels_delete_owner"
on public.channels for delete to authenticated
using (
  exists (
    select 1 from public.servers s
    where s.id = server_id and s.owner_id = auth.uid()
  )
);

-- Messages use sender_id in this project's actual schema.
drop policy if exists "fin4_messages_read_members" on public.messages;
create policy "fin4_messages_read_members"
on public.messages for select to authenticated
using (
  exists (
    select 1 from public.channels c
    where c.id = channel_id and public.is_server_member(c.server_id)
  )
);

drop policy if exists "fin4_messages_insert_members" on public.messages;
create policy "fin4_messages_insert_members"
on public.messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.channels c
    where c.id = channel_id and public.is_server_member(c.server_id)
  )
);

drop policy if exists "fin4_messages_update_own" on public.messages;
create policy "fin4_messages_update_own"
on public.messages for update to authenticated
using (sender_id = auth.uid())
with check (sender_id = auth.uid());

drop policy if exists "fin4_messages_delete_own" on public.messages;
create policy "fin4_messages_delete_own"
on public.messages for delete to authenticated
using (sender_id = auth.uid());

-- Profiles: members can see display names; users can create/update only their own row.
drop policy if exists "fin4_profiles_read" on public.profiles;
create policy "fin4_profiles_read"
on public.profiles for select to authenticated
using (true);

drop policy if exists "fin4_profiles_insert_own" on public.profiles;
create policy "fin4_profiles_insert_own"
on public.profiles for insert to authenticated
with check (id = auth.uid());

-- Profile owner may update their own display name/avatar.
drop policy if exists "fin4_profiles_update_own" on public.profiles;
create policy "fin4_profiles_update_own"
on public.profiles for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- Secure invite join RPC. The client cannot directly add arbitrary memberships.
create or replace function public.join_server_by_invite(invite_code_input text)
returns setof public.servers
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.servers;
  joining_user uuid;
begin
  joining_user := auth.uid();
  if joining_user is null then
    raise exception 'Нужно войти в аккаунт.';
  end if;

  select s.* into target
  from public.servers s
  where s.invite_code = invite_code_input
  limit 1;

  if not found then
    raise exception 'Приглашение не найдено или недействительно.';
  end if;

  insert into public.server_members (server_id, user_id)
  values (target.id, joining_user)
  on conflict (server_id, user_id) do nothing;

  return next target;
end;
$$;

revoke all on function public.join_server_by_invite(text) from public;
grant execute on function public.join_server_by_invite(text) to authenticated;

-- Include old row values in Realtime DELETE payloads.
alter table public.messages replica identity full;
