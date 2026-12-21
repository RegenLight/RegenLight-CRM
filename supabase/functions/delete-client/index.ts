// Deletes an archived client for good, from their page (Clients → Archived → the client):
// the client, their cars, every job they had and those jobs' photos (before/after and the
// booking photo). Payment records in Stripe are not touched.
//
//   POST { client_id }   → { ok: true, jobs: number }
//
// The owner only, and only once the client is archived. Runs with the project's service-role
// key, which only exists here on the server, because photo files can't be removed from the
// database alone.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const PORTAL = 'https://portal.regenlights.com/';
const ALLOWED_ORIGINS = new Set([
  'https://portal.regenlights.com',
  'http://localhost:8767',
  'http://127.0.0.1:8767',
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Who's asking: the owner, still on the team.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(jwt);
  if (!caller?.user) return reply(401, { error: 'signed_out' });
  const { data: me } = await admin.from('staff_members').select('active, role').eq('user_id', caller.user.id).maybeSingle();
  if (!me?.active || me.role !== 'owner') {
    return reply(403, { error: 'not_allowed', message: 'Only the owner can delete clients.' });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const clientId = String(body.client_id ?? '');
  if (!UUID.test(clientId)) return reply(400, { error: 'bad_request' });

  const { data: client } = await admin.from('customers').select('id, archived_at').eq('id', clientId).maybeSingle();
  if (!client) return reply(404, { error: 'not_found', message: 'That client was already deleted.' });
  if (!client.archived_at) {
    return reply(409, { error: 'not_archived', message: 'Archive the client first, then delete them.' });
  }

  // Their jobs, and every photo file those jobs point to.
  const { data: jobs } = await admin.from('appointments').select('id, photo_path').eq('customer_id', clientId);
  const jobIds = (jobs ?? []).map((j: { id: string }) => j.id);
  const { data: photos } = jobIds.length
    ? await admin.from('job_photos').select('path').in('appointment_id', jobIds)
    : { data: [] as { path: string }[] };

  // The jobs (their photo rows go with them), then the client (their cars go with them).
  if (jobIds.length) {
    const { error } = await admin.from('appointments').delete().in('id', jobIds);
    if (error) return reply(500, { error: 'delete_failed', message: 'Couldn’t delete their jobs. Try again.' });
  }
  const { error: gone } = await admin.from('customers').delete().eq('id', clientId);
  if (gone) return reply(500, { error: 'delete_failed', message: 'Couldn’t delete the client. Try again.' });

  // The files. The rows are already gone, so a file that won't delete is only storage.
  const jobPhotos = (photos ?? []).map((p: { path: string }) => p.path).filter(Boolean);
  const bookingPhotos = (jobs ?? []).map((j: { photo_path: string | null }) => j.photo_path).filter(Boolean) as string[];
  if (jobPhotos.length) await admin.storage.from('job-photos').remove(jobPhotos).catch(() => {});
  if (bookingPhotos.length) await admin.storage.from('booking-photos').remove(bookingPhotos).catch(() => {});

  return reply(200, { ok: true, jobs: jobIds.length });
});
