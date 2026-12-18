-- The job day and the client's results link (docs/brain/04 §3.3–3.7, §3.13–3.14).
--
--   appointments: who's going, the job timer, the checklist, payment details, and a private
--                 share_token for the link the client gets ("portal.regenlights.com/r/<token>").
--   job_photos:   before and after photos, one pair per side (driver, passenger).
--   job-photos:   a private storage bucket. Staff read and write; anyone holding a finished
--                 job's link sees that job's photos (paths are random, only public_job hands
--                 them out).
--   public_job(token): what the results page shows. The one thing visitors without a sign-in
--                 can read, and only for a finished job (staff can preview any job).
--   business_settings: warranty length and the Google review link, for that page.

-- ── Appointments ────────────────────────────────────────────────────────────
alter table public.appointments
  add column assigned_to uuid references auth.users (id) on delete set null,
  add column started_at timestamptz,
  add column completed_at timestamptz,
  add column work_seconds int not null default 0 check (work_seconds >= 0),
  add column timer_started_at timestamptz, -- set while the timer runs
  add column checklist jsonb not null default '{}'::jsonb,
  add column cover_side text not null default 'driver' check (cover_side in ('driver', 'passenger')),
  add column share_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  add column link_sent_at timestamptz,
  add column paid_method text check (paid_method in ('card', 'cash', 'check', 'zelle', 'venmo', 'cashapp', 'other')),
  add column tip_cents int not null default 0 check (tip_cents >= 0);

-- ── Business: warranty and reviews ──────────────────────────────────────────
alter table public.business_settings
  add column warranty_months int not null default 24 check (warranty_months between 0 and 120),
  add column review_url text check (review_url is null or length(review_url) <= 300);

-- ── Photos ──────────────────────────────────────────────────────────────────
create table public.job_photos (
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  side text not null check (side in ('driver', 'passenger')),
  kind text not null check (kind in ('before', 'after')),
  path text not null unique,
  taken_at timestamptz not null default now(),
  taken_by uuid references auth.users (id) on delete set null default auth.uid(),
  primary key (appointment_id, side, kind)
);
alter table public.job_photos enable row level security;
create policy "Staff manage job photos" on public.job_photos
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.job_photos from anon;
grant select, insert, update, delete on public.job_photos to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- A photo of a finished job, so its results link can show it.
create or replace function public.job_photo_shared(p_name text)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.job_photos p
    join public.appointments a on a.id = p.appointment_id
    where p.path = p_name and a.status = 'completed'
  )
$$;

create policy "Staff manage job photo files" on storage.objects
  for all to authenticated
  using (bucket_id = 'job-photos' and public.is_staff())
  with check (bucket_id = 'job-photos' and public.is_staff());
create policy "Results links show finished jobs' photos" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'job-photos' and public.job_photo_shared(name));

-- ── The results page ────────────────────────────────────────────────────────
create or replace function public.public_job(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  a public.appointments;
  v public.vehicles;
  s public.business_settings;
  v_fog int := 0;
  v_done timestamptz;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  select * into a from public.appointments where share_token = p_token;
  if not found or a.status in ('cancelled', 'no_show') then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  -- Clients see a job once it's done; the team can preview it before.
  if a.status <> 'completed' and not public.is_staff() then
    return jsonb_build_object('ok', false, 'error', 'not_ready');
  end if;
  select * into v from public.vehicles where id = a.vehicle_id;
  select * into s from public.business_settings where id;
  if a.service = 'headfog' then v_fog := least(s.fog_price_cents, a.price_cents); end if;
  v_done := coalesce(a.completed_at, a.starts_at);

  return jsonb_build_object(
    'ok', true,
    'preview', a.status <> 'completed',
    'business', jsonb_build_object(
      'name', s.business_name,
      'phone', s.business_phone,
      'email', s.business_email,
      'website', s.website,
      'review_url', s.review_url,
      'tips', coalesce((s.payments ->> 'tips')::boolean, true),
      'tip_presets', coalesce(s.payments ->> 'tip_presets', '15, 20, 25'),
      'methods', coalesce(s.payments -> 'methods', '["card","cash"]'::jsonb),
      'footer', s.branding ->> 'invoice_footer'
    ),
    'job', jsonb_build_object(
      'first_name', split_part(trim(a.contact_name), ' ', 1),
      'vehicle', trim(concat_ws(' ', v.year::text, v.make, v.model)),
      'tier', v.tier,
      'service', a.service,
      'price_cents', a.price_cents,
      'fog_cents', v_fog,
      'completed_at', public.iso_utc(v_done),
      'warranty_months', s.warranty_months,
      'warranty_until', to_char((v_done at time zone s.timezone) + make_interval(months => s.warranty_months), 'YYYY-MM-DD'),
      'paid', a.paid_at is not null,
      'paid_cents', a.paid_cents,
      'tip_cents', a.tip_cents,
      'paid_method', a.paid_method,
      'cover_side', a.cover_side
    ),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('side', p.side, 'kind', p.kind, 'path', p.path) order by p.side, p.kind desc)
      from public.job_photos p where p.appointment_id = a.id
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.public_job(text) from public;
grant execute on function public.public_job(text) to anon, authenticated;
revoke all on function public.job_photo_shared(text) from public;
grant execute on function public.job_photo_shared(text) to anon, authenticated;
