-- Supabase security check: pin the search path of the small helper functions.
alter function public.holds_crew(text) set search_path = public, pg_temp;
alter function public.touch_updated_at() set search_path = public, pg_temp;
alter function public.iso_utc(timestamptz) set search_path = public, pg_temp;
