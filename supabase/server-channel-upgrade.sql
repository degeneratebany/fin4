-- FIN4 server/channel upgrade. Safe additive migration for the existing project.
-- Does not drop tables or delete existing data. Run once in Supabase SQL Editor.

-- 1) Channel categories. Existing channels receive the default category.
alter table public.channels
  add column if not exists category text not null default 'ТЕКСТОВЫЕ КАНАЛЫ';

-- 2) Custom server roles and member assignments.
create table if not exists public.server_roles (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 32),
  color text not null default '#8b80ff',
  permissions jsonb not null default '{"manage_channels": false, "manage_members": false}'::jsonb,
  created_at timestamptz not null default now(),
  unique (id, server_id),
  unique (server_id, name)
);

create table if not exists public.server_member_roles (
  server_id uuid not null,
  user_id uuid not null,
  role_id uuid not null,
  assigned_at timestamptz not null default now(),
  primary key (server_id, user_id, role_id),
  foreign key (server_id, user_id)
    references public.server_members(server_id, user_id) on delete cascade,
  foreign key (role_id, server_id)
    references public.server_roles(id, server_id) on delete cascade
);

alter table public.server_roles enable row level security;
alter table public.server_member_roles enable row level security;
revoke all on table public.server_roles, public.server_member_roles from anon;
grant select, insert, update, delete on table public.server_roles, public.server_member_roles to authenticated;

-- 3) Permission helper. Role permissions are checked in the database, not just in the UI.
create or replace function public.fin4_has_server_permission(sid uuid, permission_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.server_member_roles smr
    join public.server_roles sr
      on sr.id = smr.role_id and sr.server_id = smr.server_id
    where smr.server_id = sid
      and smr.user_id = auth.uid()
      and sr.permissions @> jsonb_build_object(permission_key, true)
  );
$$;

revoke all on function public.fin4_has_server_permission(uuid, text) from public;
grant execute on function public.fin4_has_server_permission(uuid, text) to authenticated;

-- Roles are visible to server members; only the owner can create/edit/remove roles.
drop policy if exists fin4_server_roles_read on public.server_roles;
create policy fin4_server_roles_read
on public.server_roles for select to authenticated
using (public.is_server_member(server_id));

drop policy if exists fin4_server_roles_insert_owner on public.server_roles;
create policy fin4_server_roles_insert_owner
on public.server_roles for insert to authenticated
with check (exists (
  select 1 from public.servers s
  where s.id = server_id and s.owner_id = auth.uid()
));

drop policy if exists fin4_server_roles_update_owner on public.server_roles;
create policy fin4_server_roles_update_owner
on public.server_roles for update to authenticated
using (exists (
  select 1 from public.servers s
  where s.id = server_id and s.owner_id = auth.uid()
))
with check (exists (
  select 1 from public.servers s
  where s.id = server_id and s.owner_id = auth.uid()
));

drop policy if exists fin4_server_roles_delete_owner on public.server_roles;
create policy fin4_server_roles_delete_owner
on public.server_roles for delete to authenticated
using (exists (
  select 1 from public.servers s
  where s.id = server_id and s.owner_id = auth.uid()
));

-- Role assignments are visible to members and manageable by the server owner.
drop policy if exists fin4_member_roles_read on public.server_member_roles;
create policy fin4_member_roles_read
on public.server_member_roles for select to authenticated
using (public.is_server_member(server_id));

drop policy if exists fin4_member_roles_insert_owner on public.server_member_roles;
create policy fin4_member_roles_insert_owner
on public.server_member_roles for insert to authenticated
with check (exists (
  select 1 from public.servers s
  where s.id = server_id and s.owner_id = auth.uid()
));

drop policy if exists fin4_member_roles_delete_owner on public.server_member_roles;
create policy fin4_member_roles_delete_owner
on public.server_member_roles for delete to authenticated
using (exists (
  select 1 from public.servers s
  where s.id = server_id and s.owner_id = auth.uid()
));

-- 4) Let the owner OR a member with manage_channels manage channels.
drop policy if exists fin4_channels_create_owner on public.channels;
drop policy if exists fin4_channels_update_owner on public.channels;
drop policy if exists fin4_channels_delete_owner on public.channels;

create policy fin4_channels_create_owner
on public.channels for insert to authenticated
with check (
  exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  or public.fin4_has_server_permission(server_id, 'manage_channels')
);

create policy fin4_channels_update_owner
on public.channels for update to authenticated
using (
  exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  or public.fin4_has_server_permission(server_id, 'manage_channels')
)
with check (
  exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  or public.fin4_has_server_permission(server_id, 'manage_channels')
);

create policy fin4_channels_delete_owner
on public.channels for delete to authenticated
using (
  exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  or public.fin4_has_server_permission(server_id, 'manage_channels')
);

-- 5) Secure member-management and invite functions.
create or replace function public.fin4_kick_member(target_server uuid, target_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Нужно войти в аккаунт.'; end if;
  if target_user = actor then raise exception 'Чтобы выйти, используй команду выхода из сервера.'; end if;
  if not exists (select 1 from public.servers s where s.id = target_server and s.owner_id = actor)
     and not public.fin4_has_server_permission(target_server, 'manage_members') then
    raise exception 'Недостаточно прав для управления участниками.';
  end if;
  if exists (select 1 from public.servers s where s.id = target_server and s.owner_id = target_user) then
    raise exception 'Нельзя исключить владельца сервера.';
  end if;
  delete from public.server_members
  where server_id = target_server and user_id = target_user;
  if not found then raise exception 'Участник не найден на этом сервере.'; end if;
end;
$$;

create or replace function public.fin4_leave_server(target_server uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Нужно войти в аккаунт.'; end if;
  if exists (select 1 from public.servers s where s.id = target_server and s.owner_id = actor) then
    raise exception 'Владелец не может покинуть сервер. Сначала передай владение или удали сервер.';
  end if;
  delete from public.server_members
  where server_id = target_server and user_id = actor;
  if not found then raise exception 'Ты уже не состоишь в этом сервере.'; end if;
end;
$$;

create or replace function public.fin4_regenerate_invite(target_server uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_code text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.servers s where s.id = target_server and s.owner_id = auth.uid()
  ) then
    raise exception 'Только владелец может обновить приглашение.';
  end if;
  new_code := replace(gen_random_uuid()::text, '-', '');
  update public.servers set invite_code = new_code where id = target_server;
  return new_code;
end;
$$;

revoke all on function public.fin4_kick_member(uuid, uuid) from public;
revoke all on function public.fin4_leave_server(uuid) from public;
revoke all on function public.fin4_regenerate_invite(uuid) from public;
grant execute on function public.fin4_kick_member(uuid, uuid) to authenticated;
grant execute on function public.fin4_leave_server(uuid) to authenticated;
grant execute on function public.fin4_regenerate_invite(uuid) to authenticated;

-- 6) Atomically replace a member's single selected role (owner only).
create or replace function public.fin4_set_member_role(target_server uuid, target_user uuid, target_role uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.servers s where s.id = target_server and s.owner_id = auth.uid()
  ) then
    raise exception 'Только владелец может назначать роли.';
  end if;
  if not exists (
    select 1 from public.server_members sm
    where sm.server_id = target_server and sm.user_id = target_user
  ) then
    raise exception 'Пользователь не состоит в этом сервере.';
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

-- 7) Add channels to Realtime only if they are not already published.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'channels'
  ) then
    execute 'alter publication supabase_realtime add table public.channels';
  end if;
end;
$$;
