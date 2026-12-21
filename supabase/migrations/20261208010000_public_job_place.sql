-- The client's results page shows its before/after slider like the website's: the car
-- ("2013" + "F-150") under the left of the photo, the city ("Danville, CA") under the right.
-- public_job now also returns year, model, city and region (the street is never sent).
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
  v_parts text[];
  v_n int;
  v_city text := '';
  v_region text := '';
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
  if a.service = 'headfog' then v_fog := least(s.fog_price_cents, a.price_cents); end if;
  v_done := coalesce(a.completed_at, a.starts_at);

  -- "284 Casper Pl, San Ramon, CA 94583" -> San Ramon, CA (same reading as the CRM's job list)
  v_parts := array(select trim(p) from unnest(string_to_array(coalesce(a.service_address, ''), ',')) p where trim(p) <> '');
  v_n := coalesce(array_length(v_parts, 1), 0);
  if v_n > 2 then
    v_city := v_parts[v_n - 1];
    v_region := split_part(v_parts[v_n], ' ', 1);
  elsif v_n = 2 then
    v_city := v_parts[2];
  end if;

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
      'city', v_city,
      'region', v_region,
      'tier', v.tier,
      'service', a.service,
      'price_cents', a.price_cents,
      'fog_cents', v_fog,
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
