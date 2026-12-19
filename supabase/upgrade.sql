-- DEPRECATED REFERENCE: this historical upgrade may not match the live schema. In particular, verify messages.sender_id. Do not run blindly.
-- FIN4: обновление политик безопасности и приглашений.
-- Запусти целиком в Supabase SQL Editor ОДИН РАЗ.
-- Существующие таблицы и данные не удаляются.

-- Удаляем старые политики именно этих пяти таблиц, чтобы старые правила
-- не складывались с новыми через OR и не давали неожиданный доступ.
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles','servers','server_members','channels','messages')
  loop
    execute format('drop policy if exists %I on %I.%I',
      p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

alter table public.profiles enable row level security;
alter table public.servers enable row level security;
alter table public.server_members enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;

-- Профили: авторизованные пользователи видят имена участников,
-- каждый может менять только собственный профиль.
create policy "fin4_profiles_read"
on public.profiles for select to authenticated
using (true);

create policy "fin4_profiles_insert_own"
on public.profiles for insert to authenticated
with check (id = auth.uid());

create policy "fin4_profiles_update_own"
on public.profiles for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- Серверы: видны только участникам; создавать может владелец;
-- переименовывать и удалять может только владелец.
create policy "fin4_servers_read_members"
on public.servers for select to authenticated
using (public.is_server_member(id));

create policy "fin4_servers_create_owner"
on public.servers for insert to authenticated
with check (owner_id = auth.uid());

create policy "fin4_servers_update_owner"
on public.servers for update to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

create policy "fin4_servers_delete_owner"
on public.servers for delete to authenticated
using (owner_id = auth.uid());

-- Участники: участники сервера видят состав; вступление выполняется
-- только через защищённую RPC-функцию ниже.
create policy "fin4_members_read"
on public.server_members for select to authenticated
using (user_id = auth.uid() or public.is_server_member(server_id));

-- Каналы: читать могут участники; управлять каналами может владелец сервера.
create policy "fin4_channels_read_members"
on public.channels for select to authenticated
using (public.is_server_member(server_id));

create policy "fin4_channels_create_owner"
on public.channels for insert to authenticated
with check (
  exists (
    select 1 from public.servers s
    where s.id = server_id and s.owner_id = auth.uid()
  )
);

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

create policy "fin4_channels_delete_owner"
on public.channels for delete to authenticated
using (
  exists (
    select 1 from public.servers s
    where s.id = server_id and s.owner_id = auth.uid()
  )
);

-- Сообщения: читать могут участники; отправлять от своего имени;
-- редактировать и удалять только собственные сообщения.
create policy "fin4_messages_read_members"
on public.messages for select to authenticated
using (
  exists (
    select 1
    from public.channels c
    where c.id = channel_id and public.is_server_member(c.server_id)
  )
);

create policy "fin4_messages_insert_members"
on public.messages for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.channels c
    where c.id = channel_id and public.is_server_member(c.server_id)
  )
);

create policy "fin4_messages_update_own"
on public.messages for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "fin4_messages_delete_own"
on public.messages for delete to authenticated
using (user_id = auth.uid());

-- Безопасное вступление по коду: клиент не получает возможность
-- напрямую добавлять себя в произвольные серверы.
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

-- Для realtime DELETE нужен старый id в payload.
alter table public.messages replica identity full;
