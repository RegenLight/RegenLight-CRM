-- The "past projects" email before an appointment is promotional, so it follows the same
-- rule as Marketing emails: it carries the client's unsubscribe link, and anyone who has
-- unsubscribed (customers.email_opt_out_at, on their record or any record with the same
-- email) doesn't get it. claim_gallery_previews now also returns the unsubscribe token.

drop function if exists public.claim_gallery_previews();

create function public.claim_gallery_previews()
returns table (
  id uuid, share_token text, starts_at timestamptz, contact_name text, contact_email text,
  assigned_to uuid, year int, make text, model text, unsubscribe_token uuid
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
      -- Unsubscribed: never
      and not exists (
        select 1 from public.customers cu
        where cu.email_opt_out_at is not null
          and (cu.id = a.customer_id or lower(btrim(cu.email)) = lower(btrim(a.contact_email)))
      )
    returning a.id, a.share_token, a.starts_at, a.contact_name, a.contact_email, a.assigned_to, a.vehicle_id, a.customer_id
  )
  select c.id, c.share_token, c.starts_at, c.contact_name, c.contact_email, c.assigned_to, v.year, v.make, v.model,
         cu.unsubscribe_token
  from claimed c
  left join public.vehicles v on v.id = c.vehicle_id
  left join public.customers cu on cu.id = c.customer_id;
end $$;
revoke execute on function public.claim_gallery_previews() from public, anon, authenticated;
grant execute on function public.claim_gallery_previews() to service_role;
