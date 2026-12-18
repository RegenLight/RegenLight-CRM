// Deletes a job for good, from the Jobs list (swipe left, tap the bin): the appointment, its
// before/after photos and the booking photo, and the client's record with their cars, unless
// the client has other jobs (then only this job and, if nothing else uses it, its car go).
//
//   POST { job_id }   → { ok: true, client_deleted: boolean }
//
// Owners, admins and managers only. Runs with the project's service-role key, which only
// exists here on the server, because photo files can't be removed from the database alone.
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

  // Who's asking: an owner, admin or manager who's still on the team.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: caller } = await admin.auth.getUser(jwt);
  if (!caller?.user) return reply(401, { error: 'signed_out' });
  const { data: me } = await admin.from('staff_members').select('active, role').eq('user_id', caller.user.id).maybeSingle();
  if (!me?.active || !['owner', 'admin', 'manager'].includes(me.role)) {
    return reply(403, { error: 'not_allowed', message: 'Only owners, admins and managers can delete jobs.' });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const jobId = String(body.job_id ?? '');
  if (!UUID.test(jobId)) return reply(400, { error: 'bad_request' });

  const { data: job } = await admin
    .from('appointments')
    .select('id, customer_id, vehicle_id, photo_path')
    .eq('id', jobId)
    .maybeSingle();
  if (!job) return reply(404, { error: 'not_found', message: 'That job was already deleted.' });

  const { data: photos } = await admin.from('job_photos').select('path').eq('appointment_id', jobId);

  // The job (its photo rows go with it).
  const { error: gone } = await admin.from('appointments').delete().eq('id', jobId);
  if (gone) return reply(500, { error: 'delete_failed', message: 'Couldn’t delete the job. Try again.' });

  // The client, with their cars, if this was their only job. Otherwise just the car, if unused.
  let clientDeleted = false;
  if (job.customer_id) {
    const { count } = await admin.from('appointments').select('id', { count: 'exact', head: true }).eq('customer_id', job.customer_id);
    if (!count) {
      const { error } = await admin.from('customers').delete().eq('id', job.customer_id);
      clientDeleted = !error;
    }
  }
  if (job.vehicle_id && !clientDeleted) {
    const { count } = await admin.from('appointments').select('id', { count: 'exact', head: true }).eq('vehicle_id', job.vehicle_id);
    if (!count) await admin.from('vehicles').delete().eq('id', job.vehicle_id);
  }

  // The photo files. The rows are already gone, so a file that won't delete is only storage.
  const paths = (photos ?? []).map((p) => p.path).filter(Boolean);
  if (paths.length) await admin.storage.from('job-photos').remove(paths).catch(() => {});
  if (job.photo_path) await admin.storage.from('booking-photos').remove([job.photo_path]).catch(() => {});

  return reply(200, { ok: true, client_deleted: clientDeleted });
});
