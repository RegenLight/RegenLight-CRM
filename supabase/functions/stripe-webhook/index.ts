// Stripe tells us here when an invoice is paid, so the job is marked paid even if the client
// closed the page before it finished. Add this function's URL as a webhook endpoint in Stripe
// (event: invoice.paid) and put its signing secret in STRIPE_WEBHOOK_SECRET.
import { adminClient, recordPaidInvoice } from '../_shared/stripe.ts';

const TOLERANCE_SECONDS = 300;

async function hmacHex(secret: string, payload: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Checks the Stripe-Signature header (t=…,v1=…) against the raw body. */
async function verified(header: string, payload: string, secret: string) {
  const parts = header.split(',').map((p) => p.split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > TOLERANCE_SECONDS) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return sigs.some((s) => safeEqual(s, expected));
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!secret) return new Response('not configured', { status: 503 });
  const payload = await req.text();
  if (!(await verified(req.headers.get('Stripe-Signature') ?? '', payload, secret))) {
    return new Response('bad signature', { status: 400 });
  }
  const event = JSON.parse(payload);
  try {
    if (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded') {
      await recordPaidInvoice(adminClient(), event.data.object);
    }
  } catch (error) {
    console.error('stripe-webhook', error);
    return new Response('failed', { status: 500 }); // Stripe retries
  }
  return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
});
