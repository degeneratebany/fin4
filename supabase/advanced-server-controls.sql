-- FIN4 advanced server controls. Additive migration; preserves existing rows.
-- Run after server-channel-upgrade.sql and role-chat-permissions-upgrade.sql.

create table if not exists public.server_categories (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, server_id)
);

alter table public.channels add column if not exists category_id uuid;
alter table public.channels add column if not exists position integer not null default 0;

-- Migrate legacy text categories into real category rows, then attach channels.
do $$
declare r record; c record; new_id uuid;
begin
  for r in
    select distinct server_id, coalesce(nullif(trim(category), ''), 'ТЕКСТОВЫЕ КАНАЛЫ') as category_name
    from public.channels
  loop
    select id into new_id from public.server_categories
    where server_id = r.server_id and lower(name) = lower(r.category_name) limit 1;
    if new_id is null then
      insert into public.server_categories(server_id, name, position)
      values (r.server_id, r.category_name, 0) returning id into new_id;
    end if;
    update public.channels set category_id = new_id
    where server_id = r.server_id and coalesce(nullif(trim(category), ''), 'ТЕКСТОВЫЕ КАНАЛЫ') = r.category_name
      and category_id is null;
    new_id := null;
  end loop;
end $$;

create table if not exists public.category_role_permissions (
  server_id uuid not null references public.servers(id) on delete cascade,
  category_id uuid not null references public.server_categories(id) on delete cascade,
  role_id uuid not null references public.server_roles(id) on delete cascade,
  allow_permissions jsonb not null default '{}'::jsonb,
  deny_permissions jsonb not null default '{}'::jsonb,
  primary key (category_id, role_id)
);

create table if not exists public.channel_role_permissions (
  server_id uuid not null references public.servers(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  role_id uuid not null references public.server_roles(id) on delete cascade,
  allow_permissions jsonb not null default '{}'::jsonb,
  deny_permissions jsonb not null default '{}'::jsonb,
  primary key (channel_id, role_id)
);

alter table public.server_categories enable row level security;
alter table public.category_role_permissions enable row level security;
alter table public.channel_role_permissions enable row level security;
grant select, insert, update, delete on public.server_categories, public.category_role_permissions, public.channel_role_permissions to authenticated;

-- RLS helpers: explicit deny wins over allow; channel override wins over category; category wins over role default.
create or replace function public.fin4_can_channel(target_server uuid, target_channel uuid, permission_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.servers s where s.id = target_server and s.owner_id = auth.uid()) then true
    when not public.is_server_member(target_server) then false
    when permission_key = 'view_channel' and public.fin4_has_server_permission(target_server, 'manage_channels') then true
    when exists (
      select 1 from public.channel_role_permissions p
      join public.server_member_roles smr on smr.role_id = p.role_id and smr.server_id = p.server_id and smr.user_id = auth.uid()
      where p.server_id = target_server and p.channel_id = target_channel
        and coalesce((p.deny_permissions ->> permission_key)::boolean, false)
    ) then false
    when exists (
      select 1 from public.channel_role_permissions p
      join public.server_member_roles smr on smr.role_id = p.role_id and smr.server_id = p.server_id and smr.user_id = auth.uid()
      where p.server_id = target_server and p.channel_id = target_channel
        and coalesce((p.allow_permissions ->> permission_key)::boolean, false)
    ) then true
    when exists (
      select 1 from public.channels c
      join public.category_role_permissions p on p.category_id = c.category_id and p.server_id = c.server_id
      join public.server_member_roles smr on smr.role_id = p.role_id and smr.server_id = p.server_id and smr.user_id = auth.uid()
      where c.id = target_channel and c.server_id = target_server
        and coalesce((p.deny_permissions ->> permission_key)::boolean, false)
    ) then false
    when exists (
      select 1 from public.channels c
      join public.category_role_permissions p on p.category_id = c.category_id and p.server_id = c.server_id
      join public.server_member_roles smr on smr.role_id = p.role_id and smr.server_id = p.server_id and smr.user_id = auth.uid()
      where c.id = target_channel and c.server_id = target_server
        and coalesce((p.allow_permissions ->> permission_key)::boolean, false)
    ) then true
    when permission_key = 'send_messages' and public.fin4_has_server_permission(target_server, 'deny_send_messages') then false
    when permission_key = 'view_channel' and public.fin4_has_server_permission(target_server, 'deny_view_channel') then false
    else true
  end;
$$;
revoke all on function public.fin4_can_channel(uuid, uuid, text) from public;
grant execute on function public.fin4_can_channel(uuid, uuid, text) to authenticated;

-- Category visibility and management.
drop policy if exists fin4_categories_read on public.server_categories;
create policy fin4_categories_read on public.server_categories for select to authenticated using (
  public.is_server_member(server_id) and (
    exists (select 1 from public.servers s where s.id = server_categories.server_id and s.owner_id = auth.uid())
    or public.fin4_has_server_permission(server_categories.server_id, 'manage_channels')
    or exists (select 1 from public.channels c where c.category_id = server_categories.id and public.fin4_can_channel(server_categories.server_id, c.id, 'view_channel'))
  )
);
drop policy if exists fin4_categories_insert on public.server_categories;
create policy fin4_categories_insert on public.server_categories for insert to authenticated with check (
  exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  or public.fin4_has_server_permission(server_id, 'manage_channels'));
drop policy if exists fin4_categories_update on public.server_categories;
create policy fin4_categories_update on public.server_categories for update to authenticated using (
  exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  or public.fin4_has_server_permission(server_id, 'manage_channels')) with check (
  exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  or public.fin4_has_server_permission(server_id, 'manage_channels'));
drop policy if exists fin4_categories_delete on public.server_categories;
create policy fin4_categories_delete on public.server_categories for delete to authenticated using (
  exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  or public.fin4_has_server_permission(server_id, 'manage_channels'));

-- Permission override tables: members can read; channel managers can edit.
 drop policy if exists fin4_cat_perms_read on public.category_role_permissions;
 create policy fin4_cat_perms_read on public.category_role_permissions for select to authenticated using (public.is_server_member(server_id));
 drop policy if exists fin4_cat_perms_write on public.category_role_permissions;
 create policy fin4_cat_perms_write on public.category_role_permissions for all to authenticated using (
   exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
   or public.fin4_has_server_permission(server_id, 'manage_channels')) with check (
   exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
   or public.fin4_has_server_permission(server_id, 'manage_channels'));
 drop policy if exists fin4_channel_perms_read on public.channel_role_permissions;
 create policy fin4_channel_perms_read on public.channel_role_permissions for select to authenticated using (public.is_server_member(server_id));
 drop policy if exists fin4_channel_perms_write on public.channel_role_permissions;
 create policy fin4_channel_perms_write on public.channel_role_permissions for all to authenticated using (
   exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
   or public.fin4_has_server_permission(server_id, 'manage_channels')) with check (
   exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
   or public.fin4_has_server_permission(server_id, 'manage_channels'));

-- Enforce per-channel send permission in RLS (replace the earlier permissive insert policy).
drop policy if exists fin4_messages_insert_members on public.messages;
drop policy if exists "Users can send messages" on public.messages;
create policy fin4_messages_insert_members on public.messages for insert to authenticated with check (
  sender_id = auth.uid() and exists (
    select 1 from public.channels c where c.id = channel_id
      and public.fin4_can_channel(c.server_id, c.id, 'view_channel')
      and public.fin4_can_channel(c.server_id, c.id, 'send_messages')
  )
);

-- Owner transfer. Password is verified by Supabase Auth reauthentication in the client before this RPC.
create or replace function public.fin4_transfer_server_owner(target_server uuid, target_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Нужно войти в аккаунт.'; end if;
  if target_user = auth.uid() then raise exception 'Ты уже владелец сервера.'; end if;
  if not exists (select 1 from public.servers where id = target_server and owner_id = auth.uid()) then
    raise exception 'Передать сервер может только текущий владелец.';
  end if;
  if not exists (select 1 from public.server_members where server_id = target_server and user_id = target_user) then
    raise exception 'Новый владелец должен быть участником сервера.';
  end if;
  update public.servers set owner_id = target_user where id = target_server;
end;
$$;
revoke all on function public.fin4_transfer_server_owner(uuid, uuid) from public;
grant execute on function public.fin4_transfer_server_owner(uuid, uuid) to authenticated;

-- Safe reorder helper: only a server owner/channel manager can move a channel.
create or replace function public.fin4_move_channel(target_channel uuid, target_category uuid, target_position integer)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid; old_category uuid; old_position integer; new_position integer;
begin
  select server_id, category_id, position into sid, old_category, old_position from public.channels where id = target_channel;
  if sid is null then raise exception 'Канал не найден.'; end if;
  if not (exists (select 1 from public.servers s where s.id = sid and s.owner_id = auth.uid())
    or public.fin4_has_server_permission(sid, 'manage_channels')) then
    raise exception 'Недостаточно прав для перемещения каналов.';
  end if;
  if target_category is not null and not exists (
    select 1 from public.server_categories c where c.id = target_category and c.server_id = sid
  ) then raise exception 'Категория не принадлежит этому серверу.'; end if;
  if old_category is not distinct from target_category then
    select greatest(0, least(target_position, count(*)::integer - 1)) into new_position from public.channels where server_id = sid and category_id is not distinct from target_category;
    if new_position > old_position then
      update public.channels set position = position - 1 where server_id = sid and category_id is not distinct from old_category and id <> target_channel and position > old_position and position <= new_position;
    elsif new_position < old_position then
      update public.channels set position = position + 1 where server_id = sid and category_id is not distinct from old_category and id <> target_channel and position >= new_position and position < old_position;
    end if;
  else
    select greatest(0, least(target_position, count(*)::integer)) into new_position from public.channels where server_id = sid and category_id is not distinct from target_category;
    update public.channels set position = position - 1 where server_id = sid and category_id is not distinct from old_category and id <> target_channel and position > old_position;
    update public.channels set position = position + 1 where server_id = sid and category_id is not distinct from target_category and position >= new_position;
  end if;
  update public.channels set category_id = target_category, position = new_position where id = target_channel;
end;
$$;
revoke all on function public.fin4_move_channel(uuid, uuid, integer) from public;
grant execute on function public.fin4_move_channel(uuid, uuid, integer) to authenticated;

-- Link channels to categories without deleting existing channel rows.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'channels_category_id_fkey') then
    alter table public.channels add constraint channels_category_id_fkey
      foreign key (category_id) references public.server_categories(id) on delete set null;
  end if;
end $$;

-- Make channel visibility enforceable by the database. Replace legacy SELECT policies on these tables.
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname='public' and tablename='channels' and cmd='SELECT' loop
    execute format('drop policy if exists %I on public.channels', p.policyname);
  end loop;
end $$;
drop policy if exists fin4_channels_read_visible on public.channels;
create policy fin4_channels_read_visible on public.channels for select to authenticated
using (public.is_server_member(server_id) and public.fin4_can_channel(server_id, id, 'view_channel'));

do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname='public' and tablename='messages' and cmd='SELECT' loop
    execute format('drop policy if exists %I on public.messages', p.policyname);
  end loop;
end $$;
create policy fin4_messages_read_visible on public.messages for select to authenticated
using (exists (select 1 from public.channels c where c.id = channel_id and public.fin4_can_channel(c.server_id, c.id, 'view_channel')));
