// "You're booked" email to the client, sent when the team books their appointment in the CRM
// (slide to book): the day and time, the time frame, who's coming, the car, where, and the total.
//
//   POST { job_id }   from the CRM, right after the booking is saved.
//   → { ok: true }, { ok: false, error: 'no_email' | 'off' }, or { error: 'not_configured' } (503)
//     until the email key is added.
//
// Sends through Resend (resend.com), like the call-out alert. Supabase → Edge Functions → Secrets:
//   RESEND_API_KEY   the API key (never in the CRM's code)
//   BOOKING_FROM     optional, e.g. "Regen Light <bookings@regenlights.com>"; the domain has to
//                    be verified in Resend. Replies go to the business email in Settings.
// Runs with the project's service-role key, which only exists here on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';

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
    .select('id, status, service, starts_at, duration_minutes, price_cents, contact_name, contact_email, service_address, assigned_to, vehicle:vehicles(year,make,model)')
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

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) {
    return reply(503, {
      error: 'not_configured',
      message: 'Confirmation emails aren’t switched on yet. Add RESEND_API_KEY in Supabase → Edge Functions → Secrets.',
    });
  }

  const { data: tech } = await admin.from('staff_members').select('name, first_name').eq('user_id', job.assigned_to).maybeSingle();
  const tz = settings?.timezone || 'America/Los_Angeles';
  const start = new Date(job.starts_at);
  const end = new Date(start.getTime() + job.duration_minutes * 60000);
  const day = start.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' });
  const time = (d: Date) => d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const hours = Math.round((job.duration_minutes / 60) * 10) / 10;
  const v = (job.vehicle ?? {}) as Record<string, unknown>;
  const car = [v.year, v.make, v.model].filter(Boolean).join(' ');
  const first = String(job.contact_name ?? '').trim().split(/\s+/)[0] || 'there';
  const techName = String(tech?.first_name || String(tech?.name ?? '').split(/\s+/)[0] || 'Your technician');
  const business = settings?.business_name || 'Regen Light';
  const service = job.service === 'headfog' ? 'Headlight + fog light restoration' : 'Headlight restoration';
  const total = `$${(Number(job.price_cents ?? 0) / 100).toFixed(2)}`;
  const phone = settings?.business_phone ?? '';
  const warranty = Number(settings?.warranty_months ?? 0);

  const subject = `You're booked: ${day} at ${time(start)}`;
  const text = [
    `Hi ${first}, you're booked!`,
    '',
    `When: ${day}, ${time(start)}`,
    `Time frame: about ${hours} hours, ${time(start)} to ${time(end)}`,
    `Technician: ${techName}`,
    `Service: ${service}`,
    car ? `Vehicle: ${car}` : '',
    job.service_address ? `Where: ${job.service_address}` : '',
    `Total: ${total}`,
    '',
    `${techName} will come to you. We'll send a reminder before your appointment.`,
    phone ? `Need to change anything? Call or text ${phone}, or just reply to this email.` : 'Need to change anything? Just reply to this email.',
    '',
    `Thanks for booking with ${business}!`,
  ].filter((l, i, all) => l !== '' || all[i - 1] !== '').join('\n');

  const row = (k: string, val: string, strong = false) =>
    val ? `<tr><td style="padding:8px 16px 8px 0;color:#b5cab7;font:12px Arial,sans-serif;text-transform:uppercase;letter-spacing:.06em;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:8px 0;color:#f8f7ef;font:${strong ? 'bold 18px' : '15px'} Arial,sans-serif">${esc(val)}</td></tr>` : '';
  const html = `<!doctype html><html><body style="margin:0;background:#010902;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#0e241a;border:1px solid rgba(208,254,56,.52)">
    <div style="background:#d0fe38;color:#010902;padding:10px 16px;font:bold 14px Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase">Appointment confirmed</div>
    <div style="padding:20px 16px">
      <h1 style="margin:0 0 6px;color:#f8f7ef;font:bold 30px Impact,Arial Narrow,sans-serif;text-transform:uppercase">You're booked, ${esc(first)}</h1>
      <p style="margin:0 0 16px;color:#b5cab7;font:15px Arial,sans-serif">${esc(techName)} will see you ${esc(day)} at ${esc(time(start))}.</p>
      <table style="border-collapse:collapse;width:100%">
        ${row('When', `${day}, ${time(start)}`)}
        ${row('Time frame', `About ${hours} hours · ${time(start)} to ${time(end)}`)}
        ${row('Technician', techName)}
        ${row('Service', service)}
        ${row('Vehicle', car)}
        ${row('Where', job.service_address ?? '')}
        ${row('Total', total, true)}
      </table>
      ${warranty ? `<p style="margin:16px 0 0;color:#b5cab7;font:14px Arial,sans-serif">Includes a ${warranty}-month warranty.</p>` : ''}
      <p style="margin:16px 0 0;color:#b5cab7;font:14px Arial,sans-serif">We'll send a reminder before your appointment. ${phone ? `Need to change anything? Call or text <a href="tel:${esc(phone.replace(/[^\d+]/g, ''))}" style="color:#d0fe38">${esc(phone)}</a>, or reply to this email.` : 'Need to change anything? Just reply to this email.'}</p>
    </div>
  </div>
  <p style="max-width:560px;margin:12px auto 0;color:rgba(181,202,183,.52);font:12px Arial,sans-serif">${esc(business)}${settings?.website ? ` · ${esc(settings.website)}` : ''}</p>
</body></html>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('BOOKING_FROM') || `${business} <bookings@regenlights.com>`,
      to: [to],
      reply_to: settings?.business_email || undefined,
      subject,
      text,
      html,
    }),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    return reply(502, { error: 'email_failed', message: String((detail as Record<string, unknown>).message ?? `Email service answered ${res.status}`) });
  }
  return reply(200, { ok: true });
});
