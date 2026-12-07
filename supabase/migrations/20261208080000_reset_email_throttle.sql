-- password-reset (the sign-in screen's branded "forgot password" email): one a minute per person.
alter table public.staff_members add column if not exists reset_sent_at timestamptz;
