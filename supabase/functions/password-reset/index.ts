// "Forgot password" on the sign-in screen, as Regen Light's own branded email.
//
//   POST { email, redirect_to? }   from the sign-in screen (no sign-in needed).
//   → { ok: true } whatever the email (so it can't be used to find out who's on the team),
//     or { fallback: true } when Gmail/Resend isn't set up: the CRM then asks Supabase to send
//     its built-in email instead.
//
// Only people on the team get an email, at most one a minute each.
// Runs with the project's service-role key, which only exists here on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mailReady, sendMail } from '../_shared/mail.ts';
import { passwordReset } from '../_shared/templates.ts';

const PORTAL = 'https://portal.regenlights.com/';
const ALLOWED_ORIGINS = new Set(['https://portal.regenlights.com', 'http://localhost:8767', 'http://127.0.0.1:8767']);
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
  const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  if (!mailReady()) return reply(200, { fallback: true });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return reply(400, { error: 'email' });
  // Back to the page they asked from, if it's the portal (or a local copy of it).
  let redirectTo = PORTAL;
  try {
    const r = new URL(String(body.redirect_to ?? ''));
    if (ALLOWED_ORIGINS.has(r.origin)) redirectTo = `${r.origin}${r.pathname}`;
  } catch {
    // keep the portal
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userId } = await admin.rpc('user_id_by_email', { p_email: email });
  if (!userId) return reply(200, { ok: true });
  const { data: member } = await admin
    .from('staff_members')
    .select('first_name, active, reset_sent_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (!member?.active) return reply(200, { ok: true });
  if (member.reset_sent_at && Date.now() - new Date(member.reset_sent_at).getTime() < 60_000) {
    return reply(429, { error: 'too_soon', message: 'An email was just sent. Check your inbox, or try again in a minute.' });
  }
  await admin.from('staff_members').update({ reset_sent_at: new Date().toISOString() }).eq('user_id', userId);

  const { data: made, error } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } });
  if (error || !made?.properties?.action_link) return reply(502, { error: 'email_failed' });
  const { data: settings } = await admin
    .from('business_settings')
    .select('business_name, business_phone, business_email, website')
    .eq('id', true)
    .maybeSingle();
  const business = {
    name: settings?.business_name || 'Regen Light',
    phone: settings?.business_phone,
    email: settings?.business_email,
    website: settings?.website,
  };
  const sent = await sendMail({
    fromName: business.name,
    resendFrom: Deno.env.get('BOOKING_FROM') || `${business.name} <team@regenlights.com>`,
    to: [email],
    ...passwordReset({ business, firstName: member.first_name ?? '', email, link: made.properties.action_link }),
  });
  if (!sent.ok) return reply(502, { error: 'email_failed' });
  return reply(200, { ok: true });
});
