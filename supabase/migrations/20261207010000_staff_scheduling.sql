-- ─────────────────────────────────────────────────────────────────────────────
-- Staff scheduling: who can take a job, offering three times, and call-outs.
--
--   • Jobs are 2-hour blocks (cars & SUVs) or 4-hour blocks (trucks, luxury, performance).
--     The block includes the drive to the next job. Fog lights no longer add time.
--   • staff_hours       the days and hours each person works. Nobody listed = business hours.
--   • staff_time_off    sick days, vacation and other days off.
--   • staff_availability(start, minutes, job)  every active person on the team and whether
--                        they can take that block: available, booked, sick, vacation,
--                        time_off, day_off, hours (outside their hours) or called_out.
--   • suggest_times(job, count)  open starts in the next three weeks that someone can take,
--                        spread over different days, for "Offer 3 times".
--   • call_out(job, reason, whole_day)  takes the technician off a booked job, marks it
--                        as needing coverage and (optionally) books them off sick that day.
--   • appointments gain offered_times / offered_at and callout_* columns.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 2- and 4-hour blocks ─────────────────────────────────────────────────────

update public.business_settings
   set standard_minutes = 120, premium_minutes = 240, fog_minutes = 0
 where id;

-- Jobs that haven't happened yet move to the new blocks.
update public.appointments a
   set duration_minutes = public.job_minutes(coalesce(v.tier, 'standard'), a.service = 'headfog')
  from public.vehicles v
 where v.id = a.vehicle_id
   and a.status in ('scheduled', 'confirmed')
   and a.starts_at > now();

-- ── Who may schedule (owners, admins, managers) ──────────────────────────────

create or replace function public.can_schedule()
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.staff_members
    where user_id = auth.uid() and active and role in ('owner', 'admin', 'manager')
  )
$$;

-- ── Working hours ────────────────────────────────────────────────────────────

create table public.staff_hours (
  user_id uuid not null references public.staff_members (user_id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  starts time not null,
  ends time not null,
  primary key (user_id, weekday),
  check (ends > starts)
);
comment on table public.staff_hours is
  'The days each person works and when. A person with no rows works business hours; once they have rows, a weekday without one is a day off.';

alter table public.staff_hours enable row level security;
create policy "Staff read hours" on public.staff_hours
  for select to authenticated using (public.is_staff());
create policy "Schedulers and the person set hours" on public.staff_hours
  for all to authenticated
  using (public.can_schedule() or (public.is_staff() and user_id = auth.uid()))
  with check (public.can_schedule() or (public.is_staff() and user_id = auth.uid()));
grant select, insert, update, delete on public.staff_hours to authenticated;

-- ── Time off ─────────────────────────────────────────────────────────────────

create table public.staff_time_off (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.staff_members (user_id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  kind text not null default 'vacation' check (kind in ('sick', 'vacation', 'personal', 'other')),
  note text check (note is null or length(note) <= 200),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index staff_time_off_user_days on public.staff_time_off (user_id, starts_on, ends_on);

alter table public.staff_time_off enable row level security;
create policy "Staff read time off" on public.staff_time_off
  for select to authenticated using (public.is_staff());
create policy "Schedulers and the person set time off" on public.staff_time_off
  for all to authenticated
  using (public.can_schedule() or (public.is_staff() and user_id = auth.uid()))
  with check (public.can_schedule() or (public.is_staff() and user_id = auth.uid()));
grant select, insert, update, delete on public.staff_time_off to authenticated;

-- ── Appointment columns ──────────────────────────────────────────────────────

alter table public.appointments
  add column offered_times jsonb not null default '[]'::jsonb
    check (jsonb_typeof(offered_times) = 'array' and jsonb_array_length(offered_times) <= 6),
  add column offered_at timestamptz,
  add column callout_tech uuid references auth.users (id) on delete set null,
  add column callout_reason text check (callout_reason is null or length(callout_reason) <= 120),
  add column callout_at timestamptz;

comment on column public.appointments.offered_times is
  'Start times (UTC ISO strings) sent to the client while they pick one.';
comment on column public.appointments.callout_tech is
  'Who called out of this job. With assigned_to empty, the job needs coverage.';

-- ── Who can take a block ─────────────────────────────────────────────────────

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
  if not public.is_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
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

    -- Called out of this very job
    if v_callout is not null and v_callout = m.user_id then
      status := 'called_out';
      detail := 'Called out of this job' || coalesce(' (' || v_callout_reason || ')', '');
      return next; continue;
    end if;

    -- Time off that day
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

    -- Working hours
    select exists (select 1 from public.staff_hours x where x.user_id = m.user_id) into any_hours;
    if any_hours then
      select x.starts, x.ends into h from public.staff_hours x where x.user_id = m.user_id and x.weekday = v_dow;
      if not found then
        status := 'day_off';
        detail := 'Doesn''t work ' || trim(to_char(v_local, 'Day')) || 's';
        return next; continue;
      end if;
      if v_from < h.starts or v_to > h.ends or v_to < v_from then
        status := 'hours';
        detail := 'Works ' || replace(lower(to_char(h.starts, 'FMHH12:MI AM')), ':00', '')
          || '–' || replace(lower(to_char(h.ends, 'FMHH12:MI AM')), ':00', '');
        return next; continue;
      end if;
    else
      select bh.first_start, bh.last_start into h from public.business_hours bh where bh.weekday = v_dow;
      if not found then
        status := 'day_off';
        detail := 'Closed ' || trim(to_char(v_local, 'Day')) || 's';
        return next; continue;
      end if;
      if v_from < h.first_start or v_from > h.last_start then
        status := 'hours';
        detail := 'Starts ' || lower(to_char(h.first_start, 'FMHH12:MI AM')) || '–' || lower(to_char(h.last_start, 'FMHH12:MI AM'));
        detail := replace(replace(detail, ':00 ', ' '), ':00', '');
        return next; continue;
      end if;
    end if;

    -- Another job overlapping this block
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

revoke all on function public.staff_availability(timestamptz, int, uuid) from public, anon;
grant execute on function public.staff_availability(timestamptz, int, uuid) to authenticated;

-- ── Times to offer ───────────────────────────────────────────────────────────

-- Up to p_count open starts someone on the team can take, soonest first, one per day
-- before doubling up on a day. Each: { start, end, free: how many people can take it }.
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
    select count(*) into v_free
    from public.staff_availability(c.starts_at, j.duration_minutes, p_job) a
    where a.status = 'available';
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

  -- Not enough different days: fill with more times on the same days.
  if jsonb_array_length(v_out) < v_n then
    select v_out || coalesce(jsonb_agg(x), '[]'::jsonb) into v_out
    from (select x from jsonb_array_elements(v_later) x limit v_n - jsonb_array_length(v_out)) t;
  end if;
  return v_out;
end $$;

revoke all on function public.suggest_times(uuid, int) from public, anon;
grant execute on function public.suggest_times(uuid, int) to authenticated;

-- ── Call-outs ────────────────────────────────────────────────────────────────

-- The technician on a booked job can't make it. The job keeps its time but has nobody
-- on it ("Needs coverage") until someone is reassigned or the client is rescheduled.
-- With p_whole_day, a sick day is added for them so other jobs that day show it too.
create or replace function public.call_out(p_job uuid, p_reason text, p_whole_day boolean default true)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.business_settings;
  j public.appointments;
  v_day date;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 120), '');
  v_kind text;
  v_others int := 0;
begin
  if not public.is_staff() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into s from public.business_settings where id;
  select * into j from public.appointments where id = p_job for update;
  if not found then
    raise exception 'no such job' using errcode = '22023';
  end if;
  if j.assigned_to is null then
    raise exception 'nobody is assigned to this job' using errcode = '22023';
  end if;
  -- Only the person themselves or a scheduler can call someone out.
  if not (public.can_schedule() or j.assigned_to = auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  v_day := (j.starts_at at time zone s.timezone)::date;
  update public.appointments
     set callout_tech = j.assigned_to,
         callout_reason = coalesce(v_reason, 'Called out'),
         callout_at = now(),
         assigned_to = null,
         status = case when status = 'in_progress' then 'confirmed' else status end,
         timer_started_at = null,
         work_seconds = case when timer_started_at is not null
           then work_seconds + greatest(0, extract(epoch from now() - timer_started_at))::int
           else work_seconds end
   where id = p_job;

  if coalesce(p_whole_day, true) then
    v_kind := case when v_reason ilike 'sick%' then 'sick' else 'personal' end;
    if not exists (
      select 1 from public.staff_time_off t
      where t.user_id = j.assigned_to and v_day between t.starts_on and t.ends_on
    ) then
      insert into public.staff_time_off (user_id, starts_on, ends_on, kind, note)
      values (j.assigned_to, v_day, v_day, v_kind, nullif(coalesce(v_reason, 'Called out'), 'Sick'));
    end if;
    -- Their other jobs that day need coverage too.
    with moved as (
      update public.appointments
         set callout_tech = assigned_to,
             callout_reason = coalesce(v_reason, 'Called out'),
             callout_at = now(),
             assigned_to = null
       where assigned_to = j.assigned_to
         and id <> p_job
         and status in ('scheduled', 'confirmed')
         and (starts_at at time zone s.timezone)::date = v_day
      returning id
    )
    select count(*) into v_others from moved;
  end if;

  return jsonb_build_object('ok', true, 'tech', j.assigned_to, 'day', v_day, 'otherJobs', v_others);
end $$;

revoke all on function public.call_out(uuid, text, boolean) from public, anon;
grant execute on function public.call_out(uuid, text, boolean) to authenticated;
