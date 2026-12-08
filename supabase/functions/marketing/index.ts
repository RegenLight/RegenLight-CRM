// Marketing emails to past clients (CRM → Marketing). Nothing is sent unless the owner or an
// admin presses Send in the CRM.
//
//   POST { action: 'send', send_id?, draft, customer_ids }   (signed in, owner or admin)
//     Sends the message to up to 25 clients at a time; the CRM calls again with the send_id
//     for the next 25. Skips anyone archived, unsubscribed, without an email, or already sent
//     this message. Each email is personal ({first_name}) and has an unsubscribe link.
//   POST { action: 'test', draft }   sends the message to the person pressing the button.
//   POST { unsubscribe: token } or { resubscribe: token }   from the unsubscribe page.
//   POST ?u=token   one-click unsubscribe from the mail app (List-Unsubscribe-Post).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mailReady, sendMail, NOT_SET_UP } from '../_shared/mail.ts';
import { marketingEmail } from '../_shared/templates.ts';

const PORTAL = 'https://portal.regenlights.com/';
const ALLOWED_ORIGINS = new Set(['https://portal.regenlights.com', 'http://localhost:8767', 'http://127.0.0.1:8767']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PER_CALL = 25;

function cors(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : PORTAL.slice(0, -1),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

type Draft = { subject: string; headline: string | null; message: string; button_text: string | null; button_url: string | null; audience: string };

function cleanDraft(raw: Record<string, unknown> | undefined): Draft | string {
  const s = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
  const subject = s(raw?.subject, 150);
  const message = s(raw?.message, 5000);
  const headline = s(raw?.headline, 80) || null;
  const button_text = s(raw?.button_text, 40) || null;
  const button_url = s(raw?.button_url, 500) || null;
  if (!subject) return 'Add a subject.';
  if (!message) return 'Write the message.';
  if (button_url && !/^https?:\/\/\S+$/i.test(button_url)) return 'The button link has to start with https://';
  if (button_text && !button_url) return 'Add the link for the button, or leave the button blank.';
  const audience = ['past', 'reservice', 'picked'].includes(String(raw?.audience)) ? String(raw?.audience) : 'picked';
  return { subject, headline, message, button_text: button_url ? button_text || 'Book now' : null, button_url, audience };
}

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' };
  const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });

  // Unsubscribe: from the mail app's one-click button (?u=) or the unsubscribe page.
  const oneClick = new URL(req.url).searchParams.get('u');
  let body: Record<string, unknown> = {};
  try {
    body = oneClick ? {} : await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const token = oneClick ?? (body.unsubscribe as string) ?? (body.resubscribe as string);
  if (token !== undefined) {
    if (!UUID.test(String(token))) return reply(400, { error: 'bad_link', message: 'This link isn’t complete.' });
    const back = !oneClick && body.resubscribe !== undefined;
    const { data } = await admin
      .from('customers')
      .update({ email_opt_out_at: back ? null : new Date().toISOString() })
      .eq('unsubscribe_token', token)
      .select('id')
      .maybeSingle();
    const { data: s } = await admin.from('business_settings').select('business_name').eq('id', true).maybeSingle();
    if (!data) return reply(404, { error: 'not_found', message: 'This link isn’t valid anymore.' });
    return reply(200, { ok: true, subscribed: back, business: s?.business_name || 'Regen Light' });
  }

  // Sending: owner or admin only.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(jwt);
  if (!caller?.user) return reply(401, { error: 'signed_out', message: 'Sign in again.' });
  const { data: me } = await admin.from('staff_members').select('role, active').eq('user_id', caller.user.id).maybeSingle();
  if (!me?.active || !['owner', 'admin'].includes(me.role)) {
    return reply(403, { error: 'not_allowed', message: 'Only the owner and admins can send marketing emails.' });
  }
  if (!mailReady()) return reply(503, { error: 'not_configured', message: NOT_SET_UP });

  const draft = cleanDraft(body.draft as Record<string, unknown>);
  if (typeof draft === 'string') return reply(400, { error: 'bad_draft', message: draft });

  const { data: settings } = await admin
    .from('business_settings')
    .select('business_name, business_email, business_phone, website')
    .eq('id', true)
    .maybeSingle();
  const business = { name: settings?.business_name || 'Regen Light', phone: settings?.business_phone, email: settings?.business_email, website: settings?.website };
  const replyTo = settings?.business_email && EMAIL.test(settings.business_email) ? settings.business_email : undefined;
  const one = async (to: string, name: string, token: string) => {
    const page = `${PORTAL}unsubscribe.html?t=${token}`;
    const email = marketingEmail({
      business,
      clientName: name,
      subject: draft.subject,
      headline: draft.headline,
      message: draft.message,
      button: draft.button_url ? { text: draft.button_text!, url: draft.button_url } : null,
      unsubscribeUrl: page,
    });
    return sendMail({
      fromName: business.name,
      resendFrom: Deno.env.get('MARKETING_FROM') || `${business.name} <hello@regenlights.com>`,
      to: [to],
      replyTo,
      headers: {
        'List-Unsubscribe': `<${url}/functions/v1/marketing?u=${token}>${replyTo ? `, <mailto:${replyTo}?subject=unsubscribe>` : ''}`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      ...email,
    });
  };

  if (body.action === 'test') {
    const to = caller.user.email;
    if (!to) return reply(400, { error: 'no_email', message: 'Your account has no email.' });
    const sent = await one(to, String(caller.user.user_metadata?.first_name ?? ''), crypto.randomUUID());
    return sent.ok ? reply(200, { ok: true, to }) : reply(502, { error: 'email_failed', message: sent.message });
  }
  if (body.action !== 'send') return reply(400, { error: 'bad_request' });

  const ids = Array.isArray(body.customer_ids) ? body.customer_ids.map(String).filter((x) => UUID.test(x)) : [];
  if (!ids.length) return reply(400, { error: 'nobody', message: 'Pick who gets it.' });
  if (ids.length > PER_CALL) return reply(400, { error: 'too_many', message: `Send at most ${PER_CALL} at a time.` });

  // The send itself: made on the first call, reused for the rest.
  let sendId = String(body.send_id ?? '');
  if (sendId) {
    if (!UUID.test(sendId)) return reply(400, { error: 'bad_request' });
    const { data: had } = await admin.from('marketing_sends').select('id').eq('id', sendId).maybeSingle();
    if (!had) return reply(404, { error: 'not_found' });
  } else {
    const { data: made, error } = await admin
      .from('marketing_sends')
      .insert({ ...draft, created_by: caller.user.id })
      .select('id')
      .single();
    if (error || !made) return reply(500, { error: 'save_failed', message: error?.message ?? 'Couldn’t save the message.' });
    sendId = made.id;
  }

  const [{ data: people }, { data: done }] = await Promise.all([
    admin.from('customers').select('id, name, email, unsubscribe_token, email_opt_out_at, archived_at').in('id', ids),
    admin.from('marketing_recipients').select('customer_id').eq('send_id', sendId).eq('channel', 'email').in('customer_id', ids),
  ]);
  const already = new Set((done ?? []).map((r) => r.customer_id));
  let sent = 0, failed = 0, skipped = 0;
  let firstError: string | undefined;
  for (const c of people ?? []) {
    const to = String(c.email ?? '').trim();
    if (already.has(c.id) || c.archived_at || c.email_opt_out_at || !EMAIL.test(to)) {
      skipped++;
      continue;
    }
    const res = await one(to, c.name ?? '', c.unsubscribe_token);
    await admin.from('marketing_recipients').insert({
      send_id: sendId,
      customer_id: c.id,
      channel: 'email',
      error: res.ok ? null : res.message.slice(0, 300),
    });
    if (res.ok) sent++;
    else {
      failed++;
      firstError ??= res.message;
    }
  }
  skipped += ids.length - (people?.length ?? 0);
  return reply(200, { ok: true, send_id: sendId, sent, failed, skipped, message: firstError });
});
