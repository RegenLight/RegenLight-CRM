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
};

const gmail = () => {
  const user = (Deno.env.get('GMAIL_USER') ?? '').trim();
  const pass = (Deno.env.get('GMAIL_APP_PASSWORD') ?? '').replace(/\s+/g, '');
  return user && pass ? { user, pass } : null;
};

/** Whether any way of sending email has been set up. */
export const mailReady = () => !!gmail() || !!Deno.env.get('RESEND_API_KEY');

export const NOT_SET_UP = 'Add GMAIL_USER and GMAIL_APP_PASSWORD in Supabase → Edge Functions → Secrets.';

export async function sendMail(m: Mail): Promise<{ ok: true } | { ok: false; message: string }> {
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
        html: m.html,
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
      html: m.html,
    }),
  });
  if (res.ok) return { ok: true };
  const detail = await res.json().catch(() => ({}));
  return { ok: false, message: String((detail as Record<string, unknown>).message ?? `Email service answered ${res.status}`) };
}
