/**
 * Whole records for the screens that open one thing: a job (Open Job) and the client list.
 * The home page and job lists read the lighter list in store.js; these read everything about
 * a job (photos, timer, checklist, payment) and save changes back.
 *
 * Connected (data.mode 'live'): Supabase tables, as the signed-in person.
 * Sample mode: the sample jobs, kept in memory for this visit only.
 */
import { rest, rpc, invoke, uploadFile, removeFiles, fileUrl, squarePhoto } from './api.js';

const SAMPLE_PHOTOS = {
  'Luis Ortega': 'f150',
  'Marcus Webb': 'clk',
  'Grace Kim': 'box',
  'Elena Ruiz': 'clk',
  'Maya Chen': 'box',
};

/** The steps when Settings → Job checklist hasn't been set up. */
export const DEFAULT_STEPS = [
  { key: 'mask', label: 'Masked Off Paint & Trim', fog: false, materials: [] },
  { key: 'sand', label: 'Multi-Stage Sanding', fog: false, materials: [] },
  { key: 'polish', label: '2-Step Compound & Polish', fog: false, materials: [] },
  { key: 'seal', label: 'UV-Protective Sealant', fog: false, materials: [] },
  { key: 'fog', label: 'Fog Lights', fog: true, materials: [] },
];

const grit = (g, price, per, onHand, low, sort) => ({
  id: `s-${g}`, name: `${g} Grit Discs`, unit: 'disc', kind: 'count', price_cents: price, per_pack: per, on_hand: onHand, reorder_at: low, cars_on_current: 0, cars_per_unit: [], est_cars: 20, sort,
});
const item = (id, name, unit, price, onHand, low, current, history, sort, kind = 'item', est = 20) => ({
  id, name, unit, kind, price_cents: price, per_pack: 1, on_hand: onHand, reorder_at: low, cars_on_current: current, cars_per_unit: history, est_cars: est, sort,
});
export const SAMPLE_MATERIALS = [
  item('s-towel', 'Microfiber Towels', 'towel', 150, 12, 4, 2, [], 0, 'wear', 10),
  item('s-ipa', 'Alcohol Spray', 'refill', 600, 2, 1, 6, [14], 0, 'item', 15),
  item('s-tape', 'Masking Tape', 'roll', 700, 3, 1, 3, [10, 8], 1),
  grit(220, 3000, 30, 8, 10, 10), grit(320, 3000, 50, 34, 15, 11), grit(500, 3300, 100, 140, 40, 12),
  grit(800, 3300, 100, 95, 30, 13), grit(1500, 3000, 100, 110, 30, 14), grit(3000, 3000, 100, 72, 20, 15),
  item('s-plastx', 'PlastX Polish', 'bottle', 1400, 1, 1, 9, [22, 26], 20),
  { ...item('s-wool', 'Wool Cutting Pad', 'pad', 2400, 2, 2, 4, [6, 8, 7], 21, 'wear'), per_pack: 3 },
  item('s-3m', '3M Polishing Pad', 'pad', 900, 4, 2, 5, [11, 13], 22, 'wear'),
  item('s-coat', 'Headlight Magic Ceramic Coat', 'bottle', 30000, 0, 1, 12, [40, 50, 30], 30),
];
export const SAMPLE_STEPS = [
  { key: 'prep', label: 'Prep & Clean the Lenses', fog: false, materials: ['s-towel', 's-ipa'] },
  { key: 'mask', label: 'Masked Off Paint & Trim', fog: false, materials: ['s-tape'] },
  { key: 'sand', label: 'Multi-Stage Sanding', fog: false, materials: ['s-220', 's-320', 's-500', 's-800', 's-1500', 's-3000'] },
  { key: 'polish', label: '2-Step Compound & Polish', fog: false, materials: ['s-plastx', 's-wool', 's-3m'] },
  { key: 'seal', label: 'UV-Protective Sealant', fog: false, materials: ['s-coat'] },
  { key: 'fog', label: 'Fog Lights', fog: true, materials: [] },
];
const sampleUsage = () => ({ 's-towel': 'keep', 's-ipa': 'keep', 's-tape': 'keep', 's-320': 2, 's-500': 4, 's-800': 3, 's-1500': 3, 's-3000': 2, 's-plastx': 'keep', 's-wool': 'keep', 's-3m': 'keep', 's-coat': 'keep' });

const JOB_FIELDS = [
  'id', 'status', 'source', 'service', 'lens_condition', 'price_cents', 'duration_minutes', 'starts_at',
  'contact_name', 'contact_phone', 'contact_email', 'service_address', 'preferred_contact', 'photo_path',
  'notes', 'paid_at', 'paid_cents', 'paid_method', 'tip_cents', 'assigned_to', 'started_at', 'completed_at',
  'work_seconds', 'timer_started_at', 'checklist', 'cover_side', 'share_token', 'link_sent_at', 'created_at',
  'customer_id', 'materials_used', 'extra_steps', 'materials_applied_at', 'materials_cost_cents',
  'offered_times', 'offered_at', 'callout_tech', 'callout_reason', 'callout_at', 'agreed_at', 'agreement_text',
  'add_ons', 'gallery_hidden', 'preview_sent_at', 'came_from', 'vehicle:vehicles(id,year,make,model,tier)',
].join(',');

const date = (v) => (v ? new Date(v) : null);

function fromRow(row, photos = []) {
  const start = new Date(row.starts_at);
  return {
    id: row.id,
    status: row.status,
    source: row.source,
    cameFrom: row.came_from ?? null,
    service: row.service,
    lens: row.lens_condition,
    priceCents: row.price_cents,
    durationMinutes: row.duration_minutes,
    start,
    end: new Date(start.getTime() + row.duration_minutes * 60000),
    clientName: row.contact_name,
    phone: row.contact_phone,
    email: row.contact_email,
    address: row.service_address,
    preferredContact: row.preferred_contact,
    bookingPhoto: row.photo_path,
    notes: row.notes ?? '',
    agreedAt: date(row.agreed_at),
    agreementText: row.agreement_text ?? '',
    paidAt: date(row.paid_at),
    paidCents: row.paid_cents,
    paidMethod: row.paid_method,
    tipCents: row.tip_cents ?? 0,
    assignedTo: row.assigned_to,
    startedAt: date(row.started_at),
    completedAt: date(row.completed_at),
    workSeconds: row.work_seconds ?? 0,
    timerStartedAt: date(row.timer_started_at),
    checklist: row.checklist ?? {},
    coverSide: row.cover_side ?? 'driver',
    shareToken: row.share_token,
    linkSentAt: date(row.link_sent_at),
    createdAt: date(row.created_at),
    customerId: row.customer_id,
    materialsUsed: row.materials_used ?? {},
    extraSteps: row.extra_steps ?? [],
    materialsAppliedAt: date(row.materials_applied_at),
    materialsCostCents: row.materials_cost_cents,
    offeredTimes: (row.offered_times ?? []).map((t) => new Date(t)),
    offeredAt: date(row.offered_at),
    calloutTech: row.callout_tech ?? null,
    calloutReason: row.callout_reason ?? '',
    calloutAt: date(row.callout_at),
    addOnsAdded: row.add_ons ?? [],
    galleryHidden: Boolean(row.gallery_hidden),
    previewSentAt: date(row.preview_sent_at),
    vehicle: row.vehicle ?? {},
    photos,
  };
}

/** camelCase changes -> table columns */
const COLUMNS = {
  status: 'status', assignedTo: 'assigned_to', startedAt: 'started_at', completedAt: 'completed_at',
  workSeconds: 'work_seconds', timerStartedAt: 'timer_started_at', checklist: 'checklist', coverSide: 'cover_side',
  linkSentAt: 'link_sent_at', paidAt: 'paid_at', paidCents: 'paid_cents', paidMethod: 'paid_method',
  tipCents: 'tip_cents', notes: 'notes', materialsUsed: 'materials_used', extraSteps: 'extra_steps',
  start: 'starts_at', offeredTimes: 'offered_times', offeredAt: 'offered_at',
  calloutTech: 'callout_tech', calloutReason: 'callout_reason', calloutAt: 'callout_at',
  galleryHidden: 'gallery_hidden',
};

/* ---------- sample mode: the sample jobs, filled out ---------- */

let sample = null;

function sampleRecords(data) {
  if (sample) return sample;
  sample = new Map();
  data.jobs.forEach((job, i) => {
    const [year, make, ...model] = job.vehicle.split(' ');
    const done = job.status === 'completed';
    const pics = SAMPLE_PHOTOS[job.clientName];
    const photos = done && pics
      ? ['driver', 'passenger'].flatMap((side) => ['before', 'after'].map((kind) => ({
        side, kind, path: `${pics}${kind[0]}`, url: `assets/images/samples/${pics}${kind === 'before' ? 'b' : 'a'}.jpg`, mirror: side === 'passenger',
      })))
      : [];
    sample.set(job.id, {
      id: job.id,
      status: job.status,
      source: job.source,
      service: job.addOns.length ? 'headfog' : 'head',
      lens: ['cloudy', 'hazy', 'severe'][i % 3],
      priceCents: job.priceCents,
      durationMinutes: job.durationMinutes,
      start: job.start,
      end: job.end,
      clientName: job.clientName,
      phone: `(925) 555-01${String(10 + i).padStart(2, '0')}`,
      email: `${job.clientName.split(' ')[0].toLowerCase()}@example.com`,
      address: `${job.address.line1}, ${job.address.city}, ${job.address.region} ${job.address.postalCode}`,
      preferredContact: 'text',
      bookingPhoto: null,
      notes: '',
      paidAt: job.paid ? job.end : null,
      paidCents: job.paid ? job.priceCents : null,
      paidMethod: job.paid ? 'card' : null,
      tipCents: 0,
      assignedTo: job.status === 'scheduled' ? null : 'sample',
      startedAt: done || job.status === 'in_progress' ? job.start : null,
      completedAt: done ? job.end : null,
      workSeconds: done ? job.durationMinutes * 60 - 840 : 0,
      timerStartedAt: job.status === 'in_progress' ? job.start : null,
      checklist: done ? { mask: true, sand: true, polish: true, seal: true, fog: true } : {},
      coverSide: 'driver',
      shareToken: 'sample',
      linkSentAt: done ? job.end : null,
      createdAt: new Date(job.start.getTime() - 3 * 86400000),
      customerId: job.customerId,
      materialsUsed: done ? sampleUsage() : {},
      extraSteps: [],
      materialsAppliedAt: done ? job.end : null,
      materialsCostCents: done ? 1290 : null,
      offeredTimes: job.timesSent ? [1, 2, 3].map((d) => new Date(job.start.getTime() + (d - 2) * 86400000)) : [],
      offeredAt: job.timesSent ? new Date(job.start.getTime() - 4 * 86400000) : null,
      calloutTech: null,
      calloutReason: '',
      calloutAt: null,
      vehicle: { year: Number(year), make, model: model.join(' '), tier: job.tier },
      photos,
    });
  });
  return sample;
}

/* ---------- jobs ---------- */

export async function getJob(data, id) {
  if (data.mode !== 'live') {
    const job = sampleRecords(data).get(id);
    return job ? { ...job, photos: [...job.photos] } : null;
  }
  const [row] = await rest(`appointments?select=${JOB_FIELDS}&id=eq.${encodeURIComponent(id)}`);
  if (!row) return null;
  const photos = await rest(`job_photos?select=side,kind,path,taken_at&appointment_id=eq.${row.id}`);
  const withUrls = await Promise.all(
    photos.map(async (p) => ({ side: p.side, kind: p.kind, path: p.path, takenAt: date(p.taken_at), url: await fileUrl('job-photos', p.path) })),
  );
  return fromRow(row, withUrls);
}

/**
 * Adds (on = true) or takes off an add-on sold on site ('fog' | 'emblem'). The price goes
 * up or down by it and the client's link lists it as added on site. Returns the job as saved.
 */
export async function setAddOn(data, job, key, on, cents) {
  if (data.mode !== 'live') {
    const saved = sampleRecords(data).get(job.id);
    const had = (saved.addOnsAdded ?? []).find((a) => a.key === key);
    if (on && !had && !(key === 'fog' && saved.service === 'headfog')) {
      saved.addOnsAdded = [...(saved.addOnsAdded ?? []), { key, cents, onsite: true, at: new Date().toISOString() }];
      saved.priceCents += cents;
      if (key === 'fog') saved.service = 'headfog';
    } else if (!on && had) {
      saved.addOnsAdded = saved.addOnsAdded.filter((a) => a !== had);
      saved.priceCents -= had.cents;
      if (key === 'fog') saved.service = 'head';
    }
    return { ...saved, photos: [...saved.photos] };
  }
  await rpc('set_job_add_on', { p_job: job.id, p_key: key, p_on: on });
  const fresh = await getJob(data, job.id);
  if (!fresh) throw new Error('That job isn’t there any more.');
  return fresh;
}

/** Saves changes ({ status: 'confirmed', … }) and returns the job as saved. */
export async function saveJob(data, job, changes) {
  if (data.mode !== 'live') {
    const saved = { ...sampleRecords(data).get(job.id), ...changes };
    if (changes.start) saved.end = new Date(changes.start.getTime() + saved.durationMinutes * 60000);
    sampleRecords(data).set(job.id, saved);
    return { ...saved, photos: [...saved.photos] };
  }
  const body = {};
  Object.entries(changes).forEach(([k, v]) => {
    body[COLUMNS[k]] = v instanceof Date ? v.toISOString() : v;
  });
  const [row] = await rest(`appointments?id=eq.${job.id}&select=${JOB_FIELDS}`, { method: 'PATCH', body });
  if (!row) throw new Error('Couldn’t save. You may not be allowed to change this job.');
  return fromRow(row, job.photos);
}

/** Adds or replaces one photo (side: driver | passenger, kind: before | after). */
export async function setJobPhoto(data, job, side, kind, file) {
  const blob = await squarePhoto(file, 1400);
  const old = job.photos.find((p) => p.side === side && p.kind === kind);
  if (data.mode !== 'live') {
    const photo = { side, kind, path: `local-${Date.now()}`, url: URL.createObjectURL(blob), takenAt: new Date() };
    const saved = sampleRecords(data).get(job.id);
    saved.photos = [...saved.photos.filter((p) => p !== old && !(p.side === side && p.kind === kind)), photo];
    return [...saved.photos];
  }
  const path = `${job.id}/${side}-${kind}-${crypto.randomUUID()}.jpg`;
  await uploadFile('job-photos', path, blob);
  await rest('job_photos?on_conflict=appointment_id,side,kind', {
    method: 'POST',
    body: { appointment_id: job.id, side, kind, path, taken_at: new Date().toISOString() },
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
  });
  if (old) removeFiles('job-photos', [old.path]).catch(() => {});
  const photo = { side, kind, path, url: URL.createObjectURL(blob), takenAt: new Date() };
  return [...job.photos.filter((p) => p !== old), photo];
}

/* ---------- what the job screens need from settings and the team ---------- */

let settingsCache = null;
let settingsAt = 0;

export async function getBusiness(data) {
  if (data.mode !== 'live') {
    return { name: 'Regen Light', fogCents: 3000, emblemCents: 3000, warrantyMonths: 24, reviewUrl: 'https://g.page/r/CRxgKYH8QIy4EAE/review', methods: ['card', 'cash', 'zelle'], phone: '', jobSteps: SAMPLE_STEPS, templates: sampleTemplates, previewHours: 4 };
  }
  // Kept for a short while: a change in Settings shows up on the next job you open.
  if (Date.now() - settingsAt > 15000) settingsCache = null;
  settingsAt = settingsCache ? settingsAt : Date.now();
  settingsCache ??= rest('business_settings?select=business_name,business_phone,fog_price_cents,emblem_price_cents,warranty_months,review_url,payments,communication,job_steps,booking')
    .then(([s = {}]) => ({
      name: s.business_name || 'Regen Light',
      phone: s.business_phone || '',
      fogCents: s.fog_price_cents ?? 0,
      emblemCents: s.emblem_price_cents ?? 3000,
      warrantyMonths: s.warranty_months ?? 24,
      reviewUrl: s.review_url || '',
      methods: s.payments?.methods ?? ['card', 'cash'],
      senderName: s.communication?.sender_name || '',
      templates: s.communication?.templates ?? {},
      previewHours: Number(s.communication?.preview_hours ?? 4) || 0,
      googleKey: s.booking?.google_api_key || '',
      jobSteps: Array.isArray(s.job_steps) && s.job_steps.length ? s.job_steps : DEFAULT_STEPS,
    }))
    .catch((error) => {
      settingsCache = null;
      throw error;
    });
  return settingsCache;
}

/** Sample mode keeps Settings → Messages edits here until the page reloads. */
export const sampleTemplates = {};

/** Forget the cached settings (after Settings → Job checklist is saved). */
export function forgetBusiness() {
  settingsCache = null;
}

/* ---------- materials: what the checklist steps use ---------- */

export async function getMaterials(data) {
  if (data.mode !== 'live') return SAMPLE_MATERIALS;
  return rest('materials?select=id,name,unit,kind,price_cents,per_pack,on_hand,reorder_at,cars_on_current,cars_per_unit,est_cars,sort&order=sort,name');
}

/**
 * How past jobs on the same make and model went: { jobs, avg_seconds, fastest_seconds,
 * avg_materials_cents } or null when this is the first one.
 */
export async function getCarHistory(data, vehicle = {}) {
  const make = (vehicle.make ?? '').trim().toLowerCase();
  const model = (vehicle.model ?? '').trim().toLowerCase();
  if (!make || !model) return null;
  if (data.mode !== 'live') return { make: vehicle.make, model: vehicle.model, jobs: 3, avg_seconds: 6120, fastest_seconds: 5280, avg_materials_cents: 1240 };
  const q = (v) => encodeURIComponent(`"${v.replace(/"/g, '')}"`);
  const [row] = await rest(`vehicle_job_stats?select=make,model,jobs,avg_seconds,fastest_seconds,avg_materials_cents&make_key=eq.${q(make)}&model_key=eq.${q(model)}`);
  return row ?? null;
}

/** Takes a finished job's materials off inventory (once). Returns the materials cost. */
export async function applyMaterials(data, job) {
  if (data.mode !== 'live') return null; // sample jobs: the page works it out
  return rpc('apply_job_materials', { p_job: job.id });
}

export async function getTeam(data) {
  if (data.mode !== 'live') return [{ user_id: 'sample', name: data.user.name, first_name: data.user.firstName, role: 'owner', active: true }];
  return (await rpc('team_list')).filter((m) => m.active);
}

/* ---------- clients: customers, their vehicles and every job ---------- */

export async function getClients(data) {
  if (data.mode !== 'live') {
    const records = [...sampleRecords(data).values()];
    const byId = new Map();
    records.forEach((r) => {
      if (!byId.has(r.customerId)) {
        byId.set(r.customerId, {
          id: r.customerId,
          name: r.clientName,
          phone: r.phone,
          email: r.email,
          address: r.address,
          preferredContact: 'text',
          notes: '',
          createdAt: r.createdAt,
          archivedAt: sampleArchived.get(r.customerId) ?? null,
          vehicles: [],
          jobs: [],
        });
      }
      const c = byId.get(r.customerId);
      const vid = `${r.customerId}-v`;
      if (!c.vehicles.length) c.vehicles.push({ id: vid, ...r.vehicle });
      c.jobs.push({ ...r, vehicleId: vid, paid: Boolean(r.paidAt), timesSent: r.status === 'scheduled' && Boolean(r.offeredAt) });
    });
    return [...byId.values()].filter((c) => !sampleGone.has(c.id));
  }
  const [customers, vehicles, jobs] = await Promise.all([
    rest('customers?select=id,name,phone_digits,email,address,preferred_contact,notes,created_at,archived_at&order=name'),
    rest('vehicles?select=id,customer_id,year,make,model,tier'),
    rest('appointments?select=id,status,service,price_cents,starts_at,duration_minutes,completed_at,paid_at,paid_cents,customer_id,vehicle_id,source,share_token,offered_at&order=starts_at.desc'),
  ]);
  return customers.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone_digits ? `(${c.phone_digits.slice(0, 3)}) ${c.phone_digits.slice(3, 6)}-${c.phone_digits.slice(6)}` : '',
    email: c.email ?? '',
    address: c.address ?? '',
    preferredContact: c.preferred_contact ?? '',
    notes: c.notes ?? '',
    createdAt: date(c.created_at),
    archivedAt: date(c.archived_at),
    vehicles: vehicles.filter((v) => v.customer_id === c.id),
    jobs: jobs
      .filter((j) => j.customer_id === c.id)
      .map((j) => ({
        id: j.id,
        status: j.status,
        service: j.service,
        priceCents: j.price_cents,
        start: new Date(j.starts_at),
        completedAt: date(j.completed_at),
        paidAt: date(j.paid_at),
        paid: Boolean(j.paid_at),
        timesSent: j.status === 'scheduled' && Boolean(j.offered_at),
        vehicleId: j.vehicle_id,
        source: j.source,
        shareToken: j.share_token,
      })),
  }));
}

export async function saveClient(data, client, changes) {
  if (data.mode !== 'live') return { ...client, ...changes };
  const body = {};
  if ('notes' in changes) body.notes = changes.notes;
  if ('email' in changes) body.email = changes.email || null;
  if ('address' in changes) body.address = changes.address || null;
  if ('preferredContact' in changes) body.preferred_contact = changes.preferredContact || null;
  const [row] = await rest(`customers?id=eq.${client.id}`, { method: 'PATCH', body });
  if (!row) throw new Error('Couldn’t save.');
  return { ...client, ...changes };
}

/* ---------- archiving and deleting clients (the owner only) ---------- */

const sampleArchived = new Map(); // sample mode: until the page reloads
const sampleGone = new Set();

/** Only the owner archives, restores and deletes clients (the database holds the same rule). */
export const canArchiveClients = (data) => data?.user?.role === 'owner';

/** Archives a client (hidden from the lists, jobs untouched), or restores one. */
export async function archiveClient(data, client, archived = true) {
  const archivedAt = archived ? new Date() : null;
  if (data.mode !== 'live') {
    if (archived) sampleArchived.set(client.id, archivedAt);
    else sampleArchived.delete(client.id);
    return { ...client, archivedAt };
  }
  const [row] = await rest(`customers?id=eq.${client.id}&select=archived_at`, {
    method: 'PATCH',
    body: { archived_at: archivedAt ? archivedAt.toISOString() : null },
  });
  if (!row) throw new Error('Couldn’t save. Only the owner can archive clients.');
  return { ...client, archivedAt: date(row.archived_at) };
}

/** Deletes an archived client for good: their cars, every job and its photos (on the server). */
export async function deleteClient(data, client) {
  if (data.mode !== 'live') {
    sampleGone.add(client.id);
    return;
  }
  try {
    await invoke('delete-client', { client_id: client.id });
  } catch (error) {
    if (error.status !== 404) throw error; // 404: already gone
  }
}

/* ---------- scheduling: who can take a block, times to offer, call-outs ---------- */

/** Example technicians, so the picker can be tried in sample mode. */
const SAMPLE_CREW = [
  { user_id: 'ex-sam', name: 'Sam Patel', first_name: 'Sam', role: 'manager' },
  { user_id: 'ex-marcus', name: 'Marcus Lee', first_name: 'Marcus', role: 'worker' },
  { user_id: 'ex-dana', name: 'Dana Ortiz', first_name: 'Dana', role: 'worker' },
  { user_id: 'ex-jo', name: 'Jo Rivera', first_name: 'Jo', role: 'worker' },
];
const sampleOut = new Map(); // user_id -> { day: 'YYYY-MM-DD', reason }
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shortClock = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '').toLowerCase();

/**
 * Everyone on the team and whether they can take a block starting at `start`:
 * [{ user_id, name, first_name, role, avatar_path, status, detail }], status one of
 * available | booked | sick | vacation | time_off | day_off | hours | called_out.
 */
export async function getStaffAvailability(data, start, minutes, job = null) {
  if (data.mode !== 'live') {
    const end = new Date(start.getTime() + minutes * 60000);
    const free = `Free ${shortClock(start)}–${shortClock(end)}`;
    const sunday = start.getDay() === 0;
    const h = start.getHours();
    const row = (m, status, detail) => ({ ...m, avatar_path: null, status, detail });
    const out = (m) => {
      const o = sampleOut.get(m.user_id);
      if (!o || o.day !== dayKey(start)) return null;
      return /^sick/i.test(o.reason) ? row(m, 'sick', 'Out sick') : row(m, 'time_off', `Day off · ${o.reason}`);
    };
    const me = { user_id: 'sample', name: data.user.name, first_name: data.user.firstName, role: 'owner' };
    const all = [me, ...SAMPLE_CREW];
    return all.map((m) => {
      if (job?.calloutTech === m.user_id) return row(m, 'called_out', `Called out of this job (${job.calloutReason || 'Sick'})`);
      if (sunday) return row(m, 'day_off', 'Closed Sundays');
      const sick = out(m);
      if (sick) return sick;
      if (m.user_id === 'ex-marcus' && h < 13) return row(m, 'booked', 'Booked 9–11 am · Toyota Tacoma');
      if (m.user_id === 'ex-dana') return row(m, 'vacation', 'On vacation Dec 14–Jan 2');
      if (m.user_id === 'ex-sam' && h < 13) return row(m, 'hours', 'Works 1–6 pm');
      if (m.user_id === 'ex-jo' && start.getDay() === 6) return row(m, 'day_off', 'Doesn’t work Saturdays');
      return row(m, 'available', free);
    });
  }
  return rpc('staff_availability', { p_start: start.toISOString(), p_minutes: minutes, p_job: job?.id ?? null });
}

/** Open starts someone can take, soonest first, a different day each where possible. */
export async function suggestTimes(data, job, count = 12) {
  if (data.mode !== 'live') {
    const out = [];
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    for (let i = 1; out.length < count && i < 40; i += 1) {
      const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
      if (day.getDay() === 0) continue;
      const start = new Date(day);
      start.setHours([9, 13, 11, 14][i % 4], 0, 0, 0);
      out.push({ start, end: new Date(start.getTime() + job.durationMinutes * 60000), free: 1 + (i % 3) });
    }
    return out;
  }
  const rows = await rpc('suggest_times', { p_job: job.id, p_count: count });
  return rows.map((r) => ({ start: new Date(r.start), end: new Date(r.end), free: r.free }));
}

/**
 * The technician on a booked job can't make it: they come off it (and, with wholeDay,
 * off their other jobs that day), and it shows "Needs coverage" until someone's reassigned.
 */
export async function callOut(data, job, reason, wholeDay = true) {
  if (data.mode !== 'live') {
    const saved = sampleRecords(data).get(job.id);
    if (wholeDay) sampleOut.set(saved.assignedTo, { day: dayKey(saved.start), reason });
    Object.assign(saved, { calloutTech: saved.assignedTo, calloutReason: reason, calloutAt: new Date(), assignedTo: null });
    if (saved.status === 'in_progress') Object.assign(saved, { status: 'confirmed', timerStartedAt: null });
    return { ok: true, otherJobs: 0 };
  }
  return rpc('call_out', { p_job: job.id, p_reason: reason, p_whole_day: wholeDay });
}

/** Emails the owner and managers that a job lost its technician. */
export async function notifyCallout(data, job) {
  if (data.mode !== 'live') return { ok: false, error: 'sample' };
  return invoke('notify-callout', { job_id: job.id });
}

/** The client's "you're booked" email: time, who's coming, the time frame and total. */
export async function notifyBooking(data, job) {
  if (data.mode !== 'live') return { ok: false, error: 'sample' };
  try {
    return await invoke('notify-booking', { job_id: job.id });
  } finally {
    // Booked for today: the "past projects" email goes right after the confirmation.
    invoke('notify-preview', {}).catch(() => {});
  }
}

/* ---------- Settings → Team: working hours and time off ---------- */

let sampleHours = [];
let sampleTimeOff = [];

/** { hours: [{ user_id, weekday, starts, ends }], timeOff: [{ id, user_id, starts_on, ends_on, kind, note }] } */
export async function getSchedules(data) {
  if (data.mode !== 'live') return { hours: [...sampleHours], timeOff: [...sampleTimeOff] };
  const today = dayKey(new Date());
  const [hours, timeOff] = await Promise.all([
    rest('staff_hours?select=user_id,weekday,starts,ends&order=weekday'),
    rest(`staff_time_off?select=id,user_id,starts_on,ends_on,kind,note,status&ends_on=gte.${today}&order=starts_on`),
  ]);
  return { hours, timeOff };
}

/** Replaces one person's working week. rows: [{ weekday, starts: 'HH:MM', ends: 'HH:MM' }]; [] = business hours. */
export async function saveHours(data, userId, rows) {
  if (data.mode !== 'live') {
    sampleHours = [...sampleHours.filter((h) => h.user_id !== userId), ...rows.map((r) => ({ ...r, user_id: userId }))];
    return;
  }
  await rest(`staff_hours?user_id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE' });
  if (rows.length) await rest('staff_hours', { method: 'POST', body: rows.map((r) => ({ ...r, user_id: userId })) });
}

export async function addTimeOff(data, row) {
  if (data.mode !== 'live') {
    const saved = { status: ['owner', 'admin', 'manager'].includes(data.user.role) ? 'approved' : 'pending', ...row, id: `t-${Date.now()}` };
    sampleTimeOff.push(saved);
    return saved;
  }
  const [saved] = await rest('staff_time_off?select=id,user_id,starts_on,ends_on,kind,note,status', { method: 'POST', body: row });
  return saved;
}

/** Approve or decline a time off request (owner, admins and managers). status: 'approved' | 'declined'. */
export async function decideTimeOff(data, id, status) {
  if (data.mode !== 'live') {
    const t = sampleTimeOff.find((x) => x.id === id);
    if (t) t.status = status;
    return t;
  }
  const [saved] = await rest(`staff_time_off?id=eq.${encodeURIComponent(id)}&select=id,user_id,starts_on,ends_on,kind,note,status`, { method: 'PATCH', body: { status } });
  return saved;
}

export async function removeTimeOff(data, id) {
  if (data.mode !== 'live') {
    sampleTimeOff = sampleTimeOff.filter((t) => t.id !== id);
    return;
  }
  await rest(`staff_time_off?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/* ---------- money: what was earned, paid and spent ---------- */

const MONEY_FIELDS = [
  'id', 'status', 'source', 'service', 'price_cents', 'duration_minutes', 'starts_at', 'completed_at',
  'contact_name', 'paid_at', 'paid_cents', 'paid_method', 'tip_cents', 'work_seconds', 'materials_cost_cents',
  'vehicle:vehicles(year,make,model,tier)',
].join(',');

const moneyJob = (r) => ({
  id: r.id,
  status: r.status,
  source: r.source,
  fog: r.service === 'headfog',
  priceCents: r.price_cents ?? 0,
  durationMinutes: r.duration_minutes ?? 0,
  start: new Date(r.starts_at),
  completedAt: date(r.completed_at),
  clientName: r.contact_name ?? '',
  paidAt: date(r.paid_at),
  paidCents: r.paid_cents,
  paidMethod: r.paid_method,
  tipCents: r.tip_cents ?? 0,
  workSeconds: r.work_seconds ?? 0,
  materialsCostCents: r.materials_cost_cents,
  tier: r.vehicle?.tier ?? 'standard',
  vehicle: [r.vehicle?.year, r.vehicle?.make, r.vehicle?.model].filter(Boolean).join(' '),
});

/*
 * Sample mode: the sample jobs plus ten weeks of finished, paid ones before them, so the
 * Money tab has a history to show. Same every visit (no randomness).
 */
const PAST = [
  ['Nina Patel', '2018 Honda Accord', 'standard'], ['Greg Wallace', '2014 Toyota Tacoma', 'premium'],
  ['Rob Fischer', '2009 Lexus RX 350', 'premium'], ['Hannah Lee', '2011 Toyota Camry', 'standard'],
  ['Kevin Park', '2015 Toyota Tacoma', 'premium'], ['Sarah Kim', '2006 Acura MDX', 'standard'],
  ['Omar Haddad', '2016 Honda Civic', 'standard'], ['Jill Moreno', '2010 BMW 328i', 'premium'],
];
const METHODS = ['card', 'card', 'cash', 'card', 'zelle', 'card', 'card', 'venmo'];

function sampleMoney(data, now) {
  const recs = [...sampleRecords(data).values()].map((r) => ({
    ...r,
    fog: r.service === 'headfog',
    tier: r.vehicle?.tier ?? 'standard',
    vehicle: [r.vehicle?.year, r.vehicle?.make, r.vehicle?.model].filter(Boolean).join(' '),
  }));
  const past = [];
  for (let week = 1; week <= 10; week += 1) {
    const cars = [3, 5, 4, 2, 4, 3, 5, 3, 2, 4][week - 1];
    for (let n = 0; n < cars; n += 1) {
      const i = week * 7 + n;
      const [clientName, vehicle, tier] = PAST[i % PAST.length];
      const fog = i % 4 === 0;
      const priceCents = (tier === 'premium' ? 26900 : 14900) + (fog ? 3000 : 0);
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 - week * 7 + n, 9 + (n % 3) * 3);
      const minutes = tier === 'premium' ? 240 : 120;
      const method = METHODS[i % METHODS.length];
      past.push({
        id: `m-${week}-${n}`,
        status: 'completed',
        source: i % 3 === 0 ? 'crm' : 'website',
        fog,
        priceCents,
        durationMinutes: minutes,
        start,
        completedAt: new Date(start.getTime() + minutes * 60000),
        clientName,
        paidAt: new Date(start.getTime() + minutes * 60000),
        paidCents: priceCents,
        paidMethod: method,
        tipCents: method === 'card' && i % 2 ? Math.round(priceCents * 0.15 / 100) * 100 : 0,
        workSeconds: (tier === 'premium' ? 9600 : 5700) + (i % 5) * 300,
        materialsCostCents: tier === 'premium' ? 1680 + (i % 3) * 90 : 1240 + (i % 3) * 60,
        tier,
        vehicle,
        sample: true,
      });
    }
  }
  return [...past, ...recs];
}

/** Every job from `since` to now (newest first), with what was paid and what it cost. */
export async function getMoneyJobs(data, since, now = new Date()) {
  if (data.mode !== 'live') {
    return sampleMoney(data, now).filter((j) => j.start >= since && j.start <= now).sort((a, b) => b.start - a.start);
  }
  const rows = await rest(`appointments?select=${MONEY_FIELDS}&starts_at=gte.${since.toISOString()}&starts_at=lte.${now.toISOString()}&order=starts_at.desc`);
  return rows.map(moneyJob);
}

/* ---------- pay and paperwork (owner and admins; each person sees their own) ---------- */

let samplePay = [];
let sampleDocs = [];

/** [{ user_id, pay_type, rate_cents, percent, classification }] the signed-in person may see. */
export async function getPay(data) {
  if (data.mode !== 'live') return samplePay.map((p) => ({ ...p }));
  return rest('staff_pay?select=user_id,pay_type,rate_cents,percent,classification');
}

export async function savePay(data, userId, pay) {
  const row = { user_id: userId, pay_type: pay.pay_type || null, rate_cents: pay.rate_cents ?? null, percent: pay.percent ?? null, classification: pay.classification || null };
  if (data.mode !== 'live') {
    samplePay = [...samplePay.filter((p) => p.user_id !== userId), row];
    return row;
  }
  const [saved] = await rest('staff_pay?on_conflict=user_id&select=user_id,pay_type,rate_cents,percent,classification', {
    method: 'POST',
    body: row,
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
  });
  return saved;
}

/** Paperwork on file: [{ id, user_id, kind, file_path, file_name, created_at }]. */
export async function getDocs(data) {
  if (data.mode !== 'live') return [...sampleDocs];
  return rest('staff_documents?select=id,user_id,kind,file_path,file_name,created_at&order=created_at.desc');
}

export async function addDoc(data, userId, kind, file) {
  const clean = file.name.replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(-80) || 'file';
  const path = `${userId}/${crypto.randomUUID()}-${clean}`;
  const row = { user_id: userId, kind, file_path: path, file_name: file.name.slice(0, 120) };
  if (data.mode !== 'live') {
    const saved = { ...row, id: `d-${Date.now()}`, created_at: new Date().toISOString(), sampleUrl: URL.createObjectURL(file) };
    sampleDocs = [saved, ...sampleDocs];
    return saved;
  }
  await uploadFile('staff-docs', path, file);
  try {
    const [saved] = await rest('staff_documents?select=id,user_id,kind,file_path,file_name,created_at', { method: 'POST', body: row });
    return saved;
  } catch (error) {
    await removeFiles('staff-docs', [path]).catch(() => {});
    throw error;
  }
}

export async function removeDoc(data, doc) {
  if (data.mode !== 'live') {
    sampleDocs = sampleDocs.filter((d) => d.id !== doc.id);
    return;
  }
  await rest(`staff_documents?id=eq.${encodeURIComponent(doc.id)}`, { method: 'DELETE' });
  await removeFiles('staff-docs', [doc.file_path]).catch(() => {});
}

export const docUrl = (data, doc) => (data.mode !== 'live' ? Promise.resolve(doc.sampleUrl ?? null) : fileUrl('staff-docs', doc.file_path));

/** Labor cost per job from the pay of whoever did it: Map(job id -> cents). Owner and admins only. */
export async function getJobLabor(data, jobs) {
  if (data.mode !== 'live') {
    // Sample numbers: everyone at $22/hr.
    return new Map(jobs.filter((j) => j.status === 'completed').map((j) => [j.id, Math.round(((j.workSeconds || j.durationMinutes * 60) / 3600) * 2200)]));
  }
  if (!data.user?.isAdmin || !jobs.length) return new Map();
  const rows = await rpc('job_labor', { p_ids: jobs.map((j) => j.id) });
  return new Map(rows.map((r) => [r.id, r.labor_cents ?? 0]));
}

/* ---------- marketing (owner and admins) ---------- */

const yearsAgo = (y, m = 0) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - y, d.getMonth() - m);
  return d.toISOString();
};
const SAMPLE_MARKETING = [
  ['Maria Lopez', 'maria@example.com', '9255550101', 3, 1, '2021 Toyota Camry'],
  ['Devon Price', 'devon@example.com', '9255550102', 2, 9, '2017 Ford F-150'],
  ['Kim Nguyen', '', '9255550103', 2, 2, '2015 Honda Civic'],
  ['Chris Allen', 'chris@example.com', '', 1, 4, '2019 Tesla Model 3'],
  ['Pat Morgan', 'pat@example.com', '9255550105', 0, 6, '2020 Jeep Wrangler'],
  ['Sam Ortiz', 'sam.o@example.com', '9255550106', 0, 1, '2016 Lexus RX 350'],
].map(([name, email, phone, y, m, car], i) => ({
  id: `c-${i + 1}`, name, email: email || null, phone_digits: phone || null, opted_out: i === 5,
  jobs: 1, last_service: yearsAgo(y, m), car, last_emailed: null, last_texted: null,
}));
let sampleSends = [];

/** Clients you could reach, with their last service: [{ id, name, email, phone_digits, opted_out, jobs, last_service, car, last_emailed, last_texted }]. */
export async function getMarketingClients(data) {
  if (data.mode !== 'live') return SAMPLE_MARKETING.map((c) => ({ ...c }));
  return rpc('marketing_clients');
}

/** Past sends with how many got each: [{ id, subject, created_at, emailed, failed }]. */
export async function getMarketingSends(data) {
  if (data.mode !== 'live') return [...sampleSends];
  const rows = await rest('marketing_sends?select=id,subject,created_at,marketing_recipients(error)&order=created_at.desc&limit=20');
  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    created_at: r.created_at,
    emailed: r.marketing_recipients.filter((x) => !x.error).length,
    failed: r.marketing_recipients.filter((x) => x.error).length,
  }));
}

/** Sends one batch (up to 25). Returns { send_id, sent, failed, skipped, message }. */
export async function sendMarketing(data, payload) {
  if (data.mode !== 'live') {
    const ids = payload.customer_ids ?? [];
    const sent = SAMPLE_MARKETING.filter((c) => ids.includes(c.id) && c.email && !c.opted_out).length;
    if (payload.action === 'send') {
      const id = payload.send_id ?? `s-${Date.now()}`;
      const had = sampleSends.find((s) => s.id === id);
      if (had) had.emailed += sent;
      else sampleSends = [{ id, subject: payload.draft.subject, created_at: new Date().toISOString(), emailed: sent, failed: 0 }, ...sampleSends];
      return { send_id: id, sent, failed: 0, skipped: ids.length - sent, sample: true };
    }
    return { ok: true, to: data.user.email ?? 'you', sample: true };
  }
  return invoke('marketing', payload);
}

/** Notes that a client was texted from the Marketing tab. */
export async function logMarketingText(data, customerId) {
  if (data.mode !== 'live') return;
  await rest('marketing_recipients', { method: 'POST', body: { customer_id: customerId, channel: 'text' }, headers: { Prefer: 'return=minimal' } });
}

/* ---------- the gallery (Marketing → Gallery, and portal.regenlights.com/g) ---------- */

/** "123 Main St, San Ramon, CA 94583" -> "San Ramon" */
const cityOf = (address = '') => {
  const parts = String(address).split(',').map((p) => p.trim()).filter(Boolean);
  const city = parts.length >= 3 ? parts[parts.length - 2] : '';
  return /\d/.test(city) ? '' : city;
};

/** Which sides have both a before and an after: ['driver', 'passenger'] */
export const gallerySides = (photos = []) =>
  ['driver', 'passenger'].filter((side) => ['before', 'after'].every((kind) => photos.some((p) => p.side === side && p.kind === kind)));

let sampleProjects = [];
const sampleRanks = {};

/**
 * Finished jobs with at least one before/after pair, and past projects added by hand.
 * { jobs: [{ id, clientName, vehicle, city, done, hidden, coverSide, photos }], projects: [{ id, year, make, model, city, doneOn, hidden, photos }] }
 * Photos: { side, kind, path, url? } (url only in sample mode; live ones load with photoFor).
 */
export async function getGallery(data) {
  if (data.mode !== 'live') {
    const jobs = [...sampleRecords(data).values()]
      .filter((j) => j.status === 'completed' && gallerySides(j.photos).length)
      .map((j) => ({ id: j.id, clientName: j.clientName, vehicle: j.vehicle, city: cityOf(j.address), done: j.completedAt ?? j.start, hidden: Boolean(j.galleryHidden), coverSide: j.coverSide, photos: j.photos, rank: sampleRanks[`job:${j.id}`] ?? null }));
    return { jobs, projects: sampleProjects.map((p) => ({ ...p })) };
  }
  const [rows, projects] = await Promise.all([
    rest('appointments?select=id,contact_name,service_address,completed_at,starts_at,cover_side,gallery_hidden,gallery_rank,vehicle:vehicles(year,make,model),job_photos(side,kind,path)&status=eq.completed&order=completed_at.desc.nullslast&limit=300'),
    rest('gallery_projects?select=*&order=done_on.desc.nullslast,created_at.desc'),
  ]);
  return {
    jobs: rows
      .filter((r) => gallerySides(r.job_photos).length)
      .map((r) => ({
        id: r.id, clientName: r.contact_name, vehicle: r.vehicle ?? {}, city: cityOf(r.service_address),
        done: date(r.completed_at ?? r.starts_at), hidden: r.gallery_hidden, coverSide: r.cover_side ?? 'driver', photos: r.job_photos,
        rank: r.gallery_rank,
      })),
    projects: projects.map((p) => ({
      id: p.id, year: p.year, make: p.make, model: p.model ?? '', city: p.city ?? '', doneOn: p.done_on, hidden: p.hidden, photos: p.photos ?? [],
      rank: p.rank, created: p.created_at,
    })),
  };
}

/** A displayable URL for a gallery photo. */
export const galleryPhoto = (data, photo) => (photo.url ? Promise.resolve(photo.url) : data.mode !== 'live' ? Promise.resolve(null) : fileUrl('job-photos', photo.path));

/** Shows or hides a finished job in the gallery. */
export async function setGalleryHidden(data, jobId, hidden) {
  if (data.mode !== 'live') {
    const saved = sampleRecords(data).get(jobId);
    if (saved) saved.galleryHidden = hidden;
    return;
  }
  const rows = await rest(`appointments?id=eq.${encodeURIComponent(jobId)}&select=id`, { method: 'PATCH', body: { gallery_hidden: hidden } });
  if (!rows?.length) throw new Error('Couldn’t save. You may not be allowed to change this job.');
}

/**
 * Adds a past project: { year, make, model, city, doneOn } and files { 'driver-before': File, … }.
 * Photos are squared like job photos and kept under gallery/<id>/ in job-photos.
 */
export async function addGalleryProject(data, fields, files) {
  const entries = Object.entries(files).filter(([, f]) => f);
  const blobs = await Promise.all(entries.map(async ([key, f]) => [key, await squarePhoto(f, 1400)]));
  if (data.mode !== 'live') {
    const photos = blobs.map(([key, blob]) => {
      const [side, kind] = key.split('-');
      return { side, kind, path: `local-${key}`, url: URL.createObjectURL(blob) };
    });
    const project = { id: `p-${Date.now()}`, ...fields, hidden: false, photos };
    sampleProjects = [project, ...sampleProjects];
    return project;
  }
  const [row] = await rest('gallery_projects', {
    method: 'POST',
    body: { year: fields.year || null, make: fields.make, model: fields.model || null, city: fields.city || null, done_on: fields.doneOn || null },
  });
  const photos = [];
  try {
    for (const [key, blob] of blobs) {
      const [side, kind] = key.split('-');
      const path = `gallery/${row.id}/${side}-${kind}-${crypto.randomUUID()}.jpg`;
      await uploadFile('job-photos', path, blob);
      photos.push({ side, kind, path });
    }
    await rest(`gallery_projects?id=eq.${row.id}`, { method: 'PATCH', body: { photos } });
  } catch (error) {
    if (photos.length) removeFiles('job-photos', photos.map((p) => p.path)).catch(() => {});
    rest(`gallery_projects?id=eq.${row.id}`, { method: 'DELETE' }).catch(() => {});
    throw error;
  }
  return { id: row.id, year: row.year, make: row.make, model: row.model ?? '', city: row.city ?? '', doneOn: row.done_on, hidden: false, photos };
}

/**
 * Changes a past project: new { year, make, model, city, doneOn }, photos replaced per slot
 * (files { 'driver-before': File }), and slots emptied (removed: ['passenger-after']).
 */
export async function updateGalleryProject(data, project, fields, files = {}, removed = []) {
  const entries = Object.entries(files).filter(([, f]) => f);
  const blobs = await Promise.all(entries.map(async ([key, f]) => [key, await squarePhoto(f, 1400)]));
  const changed = new Set([...entries.map(([key]) => key), ...removed]);
  const kept = project.photos.filter((p) => !changed.has(`${p.side}-${p.kind}`));
  const gone = project.photos.filter((p) => changed.has(`${p.side}-${p.kind}`));
  if (data.mode !== 'live') {
    const added = blobs.map(([key, blob]) => {
      const [side, kind] = key.split('-');
      return { side, kind, path: `local-${key}-${Date.now()}`, url: URL.createObjectURL(blob) };
    });
    const next = { ...project, ...fields, photos: [...kept, ...added] };
    sampleProjects = sampleProjects.map((p) => (p.id === project.id ? next : p));
    return next;
  }
  const added = [];
  try {
    for (const [key, blob] of blobs) {
      const [side, kind] = key.split('-');
      const path = `gallery/${project.id}/${side}-${kind}-${crypto.randomUUID()}.jpg`;
      await uploadFile('job-photos', path, blob);
      added.push({ side, kind, path });
    }
    const photos = [...kept, ...added];
    const rows = await rest(`gallery_projects?id=eq.${encodeURIComponent(project.id)}`, {
      method: 'PATCH',
      body: { year: fields.year || null, make: fields.make, model: fields.model || null, city: fields.city || null, done_on: fields.doneOn || null, photos },
    });
    if (!rows?.length) throw new Error('Couldn’t save. You may not be allowed to change the gallery.');
  } catch (error) {
    if (added.length) removeFiles('job-photos', added.map((p) => p.path)).catch(() => {});
    throw error;
  }
  if (gone.length) removeFiles('job-photos', gone.map((p) => p.path)).catch(() => {});
  return { ...project, ...fields, model: fields.model ?? '', city: fields.city ?? '', photos: [...kept, ...added] };
}

/** Saves the gallery's order: [{ kind: 'job' | 'project', id }], first shown first. */
export async function setGalleryOrder(data, items) {
  if (data.mode !== 'live') {
    items.forEach((it, i) => {
      if (it.kind === 'job') sampleRanks[`job:${it.id}`] = i + 1;
      else {
        const p = sampleProjects.find((x) => x.id === it.id);
        if (p) p.rank = i + 1;
      }
    });
    return;
  }
  await rpc('set_gallery_order', { p_items: items.map(({ kind, id }) => ({ kind, id })) });
}

export async function setProjectHidden(data, id, hidden) {
  if (data.mode !== 'live') {
    const p = sampleProjects.find((x) => x.id === id);
    if (p) p.hidden = hidden;
    return;
  }
  await rest(`gallery_projects?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: { hidden } });
}

export async function deleteGalleryProject(data, project) {
  if (data.mode !== 'live') {
    sampleProjects = sampleProjects.filter((x) => x.id !== project.id);
    return;
  }
  await rest(`gallery_projects?id=eq.${encodeURIComponent(project.id)}`, { method: 'DELETE' });
  if (project.photos.length) removeFiles('job-photos', project.photos.map((p) => p.path)).catch(() => {});
}
