/**
 * Where the CRM finds its backend. Everything here ships to the browser, so it must all be
 * public: paste only a Supabase *publishable* (anon) key, never a secret or service-role key.
 * Leave crmUrl empty to try the app with sample data (nothing is saved).
 *
 * The website form (booking/RegenQuoteForm.tsx in Framer) takes the same URL and key in its
 * "CRM Connection" panel, so both read the same schedule and save to the same place.
 */
export const config = {
  // 'https://<project>.supabase.co', or your own server, e.g. 'https://portal.regenlight.com/api'
  crmUrl: 'https://wlnpjbceqkczpovbhmhz.supabase.co',
  // Supabase publishable key ('sb_publishable_…') or legacy anon key ('eyJ…'); a token for your own server
  crmKey: 'sb_publishable_VQmuQwMC18q0PijamBpvhg_xejOktOD',
  // 'auto' (detect from the URL) | 'supabase' | 'http' (your own server, see booking/README.md)
  crmMode: 'auto',
  timezone: 'America/Los_Angeles',
  // Optional: address suggestions (Google Places API New; restrict the key to your domains)
  googleApiKey: '',
  // Optional: also send each booking here (e.g. the Google Sheet Apps Script /exec URL)
  submitUrl: '',
};
