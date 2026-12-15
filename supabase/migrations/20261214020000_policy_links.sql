-- The client's results page links to the policies on the website (Settings → Business → Policy pages).
-- public_job is the add-ons version with three links added to its business object.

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
      'footer', s.branding ->> 'invoice_footer',
      'terms_url', s.branding ->> 'terms_url',
      'cancel_url', s.branding ->> 'cancel_url',
      'privacy_url', s.branding ->> 'privacy_url'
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
