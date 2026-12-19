-- FIN4: role-based chat restrictions.
-- Additive/safe for existing data. Run after repair.sql and server-channel-upgrade.sql.

-- Keep existing roles and permissions. This key is opt-in: only roles with
-- deny_send_messages=true are prevented from sending messages.

-- Replace the previous member-only insert policy so RLS enforces the restriction.
drop policy if exists "fin4_messages_insert_members" on public.messages;
drop policy if exists "Users can send messages" on public.messages;

create policy "fin4_messages_insert_members"
on public.messages
for insert
to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1
    from public.channels c
    join public.servers s on s.id = c.server_id
    where c.id = channel_id
      and public.is_server_member(c.server_id)
      and (
        s.owner_id = auth.uid()
        or not public.fin4_has_server_permission(s.id, 'deny_send_messages')
      )
  )
);
