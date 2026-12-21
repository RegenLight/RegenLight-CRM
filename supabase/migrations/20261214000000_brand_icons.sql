-- ─────────────────────────────────────────────────────────────────────────────
-- Tab icons (favicons) the owner can change from Settings → Business → Branding.
--   • "brand" bucket: public, so browsers, the client link and link previews can load them.
--     Only the owner and admins add, replace or remove files.
--   • Their links live in business_settings.branding (favicon_light, favicon_dark, touch_icon).
--   • public_brand(): just those links, for the client link page (signed out).
-- ─────────────────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand', 'brand', true, 1048576, array['image/png'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/png'];

create policy "Admins see brand files" on storage.objects
  for select to authenticated
  using (bucket_id = 'brand' and public.is_admin());
create policy "Admins add brand files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'brand' and public.is_admin());
create policy "Admins replace brand files" on storage.objects
  for update to authenticated
  using (bucket_id = 'brand' and public.is_admin());
create policy "Admins remove brand files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'brand' and public.is_admin());

create or replace function public.public_brand()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'favicon_light', b.branding->>'favicon_light',
    'favicon_dark', b.branding->>'favicon_dark',
    'touch_icon', b.branding->>'touch_icon'
  )
  from public.business_settings b
  where b.id
  limit 1
$$;

revoke execute on function public.public_brand() from public;
grant execute on function public.public_brand() to anon, authenticated;
