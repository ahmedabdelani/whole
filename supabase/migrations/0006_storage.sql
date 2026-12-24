-- 0006_storage.sql — buckets and their policies
insert into storage.buckets (id, name, public)
values ('lesson-videos', 'lesson-videos', false)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public)
values ('lesson-images', 'lesson-images', true)
on conflict (id) do update set public = true;

-- videos: the coach writes, a client with paid access reads, nobody gets a public URL
create policy videos_read on storage.objects for select to authenticated
  using (bucket_id = 'lesson-videos' and (public.is_coach() or public.has_paid_access()));
create policy videos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'lesson-videos' and public.is_coach());
create policy videos_update on storage.objects for update to authenticated
  using (bucket_id = 'lesson-videos' and public.is_coach());
create policy videos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'lesson-videos' and public.is_coach());

-- images: public read, coach writes
create policy images_read on storage.objects for select using (bucket_id = 'lesson-images');
create policy images_write on storage.objects for insert to authenticated
  with check (bucket_id = 'lesson-images' and public.is_coach());
create policy images_update on storage.objects for update to authenticated
  using (bucket_id = 'lesson-images' and public.is_coach());
create policy images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'lesson-images' and public.is_coach());
