-- ─────────────────────────────────────────────────────────────────────────────
-- Regen Light: online booking (website form + CRM "+" button)
--
-- What this adds
--   • Settings: the window appointments may start in, crews (how many jobs can run at once),
--     slot spacing, notice, job lengths and prices, blackout days.
--   • Customers, vehicles and appointments (each with the day and time it starts).
--   • Three functions the public form may call, and nothing else:
--       get_availability   open times per day, from hours, blackouts, bookings and crews
--       create_booking     validates and saves a booking at a free start time (no double booking)
--       attach_booking_photo  links the optional headlight photo after it's uploaded
--   • A private storage bucket for those photos.
--
-- Security model
--   • The website uses the project's publishable (anon) key. Anonymous visitors cannot read
--     or write any table directly (row level security on, no anon policies, privileges revoked).
--     They can only call the functions above, which check everything they're given.
--   • Signed-in staff (rows in staff_members) can read and manage everything.
--   • Run in the Supabase SQL editor or with `supabase db push`. Safe to run once on a new
--     project; it does not touch any existing table.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Settings ────────────────────────────────────────────────────────────────

create table public.business_settings (
  id boolean primary key default true check (id), -- exactly one row
  timezone text not null default 'America/Los_Angeles',
  slot_interval_minutes int not null default 60 check (slot_interval_minutes between 15 and 240),
  min_notice_minutes int not null default 120 check (min_notice_minutes between 0 and 20160),
  horizon_days int not null default 60 check (horizon_days between 1 and 365),
  crews int not null default 2 check (crews between 1 and 50),
  standard_minutes int not null default 90 check (standard_minutes between 15 and 600),
  premium_minutes int not null default 120 check (premium_minutes between 15 and 600),
  fog_minutes int not null default 30 check (fog_minutes between 0 and 300),
  standard_price_cents int not null default 14900 check (standard_price_cents >= 0),
  premium_price_cents int not null default 26900 check (premium_price_cents >= 0),
  fog_price_cents int not null default 3000 check (fog_price_cents >= 0),
  updated_at timestamptz not null default now()
);
comment on table public.business_settings is
  'One row. Start windows live in business_hours; days off in blackout_dates.';

-- When appointments may START on each weekday (not phone hours: a job that starts at the
-- last start time may run past it). A weekday without a row takes no appointments.
-- 0 = Sunday … 6 = Saturday (Postgres extract(dow)).
create table public.business_hours (
  weekday smallint primary key check (weekday between 0 and 6),
  first_start time not null,
  last_start time not null,
  check (last_start >= first_start)
);

create table public.blackout_dates (
  day date primary key,
  reason text
);

-- ── People, vehicles, appointments ──────────────────────────────────────────

create table public.staff_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role text not null default 'staff' check (role in ('owner', 'staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone_digits text not null unique check (phone_digits ~ '^[0-9]{10}$'),
  email text,
  address text,
  preferred_contact text check (preferred_contact in ('text', 'call', 'email')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  year int check (year between 1950 and 2100),
  make text not null,
  model text not null,
  tier text not null check (tier in ('standard', 'premium')),
  created_at timestamptz not null default now()
);
create index vehicles_customer_idx on public.vehicles (customer_id);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique, -- sent by the form; a retried submit can't double book
  source text not null check (source in ('website', 'crm')),
  status text not null check (status in
    ('scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show')),
  customer_id uuid not null references public.customers (id),
  vehicle_id uuid not null references public.vehicles (id),
  service text not null check (service in ('head', 'headfog')),
  lens_condition text check (lens_condition in ('hazy', 'cloudy', 'severe')),
  price_cents int not null check (price_cents >= 0), -- from business_settings
  quoted_price_cents int, -- what the form showed the customer
  duration_minutes int not null check (duration_minutes between 15 and 900),
  starts_at timestamptz not null, -- the start time the customer picked
  -- what the customer typed, as typed (the customer row may hold older details)
  contact_name text not null,
  contact_phone text not null,
  contact_email text not null,
  service_address text not null,
  preferred_contact text not null check (preferred_contact in ('text', 'call', 'email')),
  photo_path text,
  photo_token uuid default gen_random_uuid(), -- one-time permission to upload the photo
  created_by uuid references auth.users (id),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index appointments_active_starts_idx on public.appointments (starts_at)
  where status in ('scheduled', 'confirmed', 'in_progress');
create index appointments_customer_idx on public.appointments (customer_id);
create index appointments_phone_recent_idx on public.appointments (contact_phone, created_at);

-- Statuses that hold a crew for their time
create or replace function public.holds_crew(p_status text)
returns boolean language sql immutable as $$
  select p_status in ('scheduled', 'confirmed', 'in_progress')
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();
create trigger appointments_touch before update on public.appointments
  for each row execute function public.touch_updated_at();
create trigger settings_touch before update on public.business_settings
  for each row execute function public.touch_updated_at();

-- ── Starting values (edit to match the business) ────────────────────────────

insert into public.business_settings (id) values (true);
-- Monday to Saturday, starts from 9 AM to 4 PM (calls 9 to 6, but no 6 PM starts); Sunday closed
insert into public.business_hours (weekday, first_start, last_start)
select d, '09:00', '16:00' from generate_series(1, 6) d;

-- ── Staff check ─────────────────────────────────────────────────────────────

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.staff_members
    where user_id = auth.uid() and active
  )
$$;

-- ── Availability ────────────────────────────────────────────────────────────

-- Every possible start time from p_from to p_to (business-local dates) for a job of
-- p_duration minutes, with how many crews are already busy at the busiest moment of it.
create or replace function public.slot_candidates(p_from date, p_to date, p_duration int)
returns table (day date, starts_at timestamptz, ends_at timestamptz, local_time time, peak int)
language sql stable security definer set search_path = public, pg_temp as $$
  with s as (select * from public.business_settings where id),
  cand as (
    select d::date as day,
           ((d::date + h.first_start + make_interval(mins => m)) at time zone s.timezone) as starts_at,
           (h.first_start + make_interval(mins => m))::time as local_time,
           s.timezone
    from s
    cross join generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
    join public.business_hours h on h.weekday = extract(dow from d)::int
    cross join lateral generate_series(
      0,
      (extract(epoch from (h.last_start - h.first_start)) / 60)::int,
      s.slot_interval_minutes
    ) m
    where not exists (select 1 from public.blackout_dates b where b.day = d::date)
  ),
  busy as (
    select a.starts_at as s, a.starts_at + make_interval(mins => a.duration_minutes) as e
    from public.appointments a
    where public.holds_crew(a.status)
      and a.starts_at < ((p_to + 2)::timestamp at time zone (select timezone from s))
      and a.starts_at > ((p_from - 2)::timestamp at time zone (select timezone from s))
  )
  select c.day,
         c.starts_at,
         c.starts_at + make_interval(mins => p_duration),
         c.local_time,
         coalesce((
           -- busiest moment inside the slot: at its start or when another job starts
           select max((select count(*) from busy b2 where b2.s <= p.pt and b2.e > p.pt))::int
           from (
             select c.starts_at as pt
             union
             select b.s from busy b
             where b.s > c.starts_at and b.s < c.starts_at + make_interval(mins => p_duration)
           ) p
         ), 0)
  from cand c
$$;

create or replace function public.job_minutes(p_tier text, p_fog boolean)
returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select (case when p_tier = 'premium' then premium_minutes else standard_minutes end)
         + (case when p_fog then fog_minutes else 0 end)
  from public.business_settings where id
$$;

create or replace function public.iso_utc(p timestamptz)
returns text language sql immutable as $$
  select to_char(p at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
$$;

-- Called by the form. Dates are business-local (YYYY-MM-DD); times come back in UTC ISO.
-- { timezone, slotMinutes, durationMinutes, days: [{ date, status: open|full|closed,
--   slots: [{ start, end }] }] }
create or replace function public.get_availability(
  p_from date,
  p_to date,
  p_tier text default 'standard',
  p_fog boolean default false
)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.business_settings;
  v_today date;
  v_from date;
  v_to date;
  v_duration int;
  v_staff boolean := public.is_staff();
  v_earliest timestamptz;
  v_days jsonb;
begin
  select * into s from public.business_settings where id;
  if p_tier is null or p_tier not in ('standard', 'premium') then
    raise exception 'invalid tier' using errcode = '22023';
  end if;
  v_today := (now() at time zone s.timezone)::date;
  v_from := greatest(coalesce(p_from, v_today), v_today);
  v_to := least(coalesce(p_to, v_from + 20), v_today + s.horizon_days, v_from + 62);
  v_duration := public.job_minutes(p_tier, coalesce(p_fog, false));
  -- Staff may book on short notice; the website respects min_notice_minutes.
  v_earliest := now() + make_interval(mins => case when v_staff then 0 else s.min_notice_minutes end);

  with c as (
    select * from public.slot_candidates(v_from, v_to, v_duration) where starts_at >= v_earliest
  ),
  per_day as (
    select d::date as day,
      count(c.starts_at) as candidates,
      count(c.starts_at) filter (where c.peak < s.crews) as free,
      coalesce(jsonb_agg(jsonb_build_object('start', public.iso_utc(c.starts_at), 'end', public.iso_utc(c.ends_at))
               order by c.starts_at) filter (where c.peak < s.crews), '[]'::jsonb) as slots
    from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') d
    left join c on c.day = d::date
    group by d
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'date', to_char(day, 'YYYY-MM-DD'),
      'status', case when candidates = 0 then 'closed' when free = 0 then 'full' else 'open' end,
      'slots', slots
    ) order by day), '[]'::jsonb)
  into v_days
  from per_day;

  return jsonb_build_object(
    'timezone', s.timezone,
    'slotMinutes', s.slot_interval_minutes,
    'durationMinutes', v_duration,
    'days', v_days
  );
end $$;

-- ── Booking ─────────────────────────────────────────────────────────────────

-- Called by the form with the JSON it builds (see booking/README.md). Returns
--   { ok: true, id, status: scheduled, startsAt, photoToken }
--   { ok: false, error: slot_taken|rate_limited }
-- and raises (HTTP 400) on invalid input.
create or replace function public.create_booking(p_booking jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.business_settings;
  b jsonb := coalesce(p_booking, '{}'::jsonb);
  v_staff boolean := public.is_staff();
  v_request_id uuid;
  v_existing public.appointments;
  v_source text;
  v_year int;
  v_make text := btrim(b #>> '{vehicle,make}');
  v_model text := btrim(b #>> '{vehicle,model}');
  v_tier text := b #>> '{vehicle,tier}';
  v_service text := b ->> 'service';
  v_condition text := nullif(b ->> 'condition', '');
  v_name text := regexp_replace(btrim(b #>> '{contact,name}'), '\s+', ' ', 'g');
  v_phone text := regexp_replace(coalesce(b #>> '{contact,phone}', ''), '\D', '', 'g');
  v_email text := lower(btrim(b #>> '{contact,email}'));
  v_address text := btrim(b #>> '{contact,address}');
  v_preferred text := b #>> '{contact,preferred}';
  v_start timestamptz;
  v_date date;
  v_duration int;
  v_price int;
  v_quoted int;
  v_today date;
  v_customer uuid;
  v_vehicle uuid;
  v_row public.appointments;
  v_free boolean;
begin
  select * into s from public.business_settings where id;
  v_today := (now() at time zone s.timezone)::date;

  -- Idempotency: the same request id returns the booking it already made.
  begin
    v_request_id := (b ->> 'requestId')::uuid;
  exception when others then
    raise exception 'invalid_booking: requestId' using errcode = '22023';
  end;
  if v_request_id is null then
    raise exception 'invalid_booking: requestId' using errcode = '22023';
  end if;
  select * into v_existing from public.appointments where request_id = v_request_id;
  if found then
    return jsonb_build_object('ok', true, 'id', v_existing.id, 'status', v_existing.status,
      'startsAt', public.iso_utc(v_existing.starts_at), 'duplicate', true,
      'photoToken', case when v_existing.photo_path is null then v_existing.photo_token end);
  end if;

  -- Only signed-in staff can mark a booking as made in the CRM.
  v_source := case when v_staff and b ->> 'source' = 'crm' then 'crm' else 'website' end;

  -- Validate everything (same rules as the form)
  if coalesce(b #>> '{vehicle,year}', '') !~ '^[0-9]{4}$' then
    raise exception 'invalid_booking: year' using errcode = '22023';
  end if;
  v_year := (b #>> '{vehicle,year}')::int;
  if v_year < 1950 or v_year > extract(year from now())::int + 1 then
    raise exception 'invalid_booking: year' using errcode = '22023';
  end if;
  if coalesce(length(v_make), 0) not between 2 and 60 then
    raise exception 'invalid_booking: make' using errcode = '22023';
  end if;
  if coalesce(length(v_model), 0) not between 1 and 80 then
    raise exception 'invalid_booking: model' using errcode = '22023';
  end if;
  if v_tier is null or v_tier not in ('standard', 'premium') then
    raise exception 'invalid_booking: tier' using errcode = '22023';
  end if;
  if v_service is null or v_service not in ('head', 'headfog') then
    raise exception 'invalid_booking: service' using errcode = '22023';
  end if;
  if v_condition is not null and v_condition not in ('hazy', 'cloudy', 'severe') then
    raise exception 'invalid_booking: condition' using errcode = '22023';
  end if;
  if v_name is null or length(v_name) > 120
     or coalesce(array_length(string_to_array(v_name, ' '), 1), 0) < 2 then
    raise exception 'invalid_booking: name' using errcode = '22023';
  end if;
  if length(v_phone) = 11 and left(v_phone, 1) = '1' then
    v_phone := right(v_phone, 10);
  end if;
  if v_phone !~ '^[0-9]{10}$' then
    raise exception 'invalid_booking: phone' using errcode = '22023';
  end if;
  if v_email is null or length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
    raise exception 'invalid_booking: email' using errcode = '22023';
  end if;
  if coalesce(length(v_address), 0) not between 6 and 300 then
    raise exception 'invalid_booking: address' using errcode = '22023';
  end if;
  if v_preferred is null or v_preferred not in ('text', 'call', 'email') then
    raise exception 'invalid_booking: preferred contact' using errcode = '22023';
  end if;

  -- Price and length come from settings; the price the customer saw is kept alongside.
  v_duration := public.job_minutes(v_tier, v_service = 'headfog');
  v_price := (case when v_tier = 'premium' then s.premium_price_cents else s.standard_price_cents end)
             + (case when v_service = 'headfog' then s.fog_price_cents else 0 end);
  begin
    v_quoted := (b ->> 'priceCents')::int;
  exception when others then
    v_quoted := null;
  end;

  -- Website spam brake: 3 per phone number per 10 minutes, 60 per hour overall.
  if not v_staff then
    if (select count(*) from public.appointments
        where contact_phone = v_phone and created_at > now() - interval '10 minutes') >= 3
       or (select count(*) from public.appointments
           where source = 'website' and created_at > now() - interval '1 hour') >= 60 then
      return jsonb_build_object('ok', false, 'error', 'rate_limited');
    end if;
  end if;

  -- One booking at a time decides who gets a slot (no double booking).
  perform pg_advisory_xact_lock(hashtext('regen_light.booking'));

  begin
    v_start := (b #>> '{schedule,slotStart}')::timestamptz;
  exception when others then
    raise exception 'invalid_booking: slotStart' using errcode = '22023';
  end;
  if v_start is null then
    raise exception 'invalid_booking: slotStart' using errcode = '22023';
  end if;
  v_date := (v_start at time zone s.timezone)::date;
  -- Must be one of the day's start times, with a crew free for the whole job.
  select exists (
    select 1 from public.slot_candidates(v_date, v_date, v_duration) c
    where c.starts_at = v_start
      and c.peak < s.crews
      and (v_staff or c.starts_at >= now() + make_interval(mins => s.min_notice_minutes))
      and (v_staff or v_date <= v_today + s.horizon_days)
  ) into v_free;
  if not v_free then
    return jsonb_build_object('ok', false, 'error', 'slot_taken');
  end if;

  -- Customer: matched by phone. The website never overwrites a saved customer's details
  -- (each appointment keeps what was typed); staff updates do.
  select id into v_customer from public.customers where phone_digits = v_phone;
  if v_customer is null then
    insert into public.customers (name, phone_digits, email, address, preferred_contact)
    values (v_name, v_phone, v_email, v_address, v_preferred)
    on conflict (phone_digits) do nothing
    returning id into v_customer;
    if v_customer is null then
      select id into v_customer from public.customers where phone_digits = v_phone;
    end if;
  elsif v_staff then
    update public.customers
    set name = v_name, email = v_email, address = v_address, preferred_contact = v_preferred
    where id = v_customer;
  end if;

  insert into public.vehicles (customer_id, year, make, model, tier)
  values (v_customer, v_year, v_make, v_model, v_tier)
  returning id into v_vehicle;

  insert into public.appointments (
    request_id, source, status, customer_id, vehicle_id, service, lens_condition,
    price_cents, quoted_price_cents, duration_minutes, starts_at,
    contact_name, contact_phone, contact_email, service_address, preferred_contact, created_by
  ) values (
    v_request_id, v_source, 'scheduled',
    v_customer, v_vehicle, v_service, v_condition,
    v_price, v_quoted, v_duration,
    v_start,
    v_name, v_phone, v_email, v_address, v_preferred,
    case when v_staff then auth.uid() end
  )
  returning * into v_row;

  return jsonb_build_object('ok', true, 'id', v_row.id, 'status', v_row.status,
    'startsAt', public.iso_utc(v_row.starts_at), 'photoToken', v_row.photo_token);
end $$;

-- ── Booking photos ──────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booking-photos', 'booking-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- A photo may be uploaded once, within an hour of booking, at "<appointment id>/<token>.jpg".
create or replace function public.booking_photo_upload_allowed(p_name text)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
      then false
    else exists (
      select 1 from public.appointments a
      where a.id = split_part(p_name, '/', 1)::uuid
        and a.photo_token = left(split_part(p_name, '/', 2), 36)::uuid
        and a.photo_path is null
        and a.created_at > now() - interval '1 hour'
    )
  end
$$;

create policy "Booking form can upload its photo" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'booking-photos' and public.booking_photo_upload_allowed(name));
-- (lets the upload's own insert return its row; still needs the one-time token)
create policy "Booking form can see its photo while uploading" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'booking-photos' and public.booking_photo_upload_allowed(name));
create policy "Staff can see booking photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'booking-photos' and public.is_staff());

create or replace function public.attach_booking_photo(p_id uuid, p_token uuid, p_path text)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if p_path is distinct from (p_id::text || '/' || p_token::text || '.jpg')
     or not public.booking_photo_upload_allowed(p_path)
     or not exists (select 1 from storage.objects o where o.bucket_id = 'booking-photos' and o.name = p_path) then
    return jsonb_build_object('ok', false);
  end if;
  update public.appointments set photo_path = p_path, photo_token = null where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ── Row level security: staff only ──────────────────────────────────────────

alter table public.business_settings enable row level security;
alter table public.business_hours enable row level security;
alter table public.blackout_dates enable row level security;
alter table public.staff_members enable row level security;
alter table public.customers enable row level security;
alter table public.vehicles enable row level security;
alter table public.appointments enable row level security;

create policy "Staff manage settings" on public.business_settings
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Staff manage hours" on public.business_hours
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Staff manage blackout dates" on public.blackout_dates
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Staff see the team" on public.staff_members
  for select to authenticated using (public.is_staff());
create policy "Staff manage customers" on public.customers
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Staff manage vehicles" on public.vehicles
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Staff manage appointments" on public.appointments
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Anonymous visitors get no table access at all, only the three form functions.
revoke all on public.business_settings, public.business_hours, public.blackout_dates,
  public.staff_members, public.customers, public.vehicles, public.appointments from anon;
grant select, insert, update, delete on public.business_settings, public.business_hours,
  public.blackout_dates, public.customers, public.vehicles, public.appointments to authenticated;
grant select on public.staff_members to authenticated;

revoke execute on function public.slot_candidates(date, date, int) from public, anon, authenticated;
revoke execute on function public.job_minutes(text, boolean) from public, anon, authenticated;
revoke execute on function public.get_availability(date, date, text, boolean) from public;
revoke execute on function public.create_booking(jsonb) from public;
revoke execute on function public.attach_booking_photo(uuid, uuid, text) from public;
revoke execute on function public.booking_photo_upload_allowed(text) from public;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.get_availability(date, date, text, boolean) to anon, authenticated;
grant execute on function public.create_booking(jsonb) to anon, authenticated;
grant execute on function public.attach_booking_photo(uuid, uuid, text) to anon, authenticated;
grant execute on function public.booking_photo_upload_allowed(text) to anon, authenticated;
grant execute on function public.is_staff() to authenticated;
