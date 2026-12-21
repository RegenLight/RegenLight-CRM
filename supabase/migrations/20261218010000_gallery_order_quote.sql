-- The gallery, round 2.
--
--   gallery_rank (appointments) and rank (gallery_projects)   the order you drag the cars into in
--                       Marketing → Gallery; the page shows that order. Anything new (a job just finished, a project just added) goes on top until you move it.
--   set_gallery_order(items)   saves that order: [{ "kind": "job" | "project", "id": "<uuid>" }, …].
--   appointments.came_from     where a request came from when it wasn't the website form:
--                       'gallery' (the quote form on portal.regenlights.com/g) or 'card' (the
--                       business card's QR code, /g/card).
--   gallery_booking(booking)   the gallery's quote form: the same create_booking as the website
--                       (same checks, same "new request" email), then tags where it came from.
--   public_gallery             now also gives the prices, the Terms link and the address-lookup key for the quote form,
--                       and keeps your order.

alter table public.appointments
  add column if not exists gallery_rank int,
  add column if not exists came_from text check (came_from is null or came_from in ('gallery', 'card'));
alter table public.gallery_projects
  add column if not exists rank int;

-- ── Saving the order ────────────────────────────────────────────────────────
create or replace function public.set_gallery_order(p_items jsonb)
returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  e jsonb;
  i int := 0;
begin
  if not public.is_staff() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then
    raise exception 'invalid_order' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    if e ->> 'kind' = 'job' then
      update public.appointments set gallery_rank = i where id = (e ->> 'id')::uuid;
    elsif e ->> 'kind' = 'project' then
      update public.gallery_projects set rank = i where id = (e ->> 'id')::uuid;
    end if;
  end loop;
end $$;
revoke all on function public.set_gallery_order(jsonb) from public, anon;
grant execute on function public.set_gallery_order(jsonb) to authenticated;

-- ── The quote form on the gallery page ──────────────────────────────────────
create or replace function public.gallery_booking(p_booking jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  r jsonb;
  v_from text := case when p_booking ->> 'from' = 'card' then 'card' else 'gallery' end;
begin
  r := public.create_booking(p_booking);
  if coalesce(r ->> 'ok', '') = 'true' and not (r ? 'duplicate') then
    update public.appointments set came_from = v_from where id = (r ->> 'id')::uuid;
  end if;
  return r;
end $$;
revoke all on function public.gallery_booking(jsonb) from public;
grant execute on function public.gallery_booking(jsonb) to anon, authenticated;

-- ── What the gallery page shows ─────────────────────────────────────────────
create or replace function public.public_gallery(p_token text default null)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.business_settings;
  a public.appointments;
  v public.vehicles;
  v_hi jsonb;
begin
  select * into s from public.business_settings where id;
  if p_token ~ '^[0-9a-f]{32}$' then
    select * into a from public.appointments where share_token = p_token and status not in ('cancelled', 'no_show');
    if found then
      select * into v from public.vehicles where id = a.vehicle_id;
      v_hi := jsonb_build_object(
        'first_name', split_part(trim(a.contact_name), ' ', 1),
        'year', v.year, 'make', v.make, 'model', v.model, 'tier', v.tier,
        'starts_at', public.iso_utc(a.starts_at),
        'upcoming', a.status <> 'completed' and a.starts_at > now()
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'hi', v_hi,
    'business', jsonb_build_object(
      'name', s.business_name,
      'phone', s.business_phone,
      'website', s.website,
      'timezone', s.timezone,
      'booking', s.booking_enabled,
      'horizon_days', s.horizon_days,
      'prices', jsonb_build_object('standard', s.standard_price_cents, 'premium', s.premium_price_cents, 'fog', s.fog_price_cents),
      'terms_url', s.branding ->> 'terms_url',
      -- the browser key for address suggestions (the website form ships it too; keep it
      -- restricted to your domains in Google Cloud)
      'google_key', nullif(s.booking ->> 'google_api_key', '')
    ),
    'items', coalesce((
      select jsonb_agg(item - 'rank' - 'sort' order by (item ->> 'rank')::int nulls first, item ->> 'sort' desc)
      from (
        select item from (
          -- Finished jobs from the CRM
          select jsonb_build_object(
            'rank', j.gallery_rank,
            'sort', coalesce(j.completed_at, j.starts_at),
            'year', vj.year, 'make', vj.make, 'model', vj.model, 'tier', vj.tier,
            'city', public.address_place(j.service_address) ->> 'city',
            'done', to_char(coalesce(j.completed_at, j.starts_at) at time zone s.timezone, 'YYYY-MM-DD'),
            'cover', j.cover_side,
            'photos', (select jsonb_agg(jsonb_build_object('side', p.side, 'kind', p.kind, 'path', p.path))
                       from public.job_photos p where p.appointment_id = j.id)
          ) as item
          from public.appointments j
          left join public.vehicles vj on vj.id = j.vehicle_id
          where j.status = 'completed' and not j.gallery_hidden
            and exists (select 1 from public.job_photos p where p.appointment_id = j.id
                        group by p.side having count(distinct p.kind) = 2)
          union all
          -- Past projects added by hand
          select jsonb_build_object(
            'rank', g.rank,
            'sort', coalesce(g.done_on::timestamptz, g.created_at),
            'year', g.year, 'make', g.make, 'model', g.model, 'tier', g.tier,
            'city', g.city,
            'done', to_char(coalesce(g.done_on, g.created_at::date), 'YYYY-MM-DD'),
            'cover', coalesce((select e ->> 'side' from jsonb_array_elements(g.photos) e where e ->> 'kind' = 'after' order by e ->> 'side' limit 1), 'driver'),
            'photos', g.photos
          )
          from public.gallery_projects g
          where not g.hidden
            and exists (select 1 from jsonb_array_elements(g.photos) e
                        group by e ->> 'side' having count(distinct e ->> 'kind') = 2)
        ) all_items
        order by (item ->> 'rank')::int nulls first, item ->> 'sort' desc
        limit 200
      ) ordered
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.public_gallery(text) from public;
grant execute on function public.public_gallery(text) to anon, authenticated;
