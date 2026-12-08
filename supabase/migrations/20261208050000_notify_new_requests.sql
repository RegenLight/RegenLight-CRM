-- Email the business the moment a customer books on the website.
-- A trigger on new website bookings calls the notify-request function through pg_net. The call
-- is queued with the booking itself, so a booking that fails sends nothing, and a failed call
-- never blocks the booking. The function sends once per booking (request_notified_at).
create extension if not exists pg_net with schema extensions;

alter table public.appointments add column if not exists request_notified_at timestamptz;

create or replace function public.notify_new_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform net.http_post(
      url := 'https://wlnpjbceqkczpovbhmhz.supabase.co/functions/v1/notify-request',
      body := jsonb_build_object('job_id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  exception when others then
    raise warning 'notify_new_request: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke execute on function public.notify_new_request() from public, anon, authenticated;

drop trigger if exists appointments_notify_new_request on public.appointments;
create trigger appointments_notify_new_request
  after insert on public.appointments
  for each row
  when (new.source = 'website')
  execute function public.notify_new_request();
