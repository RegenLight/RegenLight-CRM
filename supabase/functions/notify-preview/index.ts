// "Here are some past projects" email to a client before their appointment, with a link to
// their own gallery page (portal.regenlights.com/g/<link code>, "Hey Luis, your Pilot is next").
//
//   POST {}   every 15 minutes from pg_cron (see supabase/migrations/20261215010000_gallery.sql),
//             and from the CRM right after a booking, so a same-day booking gets it straight away.
//   → { ok: true, sent, failed }
//
// Which jobs are due is decided in the database (claim_gallery_previews): booked and assigned,
// N hours before (Settings → Messages → Past projects email) or booked the same day, outside
// quiet hours, once per appointment. Calling it again early just finds nothing due, so it
// needs no sign-in. A send that fails is let go again for the next run. Promotional, so it
// carries the client's unsubscribe link, and unsubscribed clients are never claimed.
// Runs with the project's service-role key, which only exists here on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mailReady, sendMail } from '../_shared/mail.ts';
import { galleryPreview, PORTAL } from '../_shared/templates.ts';

const ALLOWED_ORIGINS = new Set([
  'https://portal.regenlights.com',
  'http://localhost:8767',
  'http://127.0.0.1:8767',
]);

function cors(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : PORTAL.slice(0, -1),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

type Due = {
  id: string;
  share_token: string;
  starts_at: string;
  contact_name: string | null;
  contact_email: string;
  assigned_to: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  unsubscribe_token: string | null;
};

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  // No way to send yet: leave everything due for when there is.
  if (!mailReady()) return reply(200, { ok: false, error: 'not_configured' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: due, error } = await admin.rpc('claim_gallery_previews');
  if (error) return reply(500, { error: 'claim_failed', message: error.message });
  const jobs = (due ?? []) as Due[];
  if (!jobs.length) return reply(200, { ok: true, sent: 0, failed: 0 });

  const { data: settings } = await admin
    .from('business_settings')
    .select('timezone, business_name, business_phone, business_email, website')
    .eq('id', true)
    .maybeSingle();
  const tz = settings?.timezone || 'America/Los_Angeles';
  const business = settings?.business_name || 'Regen Light';

  const techIds = [...new Set(jobs.map((j) => j.assigned_to).filter(Boolean))] as string[];
  const { data: techs } = techIds.length
    ? await admin.from('staff_members').select('user_id, name, first_name').in('user_id', techIds)
    : { data: [] };
  const techName = (id: string | null) => {
    const t = (techs ?? []).find((x) => x.user_id === id);
    return String(t?.first_name || String(t?.name ?? '').split(/\s+/)[0] || 'Your technician');
  };

  const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: tz });
  let sent = 0;
  let failed = 0;
  for (const job of jobs) {
    const start = new Date(job.starts_at);
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 86400000);
    const time = start.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    const shortTime = time.replace(':00', '');
    const today = dayKey(start) === dayKey(now);
    const when = today
      ? `today at ${shortTime}`
      : dayKey(start) === dayKey(tomorrow)
        ? `tomorrow at ${shortTime}`
        : `on ${start.toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' })} at ${shortTime}`;
    const day = today ? 'Today' : start.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' });

    const { subject, text, html } = galleryPreview({
      business: { name: business, phone: settings?.business_phone, email: settings?.business_email, website: settings?.website },
      clientName: String(job.contact_name ?? ''),
      car: [job.make, job.model].filter(Boolean).join(' '),
      when,
      day,
      time,
      tech: techName(job.assigned_to),
      link: `${PORTAL}g/${job.share_token}`,
      unsubscribeUrl: job.unsubscribe_token ? `${PORTAL}unsubscribe.html?t=${job.unsubscribe_token}` : undefined,
    });
    const replyTo = settings?.business_email || undefined;
    const result = await sendMail({
      fromName: business,
      resendFrom: Deno.env.get('BOOKING_FROM') || `${business} <bookings@regenlights.com>`,
      to: [job.contact_email.trim()],
      replyTo,
      // One-click unsubscribe from the mail app (handled by the marketing function)
      headers: job.unsubscribe_token
        ? {
            'List-Unsubscribe': `<${Deno.env.get('SUPABASE_URL')}/functions/v1/marketing?u=${job.unsubscribe_token}>${replyTo ? `, <mailto:${replyTo}?subject=unsubscribe>` : ''}`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          }
        : undefined,
      subject,
      text,
      html,
    });
    if (result.ok) {
      sent += 1;
    } else {
      failed += 1;
      // Try again on the next run.
      await admin.from('appointments').update({ preview_sent_at: null }).eq('id', job.id);
      console.error('preview email failed', job.id, result.message);
    }
  }
  return reply(200, { ok: true, sent, failed });
});
