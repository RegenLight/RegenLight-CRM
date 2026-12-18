-- Pay and tax paperwork for each person on the team.
--
-- staff_pay: how someone is paid (hourly, a flat amount per job, or a percent of the job) and
-- whether they're a W-2 employee or a 1099 contractor. The Money tab counts it as labor.
-- Only the owner and admins see or change it; someone can see their own. Only the owner sets
-- an admin's pay (or their own).
--
-- staff_documents + the private "staff-docs" bucket: W-4, W-9, I-9 and other paperwork. The
-- owner and admins see and manage everyone's; each person can upload and see their own.

create table if not exists public.staff_pay (
  user_id uuid primary key references public.staff_members (user_id) on delete cascade,
  pay_type text check (pay_type in ('hourly', 'per_job', 'percent')),
  rate_cents integer check (rate_cents is null or rate_cents between 0 and 10000000),
  percent numeric(5, 2) check (percent is null or percent between 0 and 100),
  classification text check (classification in ('w2', '1099')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

comment on table public.staff_pay is
  'How each person is paid, for the Money tab''s labor cost. hourly and per_job use rate_cents; percent uses percent (of the job''s price, before tip).';

alter table public.staff_pay enable row level security;

-- Who may set this person's pay: the owner for anyone; an admin for managers and workers.
create or replace function public.can_set_pay(p_user uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_owner()
      or (public.is_admin() and exists (
            select 1 from public.staff_members
            where user_id = p_user and role in ('manager', 'worker')))
$$;
revoke execute on function public.can_set_pay(uuid) from public, anon;
grant execute on function public.can_set_pay(uuid) to authenticated;

create or replace function public.staff_pay_stamp()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists staff_pay_stamp on public.staff_pay;
create trigger staff_pay_stamp before insert or update on public.staff_pay
  for each row execute function public.staff_pay_stamp();

drop policy if exists "Owner, admins and the person see pay" on public.staff_pay;
drop policy if exists "Owner and admins set pay" on public.staff_pay;
drop policy if exists "Owner and admins change pay" on public.staff_pay;
drop policy if exists "Owner and admins clear pay" on public.staff_pay;
create policy "Owner, admins and the person see pay" on public.staff_pay
  for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy "Owner and admins set pay" on public.staff_pay
  for insert to authenticated with check (public.can_set_pay(user_id));
create policy "Owner and admins change pay" on public.staff_pay
  for update to authenticated using (public.can_set_pay(user_id)) with check (public.can_set_pay(user_id));
create policy "Owner and admins clear pay" on public.staff_pay
  for delete to authenticated using (public.can_set_pay(user_id));

grant select, insert, update, delete on public.staff_pay to authenticated;

-- ── Paperwork ───────────────────────────────────────────────────────────────

create table if not exists public.staff_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.staff_members (user_id) on delete cascade,
  kind text not null check (kind in ('w4', 'w9', 'i9', 'de4', 'other')),
  file_path text not null unique,
  file_name text not null,
  uploaded_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists staff_documents_user on public.staff_documents (user_id, created_at desc);

alter table public.staff_documents enable row level security;

drop policy if exists "Owner, admins and the person see paperwork" on public.staff_documents;
drop policy if exists "Owner, admins and the person add paperwork" on public.staff_documents;
drop policy if exists "Owner and admins remove paperwork" on public.staff_documents;
create policy "Owner, admins and the person see paperwork" on public.staff_documents
  for select to authenticated using (public.is_admin() or user_id = auth.uid());
create policy "Owner, admins and the person add paperwork" on public.staff_documents
  for insert to authenticated
  with check ((public.is_admin() or (public.is_staff() and user_id = auth.uid()))
              and split_part(file_path, '/', 1) = user_id::text);
create policy "Owner and admins remove paperwork" on public.staff_documents
  for delete to authenticated using (public.is_admin());

grant select, insert, delete on public.staff_documents to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-docs', 'staff-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- Files live under "<user id>/...". The owner and admins reach every folder; each person their own.
drop policy if exists "Paperwork: owner, admins and the person read" on storage.objects;
drop policy if exists "Paperwork: owner, admins and the person upload" on storage.objects;
drop policy if exists "Paperwork: owner and admins remove" on storage.objects;
create policy "Paperwork: owner, admins and the person read" on storage.objects
  for select to authenticated
  using (bucket_id = 'staff-docs' and (public.is_admin() or (public.is_staff() and (storage.foldername(name))[1] = auth.uid()::text)));
create policy "Paperwork: owner, admins and the person upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'staff-docs' and (public.is_admin() or (public.is_staff() and (storage.foldername(name))[1] = auth.uid()::text)));
create policy "Paperwork: owner and admins remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'staff-docs' and public.is_admin());

-- ── Labor for the Money tab ─────────────────────────────────────────────────

-- Each job's labor cost from the pay of whoever did it: hourly × the job timer (or the booked
-- time if the timer wasn't used), a flat amount per job, or a percent of the price. Owner and
-- admins only; null when that person has no pay set.
create or replace function public.job_labor(p_ids uuid[])
returns table (id uuid, labor_cents integer, pay_type text)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id,
         case p.pay_type
           when 'hourly' then round(p.rate_cents * coalesce(nullif(a.work_seconds, 0), a.duration_minutes * 60, 0) / 3600.0)::integer
           when 'per_job' then p.rate_cents
           when 'percent' then round(coalesce(a.paid_cents - coalesce(a.tip_cents, 0), a.price_cents, 0) * p.percent / 100.0)::integer
         end,
         p.pay_type
  from public.appointments a
  join public.staff_pay p on p.user_id = a.assigned_to
  where public.is_admin() and a.id = any (p_ids) and p.pay_type is not null
$$;
revoke execute on function public.job_labor(uuid[]) from public, anon;
grant execute on function public.job_labor(uuid[]) to authenticated;
