-- FIN4 extended role permissions. Additive migration, no existing rows are deleted.
-- Requires server-channel-upgrade.sql / repair.sql to have created fin4_has_server_permission().

-- Allow users with manage_roles to maintain roles.
drop policy if exists fin4_server_roles_insert_manager on public.server_roles;
create policy fin4_server_roles_insert_manager
on public.server_roles for insert to authenticated
with check (public.fin4_has_server_permission(server_id, 'manage_roles'));

drop policy if exists fin4_server_roles_update_manager on public.server_roles;
create policy fin4_server_roles_update_manager
on public.server_roles for update to authenticated
using (public.fin4_has_server_permission(server_id, 'manage_roles'))
with check (public.fin4_has_server_permission(server_id, 'manage_roles'));

drop policy if exists fin4_server_roles_delete_manager on public.server_roles;
create policy fin4_server_roles_delete_manager
on public.server_roles for delete to authenticated
using (public.fin4_has_server_permission(server_id, 'manage_roles'));

-- Allow role managers to assign/remove roles through the existing secure RPC.
create or replace function public.fin4_set_member_role(target_server uuid, target_user uuid, target_role uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Нужно войти в аккаунт.'; end if;
  if not exists (
    select 1 from public.servers s
    where s.id = target_server and s.owner_id = actor
  ) and not public.fin4_has_server_permission(target_server, 'manage_roles') then
    raise exception 'Недостаточно прав для управления ролями.';
  end if;
  if not exists (
    select 1 from public.server_members sm
    where sm.server_id = target_server and sm.user_id = target_user
  ) then
    raise exception 'Пользователь не состоит в этом сервере.';
  end if;
  if exists (
    select 1 from public.servers s
    where s.id = target_server and s.owner_id = target_user
  ) then
    raise exception 'Нельзя изменить роль владельца сервера.';
  end if;
  delete from public.server_member_roles
  where server_id = target_server and user_id = target_user;
  if target_role is not null then
    if not exists (
      select 1 from public.server_roles sr
      where sr.id = target_role and sr.server_id = target_server
    ) then
      raise exception 'Роль не принадлежит этому серверу.';
    end if;
    insert into public.server_member_roles(server_id, user_id, role_id)
    values (target_server, target_user, target_role);
  end if;
end;
$$;
revoke all on function public.fin4_set_member_role(uuid, uuid, uuid) from public;
grant execute on function public.fin4_set_member_role(uuid, uuid, uuid) to authenticated;

-- Moderators with manage_messages can edit/delete messages from other members.
drop policy if exists fin4_messages_update_moderators on public.messages;
create policy fin4_messages_update_moderators
on public.messages for update to authenticated
using (
  exists (
    select 1 from public.channels c
    where c.id = channel_id
      and public.fin4_has_server_permission(c.server_id, 'manage_messages')
  )
)
with check (
  exists (
    select 1 from public.channels c
    where c.id = channel_id
      and public.fin4_has_server_permission(c.server_id, 'manage_messages')
  )
);

drop policy if exists fin4_messages_delete_moderators on public.messages;
create policy fin4_messages_delete_moderators
on public.messages for delete to authenticated
using (
  exists (
    select 1 from public.channels c
    where c.id = channel_id
      and public.fin4_has_server_permission(c.server_id, 'manage_messages')
  )
);
