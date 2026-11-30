-- The look of proposals: a cover photo (and any other branding images) in a
-- public bucket the Owner and Admin can upload to. The rest of the branding
-- (Prepared By details, colors) is in app_settings ('proposal_branding').
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "branding: admin upload" on storage.objects;
drop policy if exists "branding: admin delete" on storage.objects;
create policy "branding: admin upload" on storage.objects for insert to authenticated with check (bucket_id = 'branding' and public.is_admin());
create policy "branding: admin delete" on storage.objects for delete to authenticated using (bucket_id = 'branding' and public.is_admin());
