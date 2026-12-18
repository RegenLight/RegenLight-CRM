-- Service areas decide who can book online.
--
-- An address is inside when it names one of the active areas' cities or its ZIP code is on
-- their list. With no active areas set up, every address is inside (nothing is blocked).
-- Outside: the website form tells the customer to text the business for a custom quote, and
-- create_booking refuses it. The team can still book anyone from the CRM.

-- The six cities on the website, and their ZIP codes. Only when no area exists yet.
insert into public.service_areas (name, places, active)
select 'Home area',
       'San Ramon, Danville, Blackhawk, Alamo, Pleasanton, Walnut Creek, '
       || '94582, 94583, 94506, 94526, 94507, 94566, 94588, 94595, 94596, 94597, 94598',
       true
where not exists (select 1 from public.service_areas);

comment on column public.service_areas.places is
  'Cities and ZIP codes, comma separated. Online bookings outside every active area are refused.';

-- Is this address inside an active service area?
create or replace function public.service_area_match(p_address text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_addr text := lower(coalesce(p_address, ''));
  v_places text[];
  v_zip text;
  v_place text;
begin
  select array_agg(lower(btrim(p)))
  into v_places
  from public.service_areas a,
       regexp_split_to_table(coalesce(a.places, ''), '[,;\n]') p
  where a.active and btrim(p) <> '';
  if v_places is null then
    return true;
  end if;
  -- The ZIP: the last 5-digit number after the street ("…, San Ramon, CA 94583, USA").
  if position(',' in v_addr) > 0 then
    select (regexp_match(substr(v_addr, position(',' in v_addr)), '.*\m([0-9]{5})(-[0-9]{4})?\M'))[1] into v_zip;
  end if;
  foreach v_place in array v_places loop
    if v_place ~ '^[0-9]{5}$' then
      if v_zip = v_place then
        return true;
      end if;
    elsif v_addr ~ ('\m' || regexp_replace(v_place, '([^a-z0-9 ])', '\\\1', 'g') || '\M') then
      return true;
    end if;
  end loop;
  return false;
end $$;

revoke execute on function public.service_area_match(text) from public, anon, authenticated;

-- For the booking form: is this address inside, and if not, which cities are.
create or replace function public.service_area_check(p_address text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'ok', public.service_area_match(left(p_address, 300)),
    'cities', (
      select coalesce(jsonb_agg(distinct initcap(btrim(p))), '[]'::jsonb)
      from public.service_areas a,
           regexp_split_to_table(coalesce(a.places, ''), '[,;\n]') p
      where a.active and btrim(p) <> '' and btrim(p) !~ '^[0-9]{5}$'
    ),
    'phone', (select business_phone from public.business_settings where id)
  );
$$;

revoke execute on function public.service_area_check(text) from public;
grant execute on function public.service_area_check(text) to anon, authenticated;

-- create_booking: refuse online bookings outside every area (the team can book anyone).
do $$
declare
  d text := pg_get_functiondef('public.create_booking(jsonb)'::regprocedure);
  marker text := '  v_source := case when v_staff';
begin
  if position('service_area_match' in d) > 0 then
    return;
  end if;
  if position(marker in d) = 0 then
    raise exception 'create_booking changed: add the service area check by hand';
  end if;
  d := replace(d, marker,
    E'  if not v_staff and not public.service_area_match(v_address) then\n'
    || E'    return jsonb_build_object(''ok'', false, ''error'', ''out_of_area'');\n'
    || E'  end if;\n\n' || marker);
  execute d;
end $$;
