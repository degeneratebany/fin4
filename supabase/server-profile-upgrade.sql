-- FIN4 server profile support. Additive only; existing data is preserved.
alter table public.servers
  add column if not exists avatar_url text;

-- Server images use the existing public avatars bucket under servers/<server_id>/...
drop policy if exists "Server owners can upload server avatars" on storage.objects;
create policy "Server owners can upload server avatars"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = 'servers'
  and exists (
    select 1 from public.servers s
    where s.id::text = (storage.foldername(name))[2]
      and s.owner_id = auth.uid()
  )
);

drop policy if exists "Server owners can delete server avatars" on storage.objects;
create policy "Server owners can delete server avatars"
on storage.objects for delete to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = 'servers'
  and exists (
    select 1 from public.servers s
    where s.id::text = (storage.foldername(name))[2]
      and s.owner_id = auth.uid()
  )
);
