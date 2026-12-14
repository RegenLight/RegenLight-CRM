/**
 * The one place the CRM gets its data. Every screen reads from what load() returns, so the
 * home page, the Jobs tab and the To-Do counts always agree.
 *
 *   - config.crmUrl set (Supabase): reads the appointments and materials tables (see
 *     supabase/migrations). The tables are staff-only, so this needs a signed-in staff member.
 *   - config.crmUrl empty: sample data, dated from today, in the same shape as the real rows.
 *
 * A job, whichever source it came from:
 *   { id, status, source, start: Date, end: Date, durationMinutes, priceCents, paid,
 *     clientName, customerId, assignedTo, vehicle, tier, addOns: [],
 *     address: { line1, city, region, postalCode } }
 * Money is integer cents.
 */
import { config } from '../../config.js';
import { sampleData } from './sample-today.js';
import { accessToken, currentUser, clearSession } from './auth.js';
import { photoUrl, invoke } from './api.js';
import { addressPlace } from './place.js';

const DAY = 24 * 60 * 60 * 1000;
const READ_FROM_DAYS = 30; // how far back to read (unpaid and unfinished jobs)
const READ_TO_DAYS = 60; // and how far ahead

// Statuses that are real work on the calendar. Cancelled and no-shows count for nothing.
export const ACTIVE = new Set(['scheduled', 'confirmed', 'in_progress', 'completed']);
// Still open: the job hasn't been marked done.
const OPEN = new Set(['scheduled', 'confirmed', 'in_progress']);

/* ---------- reading ---------- */

const isSupabase = () =>
  config.crmMode === 'supabase' || (config.crmMode === 'auto' && /\.supabase\.(co|in)\b/.test(config.crmUrl));

async function supabaseGet(path, token) {
  const res = await fetch(`${config.crmUrl.replace(/\/+$/, '')}/rest/v1/${path}`, {
    headers: { apikey: config.crmKey, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw Object.assign(new Error(`CRM answered ${res.status}`), { status: res.status });
  return res.json();
}

/** "284 Casper Pl, San Ramon, CA 94583" -> { line1, city, region, postalCode } */
/** "284 Casper Pl, San Ramon, CA 94583" (or the same without commas) -> its parts. */
export function parseAddress(text = '') {
  const parts = String(text ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  const { city, region } = addressPlace(text);
  const postalCode = String(text ?? '').match(/(\d{5})(-\d{4})?\s*(,?\s*(usa|united states))?\s*$/i)?.[1] ?? '';
  let line1 = parts[0] ?? '';
  // No commas: the street is everything before the city.
  if (parts.length === 1 && city) {
    const at = line1.toLowerCase().lastIndexOf(city.toLowerCase());
    if (at > 0) line1 = line1.slice(0, at).trim();
  }
  return { line1, city, region, postalCode };
}

function fromRow(row) {
  const start = new Date(row.starts_at);
  const v = row.vehicle ?? {};
  return {
    id: row.id,
    status: row.status,
    source: row.source,
    start,
    end: new Date(start.getTime() + row.duration_minutes * 60000),
    durationMinutes: row.duration_minutes,
    priceCents: row.price_cents,
    paid: Boolean(row.paid_at),
    clientName: row.contact_name,
    customerId: row.customer_id,
    assignedTo: row.assigned_to ?? null,
    // Three times were sent and they haven't picked one yet.
    timesSent: row.status === 'scheduled' && Boolean(row.offered_at),
    // Booked, but the technician called out and nobody has taken it over.
    needsCoverage: ['scheduled', 'confirmed', 'in_progress'].includes(row.status) && !row.assigned_to && Boolean(row.callout_at),
    vehicle: [v.year, v.make, v.model].filter(Boolean).join(' '),
    tier: v.tier ?? 'standard',
    addOns: addOnNames(row),
    address: parseAddress(row.service_address),
  };
}

/** 'Fog Lights', 'Emblem': booked with the job or added on site. */
export function addOnNames(row) {
  const keys = new Set((row.add_ons ?? []).map((a) => a.key));
  if (row.service === 'headfog') keys.add('fog');
  return [keys.has('fog') && 'Fog Lights', keys.has('emblem') && 'Emblem'].filter(Boolean);
}

const initials = (name) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

async function loadLive(now) {
  const token = await accessToken();
  if (!token) return { mode: 'signed-out', jobs: [], materials: [] };
  const account = currentUser();
  // Only people in staff_members see CRM data (row level security returns nothing otherwise).
  const [staff] = await supabaseGet(
    `staff_members?select=name,role,active,first_name,last_name,phone,address,avatar_path,calendar_color&user_id=eq.${account.id}`,
    token,
  );
  // Not on the team, or taken off it (deactivated): no access.
  if (!staff?.active) return { mode: 'not-staff', account, removed: Boolean(staff), jobs: [], materials: [] };
  const user = {
    id: account.id,
    email: account.email,
    name: staff.name,
    firstName: staff.first_name ?? staff.name.split(/\s+/)[0],
    lastName: staff.last_name ?? '',
    initials: initials(staff.name),
    role: staff.role,
    isAdmin: staff.role === 'owner' || staff.role === 'admin',
    phone: staff.phone ?? '',
    address: staff.address ?? '',
    calendarColor: staff.calendar_color,
    avatarPath: staff.avatar_path,
    avatarUrl: await photoUrl(staff.avatar_path),
  };
  const from = new Date(now.getTime() - READ_FROM_DAYS * DAY).toISOString();
  const to = new Date(now.getTime() + READ_TO_DAYS * DAY).toISOString();
  const fields = [
    'id', 'status', 'source', 'service', 'price_cents', 'paid_at', 'duration_minutes', 'starts_at',
    'contact_name', 'service_address', 'customer_id', 'assigned_to', 'offered_at', 'callout_at', 'add_ons',
    'vehicle:vehicles(year,make,model,tier)',
  ].join(',');
  const [rows, materials] = await Promise.all([
    supabaseGet(`appointments?select=${fields}&starts_at=gte.${from}&starts_at=lt.${to}&order=starts_at`, token),
    supabaseGet('materials?select=name,on_hand,reorder_at&order=name', token).catch(() => []),
  ]);
  return {
    mode: 'live',
    user,
    token,
    jobs: rows.map(fromRow),
    materials: materials.map((m) => ({ name: m.name, onHand: Number(m.on_hand), reorderAt: Number(m.reorder_at) })),
  };
}

let current = null;

/**
 * Reads everything the screens need and keeps it as the current data. Returns
 * { mode: 'sample' | 'live' | 'signed-out' | 'not-staff' | 'error' | 'unsupported', loadedAt, user,
 *   unreadNotifications, jobs (by start time), materials }.
 */
export async function load(now = new Date()) {
  let result;
  if (!config.crmUrl) {
    result = { mode: 'sample', ...sampleData(now) };
    result.jobs = result.jobs.filter((j) => !sampleDeleted.has(j.id));
  } else if (!isSupabase()) {
    result = { mode: 'unsupported', jobs: [], materials: [] };
  } else {
    try {
      result = await loadLive(now);
    } catch (error) {
      const refused = error.status === 401 || error.status === 403;
      if (refused) clearSession(); // the session is no good any more: sign in again
      result = { mode: refused ? 'signed-out' : 'error', jobs: [], materials: [] };
    }
  }
  current = {
    user: { firstName: '', initials: '' },
    unreadNotifications: 0,
    ...result,
    loadedAt: now,
    jobs: [...result.jobs].sort((a, b) => a.start - b.start),
  };
  return current;
}

export const data = () => current;

/* ---------- deleting a job (Jobs list: swipe left, tap the bin) ---------- */

const sampleDeleted = new Set(); // sample mode: gone until the page reloads

/** Owners, admins and managers can delete jobs. */
export const canDeleteJobs = (data) => ['owner', 'admin', 'manager'].includes(data?.user?.role);

/**
 * Deletes the job for good, with its photos, and the client's record if this was their only
 * job (the delete-job function does it on the server). Returns { clientDeleted }.
 */
export async function deleteJob(id) {
  let clientDeleted = true;
  if (current?.mode === 'live') {
    try {
      const res = await invoke('delete-job', { job_id: id });
      clientDeleted = Boolean(res?.client_deleted);
    } catch (error) {
      if (error.status !== 404) throw error; // 404: already gone
    }
  } else {
    sampleDeleted.add(id);
  }
  if (current) current.jobs = current.jobs.filter((j) => j.id !== id);
  return { clientDeleted };
}

/* ---------- what the screens show, all worked out from the same jobs ---------- */

/*
 * The Jobs tab's stages, in the order a job moves through them (as on the job's own page:
 * Request, Times, Booked, Job day, Wrap-up, Paid). Coverage and Cancelled only show up when
 * something is in them.
 */
export const JOB_STAGES = [
  { id: 'coverage', label: 'Coverage', quiet: true, text: 'Someone called out. These jobs need a person.' },
  { id: 'requests', label: 'Requests', text: 'If their time works, pick who’s going and book it. If not, offer 3 other times.' },
  { id: 'waiting', label: 'Waiting', text: 'You sent 3 times. Tap the one they reply with and book it.' },
  { id: 'scheduled', label: 'Scheduled', text: 'Booked, from tomorrow on.' },
  { id: 'today', label: 'Today', text: 'Today’s route, plus anything not closed out yet.' },
  { id: 'unpaid', label: 'Unpaid', text: 'Done, waiting on payment.' },
  { id: 'paid', label: 'Paid', text: 'Done and paid in the last 30 days.' },
  { id: 'cancelled', label: 'Cancelled', quiet: true, text: 'Declined, cancelled or no-show in the last 30 days.' },
];

/** Which of JOB_STAGES a job is in right now. */
export function jobStage(job, now) {
  if (!ACTIVE.has(job.status)) return 'cancelled';
  if (job.needsCoverage && job.end > now) return 'coverage';
  if (job.status === 'scheduled') return job.timesSent ? 'waiting' : 'requests';
  if (job.status === 'completed') return job.paid ? 'paid' : 'unpaid';
  return job.start < addDays(startOfDay(now), 1) ? 'today' : 'scheduled';
}

/** Where a job opens: inside its stage on the Jobs tab. */
export const jobHref = (job, now = new Date()) => `#jobs/${jobStage(job, now)}/${encodeURIComponent(job.id)}`;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sum = (jobs) => jobs.reduce((total, j) => total + j.priceCents, 0);

/** Today's jobs, and the week: today plus the next 6 days. */
export function schedule(data, now) {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const weekEnd = addDays(today, 7);
  const active = data.jobs.filter((j) => ACTIVE.has(j.status));
  const todayJobs = active.filter((j) => j.start >= today && j.start < tomorrow);
  const weekJobs = active.filter((j) => j.start >= today && j.start < weekEnd);
  // New requests: bookings nobody has confirmed or offered other times for yet (Jobs → Requests).
  const requests = active.filter((j) => jobStage(j, now) === 'requests');
  // Over, but never marked done (or still marked in progress).
  const toClose = active.filter((j) => OPEN.has(j.status) && j.end <= now);
  const unpaid = active.filter((j) => j.status === 'completed' && !j.paid);
  // Confirmed: past the request and not done yet (booked, or started, a two-day job included).
  const confirmed = active.filter((j) => j.status === 'confirmed' || j.status === 'in_progress');
  // Booked jobs still ahead (or on now), soonest first: Next up, then the rest.
  const booked = confirmed.filter((j) => j.end > now);
  const coverage = active.filter((j) => j.needsCoverage && j.end > now);
  return {
    coverage,
    todayJobs,
    weekJobs,
    upcoming: active.filter((j) => j.end > now), // not over yet
    fromToday: active.filter((j) => j.start >= today), // all of today, then the days ahead
    past: active.filter((j) => j.start < today).reverse(), // before today, latest first
    requests,
    toClose,
    confirmed,
    booked,
    unpaid,
    bookedTodayCents: sum(todayJobs),
    bookedWeekCents: sum(weekJobs),
    lowMaterials: data.materials.filter((m) => m.onHand <= m.reorderAt),
  };
}
