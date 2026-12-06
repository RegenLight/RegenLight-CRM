-- Paying online with a card, through Stripe (supabase/functions/job-pay, stripe-webhook).
--
-- Each online payment is a real Stripe invoice (service, fog lights and tip as lines), paid on
-- the client's results page with Stripe's card form in the Regen Light colors. The Stripe
-- secret key lives only in the Edge Function secrets, never in the database or the browser.

alter table public.customers
  add column if not exists stripe_customer_id text;

alter table public.appointments
  add column if not exists stripe_invoice_id text,
  add column if not exists stripe_invoice_tip_cents integer check (stripe_invoice_tip_cents >= 0);

create index if not exists appointments_stripe_invoice_idx on public.appointments (stripe_invoice_id)
  where stripe_invoice_id is not null;
