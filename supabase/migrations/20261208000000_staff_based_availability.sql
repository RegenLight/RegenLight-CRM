-- ─────────────────────────────────────────────────────────────────────────────
-- Open times come from who's working.
--
-- The booking calendar (the website quote form and the CRM's + button both call
-- get_availability, and create_booking checks the same thing) used to offer a time when
-- fewer than `crews` jobs overlapped it. Now a time is offered only when someone can
-- actually take the whole 2- or 4-hour block:
--   • inside business hours: opens (first_start) to closes, a job has to finish by closing;
--   • inside that person's own hours (Settings → Team → Hours & time off; nobody set =
--     business hours), and not on time off, sick or vacation;
--   • not on another job then; and jobs nobody is on yet (new requests, jobs needing
--     coverage) use up one free person each.
-- A day nobody works shows as closed; a day everyone's booked shows as full.
-- `crews` is no longer used.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Business hours: opens and closes ─────────────────────────────────────────

alter table public.business_hours add column closes time;
update public.business_hours set closes = '18:00';
alter table public.business_hours
  alter column closes set not null,
  alter column closes set default '18:00',
  add constraint business_hours_closes_after_opens check (closes > first_start);
comment on column public.business_hours.closes is
  'Closing time: every job has to finish by then. first_start is when the business opens.';

-- Start times are tried from opening to just before closing; whether a job fits (and who
-- can take it) is checked per start, so last_start simply follows closes.
create or replace function public.business_hours_last_start()
returns trigger language plpgsql as $$
begin
  new.last_start := greatest(new.first_start, new.closes - interval '15 minutes');
  return new;
end $$;
create trigger business_hours_last_start before insert or update on public.business_hours
  for each row execute function public.business_hours_last_start();
update public.business_hours set closes = closes; -- fill last_start from the trigger

-- ── Each person's status for a block (no permission check: used by the functions below) ──

create or replace function public.staff_block_status(
  p_start timestamptz,
  p_minutes int,
  p_job uuid default null
)
returns table (
  user_id uuid, name text, first_name text, role text, avatar_path text, calendar_color text,
  status text, detail text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.business_settings;
  v_end timestamptz;
  v_local timestamp;
  v_day date;
  v_dow int;
  v_from time;
  v_to time;
  v_callout uuid;
  v_callout_reason text;
  m record;
  h record;
  o record;
  b record;
  any_hours boolean;
begin
  if p_start is null or p_minutes is null or p_minutes < 15 or p_minutes > 900 then
    raise exception 'invalid block' using errcode = '22023';
  end if;
  select * into s from public.business_settings where id;
  v_end := p_start + make_interval(mins => p_minutes);
  v_local := p_start at time zone s.timezone;
  v_day := v_local::date;
  v_dow := extract(dow from v_local)::int;
  v_from := v_local::time;
  v_to := (v_end at time zone s.timezone)::time;
  if p_job is not null then
    select a.callout_tech, a.callout_reason into v_callout, v_callout_reason
    from public.appointments a where a.id = p_job;
  end if;

  for m in
    select sm.user_id, sm.name, sm.first_name, sm.role, sm.avatar_path, sm.calendar_color
    from public.staff_members sm
    where sm.active
    order by case sm.role when 'owner' then 0 when 'admin' then 1 when 'manager' then 2 else 3 end, sm.name
  loop
    user_id := m.user_id; name := m.name; first_name := m.first_name; role := m.role;
    avatar_path := m.avatar_path; calendar_color := m.calendar_color;

    if v_callout is not null and v_callout = m.user_id then
      status := 'called_out';
      detail := 'Called out of this job' || coalesce(' (' || v_callout_reason || ')', '');
      return next; continue;
    end if;

    select t.kind, t.starts_on, t.ends_on, t.note into o
    from public.staff_time_off t
    where t.user_id = m.user_id and v_day between t.starts_on and t.ends_on
    order by case t.kind when 'sick' then 0 when 'vacation' then 1 else 2 end
    limit 1;
    if found then
      status := case o.kind when 'sick' then 'sick' when 'vacation' then 'vacation' else 'time_off' end;
      detail := case o.kind when 'sick' then 'Out sick' when 'vacation' then 'On vacation' else 'Day off' end
        || case when o.starts_on = o.ends_on then ''
                else ' ' || to_char(o.starts_on, 'Mon FMDD') || '–' || to_char(o.ends_on, 'Mon FMDD') end
        || coalesce(' · ' || nullif(o.note, ''), '');
      return next; continue;
    end if;

    select exists (select 1 from public.staff_hours x where x.user_id = m.user_id) into any_hours;
    if any_hours then
      select x.starts as opens, x.ends as closes into h
      from public.staff_hours x where x.user_id = m.user_id and x.weekday = v_dow;
      if not found then
        status := 'day_off';
        detail := 'Doesn''t work ' || trim(to_char(v_local, 'Day')) || 's';
        return next; continue;
      end if;
    else
      select bh.first_start as opens, bh.closes into h from public.business_hours bh where bh.weekday = v_dow;
      if not found then
        status := 'day_off';
        detail := 'Closed ' || trim(to_char(v_local, 'Day')) || 's';
        return next; continue;
      end if;
    end if;
    if v_from < h.opens or v_to > h.closes or v_to < v_from then
      status := 'hours';
      detail := 'Works ' || replace(lower(to_char(h.opens, 'FMHH12:MI AM')), ':00', '')
        || '–' || replace(lower(to_char(h.closes, 'FMHH12:MI AM')), ':00', '');
      return next; continue;
    end if;

    select a.starts_at, a.duration_minutes, v.make, v.model into b
    from public.appointments a
    left join public.vehicles v on v.id = a.vehicle_id
    where a.assigned_to = m.user_id
      and public.holds_crew(a.status)
      and (p_job is null or a.id <> p_job)
      and a.starts_at < v_end
      and a.starts_at + make_interval(mins => a.duration_minutes) > p_start
    order by a.starts_at
    limit 1;
    if found then
      status := 'booked';
      detail := 'Booked ' || replace(lower(to_char(b.starts_at at time zone s.timezone, 'FMHH12:MI AM')), ':00', '')
        || '–' || replace(lower(to_char((b.starts_at + make_interval(mins => b.duration_minutes)) at time zone s.timezone, 'FMHH12:MI AM')), ':00', '')
        || coalesce(' · ' || nullif(trim(coalesce(b.make, '') || ' ' || coalesce(b.model, '')), ''), '');
      return next; continue;
    end if;

    status := 'available';
    detail := 'Free ' || replace(lower(to_char(v_local, 'FMHH12:MI AM')), ':00', '')
      || '–' || replace(lower(to_char(v_end at time zone s.timezone, 'FMHH12:MI AM')), ':00', '');
    return next;
  end loop;
end $$;

revoke all on function public.staff_block_status(timestamptz, int, uuid) from public, anon, authenticated;

-- What the CRM's "Who's going" picker reads: the same, for signed-in staff only.
create or replace function public.staff_availability(
  p_start timestamptz,
  p_minutes int,
  p_job uuid default null
)
returns table (
  user_id uuid, name text, first_name text, role text, avatar_path text, calendar_color text,
  status text, detail text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select * from public.staff_block_status(p_start, p_minutes, p_job);
end $$;

-- ── Whether a block can be booked ────────────────────────────────────────────

-- working: people scheduled to work the whole block (free or on another job).
-- free:    people who can take it, less the jobs nobody is on yet that overlap it.
-- Both are 0 outside business hours and on days off. p_exclude: a job to leave out
-- (the one being moved).
create or replace function public.block_counts(p_start timestamptz, p_minutes int, p_exclude uuid default null)
returns table (working int, free int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.business_settings;
  v_end timestamptz := p_start + make_interval(mins => p_minutes);
  v_local timestamp;
  v_to time;
  h public.business_hours;
  v_avail int;
  v_unassigned int;
begin
  select * into s from public.business_settings where id;
  v_local := p_start at time zone s.timezone;
  v_to := (v_end at time zone s.timezone)::time;
  select * into h from public.business_hours where weekday = extract(dow from v_local)::int;
  if not found
     or v_local::time < h.first_start or v_to > h.closes or v_to < v_local::time
     or exists (select 1 from public.blackout_dates d where d.day = v_local::date) then
    working := 0; free := 0;
    return next;
    return;
  end if;

  select count(*) filter (where x.status in ('available', 'booked')),
         count(*) filter (where x.status = 'available')
    into working, v_avail
  from public.staff_block_status(p_start, p_minutes, p_exclude) x;

  select count(*) into v_unassigned
  from public.appointments a
  where a.assigned_to is null
    and public.holds_crew(a.status)
    and (p_exclude is null or a.id <> p_exclude)
    and a.starts_at < v_end
    and a.starts_at + make_interval(mins => a.duration_minutes) > p_start;

  free := greatest(v_avail - v_unassigned, 0);
  return next;
end $$;

revoke all on function public.block_counts(timestamptz, int, uuid) from public, anon, authenticated;

-- ── The booking calendar ─────────────────────────────────────────────────────

-- Called by the quote form (website and CRM). Dates are business-local (YYYY-MM-DD);
-- times come back in UTC ISO.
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
  -- Settings → Booking site: online booking switched off shows the website every day closed.
  if not v_staff and not s.booking_enabled then
    v_earliest := 'infinity';
  end if;

  with c as (
    select c.day, c.starts_at, c.ends_at, k.working, k.free
    from public.slot_candidates(v_from, v_to, v_duration) c
    cross join lateral public.block_counts(c.starts_at, v_duration, null) k
    where c.starts_at >= v_earliest
  ),
  per_day as (
    select d::date as day,
      count(c.starts_at) filter (where c.working > 0) as worked,
      count(c.starts_at) filter (where c.free > 0) as open,
      coalesce(jsonb_agg(jsonb_build_object('start', public.iso_utc(c.starts_at), 'end', public.iso_utc(c.ends_at))
               order by c.starts_at) filter (where c.free > 0), '[]'::jsonb) as slots
    from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') d
    left join c on c.day = d::date
    group by d
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'date', to_char(day, 'YYYY-MM-DD'),
      'status', case when worked = 0 then 'closed' when open = 0 then 'full' else 'open' end,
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

-- create_booking: the time has to be bookable by the same rule (someone free), not crews.
do $$
declare
  v_def text := pg_get_functiondef('public.create_booking(jsonb)'::regprocedure);
  v_old text := 'and c.peak < s.crews';
begin
  if position(v_old in v_def) = 0 then
    raise exception 'create_booking: expected text not found';
  end if;
  execute replace(v_def, v_old,
    'and (select k.free from public.block_counts(c.starts_at, v_duration, null) k) > 0');
end $$;

-- "Offer 3 times" suggests only times someone can take, by the same rule.
create or replace function public.suggest_times(p_job uuid, p_count int default 12)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.business_settings;
  j public.appointments;
  v_from date;
  v_earliest timestamptz;
  c record;
  v_free int;
  v_days date[] := '{}';
  v_out jsonb := '[]'::jsonb;
  v_later jsonb := '[]'::jsonb;
  v_n int := least(greatest(coalesce(p_count, 12), 1), 30);
begin
  if not public.is_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into s from public.business_settings where id;
  select * into j from public.appointments where id = p_job;
  if not found then
    raise exception 'no such job' using errcode = '22023';
  end if;
  v_earliest := now() + make_interval(mins => s.min_notice_minutes);
  v_from := (v_earliest at time zone s.timezone)::date;

  for c in
    select * from public.slot_candidates(v_from, v_from + 21, j.duration_minutes)
    where starts_at >= v_earliest and starts_at <> j.starts_at
    order by starts_at
  loop
    select k.free into v_free from public.block_counts(c.starts_at, j.duration_minutes, p_job) k;
    continue when v_free = 0;
    if c.day = any (v_days) then
      if jsonb_array_length(v_later) < v_n then
        v_later := v_later || jsonb_build_object('start', public.iso_utc(c.starts_at), 'end', public.iso_utc(c.ends_at), 'free', v_free);
      end if;
    else
      v_days := v_days || c.day;
      v_out := v_out || jsonb_build_object('start', public.iso_utc(c.starts_at), 'end', public.iso_utc(c.ends_at), 'free', v_free);
      exit when jsonb_array_length(v_out) >= v_n;
    end if;
  end loop;

  if jsonb_array_length(v_out) < v_n then
    select v_out || coalesce(jsonb_agg(x), '[]'::jsonb) into v_out
    from (select x from jsonb_array_elements(v_later) x limit v_n - jsonb_array_length(v_out)) t;
  end if;
  return v_out;
end $$;
