// "Appointment confirmed" email to the client, sent when the team books their appointment in the CRM
// (slide to book): the day and time, the time frame, who's coming, the car, where, and the total.
//
//   POST { job_id }   from the CRM, right after the booking is saved.
//   → { ok: true }, { ok: false, error: 'no_email' | 'off' }, or { error: 'not_configured' } (503)
//     until the email key is added.
//
// Sends through Gmail (GMAIL_USER + GMAIL_APP_PASSWORD) or Resend: see ../_shared/mail.ts.
// Replies go to the business email in Settings.
// Runs with the project's service-role key, which only exists here on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mailReady, NOT_SET_UP, sendMail } from '../_shared/mail.ts';
import { bookingConfirmed } from '../_shared/templates.ts';

const PORTAL = 'https://portal.regenlights.com/';
const ALLOWED_ORIGINS = new Set([
  'https://portal.regenlights.com',
  'http://localhost:8767',
  'http://127.0.0.1:8767',
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cors(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : PORTAL.slice(0, -1),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}


Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Who's asking: anyone active on the team.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(jwt);
  if (!caller?.user) return reply(401, { error: 'signed_out' });
  const { data: me } = await admin.from('staff_members').select('active').eq('user_id', caller.user.id).maybeSingle();
  if (!me?.active) return reply(403, { error: 'not_allowed', message: 'Only the team can send this.' });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const jobId = String(body.job_id ?? '');
  if (!UUID.test(jobId)) return reply(400, { error: 'bad_request' });

  const { data: job } = await admin
    .from('appointments')
    .select('id, status, service, starts_at, duration_minutes, price_cents, contact_name, contact_email, service_address, assigned_to, agreed_at, agreement_text, vehicle:vehicles(year,make,model)')
    .eq('id', jobId)
    .maybeSingle();
  if (!job) return reply(404, { error: 'not_found', message: 'That job isn’t there any more.' });
  if (job.status !== 'confirmed' || !job.assigned_to) {
    return reply(409, { error: 'not_booked', message: 'That job isn’t booked with someone yet.' });
  }
  if (new Date(job.starts_at).getTime() < Date.now()) {
    return reply(409, { error: 'past', message: 'That appointment has already started.' });
  }
  const to = String(job.contact_email ?? '').trim();
  if (!EMAIL.test(to)) return reply(200, { ok: false, error: 'no_email' });

  const { data: settings } = await admin
    .from('business_settings')
    .select('timezone, business_name, business_phone, business_email, website, warranty_months, communication')
    .eq('id', true)
    .maybeSingle();
  const confirmBy = (settings?.communication as Record<string, unknown> | null)?.confirm_by;
  if (Array.isArray(confirmBy) && !confirmBy.includes('email')) return reply(200, { ok: false, error: 'off' });

  if (!mailReady()) {
    return reply(503, { error: 'not_configured', message: `Confirmation emails aren’t switched on yet. ${NOT_SET_UP}` });
  }

  const { data: tech } = await admin.from('staff_members').select('name, first_name').eq('user_id', job.assigned_to).maybeSingle();
  const tz = settings?.timezone || 'America/Los_Angeles';
  const start = new Date(job.starts_at);
  const end = new Date(start.getTime() + job.duration_minutes * 60000);
  const day = start.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' });
  const time = (d: Date) => d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const v = (job.vehicle ?? {}) as Record<string, unknown>;
  const car = [v.year, v.make, v.model].filter(Boolean).join(' ');
  const techName = String(tech?.first_name || String(tech?.name ?? '').split(/\s+/)[0] || 'Your technician');
  const business = settings?.business_name || 'Regen Light';
  const service = job.service === 'headfog' ? 'Headlights + Fog Lights' : 'Headlight Restoration';
  const total = `$${(Number(job.price_cents ?? 0) / 100).toFixed(2)}`;
  const phone = settings?.business_phone ?? '';
  const warranty = Number(settings?.warranty_months ?? 0);

  const { subject, text, html } = bookingConfirmed({
    business: { name: business, phone, email: settings?.business_email, website: settings?.website },
    clientName: String(job.contact_name ?? ''),
    day,
    start: time(start),
    end: time(end),
    tech: techName,
    service,
    car,
    address: job.service_address ?? '',
    total,
    warrantyMonths: warranty,
    agreement: job.agreed_at && job.agreement_text
      ? {
          text: String(job.agreement_text),
          at: new Date(job.agreed_at).toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
        }
      : null,
  });

  const sent = await sendMail({
    fromName: business,
    resendFrom: Deno.env.get('BOOKING_FROM') || `${business} <bookings@regenlights.com>`,
    to: [to],
    replyTo: settings?.business_email || undefined,
    subject,
    text,
    html,
  });
  if (!sent.ok) return reply(502, { error: 'email_failed', message: sent.message });
  return reply(200, { ok: true });
});
