-- Job checklist, round two (Settings → Job checklist), and per-car history.
--
--   Items are logged one of three ways on a job:
--     count  how many, with − / +            (sanding discs)
--     item   Still has more / Finished it     (bottles, sprays, rolls)
--     wear   Still good / Trashed             (pads, microfiber towels)
--   An item starts at "Still has more" / "Still good" when its step is ticked.
--   est_cars: how many cars one bottle, refill or pad lasts before there's history;
--   after a few are finished, the real average takes over (cars_per_unit).
--
--   vehicle_job_stats: finished jobs by make and model (how long they take, what they use),
--   to price by car later.

alter table public.materials drop constraint if exists materials_kind_check;
alter table public.materials add constraint materials_kind_check check (kind in ('count', 'item', 'wear'));
alter table public.materials add column if not exists est_cars integer not null default 20 check (est_cars > 0);
comment on column public.materials.est_cars is 'How many cars one lasts, as a first guess, until finished ones give a real average.';

update public.materials set kind = 'wear' where kind = 'item' and unit = 'pad';

-- Prep items that come before masking (prices are filled in Settings → Job checklist)
do $$
declare
  towels uuid;
  spray uuid;
begin
  if not exists (select 1 from public.materials where name = 'Microfiber towels') then
    insert into public.materials (name, unit, kind, price_cents, per_pack, on_hand, reorder_at, est_cars, sort)
    values ('Microfiber towels', 'towel', 'wear', 0, 1, 0, 0, 10, 0) returning id into towels;
  end if;
  if not exists (select 1 from public.materials where name = 'Alcohol spray') then
    insert into public.materials (name, unit, kind, price_cents, per_pack, on_hand, reorder_at, est_cars, sort)
    values ('Alcohol spray', 'refill', 'item', 0, 1, 0, 0, 15, 0) returning id into spray;
  end if;
  if towels is not null and spray is not null then
    update public.business_settings
    set job_steps = jsonb_build_array(jsonb_build_object(
      'key', 'prep', 'label', 'Prep & clean the lenses', 'fog', false,
      'materials', jsonb_build_array(towels, spray))) || job_steps
    where not job_steps @> '[{"key": "prep"}]';
  end if;
end $$;

-- Same as before, with est_cars as the first guess and 'wear' treated like an item.
create or replace function public.apply_job_materials(p_job uuid)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.appointments;
  m public.materials;
  v jsonb;
  n numeric;
  cost numeric := 0;
  avg_cars numeric;
begin
  if not public.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into a from public.appointments where id = p_job for update;
  if not found then raise exception 'no such job' using errcode = 'P0002'; end if;
  if a.materials_applied_at is not null then return a.materials_cost_cents; end if;

  for m in select * from public.materials where id::text in (select jsonb_object_keys(a.materials_used)) for update loop
    v := a.materials_used -> m.id::text;
    if m.kind = 'count' then
      n := case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric else 0 end;
      if n > 0 then
        cost := cost + n * m.price_cents::numeric / greatest(m.per_pack, 1);
        update public.materials set on_hand = greatest(0, on_hand - n) where id = m.id;
      end if;
    else
      avg_cars := coalesce((select avg(x) from unnest(m.cars_per_unit) x where x > 0), m.est_cars);
      if v #>> '{}' in ('keep', 'done') then
        cost := cost + m.price_cents::numeric / greatest(avg_cars, 1);
      end if;
      if v #>> '{}' = 'done' then
        update public.materials
        set on_hand = greatest(0, on_hand - 1),
            cars_per_unit = (cars_per_unit || (cars_on_current + 1))[greatest(1, cardinality(cars_per_unit) - 8):],
            cars_on_current = 0
        where id = m.id;
      elsif v #>> '{}' = 'keep' then
        update public.materials set cars_on_current = cars_on_current + 1 where id = m.id;
      end if;
    end if;
  end loop;

  update public.appointments
  set materials_applied_at = now(), materials_cost_cents = round(cost)
  where id = p_job;
  return round(cost);
end $$;

revoke execute on function public.apply_job_materials(uuid) from public, anon;
grant execute on function public.apply_job_materials(uuid) to authenticated;

-- Finished jobs by make and model. Reads through the caller's own access (staff only).
create or replace view public.vehicle_job_stats
with (security_invoker = true) as
select
  lower(trim(v.make)) as make_key,
  lower(trim(v.model)) as model_key,
  min(v.make) as make,
  min(v.model) as model,
  count(*)::integer as jobs,
  round(avg(a.work_seconds) filter (where a.work_seconds > 0))::integer as avg_seconds,
  min(a.work_seconds) filter (where a.work_seconds > 0) as fastest_seconds,
  round(avg(a.materials_cost_cents) filter (where a.materials_applied_at is not null))::integer as avg_materials_cents,
  max(a.completed_at) as last_job_at
from public.appointments a
join public.vehicles v on v.id = a.vehicle_id
where a.status = 'completed' and v.make is not null and v.model is not null
group by 1, 2;

revoke all on public.vehicle_job_stats from anon, public;
grant select on public.vehicle_job_stats to authenticated;
