-- Wording: "Works 1–6 pm" (not "Works 1 pm–6 pm Mons"), and a sick call-out says "Out sick"
-- rather than "Out sick · Sick".
-- "Works 1–6 pm" instead of "Works 1 pm–6 pm Mons" when a job falls outside someone's hours.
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
