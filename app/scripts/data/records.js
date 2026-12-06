/**
 * Whole records for the screens that open one thing: a job (Open Job) and the client list.
 * The home page and job lists read the lighter list in store.js; these read everything about
 * a job (photos, timer, checklist, payment) and save changes back.
 *
 * Connected (data.mode 'live'): Supabase tables, as the signed-in person.
 * Sample mode: the sample jobs, kept in memory for this visit only.
 */
import { rest, rpc, uploadFile, removeFiles, fileUrl, squarePhoto } from './api.js';

const SAMPLE_PHOTOS = {
  'Luis Ortega': 'f150',
  'Marcus Webb': 'clk',
  'Grace Kim': 'box',
  'Elena Ruiz': 'clk',
  'Maya Chen': 'box',
};

const JOB_FIELDS = [
  'id', 'status', 'source', 'service', 'lens_condition', 'price_cents', 'duration_minutes', 'starts_at',
  'contact_name', 'contact_phone', 'contact_email', 'service_address', 'preferred_contact', 'photo_path',
  'notes', 'paid_at', 'paid_cents', 'paid_method', 'tip_cents', 'assigned_to', 'started_at', 'completed_at',
  'work_seconds', 'timer_started_at', 'checklist', 'cover_side', 'share_token', 'link_sent_at', 'created_at',
  'customer_id', 'vehicle:vehicles(id,year,make,model,tier)',
].join(',');

const date = (v) => (v ? new Date(v) : null);

function fromRow(row, photos = []) {
  const start = new Date(row.starts_at);
  return {
    id: row.id,
    status: row.status,
    source: row.source,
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
    vehicle: row.vehicle ?? {},
    photos,
  };
}

/** camelCase changes -> table columns */
const COLUMNS = {
  status: 'status', assignedTo: 'assigned_to', startedAt: 'started_at', completedAt: 'completed_at',
  workSeconds: 'work_seconds', timerStartedAt: 'timer_started_at', checklist: 'checklist', coverSide: 'cover_side',
  linkSentAt: 'link_sent_at', paidAt: 'paid_at', paidCents: 'paid_cents', paidMethod: 'paid_method',
  tipCents: 'tip_cents', notes: 'notes',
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
      assignedTo: 'sample',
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

/** Saves changes ({ status: 'confirmed', … }) and returns the job as saved. */
export async function saveJob(data, job, changes) {
  if (data.mode !== 'live') {
    const saved = { ...sampleRecords(data).get(job.id), ...changes };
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
    return { name: 'Regen Light', fogCents: 3000, warrantyMonths: 24, reviewUrl: '', methods: ['card', 'cash', 'zelle'], phone: '' };
  }
  // Kept for a short while: a change in Settings shows up on the next job you open.
  if (Date.now() - settingsAt > 15000) settingsCache = null;
  settingsAt = settingsCache ? settingsAt : Date.now();
  settingsCache ??= rest('business_settings?select=business_name,business_phone,fog_price_cents,warranty_months,review_url,payments,communication')
    .then(([s = {}]) => ({
      name: s.business_name || 'Regen Light',
      phone: s.business_phone || '',
      fogCents: s.fog_price_cents ?? 0,
      warrantyMonths: s.warranty_months ?? 24,
      reviewUrl: s.review_url || '',
      methods: s.payments?.methods ?? ['card', 'cash'],
      senderName: s.communication?.sender_name || '',
    }))
    .catch((error) => {
      settingsCache = null;
      throw error;
    });
  return settingsCache;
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
          vehicles: [],
          jobs: [],
        });
      }
      const c = byId.get(r.customerId);
      const vid = `${r.customerId}-v`;
      if (!c.vehicles.length) c.vehicles.push({ id: vid, ...r.vehicle });
      c.jobs.push({ ...r, vehicleId: vid });
    });
    return [...byId.values()];
  }
  const [customers, vehicles, jobs] = await Promise.all([
    rest('customers?select=id,name,phone_digits,email,address,preferred_contact,notes,created_at&order=name'),
    rest('vehicles?select=id,customer_id,year,make,model,tier'),
    rest('appointments?select=id,status,service,price_cents,starts_at,duration_minutes,completed_at,paid_at,paid_cents,customer_id,vehicle_id,source,share_token&order=starts_at.desc'),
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
