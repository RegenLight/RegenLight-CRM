# regen_auto_CRM

An affordable field-service CRM with online booking hosted on a subdomain of the
business's own website. Built for service businesses that are just starting out.

**Status:** research and planning. First UI screen (the CRM "Today" tab) is in `app/`; the
booking form (website + CRM) and its Supabase backend are in `booking/` and `supabase/`.

- `BRIEF.md`: team brief, ground rules, goals and current status
- `research/transcripts/`: transcripts and descriptions of the 20 FielddEDU tutorial videos
- `research/site/llms.txt`: fieldd.co's published product and pricing summary
- `app/`: the web app (first screen: Today tab). See `app/README.md` to run it.
- `booking/`: the 5-step booking form (Framer code component, also used by the CRM's "+"
  button) and how to connect it. See `booking/README.md`.
- `supabase/migrations/`: the booking backend (schedule, availability, bookings, photos).
