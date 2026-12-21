-- Automatic team emails (notify-alerts): supplies running low, and jobs about to start with
-- nobody on them. Each is sent once, then marked; marking clears when things change back.

create extension if not exists pg_cron;

-- ── Supplies ────────────────────────────────────────────────────────────────
alter table public.materials add column if not exists low_alerted_at timestamptz;
comment on column public.materials.low_alerted_at is
  'When the team was emailed that this is at its reorder point. Cleared once it''s restocked above it.';

-- What's low now is already on the Today screen; only what drops from here on is emailed.
update public.materials set low_alerted_at = now()
where reorder_at > 0 and on_hand <= reorder_at and low_alerted_at is null;

create or replace function public.materials_low_watch()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    -- Restocked (or the reorder point moved below the count): ready to warn again next time.
    if new.on_hand > new.reorder_at then
      new.low_alerted_at := null;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists materials_low_watch on public.materials;
create trigger materials_low_watch before update on public.materials
for each row execute function public.materials_low_watch();

create or replace function public.materials_low_notify()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://wlnpjbceqkczpovbhmhz.supabase.co/functions/v1/notify-alerts',
      body := jsonb_build_object('kind', 'materials'),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  exception when others then
    raise warning 'materials low email not queued: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists materials_low_notify on public.materials;
create trigger materials_low_notify after insert or update on public.materials
for each row
when (new.reorder_at > 0 and new.on_hand <= new.reorder_at and new.low_alerted_at is null)
execute function public.materials_low_notify();

-- notify-alerts takes every low supply nobody's been told about, in one go.
create or replace function public.claim_low_materials()
returns table (id uuid, name text, unit text, on_hand numeric, reorder_at numeric)
language sql volatile security definer set search_path = '' as $$
  update public.materials m set low_alerted_at = now()
  where m.reorder_at > 0 and m.on_hand <= m.reorder_at and m.low_alerted_at is null
  returning m.id, m.name, m.unit, m.on_hand, m.reorder_at;
$$;

-- ── Coverage ────────────────────────────────────────────────────────────────
alter table public.appointments add column if not exists coverage_alerted_at timestamptz;
comment on column public.appointments.coverage_alerted_at is
  'When the team was emailed that this job starts within a day with nobody on it. Cleared when someone is put on it or it moves.';

create or replace function public.coverage_watch()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_to is distinct from old.assigned_to or new.starts_at is distinct from old.starts_at then
    new.coverage_alerted_at := null;
  end if;
  return new;
end $$;

drop trigger if exists coverage_watch on public.appointments;
create trigger coverage_watch before update on public.appointments
for each row execute function public.coverage_watch();

create or replace function public.claim_uncovered_jobs()
returns table (
  id uuid, starts_at timestamptz, status text, contact_name text, service_address text,
  year int, make text, model text
)
language sql volatile security definer set search_path = '' as $$
  with claimed as (
    update public.appointments a set coverage_alerted_at = now()
    where a.assigned_to is null
      and a.status in ('scheduled', 'confirmed')
      and a.starts_at > now()
      and a.starts_at <= now() + interval '24 hours'
      and a.coverage_alerted_at is null
      -- just booked: the new-request email already went out; give them a couple of hours
      and a.created_at < now() - interval '2 hours'
    returning a.id, a.starts_at, a.status, a.contact_name, a.service_address, a.vehicle_id
  )
  select c.id, c.starts_at, c.status, c.contact_name, c.service_address, v.year, v.make, v.model
  from claimed c left join public.vehicles v on v.id = c.vehicle_id;
$$;

revoke execute on function public.materials_low_watch() from public, anon, authenticated;
revoke execute on function public.materials_low_notify() from public, anon, authenticated;
revoke execute on function public.coverage_watch() from public, anon, authenticated;
revoke execute on function public.claim_low_materials() from public, anon, authenticated;
revoke execute on function public.claim_uncovered_jobs() from public, anon, authenticated;
grant execute on function public.claim_low_materials() to service_role;
grant execute on function public.claim_uncovered_jobs() to service_role;

-- Every 30 minutes: anything starting within a day with nobody on it.
select cron.unschedule(jobid) from cron.job where jobname = 'coverage-alerts';
select cron.schedule(
  'coverage-alerts',
  '7,37 * * * *',
  $cron$
  select net.http_post(
    url := 'https://wlnpjbceqkczpovbhmhz.supabase.co/functions/v1/notify-alerts',
    body := '{"kind": "coverage"}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000
  );
  $cron$
);
