-- The job checklist with materials (Open Job → Job day), like the artifact:
--
--   Each step can use materials. Ticking a step opens what it used:
--     count materials (sanding discs): how many, with − / +
--     item materials (a bottle, roll or pad): "Still has more" or "Finished it"
--   Finishing the job takes it all off inventory once (apply_job_materials), and keeps a
--   materials cost for the job. Steps and which materials they use are set in
--   Settings → Job checklist (business_settings.job_steps); a job can add its own steps.

alter table public.materials
  add column if not exists kind text not null default 'item' check (kind in ('count', 'item')),
  add column if not exists price_cents integer not null default 0 check (price_cents >= 0),
  add column if not exists per_pack integer not null default 1 check (per_pack > 0),
  add column if not exists cars_on_current integer not null default 0 check (cars_on_current >= 0),
  add column if not exists cars_per_unit integer[] not null default '{}',
  add column if not exists sort integer not null default 0;

comment on column public.materials.kind is 'count: you count how many a job used (discs). item: a bottle, roll or pad a job either keeps using or finishes.';
comment on column public.materials.price_cents is 'What you pay: per pack for count materials, per unit for items.';
comment on column public.materials.per_pack is 'Count materials: how many come in a pack (for cost per one).';
comment on column public.materials.cars_on_current is 'Items: how many cars the one in use has done.';
comment on column public.materials.cars_per_unit is 'Items: how many cars each finished one did (for cost per car).';

alter table public.business_settings
  add column if not exists job_steps jsonb not null default '[]'::jsonb;

alter table public.appointments
  add column if not exists materials_used jsonb not null default '{}'::jsonb,
  add column if not exists extra_steps jsonb not null default '[]'::jsonb,
  add column if not exists materials_applied_at timestamptz,
  add column if not exists materials_cost_cents integer;

-- Starting inventory (from the artifact's list; counts and prices are editable in Settings → Inventory)
do $$
begin
  if not exists (select 1 from public.materials) then
    insert into public.materials (name, unit, kind, price_cents, per_pack, on_hand, reorder_at, cars_on_current, cars_per_unit, sort) values
      ('220 grit discs',  'disc', 'count', 3000, 30,  8,   10, 0, '{}', 10),
      ('320 grit discs',  'disc', 'count', 3000, 50,  34,  15, 0, '{}', 11),
      ('500 grit discs',  'disc', 'count', 3300, 100, 140, 40, 0, '{}', 12),
      ('800 grit discs',  'disc', 'count', 3300, 100, 95,  30, 0, '{}', 13),
      ('1500 grit discs', 'disc', 'count', 3000, 100, 110, 30, 0, '{}', 14),
      ('3000 grit discs', 'disc', 'count', 3000, 100, 72,  20, 0, '{}', 15),
      ('Masking tape',    'roll',   'item', 700,   1, 3, 1, 3,  '{10,8}',    1),
      ('PlastX polish',   'bottle', 'item', 1400,  1, 1, 1, 9,  '{22,26}',   20),
      ('Wool cutting pad','pad',    'item', 1200,  1, 2, 2, 4,  '{6,8,7}',   21),
      ('3M polishing pad','pad',    'item', 900,   1, 4, 2, 5,  '{11,13}',   22),
      ('Headlight Magic ceramic coat', 'bottle', 'item', 30000, 1, 0, 1, 12, '{40,50,30}', 30);
  end if;
end $$;

-- Default steps, pointing at those materials
update public.business_settings s
set job_steps = jsonb_build_array(
  jsonb_build_object('key', 'mask', 'label', 'Masked off paint & trim', 'fog', false,
    'materials', coalesce((select jsonb_agg(id) from public.materials where name = 'Masking tape'), '[]')),
  jsonb_build_object('key', 'sand', 'label', 'Multi-stage sanding', 'fog', false,
    'materials', coalesce((select jsonb_agg(id order by sort) from public.materials where kind = 'count'), '[]')),
  jsonb_build_object('key', 'polish', 'label', '2-step compound & polish', 'fog', false,
    'materials', coalesce((select jsonb_agg(id order by sort) from public.materials where name in ('PlastX polish', 'Wool cutting pad', '3M polishing pad')), '[]')),
  jsonb_build_object('key', 'seal', 'label', 'UV-protective sealant', 'fog', false,
    'materials', coalesce((select jsonb_agg(id) from public.materials where name = 'Headlight Magic ceramic coat'), '[]')),
  jsonb_build_object('key', 'fog', 'label', 'Fog lights', 'fog', true, 'materials', '[]'::jsonb)
)
where s.job_steps = '[]'::jsonb;

-- Takes a finished job's materials off inventory, once. Returns the job's materials cost.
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
      avg_cars := coalesce((select avg(x) from unnest(m.cars_per_unit) x where x > 0), 20);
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
