// Small Stripe helpers shared by job-pay and stripe-webhook. Plain REST (no SDK), with the
// API version pinned so the shapes below don't change under us.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

export const STRIPE_VERSION = '2024-06-20';

export const stripeKey = () => Deno.env.get('STRIPE_SECRET_KEY') ?? '';

/** Form-encodes nested params the way Stripe expects: a[b]=1, expand[]=x. */
function encode(params: Record<string, unknown>, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item) => out.append(`${key}[]`, String(item)));
    else if (typeof v === 'object') encode(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe<T = Record<string, any>>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  params: Record<string, unknown> = {},
  idempotencyKey?: string,
): Promise<T> {
  const body = encode(params);
  const url = `https://api.stripe.com/v1/${path}${method === 'GET' && [...body].length ? `?${body}` : ''}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${stripeKey()}`,
      'Stripe-Version': STRIPE_VERSION,
      ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: method === 'POST' ? body : undefined,
  });
  const json = await res.json();
  if (!res.ok) {
    const err = new Error(json?.error?.message ?? `Stripe ${res.status}`);
    (err as any).stripe = json?.error;
    throw err;
  }
  return json as T;
}

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Records a paid Stripe invoice on its job. Safe to call twice (the webhook and the page
 * both do): a job that's already paid is left alone.
 */
export async function recordPaidInvoice(admin: SupabaseClient, invoice: Record<string, any>) {
  if (invoice?.status !== 'paid') return false;
  const id = invoice.metadata?.appointment_id;
  if (!id) return false;
  const tip = Number(invoice.metadata?.tip_cents ?? 0) || 0;
  const paidAt = invoice.status_transitions?.paid_at
    ? new Date(invoice.status_transitions.paid_at * 1000).toISOString()
    : new Date().toISOString();
  const { data, error } = await admin
    .from('appointments')
    .update({
      paid_at: paidAt,
      paid_cents: invoice.amount_paid,
      tip_cents: tip,
      paid_method: 'card',
      stripe_invoice_id: invoice.id,
    })
    .eq('id', id)
    .is('paid_at', null)
    .select('id');
  if (error) throw error;
  return Boolean(data?.length);
}
