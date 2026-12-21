// Emergency email when a technician calls out of a booked job: the owner, admins, managers
// (and the business email in Settings) hear right away that the appointment isn't covered.
//
//   POST { job_id }   from the CRM, right after "Technician called out" is saved.
//   → { ok: true, sent }   or { error: 'not_configured' } (503) until the email key is added.
//
// Sends through Gmail (GMAIL_USER + GMAIL_APP_PASSWORD) or Resend: see ../_shared/mail.ts.
// Runs with the project's service-role key, which only exists here on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mailReady, NOT_SET_UP, sendMail } from '../_shared/mail.ts';
import { calledOff } from '../_shared/templates.ts';

const PORTAL = 'https://portal.regenlights.com/';
const ALLOWED_ORIGINS = new Set([
  'https://portal.regenlights.com',
  'http://localhost:8767',
  'http://127.0.0.1:8767',
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    .select('id, starts_at, duration_minutes, contact_name, contact_phone, service_address, assigned_to, callout_tech, callout_reason, callout_at, vehicle:vehicles(year,make,model)')
    .eq('id', jobId)
    .maybeSingle();
  if (!job) return reply(404, { error: 'not_found', message: 'That job isn’t there any more.' });
  if (!job.callout_at || job.assigned_to) {
    return reply(409, { error: 'covered', message: 'That job isn’t waiting for coverage.' });
  }
  // One alert per call-out (a second press within ten minutes doesn't send again).
  if (Date.now() - new Date(job.callout_at).getTime() > 10 * 60 * 1000) {
    return reply(409, { error: 'too_late', message: 'That call-out was a while ago; no new email sent.' });
  }

  if (!mailReady()) {
    return reply(503, { error: 'not_configured', message: `The emergency email isn’t switched on yet. ${NOT_SET_UP}` });
  }

  const [{ data: settings }, { data: managers }, { data: tech }] = await Promise.all([
    admin.from('business_settings').select('timezone, business_name, business_email, business_phone, website').eq('id', true).maybeSingle(),
    admin.from('staff_members').select('user_id').eq('active', true).in('role', ['owner', 'admin', 'manager']),
    admin.from('staff_members').select('name, first_name').eq('user_id', job.callout_tech).maybeSingle(),
  ]);
  const emails = new Set<string>();
  for (const m of managers ?? []) {
    const { data } = await admin.auth.admin.getUserById(m.user_id);
    if (data?.user?.email) emails.add(data.user.email.toLowerCase());
  }
  if (settings?.business_email) emails.add(String(settings.business_email).toLowerCase());
  if (!emails.size) return reply(200, { ok: true, sent: 0 });

  const tz = settings?.timezone || 'America/Los_Angeles';
  const start = new Date(job.starts_at);
  const end = new Date(start.getTime() + job.duration_minutes * 60000);
  const day = start.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' });
  const time = (d: Date) => d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const v = (job.vehicle ?? {}) as Record<string, unknown>;
  const car = [v.year, v.make, v.model].filter(Boolean).join(' ');
  const who = tech?.name || tech?.first_name || 'A technician';
  const business = settings?.business_name || 'Regen Light';

  const { subject, text, html } = calledOff({
    business: { name: business, phone: settings?.business_phone, email: settings?.business_email, website: settings?.website },
    jobId: job.id,
    tech: who,
    reason: job.callout_reason ?? '',
    clientName: String(job.contact_name ?? ''),
    clientPhone: String(job.contact_phone ?? ''),
    day,
    start: time(start),
    end: time(end),
    car,
    address: job.service_address ?? '',
  });

  const sent = await sendMail({
    fromName: `${business} Alerts`,
    resendFrom: Deno.env.get('ALERT_FROM') || `${business} Alerts <alerts@regenlights.com>`,
    to: [...emails],
    subject,
    text,
    html,
  });
  if (!sent.ok) return reply(502, { error: 'email_failed', message: sent.message });
  return reply(200, { ok: true, sent: emails.size });
});
