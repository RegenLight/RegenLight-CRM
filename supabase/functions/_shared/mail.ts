// Sends the CRM's emails. Gmail first, Resend if Gmail isn't set up.
//
// Gmail (Supabase → Edge Functions → Secrets):
//   GMAIL_USER           the Gmail or Google Workspace address that sends, e.g. bookings@regenlights.com
//   GMAIL_APP_PASSWORD   a 16-letter app password for that account (Google Account → Security →
//                        App passwords; needs 2-Step Verification). Never the normal password.
//   GMAIL_FROM           optional: a "Send mail as" address already added in that Gmail account.
// Supabase blocks ports 25 and 587, so this uses Gmail's SSL port, 465.
//
// Resend (only used when the Gmail secrets aren't there):
//   RESEND_API_KEY, and BOOKING_FROM / ALERT_FROM on a domain verified in Resend.
import nodemailer from 'npm:nodemailer@6.9.16';

export type Mail = {
  fromName: string;
  /** The Resend sender, e.g. "Regen Light <bookings@regenlights.com>". Gmail ignores it. */
  resendFrom: string;
  to: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  /** Extra headers, e.g. List-Unsubscribe on marketing emails. */
  headers?: Record<string, string>;
};

const gmail = () => {
  const user = (Deno.env.get('GMAIL_USER') ?? '').trim();
  const pass = (Deno.env.get('GMAIL_APP_PASSWORD') ?? '').replace(/\s+/g, '');
  return user && pass ? { user, pass } : null;
};

/** Whether any way of sending email has been set up. */
export const mailReady = () => !!gmail() || !!Deno.env.get('RESEND_API_KEY');

export const NOT_SET_UP = 'Add GMAIL_USER and GMAIL_APP_PASSWORD in Supabase → Edge Functions → Secrets.';

// The email's pictures (the logo and the slant, see email.ts) are sent inside it as cid:
// attachments, so they show even where an inbox holds back pictures from the web. They're
// fetched from the portal (app/email/) when sending; one that can't be fetched is linked instead.
const ASSETS = 'https://portal.regenlights.com/email/';
const FILES: Record<string, string> = {
  'rl-logo': 'logo.png',
  'rl-slant-lime': 'slant-lime.png',
  'rl-slant-red': 'slant-red.png',
  'rl-slant-amber': 'slant-amber.png',
};
const cache = new Map<string, string>();

async function inline(html: string) {
  const cids = [...new Set([...html.matchAll(/cid:(rl-[a-z-]+)/g)].map((x) => x[1]))].filter((c) => FILES[c]);
  const images: { cid: string; file: string; data: string }[] = [];
  for (const cid of cids) {
    let data = cache.get(cid);
    if (!data) {
      try {
        const res = await fetch(`${ASSETS}${FILES[cid]}`, { signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const bytes = new Uint8Array(await res.arrayBuffer());
          let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          data = btoa(bin);
          cache.set(cid, data);
        }
      } catch {
        // linked instead, below
      }
    }
    if (data) images.push({ cid, file: FILES[cid], data });
    else html = html.replaceAll(`cid:${cid}`, `${ASSETS}${FILES[cid]}`);
  }
  return { html, images };
}

export async function sendMail(m: Mail): Promise<{ ok: true } | { ok: false; message: string }> {
  const { html, images } = await inline(m.html);
  const g = gmail();
  if (g) {
    try {
      const transport = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: g.user, pass: g.pass },
      });
      const from = (Deno.env.get('GMAIL_FROM') ?? '').trim() || g.user;
      await transport.sendMail({
        from: { name: m.fromName, address: from },
        to: m.to,
        replyTo: m.replyTo || undefined,
        subject: m.subject,
        text: m.text,
        html,
        headers: m.headers,
        attachments: images.map((i) => ({ filename: i.file, content: i.data, encoding: 'base64', cid: i.cid, contentDisposition: 'inline' as const })),
      });
      return { ok: true };
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/535|Username and Password not accepted|Invalid login/i.test(msg)) {
        return { ok: false, message: 'Gmail refused the sign-in. Check GMAIL_USER and that GMAIL_APP_PASSWORD is an app password.' };
      }
      return { ok: false, message: `Gmail couldn’t send it: ${msg.slice(0, 200)}` };
    }
  }

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return { ok: false, message: NOT_SET_UP };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: m.resendFrom,
      to: m.to,
      reply_to: m.replyTo || undefined,
      subject: m.subject,
      text: m.text,
      html,
      headers: m.headers,
      attachments: images.length ? images.map((i) => ({ filename: i.file, content: i.data, content_id: i.cid })) : undefined,
    }),
  });
  if (res.ok) return { ok: true };
  const detail = await res.json().catch(() => ({}));
  return { ok: false, message: String((detail as Record<string, unknown>).message ?? `Email service answered ${res.status}`) };
}
