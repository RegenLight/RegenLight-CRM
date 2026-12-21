-- The server functions (delete-job, notify-booking, notify-callout, job-pay, stripe-webhook,
-- team-invite) run as service_role, which this project never granted any table to, so every
-- one of them was refused. service_role only exists on the server; the browser never has it.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
