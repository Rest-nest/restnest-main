insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guest-guide-photos', 'guest-guide-photos', true, 10485760,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy guest_guide_staff_photo_uploads on storage.objects
for insert to authenticated
with check (
  bucket_id = 'guest-guide-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.admin_user_roles
    where user_id = auth.uid() and role in ('admin', 'super_admin'))
);
