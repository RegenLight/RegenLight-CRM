-- Time off requests.
--
-- The owner, admins and managers book time off and it counts right away (approved). Anyone
-- else asking for their own days off makes a request (pending): the owner, admins and managers
-- get an email with the days and the jobs that would need covering, and approve or decline it
-- in Settings → Team. Only approved time off takes someone off the schedule. The employee
-- gets an email when it's decided.

alter table public.staff_time_off
  add column if not exists status text not null default 'approved'
    check (status in ('approved', 'pending', 'declined')),
  add column if not exists decided_by uuid references auth.users (id) on delete set null,
  add column if not exists decided_at timestamptz,
  add column if not exists notified_at timestamptz,
  add column if not exists decision_notified_at timestamptz;

comment on column public.staff_time_off.status is
  'approved: off the schedule. pending: asked for, waiting on the owner, an admin or a manager. declined: not given.';

-- Who may decide, and what someone asking for themselves can do.
create or replace function public.staff_time_off_rules()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if public.can_schedule() or coalesce(current_setting('app.call_out', true), '') = 'on' then
      -- Booked by someone who can schedule (or a call-out): it counts now.
      new.status := coalesce(nullif(new.status, 'declined'), 'approved');
      if new.status = 'approved' then
        new.decided_by := auth.uid();
        new.decided_at := now();
      end if;
    else
      new.status := 'pending';
      new.decided_by := null;
      new.decided_at := null;
    end if;
    new.notified_at := null;
    new.decision_notified_at := null;
    return new;
  end if;
  -- UPDATE
  if not public.can_schedule() then
    if old.status <> 'pending' then
      raise exception 'Only the owner, an admin or a manager can change approved or declined time off.';
    end if;
    new.status := 'pending';
    new.decided_by := old.decided_by;
    new.decided_at := old.decided_at;
  elsif new.status is distinct from old.status and new.status in ('approved', 'declined') then
    new.decided_by := auth.uid();
    new.decided_at := now();
    new.decision_notified_at := null;
  end if;
  new.notified_at := old.notified_at;
  return new;
end $$;

drop trigger if exists staff_time_off_rules on public.staff_time_off;
create trigger staff_time_off_rules
  before insert or update on public.staff_time_off
  for each row execute function public.staff_time_off_rules();

-- Who can do what, row by row.
drop policy if exists "Schedulers and the person set time off" on public.staff_time_off;
drop policy if exists "Schedulers and the person add time off" on public.staff_time_off;
drop policy if exists "Schedulers and the person change pending time off" on public.staff_time_off;
drop policy if exists "Schedulers and the person remove time off" on public.staff_time_off;
create policy "Schedulers and the person add time off" on public.staff_time_off
  for insert to authenticated
  with check (public.can_schedule() or (public.is_staff() and user_id = auth.uid()));
create policy "Schedulers and the person change pending time off" on public.staff_time_off
  for update to authenticated
  using (public.can_schedule() or (public.is_staff() and user_id = auth.uid() and status = 'pending'))
  with check (public.can_schedule() or (public.is_staff() and user_id = auth.uid()));
create policy "Schedulers and the person remove time off" on public.staff_time_off
  for delete to authenticated
  using (public.can_schedule() or (public.is_staff() and user_id = auth.uid() and status <> 'approved'));

-- Emails: a new request to the team's deciders; a decision to the employee.
create or replace function public.notify_time_off()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform net.http_post(
      url := 'https://wlnpjbceqkczpovbhmhz.supabase.co/functions/v1/notify-alerts',
      body := jsonb_build_object('kind', case when tg_op = 'INSERT' then 'timeoff' else 'timeoff_decided' end, 'id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  exception when others then
    raise warning 'notify_time_off: %', sqlerrm;
  end;
  return new;
end $$;

revoke execute on function public.notify_time_off() from public, anon, authenticated;

drop trigger if exists staff_time_off_requested on public.staff_time_off;
create trigger staff_time_off_requested
  after insert on public.staff_time_off
  for each row when (new.status = 'pending')
  execute function public.notify_time_off();

drop trigger if exists staff_time_off_decided on public.staff_time_off;
create trigger staff_time_off_decided
  after update of status on public.staff_time_off
  for each row when (old.status = 'pending' and new.status in ('approved', 'declined'))
  execute function public.notify_time_off();

-- Only approved time off takes someone off the schedule; a call-out counts straight away.
do $$
declare
  d text;
begin
  d := pg_get_functiondef('public.staff_block_status(timestamp with time zone,integer,uuid)'::regprocedure);
  if position('t.status = ''approved''' in d) = 0 then
    if position('where t.user_id = m.user_id and v_day between t.starts_on and t.ends_on' in d) = 0 then
      raise exception 'staff_block_status changed: add the approved check by hand';
    end if;
    d := replace(d, 'where t.user_id = m.user_id and v_day between t.starts_on and t.ends_on',
      'where t.user_id = m.user_id and v_day between t.starts_on and t.ends_on and t.status = ''approved''');
    execute d;
  end if;

  d := pg_get_functiondef('public.call_out(uuid,text,boolean)'::regprocedure);
  if position('app.call_out' in d) = 0 then
    if position('where t.user_id = j.assigned_to and v_day between t.starts_on and t.ends_on' in d) = 0
       or position('insert into public.staff_time_off' in d) = 0 then
      raise exception 'call_out changed: add the approved check by hand';
    end if;
    d := replace(d, 'where t.user_id = j.assigned_to and v_day between t.starts_on and t.ends_on',
      'where t.user_id = j.assigned_to and v_day between t.starts_on and t.ends_on and t.status = ''approved''');
    d := replace(d, '      insert into public.staff_time_off',
      E'      perform set_config(''app.call_out'', ''on'', true);\n      insert into public.staff_time_off');
    execute d;
  end if;
end $$;
