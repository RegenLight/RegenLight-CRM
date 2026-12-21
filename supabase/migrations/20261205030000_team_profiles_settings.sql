-- ─────────────────────────────────────────────────────────────────────────────
-- Team, profiles and settings
--   • staff_members gets profile fields (first/last name, phone, address, photo) and roles:
--     owner, admin, manager, worker. Owners and admins manage the team and settings.
--   • Everyone on the team edits their own profile (update_my_profile) and photo (avatars bucket).
--   • team_list() shows the team with each person's email and whether they've signed in yet.
--   • Settings: business details, booking on/off (enforced by the booking functions), and
--     payments / communication / branding / booking-site preferences; service areas.
--   • Settings tables become read-only for managers and workers.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Team members ────────────────────────────────────────────────────────────

alter table public.staff_members
  add column first_name text,
  add column last_name text,
  add column phone text,
  add column address text,
  add column avatar_path text,
  add column calendar_color text not null default '#d0fe38',
  add column invited_at timestamptz,
  add column invited_by uuid references auth.users (id) on delete set null,
  add column updated_at timestamptz not null default now();

update public.staff_members
set first_name = split_part(name, ' ', 1),
    last_name = nullif(btrim(substr(name, length(split_part(name, ' ', 1)) + 1)), '');

alter table public.staff_members alter column role set default 'worker';
alter table public.staff_members drop constraint staff_members_role_check;
update public.staff_members set role = 'worker' where role = 'staff';
alter table public.staff_members add constraint staff_members_role_check
  check (role in ('owner', 'admin', 'manager', 'worker'));
alter table public.staff_members add constraint staff_members_first_name_len
  check (first_name is null or length(first_name) between 1 and 60);
alter table public.staff_members add constraint staff_members_last_name_len
  check (last_name is null or length(last_name) <= 60);

-- name stays "First Last", kept in step with the two parts
create or replace function public.staff_name_sync()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.first_name is not null then
    new.name := btrim(new.first_name || ' ' || coalesce(new.last_name, ''));
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger staff_name_sync before insert or update on public.staff_members
  for each row execute function public.staff_name_sync();

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.staff_members
    where user_id = auth.uid() and active and role in ('owner', 'admin')
  )
$$;

-- The team, with each person's sign-in email and whether they've signed in yet.
create or replace function public.team_list()
returns table (
  user_id uuid, name text, first_name text, last_name text, role text, active boolean,
  phone text, address text, avatar_path text, calendar_color text, email text,
  invited_at timestamptz, last_sign_in_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.user_id, m.name, m.first_name, m.last_name, m.role, m.active, m.phone, m.address,
         m.avatar_path, m.calendar_color, u.email::text, m.invited_at, u.last_sign_in_at, m.created_at
  from public.staff_members m
  join auth.users u on u.id = m.user_id
  where public.is_staff()
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'manager' then 2 else 3 end,
           m.active desc, m.name
$$;

-- Your own profile. Role and access can't be changed here.
create or replace function public.update_my_profile(p jsonb)
returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not public.is_staff() then
    raise exception 'not on the team' using errcode = '42501';
  end if;
  update public.staff_members set
    first_name = case when p ? 'first_name' then nullif(btrim(p ->> 'first_name'), '') else first_name end,
    last_name = case when p ? 'last_name' then nullif(btrim(p ->> 'last_name'), '') else last_name end,
    phone = case when p ? 'phone' then nullif(btrim(p ->> 'phone'), '') else phone end,
    address = case when p ? 'address' then nullif(btrim(p ->> 'address'), '') else address end,
    avatar_path = case when p ? 'avatar_path' then nullif(p ->> 'avatar_path', '') else avatar_path end,
    calendar_color = case when p ? 'calendar_color' then coalesce(nullif(p ->> 'calendar_color', ''), calendar_color) else calendar_color end
  where user_id = auth.uid();
  if (select first_name from public.staff_members where user_id = auth.uid()) is null then
    raise exception 'first name is required' using errcode = '22023';
  end if;
end $$;

-- Owners and admins: change someone's role, or deactivate / reactivate them.
-- Nobody changes the owner or themselves here; only the owner makes admins.
create or replace function public.set_team_member(p_user uuid, p_role text default null, p_active boolean default null)
returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_me public.staff_members;
  v_them public.staff_members;
begin
  select * into v_me from public.staff_members where user_id = auth.uid() and active;
  if v_me is null or v_me.role not in ('owner', 'admin') then
    raise exception 'only owners and admins manage the team' using errcode = '42501';
  end if;
  select * into v_them from public.staff_members where user_id = p_user;
  if v_them is null then
    raise exception 'not on the team' using errcode = '22023';
  end if;
  if v_them.user_id = v_me.user_id or v_them.role = 'owner' then
    raise exception 'you can''t change this person here' using errcode = '42501';
  end if;
  if p_role is not null and p_role not in ('admin', 'manager', 'worker') then
    raise exception 'invalid role' using errcode = '22023';
  end if;
  if v_me.role <> 'owner' and (v_them.role = 'admin' or p_role = 'admin') then
    raise exception 'only the owner manages admins' using errcode = '42501';
  end if;
  update public.staff_members
  set role = coalesce(p_role, role), active = coalesce(p_active, active)
  where user_id = p_user;
end $$;

-- For the team-invite function (service role only): the account id for an email, if any.
create or replace function public.user_id_by_email(p_email text)
returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from auth.users where lower(email) = lower(btrim(p_email)) limit 1
$$;

revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.team_list() from public, anon;
revoke execute on function public.update_my_profile(jsonb) from public, anon;
revoke execute on function public.set_team_member(uuid, text, boolean) from public, anon;
revoke execute on function public.user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.team_list() to authenticated;
grant execute on function public.update_my_profile(jsonb) to authenticated;
grant execute on function public.set_team_member(uuid, text, boolean) to authenticated;
grant execute on function public.user_id_by_email(text) to service_role;

-- ── Profile photos ──────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Everyone on the team sees the team's photos; each person manages their own folder.
create policy "Staff see team photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and public.is_staff());
create policy "Staff add their own photo" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and public.is_staff() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Staff replace their own photo" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and public.is_staff() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Staff remove their own photo" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and public.is_staff() and (storage.foldername(name))[1] = auth.uid()::text);

-- ── Settings ────────────────────────────────────────────────────────────────

alter table public.business_settings
  add column business_name text not null default 'Regen Light',
  add column business_phone text,
  add column business_email text,
  add column website text,
  add column business_address text,
  add column booking_enabled boolean not null default true,
  add column booking jsonb not null default '{}'::jsonb,
  add column payments jsonb not null default '{}'::jsonb,
  add column communication jsonb not null default '{}'::jsonb,
  add column branding jsonb not null default '{}'::jsonb;

create table public.service_areas (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  places text, -- cities and ZIP codes, comma separated
  travel_fee_cents int not null default 0 check (travel_fee_cents >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Settings: everyone on the team can read them; owners and admins change them.
drop policy "Staff manage settings" on public.business_settings;
drop policy "Staff manage hours" on public.business_hours;
drop policy "Staff manage blackout dates" on public.blackout_dates;
create policy "Staff see settings" on public.business_settings for select to authenticated using (public.is_staff());
create policy "Admins change settings" on public.business_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Staff see hours" on public.business_hours for select to authenticated using (public.is_staff());
create policy "Admins change hours" on public.business_hours for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Staff see blackout dates" on public.blackout_dates for select to authenticated using (public.is_staff());
create policy "Admins change blackout dates" on public.blackout_dates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter table public.service_areas enable row level security;
create policy "Staff see service areas" on public.service_areas for select to authenticated using (public.is_staff());
create policy "Admins change service areas" on public.service_areas for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.service_areas from anon;
grant select, insert, update, delete on public.service_areas to authenticated;

-- ── Booking functions: respect "online booking" on/off ─────────────────────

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
  -- Settings → Booking site: online booking switched off shows the website every day closed.
  if not v_staff and not s.booking_enabled then
    v_earliest := 'infinity';
  end if;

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

  -- Settings → Booking site: online booking switched off takes no website bookings.
  if not v_staff and not s.booking_enabled then
    return jsonb_build_object('ok', false, 'error', 'booking_closed');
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
