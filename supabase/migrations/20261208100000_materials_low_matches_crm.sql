-- Low-supplies email: use the same rule as the CRM (on hand at or below the reorder point),
-- so an item that's run out with no reorder point set still gets reported.
--
-- Also:
-- * One claim at a time. A job that uses several supplies updates several rows at once and
--   queues one call per row; the lock makes the first call take every low item, so they all
--   go out in a single email instead of being split across several.
-- * Only a change to the count or the reorder point queues the email. Clearing the
--   "already warned" mark (after a failed send) no longer re-queues it, so a broken email
--   setup can't loop.

create or replace function public.claim_low_materials()
returns table (id uuid, name text, unit text, on_hand numeric, reorder_at numeric)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.claim_low_materials'));
  return query
    update public.materials m set low_alerted_at = now()
    where m.on_hand <= m.reorder_at and m.low_alerted_at is null
    returning m.id, m.name, m.unit, m.on_hand, m.reorder_at;
end $$;

revoke execute on function public.claim_low_materials() from public, anon, authenticated;
grant execute on function public.claim_low_materials() to service_role;

drop trigger if exists materials_low_notify on public.materials;

create trigger materials_low_notify
  after insert on public.materials
  for each row
  when (new.on_hand <= new.reorder_at and new.low_alerted_at is null)
  execute function public.materials_low_notify();

create trigger materials_low_notify_update
  after update of on_hand, reorder_at on public.materials
  for each row
  when (new.on_hand <= new.reorder_at and new.low_alerted_at is null
        and (old.on_hand is distinct from new.on_hand or old.reorder_at is distinct from new.reorder_at))
  execute function public.materials_low_notify();
