-- Booking agreement: the last step of the booking form has a required box where the client
-- agrees to pay the total shown when the job is done, and to the Terms of Service and the
-- Reschedule & Cancellation Policy. Each booking keeps proof of it, word for word: the text
-- shown (with the total in it), its version, when, and from which device and address.
-- Nobody can change it afterwards, not even the owner.

alter table public.appointments
  add column if not exists agreed_at timestamptz,
  add column if not exists agreement_text text check (agreement_text is null or length(agreement_text) <= 2000),
  add column if not exists agreement_version text check (agreement_version is null or length(agreement_version) <= 40),
  add column if not exists agreement_total_cents integer,
  add column if not exists agreement_ip text,
  add column if not exists agreement_user_agent text;

-- The proof is written once, when the booking is made, and never changes.
create or replace function public.keep_booking_agreement()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.agreed_at := old.agreed_at;
  new.agreement_text := old.agreement_text;
  new.agreement_version := old.agreement_version;
  new.agreement_total_cents := old.agreement_total_cents;
  new.agreement_ip := old.agreement_ip;
  new.agreement_user_agent := old.agreement_user_agent;
  return new;
end $$;

drop trigger if exists appointments_keep_agreement on public.appointments;
create trigger appointments_keep_agreement
  before update on public.appointments
  for each row execute function public.keep_booking_agreement();

-- create_booking saves the agreement the form sends.
do $$
declare
  d text := pg_get_functiondef('public.create_booking(jsonb)'::regprocedure);
  a text := 'contact_name, contact_phone, contact_email, service_address, preferred_contact, created_by
  ) values (';
  b text := 'v_name, v_phone, v_email, v_address, v_preferred,
    case when v_staff then auth.uid() end
  )';
  h text := 'v_tech uuid;
begin';
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1
     or (length(d) - length(replace(d, b, ''))) / length(b) <> 1
     or (length(d) - length(replace(d, h, ''))) / length(h) <> 1 then
    raise exception 'create_booking changed: add the booking agreement by hand';
  end if;
  d := replace(d, h, 'v_tech uuid;
  v_agreed boolean := coalesce(b #>> ''{agreement,accepted}'', '''') = ''true''
                      and length(btrim(coalesce(b #>> ''{agreement,text}'', ''''))) > 0;
  v_headers json;
begin
  begin
    v_headers := nullif(current_setting(''request.headers'', true), '''')::json;
  exception when others then
    v_headers := null;
  end;');
  d := replace(d, a, 'contact_name, contact_phone, contact_email, service_address, preferred_contact, created_by,
    agreed_at, agreement_text, agreement_version, agreement_total_cents, agreement_ip, agreement_user_agent
  ) values (');
  d := replace(d, b, 'v_name, v_phone, v_email, v_address, v_preferred,
    case when v_staff then auth.uid() end,
    case when v_agreed then now() end,
    case when v_agreed then left(btrim(b #>> ''{agreement,text}''), 2000) end,
    case when v_agreed then left(b #>> ''{agreement,version}'', 40) end,
    case when v_agreed and coalesce(b #>> ''{agreement,totalCents}'', '''') ~ ''^[0-9]{1,7}$''
         then (b #>> ''{agreement,totalCents}'')::int end,
    case when v_agreed then left(btrim(split_part(coalesce(v_headers ->> ''x-forwarded-for'', ''''), '','', 1)), 64) end,
    case when v_agreed then left(v_headers ->> ''user-agent'', 300) end
  )');
  execute d;
end $$;
