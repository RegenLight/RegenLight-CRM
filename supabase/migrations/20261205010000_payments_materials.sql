-- What the CRM home page reads beyond the schedule: whether a job is paid, and materials stock.
-- Staff only, like the booking tables (see 20261205000000_booking.sql).

-- ── Payments: one column is enough for "Unpaid" on the To-Do list ───────────
alter table public.appointments
  add column paid_at timestamptz,
  add column paid_cents int check (paid_cents >= 0);

-- ── Materials (inventory) ───────────────────────────────────────────────────
create table public.materials (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null default 'each', -- 'each', 'bottle', 'pack', ...
  on_hand numeric not null default 0 check (on_hand >= 0),
  reorder_at numeric not null default 0 check (reorder_at >= 0), -- "low" at or below this
  updated_at timestamptz not null default now()
);
create trigger materials_touch before update on public.materials
  for each row execute function public.touch_updated_at();

alter table public.materials enable row level security;
create policy "Staff manage materials" on public.materials
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.materials from anon;
grant select, insert, update, delete on public.materials to authenticated;
