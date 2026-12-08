-- The city and state a job was done in, read from its service address, for the client's results
-- page ("2012 PRIUS" · "SAN RAMON, CA"). Handles both shapes the booking form saves:
--   "284 Casper Pl, San Ramon, CA 94583, USA"   (picked from the address suggestions)
--   "284 Casper Pl San Ramon CA 94583"          (typed by hand, no commas)
-- Returns {"city": "", "region": ""} when it can't tell; the page then shows no city.
create or replace function public.address_place(p_address text)
returns jsonb
language plpgsql
immutable
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_addr text;
  v_parts text[];
  v_n int;
  v_tail text;
  v_m text[];
  v_city text := '';
  v_region text := '';
  v_suffix constant text := '(st|street|ave|avenue|rd|road|dr|drive|ct|court|pl|place|ln|lane|blvd|boulevard|way|cir|circle|ter|terrace|pkwy|parkway|hwy|highway|trl|trail|loop|sq|square|plz|plaza|row|path|pt|point|xing|crossing|commons|walk|run|real)';
begin
  v_addr := trim(regexp_replace(coalesce(p_address, ''), ',?\s*(usa|u\.s\.a\.|united states( of america)?)\.?\s*$', '', 'i'));
  if v_addr = '' then
    return jsonb_build_object('city', '', 'region', '');
  end if;
  v_parts := array(select trim(p) from unnest(string_to_array(v_addr, ',')) p where trim(p) <> '');
  v_n := coalesce(array_length(v_parts, 1), 0);

  if v_n >= 3 then
    -- street, city, "ST 12345"
    v_city := v_parts[v_n - 1];
    v_region := split_part(v_parts[v_n], ' ', 1);
  elsif v_n = 2 then
    -- street, "City ST 12345"
    v_m := regexp_match(v_parts[2], '^(.*?)\s+(al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy|dc|california)\.?(\s+\d{5}(-\d{4})?)?$', 'i');
    if v_m is not null then
      v_city := v_m[1];
      v_region := v_m[2];
    else
      v_city := regexp_replace(v_parts[2], '\s+\d{5}(-\d{4})?$', '');
    end if;
  else
    -- No commas: "street City ST 12345". The city is what comes after the last street word.
    v_m := regexp_match(v_addr, '^(.*?)\s+(al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy|dc|california)\.?(\s+\d{5}(-\d{4})?)?$', 'i');
    if v_m is not null then
      v_region := v_m[2];
      v_tail := v_m[1];
    else
      v_tail := regexp_replace(v_addr, '\s+\d{5}(-\d{4})?$', '');
    end if;
    v_m := regexp_match(v_tail, '^.*\m' || v_suffix || '\.?\s+((apt|unit|ste|suite|#)\s*\S+\s+)?(.+)$', 'i');
    if v_m is not null and v_m[4] !~ '\d' then
      v_city := v_m[4];
    end if;
  end if;

  v_region := upper(v_region);
  if v_region = 'CALIFORNIA' then v_region := 'CA'; end if;
  -- A city never has digits in it; if it does, the address wasn't the shape we thought.
  if v_city ~ '\d' then v_city := ''; end if;
  if trim(v_city) = '' then v_region := ''; end if; -- a state alone isn't worth showing
  return jsonb_build_object('city', initcap(trim(v_city)), 'region', v_region);
end $function$;

revoke all on function public.address_place(text) from public;
