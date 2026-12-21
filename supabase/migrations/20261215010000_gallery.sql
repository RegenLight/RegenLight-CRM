-- The gallery: past work clients can browse before their appointment.
--
--   appointments.gallery_hidden   a finished job the client didn't want shown (the Terms promise that).
--   appointments.preview_sent_at  when the "here's our past work" email went out, so it goes once.
--   gallery_projects              past work from before the CRM, added by hand (vehicle, city,
--                                 before and after photos per side). Photos live in job-photos
--                                 under gallery/<id>/.
--   public_gallery(token)         what portal.regenlights.com/g shows: every finished job and past
--                                 project with a before/after pair, newest first. No names, no
--                                 addresses, just the car and the city. With a client's link
--                                 token it also says hi to them by first name.
--   claim_gallery_previews()      for notify-preview, every 15 minutes: confirmed jobs due their
--                                 preview email (N hours before, or straight away when booked the
--                                 same day), outside quiet hours. Marks them so each goes once.

alter table public.appointments
  add column if not exists gallery_hidden boolean not null default false,
  add column if not exists preview_sent_at timestamptz;

-- ── Past projects ───────────────────────────────────────────────────────────
create table if not exists public.gallery_projects (
  id uuid primary key default gen_random_uuid(),
  year int check (year is null or year between 1950 and 2100),
  make text not null check (length(trim(make)) between 1 and 40),
  model text check (model is null or length(model) <= 60),
  city text check (city is null or length(city) <= 60),
  tier text check (tier is null or tier in ('standard', 'premium')),
  done_on date,
  hidden boolean not null default false,
  -- [{ "side": "driver" | "passenger", "kind": "before" | "after", "path": "gallery/<id>/..." }]
  photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array'),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null default auth.uid()
);
alter table public.gallery_projects enable row level security;
drop policy if exists "Staff manage gallery projects" on public.gallery_projects;
create policy "Staff manage gallery projects" on public.gallery_projects
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.gallery_projects from anon;
grant select, insert, update, delete on public.gallery_projects to authenticated;

-- A past project's photo, while the project is shown.
create or replace function public.gallery_photo_shared(p_name text)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.gallery_projects g, jsonb_array_elements(g.photos) e
    where not g.hidden and e ->> 'path' = p_name
  )
$$;
revoke all on function public.gallery_photo_shared(text) from public;
grant execute on function public.gallery_photo_shared(text) to anon, authenticated;

drop policy if exists "The gallery shows past projects' photos" on storage.objects;
create policy "The gallery shows past projects' photos" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'job-photos' and public.gallery_photo_shared(name));

-- ── What the gallery page shows ─────────────────────────────────────────────
create or replace function public.public_gallery(p_token text default null)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.business_settings;
  a public.appointments;
  v public.vehicles;
  v_hi jsonb;
begin
  select * into s from public.business_settings where id;
  if p_token ~ '^[0-9a-f]{32}$' then
    select * into a from public.appointments where share_token = p_token and status not in ('cancelled', 'no_show');
    if found then
      select * into v from public.vehicles where id = a.vehicle_id;
      v_hi := jsonb_build_object(
        'first_name', split_part(trim(a.contact_name), ' ', 1),
        'year', v.year, 'make', v.make, 'model', v.model, 'tier', v.tier,
        'starts_at', public.iso_utc(a.starts_at),
        'upcoming', a.status <> 'completed' and a.starts_at > now()
      );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'hi', v_hi,
    'business', jsonb_build_object(
      'name', s.business_name,
      'phone', s.business_phone,
      'website', s.website,
      'timezone', s.timezone
    ),
    'items', coalesce((
      select jsonb_agg(item order by item ->> 'done' desc nulls last)
      from (
        select item from (
          -- Finished jobs from the CRM
          select jsonb_build_object(
            'year', vj.year, 'make', vj.make, 'model', vj.model, 'tier', vj.tier,
            'city', public.address_place(j.service_address) ->> 'city',
            'done', to_char(coalesce(j.completed_at, j.starts_at) at time zone s.timezone, 'YYYY-MM-DD'),
            'cover', j.cover_side,
            'photos', (select jsonb_agg(jsonb_build_object('side', p.side, 'kind', p.kind, 'path', p.path))
                       from public.job_photos p where p.appointment_id = j.id)
          ) as item
          from public.appointments j
          left join public.vehicles vj on vj.id = j.vehicle_id
          where j.status = 'completed' and not j.gallery_hidden
            and exists (select 1 from public.job_photos p where p.appointment_id = j.id
                        group by p.side having count(distinct p.kind) = 2)
          union all
          -- Past projects added by hand
          select jsonb_build_object(
            'year', g.year, 'make', g.make, 'model', g.model, 'tier', g.tier,
            'city', g.city,
            'done', to_char(coalesce(g.done_on, g.created_at::date), 'YYYY-MM-DD'),
            'cover', coalesce((select e ->> 'side' from jsonb_array_elements(g.photos) e where e ->> 'kind' = 'after' order by e ->> 'side' limit 1), 'driver'),
            'photos', g.photos
          )
          from public.gallery_projects g
          where not g.hidden
            and exists (select 1 from jsonb_array_elements(g.photos) e
                        group by e ->> 'side' having count(distinct e ->> 'kind') = 2)
        ) all_items
        order by item ->> 'done' desc nulls last
        limit 80
      ) newest
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.public_gallery(text) from public;
grant execute on function public.public_gallery(text) to anon, authenticated;

-- ── The preview email, on a timer ───────────────────────────────────────────
create or replace function public.claim_gallery_previews()
returns table (
  id uuid, share_token text, starts_at timestamptz, contact_name text, contact_email text,
  assigned_to uuid, year int, make text, model text
)
language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.business_settings;
  v_hours int;
  v_now time;
  v_qs time;
  v_qe time;
begin
  select * into s from public.business_settings where business_settings.id;
  v_hours := coalesce(nullif(s.communication ->> 'preview_hours', '')::int, 4);
  if v_hours <= 0 then return; end if;

  -- Quiet hours (Settings → Messages): nothing goes out overnight.
  v_now := (now() at time zone s.timezone)::time;
  v_qs := coalesce(nullif(s.communication ->> 'quiet_start', ''), '20:00')::time;
  v_qe := coalesce(nullif(s.communication ->> 'quiet_end', ''), '08:00')::time;
  if (v_qs > v_qe and (v_now >= v_qs or v_now < v_qe)) or (v_qs < v_qe and v_now >= v_qs and v_now < v_qe) then
    return;
  end if;

  -- Nothing in the gallery yet: nothing to show them.
  if coalesce(jsonb_array_length(public.public_gallery(null) -> 'items'), 0) = 0 then return; end if;

  return query
  with claimed as (
    update public.appointments a set preview_sent_at = now()
    where a.status = 'confirmed'
      and a.assigned_to is not null
      and a.preview_sent_at is null
      and a.contact_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'
      and a.starts_at > now() + interval '20 minutes'
      and (
        a.starts_at <= now() + make_interval(hours => v_hours)
        -- booked for today: right after the confirmation
        or (a.created_at at time zone s.timezone)::date = (a.starts_at at time zone s.timezone)::date
      )
    returning a.id, a.share_token, a.starts_at, a.contact_name, a.contact_email, a.assigned_to, a.vehicle_id
  )
  select c.id, c.share_token, c.starts_at, c.contact_name, c.contact_email, c.assigned_to, v.year, v.make, v.model
  from claimed c left join public.vehicles v on v.id = c.vehicle_id;
end $$;
revoke execute on function public.claim_gallery_previews() from public, anon, authenticated;
grant execute on function public.claim_gallery_previews() to service_role;

-- A job moved to a new day gets its preview again before the new time.
create or replace function public.preview_watch()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.starts_at is distinct from old.starts_at and new.starts_at > now() then
    new.preview_sent_at := null;
  end if;
  return new;
end $$;
revoke execute on function public.preview_watch() from public, anon, authenticated;
drop trigger if exists preview_watch on public.appointments;
create trigger preview_watch before update on public.appointments
for each row execute function public.preview_watch();

-- Every 15 minutes.
select cron.unschedule(jobid) from cron.job where jobname = 'gallery-previews';
select cron.schedule(
  'gallery-previews',
  '3,18,33,48 * * * *',
  $cron$
  select net.http_post(
    url := 'https://wlnpjbceqkczpovbhmhz.supabase.co/functions/v1/notify-preview',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000
  );
  $cron$
);
