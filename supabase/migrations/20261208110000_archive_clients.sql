-- Archiving clients, then deleting them for good. Owner only.
--
--   Archive   hides a client from Customers, Leads and Vehicles (Clients → Archived lists them).
--             Their jobs stay as they are. Booking again brings them back by itself.
--   Restore   puts them back in the lists.
--   Delete    only once archived, through the delete-client function, which also removes
--             their jobs' photo files: the client, their cars, every job and its photos go.
--
-- The rules live here, so they hold whatever calls the database: only the owner can set or
-- clear archived_at, and only the owner can delete a client row.

alter table public.customers
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users (id) on delete set null;

create index if not exists customers_archived_idx on public.customers (archived_at) where archived_at is not null;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.staff_members
    where user_id = auth.uid() and active and role = 'owner'
  )
$$;
revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- Only the owner archives or restores. The service role (server functions) and the
-- "booked again" trigger below (a nested trigger, which only ever clears it) also may.
create or replace function public.customers_archive_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.archived_at is distinct from old.archived_at then
    if auth.role() = 'service_role' or public.is_owner()
       or (pg_trigger_depth() > 1 and new.archived_at is null) then
      new.archived_by := case when new.archived_at is null then null else auth.uid() end;
    else
      raise exception 'Only the owner can archive or restore clients.' using errcode = '42501';
    end if;
  elsif new.archived_by is distinct from old.archived_by then
    new.archived_by := old.archived_by;
  end if;
  return new;
end;
$$;

drop trigger if exists customers_archive_guard on public.customers;
create trigger customers_archive_guard before update on public.customers
  for each row execute function public.customers_archive_guard();

-- New archived rows can't be made either (archived_at starts empty unless the owner sets it).
create or replace function public.customers_archive_insert_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.archived_at is not null and not (auth.role() = 'service_role' or public.is_owner()) then
    new.archived_at := null;
  end if;
  if new.archived_at is null then new.archived_by := null; end if;
  return new;
end;
$$;

drop trigger if exists customers_archive_insert_guard on public.customers;
create trigger customers_archive_insert_guard before insert on public.customers
  for each row execute function public.customers_archive_insert_guard();

-- An archived client who books again (website or CRM) is back in the lists.
create or replace function public.customers_unarchive_on_booking()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.customers set archived_at = null
  where id = new.customer_id and archived_at is not null;
  return new;
end;
$$;
revoke execute on function public.customers_unarchive_on_booking() from public, anon, authenticated;

drop trigger if exists appointments_unarchive_client on public.appointments;
create trigger appointments_unarchive_client after insert on public.appointments
  for each row execute function public.customers_unarchive_on_booking();

-- The team still sees, adds and edits clients; only the owner deletes them.
drop policy if exists "Staff manage customers" on public.customers;
drop policy if exists "Staff see customers" on public.customers;
drop policy if exists "Staff add customers" on public.customers;
drop policy if exists "Staff edit customers" on public.customers;
drop policy if exists "Owner deletes customers" on public.customers;
create policy "Staff see customers" on public.customers
  for select to authenticated using (public.is_staff());
create policy "Staff add customers" on public.customers
  for insert to authenticated with check (public.is_staff());
create policy "Staff edit customers" on public.customers
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Owner deletes customers" on public.customers
  for delete to authenticated using (public.is_owner());
