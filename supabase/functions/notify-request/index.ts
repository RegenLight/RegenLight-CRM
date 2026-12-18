// "Appointment request sent" emails, the moment a customer books on the website: one to the
// business (the details, a link to confirm it in the CRM) and one to the customer (we got it,
// what happens next).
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
import { newRequest, requestSent } from '../_shared/templates.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;


const SERVICE: Record<string, string> = { head: 'Headlight Restoration', headfog: 'Headlights + Fog Lights' };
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
    .select('id, source, created_at, request_notified_at, came_from, service, lens_condition, starts_at, duration_minutes, price_cents, contact_name, contact_phone, contact_email, service_address, preferred_contact, vehicle:vehicles(year,make,model)')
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
    admin.from('business_settings').select('timezone, business_name, business_email, business_phone, website').eq('id', true).maybeSingle(),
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
  const customerEmail = String(job.contact_email ?? '').trim();

  const { subject, text, html } = newRequest({
    business: { name: business, phone: settings?.business_phone, email: settings?.business_email, website: settings?.website },
    jobId: job.id,
    clientName: String(job.contact_name ?? ''),
    phone: String(job.contact_phone ?? ''),
    email: EMAIL.test(customerEmail) ? customerEmail : '',
    prefers: contactBy,
    day,
    start: time(start),
    end: time(end),
    car,
    service,
    condition,
    address: job.service_address ?? '',
    price,
    from: job.came_from,
  });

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

  // The customer: their request went through, and what happens next. A failure here doesn't
  // undo the team's email (a retry would send that twice); it's logged.
  let client = false;
  if (EMAIL.test(customerEmail)) {
    const mail = requestSent({
      business: { name: business, phone: settings?.business_phone, email: settings?.business_email, website: settings?.website },
      clientName: String(job.contact_name ?? ''),
      day,
      start: time(start),
      end: time(end),
      service,
      car,
      address: job.service_address ?? '',
      price,
    });
    const res = await sendMail({
      fromName: business,
      resendFrom: Deno.env.get('BOOKING_FROM') || `${business} <bookings@regenlights.com>`,
      to: [customerEmail],
      replyTo: settings?.business_email && EMAIL.test(settings.business_email) ? settings.business_email : undefined,
      ...mail,
    });
    client = res.ok;
    if (!res.ok) console.error('request-sent email failed', jobId, res.message);
  }
  return reply(200, { ok: true, sent: emails.size, client });
});
