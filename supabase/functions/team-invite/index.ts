// Team invites: an owner or admin adds someone to the team from the CRM (Settings → Team).
//
//   POST { email, first_name, last_name?, role: 'admin' | 'manager' | 'worker', phone? }
//     New email: Supabase emails an invite link. The link opens the portal, where they set
//     their own password and land on the home page, already on the team.
//     Email that already has an account (e.g. made in the dashboard): they're added to the
//     team and emailed a "set your password" link.
//   POST { resend: true, user_id }  sends the link again to someone who hasn't signed in yet.
//
// With Gmail (or Resend) set up, the emails are Regen Light's own branded ones
// (_shared/templates.ts); otherwise Supabase sends its built-in ones.
// Runs with the project's service-role key, which only exists here on the server.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mailReady, sendMail } from '../_shared/mail.ts';
import { teamInvite, type Business } from '../_shared/templates.ts';

const PORTAL = 'https://portal.regenlights.com/';
const ALLOWED_ORIGINS = new Set([
  'https://portal.regenlights.com',
  'http://localhost:8767',
  'http://127.0.0.1:8767',
]);
const ROLES = new Set(['admin', 'manager', 'worker']);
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

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Who's asking: must be an active owner or admin.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(jwt);
  if (!caller?.user) return reply(401, { error: 'signed_out' });
  const { data: me } = await admin
    .from('staff_members')
    .select('role, active, name, first_name')
    .eq('user_id', caller.user.id)
    .maybeSingle();
  if (!me?.active || !['owner', 'admin'].includes(me.role)) {
    return reply(403, { error: 'not_allowed', message: 'Only owners and admins can invite people.' });
  }

  const { data: settings } = await admin
    .from('business_settings')
    .select('business_name, business_phone, business_email, website')
    .eq('id', true)
    .maybeSingle();
  const business: Business = {
    name: settings?.business_name || 'Regen Light',
    phone: settings?.business_phone,
    email: settings?.business_email,
    website: settings?.website,
  };
  const inviter = String(me.first_name || String(me.name ?? '').split(/\s+/)[0] || '');
  const mail = { admin, business, inviter };

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }

  // Send the link again
  if (body.resend) {
    const userId = String(body.user_id ?? '');
    const { data: member } = await admin.from('staff_members').select('user_id, first_name, role').eq('user_id', userId).maybeSingle();
    if (!member) return reply(404, { error: 'not_on_team', message: 'That person isn’t on the team.' });
    const { data: found } = await admin.auth.admin.getUserById(userId);
    const email = found?.user?.email;
    if (!email) return reply(404, { error: 'no_email', message: 'That person has no email address.' });
    const sent = await sendLink(mail, email, found.user.last_sign_in_at == null, member.first_name ?? '', member.role);
    if (!sent.ok) return reply(502, { error: 'email_failed', message: sent.message });
    await admin.from('staff_members').update({ invited_at: new Date().toISOString() }).eq('user_id', userId);
    return reply(200, { ok: true, email });
  }

  // Invite someone new
  const email = String(body.email ?? '').trim().toLowerCase();
  const firstName = String(body.first_name ?? '').trim();
  const lastName = String(body.last_name ?? '').trim() || null;
  const phone = String(body.phone ?? '').trim() || null;
  const role = String(body.role ?? 'worker');
  if (!EMAIL.test(email) || email.length > 254) return reply(400, { error: 'email', message: 'Enter a valid email address.' });
  if (!firstName || firstName.length > 60) return reply(400, { error: 'first_name', message: 'Enter their first name.' });
  if (lastName && lastName.length > 60) return reply(400, { error: 'last_name', message: 'That last name is too long.' });
  if (!ROLES.has(role)) return reply(400, { error: 'role', message: 'Pick a role.' });
  if (role === 'admin' && me.role !== 'owner') {
    return reply(403, { error: 'not_allowed', message: 'Only the owner can add admins.' });
  }

  const { data: existingId } = await admin.rpc('user_id_by_email', { p_email: email });
  let userId = existingId as string | null;
  if (userId) {
    const { data: member } = await admin.from('staff_members').select('user_id').eq('user_id', userId).maybeSingle();
    if (member) return reply(409, { error: 'already_on_team', message: 'That email is already on the team.' });
    const sent = await sendLink(mail, email, false, firstName, role);
    if (!sent.ok) return reply(502, { error: 'email_failed', message: sent.message });
  } else {
    const invited = await invite(mail, email, firstName, role, { first_name: firstName, last_name: lastName });
    if (!invited.ok) return reply(502, { error: 'email_failed', message: invited.message });
    userId = invited.userId;
  }

  const { error: insertError } = await admin.from('staff_members').insert({
    user_id: userId,
    name: [firstName, lastName].filter(Boolean).join(' '),
    first_name: firstName,
    last_name: lastName,
    phone,
    role,
    invited_at: new Date().toISOString(),
    invited_by: caller.user.id,
  });
  if (insertError) return reply(500, { error: 'save_failed', message: 'Couldn’t add them to the team. Try again.' });
  return reply(200, { ok: true, user_id: userId, email });
});

type Mailer = { admin: ReturnType<typeof createClient>; business: Business; inviter: string };
const ROLE_WORDS: Record<string, string> = { admin: 'an admin', manager: 'a manager', worker: 'a technician' };

/** Invites a new email: the branded email with Supabase's sign-up link, or Supabase's own email. */
async function invite(m: Mailer, email: string, firstName: string, role: string, data?: Record<string, unknown>) {
  if (mailReady()) {
    const { data: made, error } = await m.admin.auth.admin.generateLink({
      type: 'invite',
      email,
      options: { redirectTo: PORTAL, data },
    });
    if (error || !made?.user || !made.properties?.action_link) {
      return { ok: false as const, message: emailError(error) };
    }
    const sent = await sendMail({
      fromName: m.business.name,
      resendFrom: Deno.env.get('BOOKING_FROM') || `${m.business.name} <team@regenlights.com>`,
      to: [email],
      replyTo: m.business.email || undefined,
      ...teamInvite({ business: m.business, firstName, inviter: m.inviter, role: ROLE_WORDS[role] ?? '', link: made.properties.action_link }),
    });
    if (!sent.ok) return { ok: false as const, message: sent.message };
    return { ok: true as const, userId: made.user.id };
  }
  const { data: invited, error } = await m.admin.auth.admin.inviteUserByEmail(email, { redirectTo: PORTAL, data });
  if (error || !invited?.user) return { ok: false as const, message: emailError(error) };
  return { ok: true as const, userId: invited.user.id };
}

// A new invite for someone who never finished signing up; otherwise a set-password link.
async function sendLink(m: Mailer, email: string, neverSignedIn: boolean, firstName: string, role: string) {
  if (neverSignedIn) {
    const r = await invite(m, email, firstName, role);
    if (r.ok) return { ok: true };
  }
  if (mailReady()) {
    const { data: made, error } = await m.admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo: PORTAL } });
    if (error || !made?.properties?.action_link) return { ok: false, message: emailError(error) };
    const sent = await sendMail({
      fromName: m.business.name,
      resendFrom: Deno.env.get('BOOKING_FROM') || `${m.business.name} <team@regenlights.com>`,
      to: [email],
      replyTo: m.business.email || undefined,
      // Always worded as the invite: this is for joining the team (sign-in resets have their own).
      ...teamInvite({ business: m.business, firstName, inviter: m.inviter, role: ROLE_WORDS[role] ?? '', link: made.properties.action_link }),
    });
    return sent.ok ? { ok: true } : { ok: false, message: sent.message };
  }
  const { error } = await m.admin.auth.resetPasswordForEmail(email, { redirectTo: PORTAL });
  return error ? { ok: false, message: emailError(error) } : { ok: true };
}

function emailError(error: { message?: string; status?: number } | null) {
  const text = error?.message ?? '';
  if (error?.status === 429 || /rate limit/i.test(text)) {
    return 'Too many emails sent in the last hour. Try again later, or set up your own email sender in Supabase.';
  }
  if (/not authorized|address not authorized/i.test(text)) {
    return 'Supabase’s built-in email only sends to your own team’s addresses. Set up your own email sender in Supabase (Authentication → Emails → SMTP).';
  }
  return 'Couldn’t send the email. Try again in a moment.';
}
