// Emergency email when a technician calls out of a booked job: the owner, admins, managers
// (and the business email in Settings) hear right away that the appointment isn't covered.
//
//   POST { job_id }   from the CRM, right after "Technician called out" is saved.
//   → { ok: true, sent }   or { error: 'not_configured' } (503) until the email key is added.
//
// Sends through Resend (resend.com). Set these in Supabase → Edge Functions → Secrets:
//   RESEND_API_KEY   the API key (never in the CRM's code)
//   ALERT_FROM       optional, e.g. "Regen Light Alerts <alerts@regenlights.com>"; the
//                    domain has to be verified in Resend.
// Runs with the project's service-role key, which only exists here on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';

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

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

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

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) {
    return reply(503, {
      error: 'not_configured',
      message: 'The emergency email isn’t switched on yet. Add RESEND_API_KEY in Supabase → Edge Functions → Secrets.',
    });
  }

  const [{ data: settings }, { data: managers }, { data: tech }] = await Promise.all([
    admin.from('business_settings').select('timezone, business_name, business_email').eq('id', true).maybeSingle(),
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
  const link = `${PORTAL}#jobs/upcoming/${job.id}`;

  const subject = `EMERGENCY: ${who} called off. ${job.contact_name}, ${day} ${time(start)} is not covered`;
  const text = [
    `Emergency: technician called off. This appointment is no longer covered.`,
    '',
    `Technician: ${who}${job.callout_reason ? ` (${job.callout_reason})` : ''}`,
    `Client: ${job.contact_name}${job.contact_phone ? `, ${job.contact_phone}` : ''}`,
    `When: ${day}, ${time(start)} to ${time(end)}`,
    car ? `Vehicle: ${car}` : '',
    job.service_address ? `Where: ${job.service_address}` : '',
    '',
    `The client hasn't been told anything. Reassign it or reschedule them:`,
    link,
  ].filter((l) => l !== null).join('\n');
  const row = (k: string, val: string) =>
    val ? `<tr><td style="padding:6px 12px 6px 0;color:#b5cab7;font:13px Arial,sans-serif;text-transform:uppercase;letter-spacing:.04em">${esc(k)}</td><td style="padding:6px 0;color:#f8f7ef;font:15px Arial,sans-serif">${esc(val)}</td></tr>` : '';
  const html = `<!doctype html><html><body style="margin:0;background:#010902;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#0e241a;border:1px solid rgba(210,50,53,.52)">
    <div style="background:#d23235;color:#f8f7ef;padding:10px 16px;font:bold 14px Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase">Emergency · Appointment not covered</div>
    <div style="padding:20px 16px">
      <h1 style="margin:0 0 8px;color:#f8f7ef;font:bold 26px Impact,Arial Narrow,sans-serif;text-transform:uppercase">${esc(who)} called off</h1>
      <p style="margin:0 0 16px;color:#b5cab7;font:15px Arial,sans-serif">${esc(job.contact_name)}'s appointment has nobody on it.</p>
      <table style="border-collapse:collapse">
        ${row('Reason', job.callout_reason ?? '')}
        ${row('When', `${day}, ${time(start)} to ${time(end)}`)}
        ${row('Client', `${job.contact_name}${job.contact_phone ? ` · ${job.contact_phone}` : ''}`)}
        ${row('Vehicle', car)}
        ${row('Where', job.service_address ?? '')}
      </table>
      <p style="margin:16px 0;color:#b5cab7;font:14px Arial,sans-serif">The client hasn't been told anything. Reassign it or reschedule them.</p>
      <a href="${esc(link)}" style="display:inline-block;background:#d0fe38;color:#010902;padding:14px 18px;font:bold 15px Arial,sans-serif;text-transform:uppercase;text-decoration:none;letter-spacing:.04em">Open the job</a>
    </div>
  </div>
  <p style="max-width:560px;margin:12px auto 0;color:rgba(181,202,183,.52);font:12px Arial,sans-serif">${esc(business)} CRM · sent because a technician was marked out.</p>
</body></html>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('ALERT_FROM') || `${business} Alerts <alerts@regenlights.com>`,
      to: [...emails],
      subject,
      text,
      html,
    }),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    return reply(502, { error: 'email_failed', message: String((detail as Record<string, unknown>).message ?? `Email service answered ${res.status}`) });
  }
  return reply(200, { ok: true, sent: emails.size });
});
