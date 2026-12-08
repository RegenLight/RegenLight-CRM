-- Marketing: email past clients (all of them, the ones due for a reservice, or picked by hand)
-- and keep track of who was texted. Nothing goes out unless the owner or an admin presses Send.
--
-- Every email has an unsubscribe link (customers.unsubscribe_token). Once someone unsubscribes
-- (customers.email_opt_out_at) they're skipped by every later send.

alter table public.customers
  add column if not exists email_opt_out_at timestamptz,
  add column if not exists unsubscribe_token uuid not null default gen_random_uuid();

create unique index if not exists customers_unsubscribe_token on public.customers (unsubscribe_token);

-- One row per message the owner sends.
create table if not exists public.marketing_sends (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (length(subject) between 1 and 150),
  headline text check (headline is null or length(headline) <= 80),
  message text not null check (length(message) between 1 and 5000),
  button_text text check (button_text is null or length(button_text) <= 40),
  button_url text check (button_url is null or button_url ~* '^https?://'),
  audience text not null default 'picked',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- Who each send went to (and texts, which the owner sends from their phone).
create table if not exists public.marketing_recipients (
  send_id uuid references public.marketing_sends (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  channel text not null check (channel in ('email', 'text')),
  sent_at timestamptz not null default now(),
  error text,
  id uuid primary key default gen_random_uuid()
);

create unique index if not exists marketing_recipients_once
  on public.marketing_recipients (send_id, customer_id, channel) where send_id is not null;
create index if not exists marketing_recipients_customer on public.marketing_recipients (customer_id, sent_at desc);

alter table public.marketing_sends enable row level security;
alter table public.marketing_recipients enable row level security;

drop policy if exists "Owner and admins see sends" on public.marketing_sends;
drop policy if exists "Owner and admins see recipients" on public.marketing_recipients;
drop policy if exists "Owner and admins log texts" on public.marketing_recipients;
create policy "Owner and admins see sends" on public.marketing_sends
  for select to authenticated using (public.is_admin());
create policy "Owner and admins see recipients" on public.marketing_recipients
  for select to authenticated using (public.is_admin());
create policy "Owner and admins log texts" on public.marketing_recipients
  for insert to authenticated with check (public.is_admin() and channel = 'text' and send_id is null and error is null);

grant select on public.marketing_sends to authenticated;
grant select, insert on public.marketing_recipients to authenticated;

-- Everyone you could reach, with when they were last serviced: past clients first.
create or replace function public.marketing_clients()
returns table (
  id uuid, name text, email text, phone_digits text, opted_out boolean,
  jobs integer, last_service timestamptz, car text,
  last_emailed timestamptz, last_texted timestamptz
)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.name, nullif(btrim(c.email), ''), c.phone_digits, c.email_opt_out_at is not null,
         coalesce(j.jobs, 0)::integer, j.last_service,
         (select concat_ws(' ', v.year, v.make, v.model)
            from public.appointments a join public.vehicles v on v.id = a.vehicle_id
            where a.customer_id = c.id and a.status = 'completed'
            order by coalesce(a.completed_at, a.starts_at) desc limit 1),
         (select max(r.sent_at) from public.marketing_recipients r where r.customer_id = c.id and r.channel = 'email' and r.error is null),
         (select max(r.sent_at) from public.marketing_recipients r where r.customer_id = c.id and r.channel = 'text')
  from public.customers c
  left join lateral (
    select count(*) as jobs, max(coalesce(a.completed_at, a.starts_at)) as last_service
    from public.appointments a
    where a.customer_id = c.id and a.status = 'completed'
  ) j on true
  where public.is_admin() and c.archived_at is null
  order by j.last_service desc nulls last, c.name
$$;
revoke execute on function public.marketing_clients() from public, anon;
grant execute on function public.marketing_clients() to authenticated;
