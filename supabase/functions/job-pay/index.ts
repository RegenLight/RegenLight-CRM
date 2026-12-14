// Paying for a finished job online, from the client's results page (portal.regenlights.com/r/<code>).
//
//   POST { token, action: 'start', tip_cents }
//     Makes (or reuses) a Stripe invoice for the job: the service, fog lights and tip as
//     lines, on the client's Stripe customer. Returns what Stripe's payment forms need, and
//     which ways to pay the invoice takes: card (with Apple Pay and Google Pay) and Link.
//   POST { token, action: 'confirm' }
//     After the card goes through: checks the invoice with Stripe and marks the job paid.
//     (The stripe-webhook function does the same, in case the page is closed first.)
//
// No sign-in: the link code is the key, and it only works for a finished, unpaid job. The
// amount comes from the job, never from the page; only the tip is the client's choice.
// Secrets (Edge Function secrets in Supabase): STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY.
import { adminClient, recordPaidInvoice, stripe, stripeKey } from '../_shared/stripe.ts';

const ALLOWED_ORIGINS = new Set([
  'https://portal.regenlights.com',
  'http://localhost:8767',
  'http://127.0.0.1:8767',
]);
const TOKEN = /^[0-9a-f]{32}$/;
const REUSABLE = new Set(['requires_payment_method', 'requires_confirmation', 'requires_action']);
// Card covers Apple Pay and Google Pay. Link is for clients with a Link account: if Stripe
// refuses it, invoices fall back to card only. No bank, no Klarna.
const WITH_LINK = ['card', 'link'];
let linkOff = false;
const sameTypes = (a: string[] = [], b: string[]) => [...a].sort().join() === [...b].sort().join();

function cors(req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : 'https://portal.regenlights.com',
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

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const token = String(body.token ?? '');
  if (!TOKEN.test(token)) return reply(404, { error: 'not_found' });
  if (!stripeKey() || !Deno.env.get('STRIPE_PUBLISHABLE_KEY')) return reply(503, { error: 'not_configured' });

  const admin = adminClient();
  const { data: job } = await admin
    .from('appointments')
    .select(
      'id, status, service, price_cents, add_ons, paid_at, contact_name, contact_email, contact_phone, stripe_invoice_id, stripe_invoice_tip_cents, customer:customers(id, name, email, phone_digits, stripe_customer_id), vehicle:vehicles(year, make, model)',
    )
    .eq('share_token', token)
    .maybeSingle();
  if (!job || job.status !== 'completed') return reply(404, { error: 'not_found' });

  try {
    if (body.action === 'confirm') {
      if (job.paid_at) return reply(200, { paid: true });
      if (!job.stripe_invoice_id) return reply(200, { paid: false });
      // The invoice is marked paid a moment after the card is: give it a few seconds.
      for (let i = 0; i < 4; i++) {
        const invoice = await stripe('GET', `invoices/${job.stripe_invoice_id}`);
        if (invoice.status === 'paid') {
          await recordPaidInvoice(admin, invoice);
          return reply(200, { paid: true });
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
      return reply(200, { paid: false });
    }

    if (body.action !== 'start') return reply(400, { error: 'bad_request' });
    if (job.paid_at) return reply(409, { error: 'already_paid' });

    const tip = Math.round(Number(body.tip_cents ?? 0));
    if (!Number.isFinite(tip) || tip < 0 || tip > Math.max(job.price_cents * 2, 20000)) {
      return reply(400, { error: 'bad_tip', message: 'That tip amount doesn’t look right.' });
    }

    const publishable = Deno.env.get('STRIPE_PUBLISHABLE_KEY');
    const vehicle = [job.vehicle?.year, job.vehicle?.make, job.vehicle?.model].filter(Boolean).join(' ');

    // Same tip as last time and still payable: carry on with that invoice.
    if (job.stripe_invoice_id) {
      const old = await stripe('GET', `invoices/${job.stripe_invoice_id}`, { expand: ['payment_intent'] });
      if (old.status === 'paid') {
        await recordPaidInvoice(admin, old);
        return reply(409, { error: 'already_paid' });
      }
      const pi = old.payment_intent;
      const types = old.payment_settings?.payment_method_types ?? ['card'];
      const wanted = linkOff ? ['card'] : WITH_LINK;
      if (old.status === 'open' && job.stripe_invoice_tip_cents === tip && old.amount_due === job.price_cents + tip && pi && REUSABLE.has(pi.status) && sameTypes(types, wanted)) {
        return reply(200, { client_secret: pi.client_secret, publishable_key: publishable, amount_cents: old.amount_due, methods: types });
      }
      if (old.status === 'open') await stripe('POST', `invoices/${old.id}/void`).catch(() => {});
      else if (old.status === 'draft') await stripe('DELETE', `invoices/${old.id}`).catch(() => {});
    }

    // The client, as a Stripe customer (made once, then reused).
    let customerId = job.customer?.stripe_customer_id as string | null;
    if (!customerId) {
      const digits = job.customer?.phone_digits ?? String(job.contact_phone ?? '').replace(/\D/g, '').slice(-10);
      const customer = await stripe(
        'POST',
        'customers',
        {
          name: job.customer?.name ?? job.contact_name,
          email: job.customer?.email ?? job.contact_email ?? undefined,
          phone: digits ? `+1${digits}` : undefined,
          metadata: { crm_customer_id: job.customer?.id ?? '' },
        },
        `cust-${job.customer?.id ?? job.id}`,
      );
      customerId = customer.id;
      if (job.customer?.id) await admin.from('customers').update({ stripe_customer_id: customerId }).eq('id', job.customer.id);
    }

    // The invoice: one line per thing they're paying for.
    const { data: settings } = await admin.from('business_settings').select('fog_price_cents, business_name').maybeSingle();
    // Add-ons: fog booked online, then whatever was added on site (each with its own price).
    const extra = (Array.isArray(job.add_ons) ? job.add_ons : []) as { key: string; cents: number; onsite?: boolean }[];
    const addOns = [
      ...(job.service === 'headfog' && !extra.some((a) => a.key === 'fog')
        ? [{ key: 'fog', cents: Math.min(settings?.fog_price_cents ?? 0, job.price_cents), onsite: false }]
        : []),
      ...extra,
    ].filter((a) => a.cents > 0);
    const NAMES: Record<string, string> = { fog: 'Fog Light Restoration', emblem: 'Emblem Restoration' };
    const lines = [
      { amount: job.price_cents - addOns.reduce((n, a) => n + a.cents, 0), description: `Headlight Restoration${vehicle ? ` · ${vehicle}` : ''}` },
      ...addOns.map((a) => ({ amount: a.cents, description: `${NAMES[a.key] ?? 'Add-on'}${a.onsite ? ' · Added on site' : ''}` })),
      tip > 0 && { amount: tip, description: 'Tip' },
    ].filter(Boolean) as { amount: number; description: string }[];
    // Make, fill and finalize the invoice for these ways to pay.
    const build = async (types: string[]) => {
      const invoice = await stripe('POST', 'invoices', {
        customer: customerId,
        collection_method: 'charge_automatically',
        auto_advance: false,
        pending_invoice_items_behavior: 'exclude',
        description: `${settings?.business_name ?? 'Regen Light'}: Headlight Restoration${vehicle ? `, ${vehicle}` : ''}`,
        metadata: { appointment_id: job.id, tip_cents: String(tip) },
        payment_settings: { payment_method_types: types },
      });
      try {
        for (const line of lines) {
          await stripe('POST', 'invoiceitems', { customer: customerId, invoice: invoice.id, currency: 'usd', ...line });
        }
        return await stripe('POST', `invoices/${invoice.id}/finalize`, { auto_advance: false, expand: ['payment_intent'] });
      } catch (error) {
        await stripe('DELETE', `invoices/${invoice.id}`).catch(() => {});
        throw error;
      }
    };
    let methods = linkOff ? ['card'] : WITH_LINK;
    let final;
    try {
      final = await build(methods);
    } catch (error) {
      if (methods.length === 1) throw error;
      console.warn('job-pay: Link not available, card only', (error as Error).message);
      linkOff = true;
      methods = ['card'];
      final = await build(methods);
    }
    await admin
      .from('appointments')
      .update({ stripe_invoice_id: final.id, stripe_invoice_tip_cents: tip })
      .eq('id', job.id);
    return reply(200, {
      client_secret: final.payment_intent?.client_secret,
      publishable_key: publishable,
      amount_cents: final.amount_due,
      methods,
    });
  } catch (error) {
    console.error('job-pay', error);
    return reply(502, { error: 'stripe_error', message: 'Card payment isn’t working right now. Try again in a minute.' });
  }
});
