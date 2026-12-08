-- Every material comes in a pack now, not only counted ones: wool pads in a 3-pack, discs in
-- 50s, a bottle on its own (a pack of 1). The price is for one pack, so one pad, bottle or
-- disc costs price / per_pack. On a job:
--   counted (discs)   cost = how many × price / per_pack
--   bottles and pads  cost per car = price / per_pack / cars one lasts
-- Everything already saved has per_pack 1 except discs, so no job's cost changes.

comment on column public.materials.per_pack is 'How many come in the pack you buy (price_cents is for the pack).';
comment on column public.materials.on_hand is 'How many single units (discs, pads, bottles) are on the shelf.';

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
  one numeric;
begin
  if not public.is_staff() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into a from public.appointments where id = p_job for update;
  if not found then raise exception 'no such job' using errcode = 'P0002'; end if;
  if a.materials_applied_at is not null then return a.materials_cost_cents; end if;

  for m in select * from public.materials where id::text in (select jsonb_object_keys(a.materials_used)) for update loop
    v := a.materials_used -> m.id::text;
    one := m.price_cents::numeric / greatest(m.per_pack, 1); -- one disc, pad or bottle
    if m.kind = 'count' then
      n := case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric else 0 end;
      if n > 0 then
        cost := cost + n * one;
        update public.materials set on_hand = greatest(0, on_hand - n) where id = m.id;
      end if;
    else
      avg_cars := coalesce((select avg(x) from unnest(m.cars_per_unit) x where x > 0), m.est_cars);
      if v #>> '{}' in ('keep', 'done') then
        cost := cost + one / greatest(avg_cars, 1);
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
