-- ─────────────────────────────────────────────────────────────────────────────
-- Add-ons sold on site: Fog Lights and Emblem, each its own price (Settings → Services).
--   • appointments.add_ons: what was added after booking, [{ key, cents, onsite, at, by }].
--     price_cents stays the job's full total, add-ons included, so everything that reads
--     the price (Money, payment, receipts) keeps working.
--   • Fog Lights added on site also turns the job into 'headfog' (its checklist step shows).
--   • set_job_add_on(): the team adds or removes one, until the job is paid.
--   • public_job(): lists the add-ons for the client's link, flagged when added on site.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.business_settings
  add column if not exists emblem_price_cents int not null default 3000 check (emblem_price_cents >= 0);

alter table public.appointments
  add column if not exists add_ons jsonb not null default '[]'::jsonb
  check (jsonb_typeof(add_ons) = 'array');

create or replace function public.set_job_add_on(p_job uuid, p_key text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a public.appointments;
  s public.business_settings;
  v_have jsonb;
  v_cents int;
begin
  if not public.is_staff() then
    raise exception 'Only the team can change a job.' using errcode = '42501';
  end if;
  if p_key not in ('fog', 'emblem') then
    raise exception 'Unknown add-on.' using errcode = '22023';
  end if;
  select * into a from public.appointments where id = p_job for update;
  if not found then
    raise exception 'That job isn’t there any more.' using errcode = 'P0002';
  end if;
  if a.paid_at is not null then
    raise exception 'This job is already paid. Undo the payment first.' using errcode = '22023';
  end if;
  if a.status not in ('scheduled', 'confirmed', 'in_progress', 'completed') then
    raise exception 'This job is closed.' using errcode = '22023';
  end if;
  select * into s from public.business_settings where id;
  select e into v_have from jsonb_array_elements(a.add_ons) e where e->>'key' = p_key limit 1;

  if p_on then
    if v_have is not null or (p_key = 'fog' and a.service = 'headfog') then
      return; -- already on the job
    end if;
    v_cents := case p_key when 'fog' then s.fog_price_cents else s.emblem_price_cents end;
    update public.appointments
       set add_ons = add_ons || jsonb_build_array(jsonb_build_object(
             'key', p_key, 'cents', v_cents, 'onsite', true,
             'at', public.iso_utc(now()), 'by', auth.uid())),
           price_cents = price_cents + v_cents,
           service = case when p_key = 'fog' then 'headfog' else service end
     where id = a.id;
  else
    if v_have is null then
      return; -- booked with it (or never had it): nothing added here to take off
    end if;
    update public.appointments
       set add_ons = coalesce((select jsonb_agg(e) from jsonb_array_elements(add_ons) e where e->>'key' <> p_key), '[]'::jsonb),
           price_cents = greatest(0, price_cents - coalesce((v_have->>'cents')::int, 0)),
           service = case when p_key = 'fog' then 'head' else service end
     where id = a.id;
  end if;
end $$;

revoke execute on function public.set_job_add_on(uuid, text, boolean) from public, anon;
grant execute on function public.set_job_add_on(uuid, text, boolean) to authenticated;

-- The client's link: same as before, plus job.add_ons.
create or replace function public.public_job(p_token text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  a public.appointments;
  v public.vehicles;
  s public.business_settings;
  v_fog int := 0;
  v_done timestamptz;
  v_place jsonb;
  v_add jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  select * into a from public.appointments where share_token = p_token;
  if not found or a.status in ('cancelled', 'no_show') then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if a.status <> 'completed' and not public.is_staff() then
    return jsonb_build_object('ok', false, 'error', 'not_ready');
  end if;
  select * into v from public.vehicles where id = a.vehicle_id;
  select * into s from public.business_settings where id;
  v_done := coalesce(a.completed_at, a.starts_at);
  v_place := public.address_place(a.service_address);

  -- Every add-on with its price: fog booked online first, then what was added on site.
  v_add := coalesce((
    select jsonb_agg(jsonb_build_object('key', e->>'key', 'cents', (e->>'cents')::int, 'onsite', coalesce((e->>'onsite')::boolean, false)))
    from jsonb_array_elements(a.add_ons) e
  ), '[]'::jsonb);
  if a.service = 'headfog' and not exists (select 1 from jsonb_array_elements(a.add_ons) e where e->>'key' = 'fog') then
    v_add := jsonb_build_array(jsonb_build_object('key', 'fog', 'cents', least(s.fog_price_cents, a.price_cents), 'onsite', false)) || v_add;
  end if;
  select coalesce(sum((e->>'cents')::int) filter (where e->>'key' = 'fog'), 0) into v_fog from jsonb_array_elements(v_add) e;

  return jsonb_build_object(
    'ok', true,
    'preview', a.status <> 'completed',
    'business', jsonb_build_object(
      'name', s.business_name,
      'phone', s.business_phone,
      'email', s.business_email,
      'website', s.website,
      'review_url', s.review_url,
      'tips', coalesce((s.payments ->> 'tips')::boolean, true),
      'tip_presets', coalesce(s.payments ->> 'tip_presets', '15, 20, 25'),
      'methods', coalesce(s.payments -> 'methods', '["card","cash"]'::jsonb),
      'footer', s.branding ->> 'invoice_footer'
    ),
    'job', jsonb_build_object(
      'first_name', split_part(trim(a.contact_name), ' ', 1),
      'vehicle', trim(concat_ws(' ', v.year::text, v.make, v.model)),
      'year', v.year,
      'model', coalesce(v.model, ''),
      'city', v_place ->> 'city',
      'region', v_place ->> 'region',
      'tier', v.tier,
      'service', a.service,
      'price_cents', a.price_cents,
      'fog_cents', v_fog,
      'add_ons', v_add,
      'completed_at', public.iso_utc(v_done),
      'warranty_months', s.warranty_months,
      'warranty_until', to_char((v_done at time zone s.timezone) + make_interval(months => s.warranty_months), 'YYYY-MM-DD'),
      'paid', a.paid_at is not null,
      'paid_cents', a.paid_cents,
      'tip_cents', a.tip_cents,
      'paid_method', a.paid_method,
      'cover_side', a.cover_side
    ),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('side', p.side, 'kind', p.kind, 'path', p.path) order by p.side, p.kind desc)
      from public.job_photos p where p.appointment_id = a.id
    ), '[]'::jsonb)
  );
end $function$;
