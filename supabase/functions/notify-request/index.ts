// "New booking request" email to the business, the moment a customer books on the website.
//
//   POST { job_id }   from the database itself (a trigger on new website bookings, via pg_net).
//   → { ok: true, sent } | { ok: false, error } | { error: 'not_configured' } (503)
//
// Goes to the business email in Settings plus every active owner, admin and manager. Replying
// goes straight to the customer. Sent once per booking, and only for one made in the last 15
// minutes, so calling it by hand can't be used to send anything else.
// Sends through Gmail (GMAIL_USER + GMAIL_APP_PASSWORD) or Resend: see ../_shared/mail.ts.
// Runs with the project's service-role key, which only exists here on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mailReady, NOT_SET_UP, sendMail } from '../_shared/mail.ts';

const PORTAL = 'https://portal.regenlights.com/';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const SERVICE: Record<string, string> = { head: 'Headlight restoration', headfog: 'Headlights + fog lights' };
const CONDITION: Record<string, string> = { hazy: 'Light haze', cloudy: 'Cloudy or yellowed', severe: 'Severe' };
const CONTACT: Record<string, string> = { text: 'Text', call: 'Call', email: 'Email' };

Deno.serve(async (req) => {
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const jobId = String(body.job_id ?? '');
  if (!UUID.test(jobId)) return reply(400, { error: 'bad_request' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: job } = await admin
    .from('appointments')
    .select('id, source, created_at, request_notified_at, service, lens_condition, starts_at, duration_minutes, price_cents, contact_name, contact_phone, contact_email, service_address, preferred_contact, vehicle:vehicles(year,make,model)')
    .eq('id', jobId)
    .maybeSingle();
  if (!job || job.source !== 'website') return reply(404, { ok: false, error: 'not_found' });
  if (job.request_notified_at) return reply(200, { ok: false, error: 'already_sent' });
  if (Date.now() - new Date(job.created_at).getTime() > 15 * 60 * 1000) return reply(200, { ok: false, error: 'too_old' });
  if (!mailReady()) return reply(503, { error: 'not_configured', message: NOT_SET_UP });

  // Claim it first, so two calls can't both send.
  const { data: claimed } = await admin
    .from('appointments')
    .update({ request_notified_at: new Date().toISOString() })
    .eq('id', jobId)
    .is('request_notified_at', null)
    .select('id');
  if (!claimed?.length) return reply(200, { ok: false, error: 'already_sent' });

  const [{ data: settings }, { data: managers }] = await Promise.all([
    admin.from('business_settings').select('timezone, business_name, business_email').eq('id', true).maybeSingle(),
    admin.from('staff_members').select('user_id').eq('active', true).in('role', ['owner', 'admin', 'manager']),
  ]);
  const emails = new Set<string>();
  if (settings?.business_email) emails.add(String(settings.business_email).trim().toLowerCase());
  for (const m of managers ?? []) {
    const { data } = await admin.auth.admin.getUserById(m.user_id);
    if (data?.user?.email) emails.add(data.user.email.toLowerCase());
  }
  if (!emails.size) return reply(200, { ok: true, sent: 0 });

  const tz = settings?.timezone || 'America/Los_Angeles';
  const start = new Date(job.starts_at);
  const end = new Date(start.getTime() + job.duration_minutes * 60000);
  const day = start.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' });
  const time = (d: Date) => d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const v = (job.vehicle ?? {}) as Record<string, unknown>;
  const car = [v.year, v.make, v.model].filter(Boolean).join(' ');
  const business = settings?.business_name || 'Regen Light';
  const service = SERVICE[job.service] ?? job.service ?? '';
  const condition = CONDITION[job.lens_condition] ?? job.lens_condition ?? '';
  const contactBy = CONTACT[job.preferred_contact] ?? job.preferred_contact ?? '';
  const price = `$${(Number(job.price_cents ?? 0) / 100).toFixed(2).replace(/\.00$/, '')}`;
  const link = `${PORTAL}#jobs/upcoming/${job.id}`;
  const customerEmail = String(job.contact_email ?? '').trim();

  const subject = `New booking request: ${job.contact_name}, ${day} ${time(start)}`;
  const text = [
    `New booking request from the website.`,
    '',
    `When: ${day}, ${time(start)} to ${time(end)}`,
    `Client: ${job.contact_name}`,
    job.contact_phone ? `Phone: ${job.contact_phone}` : '',
    customerEmail ? `Email: ${customerEmail}` : '',
    contactBy ? `Prefers: ${contactBy}` : '',
    car ? `Vehicle: ${car}` : '',
    `Service: ${service}${condition ? ` (${condition})` : ''}`,
    job.service_address ? `Where: ${job.service_address}` : '',
    `Price: ${price}`,
    '',
    `Confirm it in the CRM:`,
    link,
  ].filter((l, i, all) => l !== '' || all[i - 1] !== '').join('\n');

  const row = (k: string, val: string, href = '') =>
    val
      ? `<tr><td style="padding:6px 16px 6px 0;color:#b5cab7;font:12px Arial,sans-serif;text-transform:uppercase;letter-spacing:.06em;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;color:#f8f7ef;font:15px Arial,sans-serif">${href ? `<a href="${esc(href)}" style="color:#d0fe38">${esc(val)}</a>` : esc(val)}</td></tr>`
      : '';
  const html = `<!doctype html><html><body style="margin:0;background:#010902;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#0e241a;border:1px solid rgba(208,254,56,.52)">
    <div style="background:#d0fe38;color:#010902;padding:10px 16px;font:bold 14px Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase">New booking request</div>
    <div style="padding:20px 16px">
      <h1 style="margin:0 0 6px;color:#f8f7ef;font:bold 28px Impact,Arial Narrow,sans-serif;text-transform:uppercase">${esc(job.contact_name)}</h1>
      <p style="margin:0 0 16px;color:#b5cab7;font:15px Arial,sans-serif">${esc(day)}, ${esc(time(start))} to ${esc(time(end))}</p>
      <table style="border-collapse:collapse;width:100%">
        ${row('Phone', job.contact_phone ?? '', job.contact_phone ? `tel:${String(job.contact_phone).replace(/[^\d+]/g, '')}` : '')}
        ${row('Email', customerEmail, EMAIL.test(customerEmail) ? `mailto:${customerEmail}` : '')}
        ${row('Prefers', contactBy)}
        ${row('Vehicle', car)}
        ${row('Service', `${service}${condition ? ` · ${condition}` : ''}`)}
        ${row('Where', job.service_address ?? '')}
        ${row('Price', price)}
      </table>
      <a href="${esc(link)}" style="display:inline-block;margin-top:18px;background:#d0fe38;color:#010902;padding:14px 18px;font:bold 15px Arial,sans-serif;text-transform:uppercase;text-decoration:none;letter-spacing:.04em">Open in the CRM</a>
    </div>
  </div>
  <p style="max-width:560px;margin:12px auto 0;color:rgba(181,202,183,.52);font:12px Arial,sans-serif">${esc(business)} CRM · Reply to this email to answer ${esc(String(job.contact_name ?? '').split(/\s+/)[0] || 'the customer')} directly.</p>
</body></html>`;

  const sent = await sendMail({
    fromName: `${business} Bookings`,
    resendFrom: Deno.env.get('BOOKING_FROM') || `${business} <bookings@regenlights.com>`,
    to: [...emails],
    replyTo: EMAIL.test(customerEmail) ? customerEmail : undefined,
    subject,
    text,
    html,
  });
  if (!sent.ok) {
    // Let a retry try again.
    await admin.from('appointments').update({ request_notified_at: null }).eq('id', jobId);
    return reply(502, { error: 'email_failed', message: sent.message });
  }
  return reply(200, { ok: true, sent: emails.size });
});
