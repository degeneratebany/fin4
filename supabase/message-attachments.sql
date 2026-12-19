-- FIN4: image attachments for chat messages.
-- Safe additive migration: does not delete or rewrite existing messages.
alter table public.messages
  add column if not exists attachment_url text,
  add column if not exists attachment_name text,
  add column if not exists attachment_type text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-attachments', 'message-attachments', true, 8388608,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Only members of the channel's server may upload images to that channel.
drop policy if exists "FIN4 members upload channel images" on storage.objects;
create policy "FIN4 members upload channel images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'message-attachments'
  and array_length(storage.foldername(name), 1) >= 2
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1
    from public.channels c
    where c.id::text = (storage.foldername(name))[1]
      and public.is_server_member(c.server_id)
  )
);

-- Public bucket: image URLs in chat messages can be rendered by every client.
drop policy if exists "FIN4 members delete own channel images" on storage.objects;
create policy "FIN4 members delete own channel images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'message-attachments'
  and (storage.foldername(name))[2] = auth.uid()::text
  and exists (
    select 1
    from public.channels c
    where c.id::text = (storage.foldername(name))[1]
      and public.is_server_member(c.server_id)
  )
);
