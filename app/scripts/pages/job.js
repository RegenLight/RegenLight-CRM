/**
 * Open Job: one appointment, from the request to paid (docs/brain/04 §3.3, §3.13–3.14).
 *
 *   Request   the time they asked for: pick who's going (everyone on the team, with why
 *             anyone can't), then confirm. Or offer three other times, whenever you like.
 *   Times     the three times you sent: tap the one they picked (or the time they asked
 *             for instead), pick who's going, book it.
 *   Booked    who's going, locked in. If they call out, the job needs coverage (and the owner
 *             and managers get an email) until someone's reassigned or it's rescheduled.
 *             Start job when you get there.
 *   Job day   the timer, before + after photos per side, the checklist, swipe to complete.
 *   Wrap-up   the message with the client's results link (text, email or copy), and
 *             recording payment.
 *   Paid      the receipt; the link stays live for the warranty.
 *
 * Reached at "#jobs/<section>/<id>". Everything is saved as you go.
 */
import {
  getJob, saveJob, setJobPhoto, getBusiness, getTeam, getMaterials, applyMaterials, getCarHistory, DEFAULT_STEPS,
  getStaffAvailability, suggestTimes, notifyBooking, setAddOn, setGalleryHidden,
} from '../data/records.js';
import { photoUrl } from '../data/api.js';
import { fillTemplate } from '../data/templates.js';
import { swipeUp } from '../swipeup.js';
import { esc, money, clock, shortDay, longDay, dialable, mapsAttrs, ICONS, ROLE_LABELS, baCompare, baPlace, compareSlider, ask, titleCase } from './ui.js';
import { addressPlace } from '../data/place.js';
import { parseAddress } from '../data/store.js';

const STAGES = [
  ['request', 'Request'],
  ['times', 'Times'],
  ['booked', 'Booked'],
  ['day', 'Job day'],
  ['wrap', 'Wrap-up'],
  ['paid', 'Paid'],
];

const SIDES = { driver: 'Driver side', passenger: 'Passenger side' };

/*
 * The checklist. Settings → Job checklist sets the steps, which items each one logs, and
 * how: count (− / +, like sanding discs), "Still has more / Finished it" (bottles, sprays,
 * rolls) or "Still good / Trashed" (pads, towels). Ticking a step opens its items, already
 * on "Still has more"; you only change what ran out. A job can add steps of its own.
 * Finishing the job takes it all off inventory once.
 */
const env = { steps: DEFAULT_STEPS, materials: [] };
const WORDS = { item: ['Still has more', 'Finished it'], wear: ['Still good', 'Trashed'] };
const wordsFor = (m) => WORDS[m.kind] ?? WORDS.item;
const material = (id) => env.materials.find((m) => m.id === id);
const avgCars = (m) => {
  const done = (m.cars_per_unit ?? []).filter((n) => n > 0);
  return done.length ? done.reduce((a, n) => a + n, 0) / done.length : m.est_cars || 20;
};
/**
 * What one disc costs, or what an item costs per car (from how many cars past ones lasted).
 * The price is for a pack (a 3-pack of pads, 50 discs, one bottle), so one is price / per_pack.
 */
const perOne = (m) => {
  const one = m.price_cents / Math.max(1, m.per_pack);
  return m.kind === 'count' ? one : one / Math.max(1, avgCars(m));
};
const stepMaterials = (step) => (step.materials ?? []).map(material).filter(Boolean);
const gritOf = (m) => m.name.match(/^(\d+)\s*grit/i)?.[1];

/** A step is done when it's ticked and what it used is filled in (discs counted, each item picked). */
function stepDone(job, step) {
  if (!job.checklist[step.key]) return false;
  const mats = stepMaterials(step);
  const counts = mats.filter((m) => m.kind === 'count');
  if (counts.length && !counts.some((m) => Number(job.materialsUsed[m.id]) > 0)) return false;
  return mats.filter((m) => m.kind !== 'count').every((m) => ['keep', 'done'].includes(job.materialsUsed[m.id]));
}

/** What the ticked steps used, in cents. */
function materialsCost(job) {
  const seen = new Set();
  let cents = 0;
  stepsFor(job).filter((st) => job.checklist[st.key]).flatMap(stepMaterials).forEach((m) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    const v = job.materialsUsed[m.id];
    if (m.kind === 'count') cents += (Number(v) || 0) * perOne(m);
    else if (v === 'keep' || v === 'done') cents += perOne(m);
  });
  return Math.round(cents);
}

const METHODS = { card: 'Card', cash: 'Cash', check: 'Check', zelle: 'Zelle', venmo: 'Venmo', cashapp: 'Cash App', other: 'Other' };

const arrow = (dark = true) =>
  `<img class="icon" src="assets/icons/arrow-up-right-${dark ? 'dark' : 'light'}.svg" width="24" height="24" alt="">`;

/** The website's button: lime slab + sage icon block (or a quiet/danger variant). */
const cta = (label, { action, href, tone = 'primary', icon = arrow(), extra = '' } = {}) =>
  href
    ? `<a class="cta cta--${tone}" href="${esc(href)}"${extra}><span class="cta__label">${esc(label)}</span><span class="cta__icon">${icon}</span></a>`
    : `<button class="cta cta--${tone}" type="button" data-job="${action}"${extra}><span class="cta__label">${esc(label)}</span><span class="cta__icon">${icon}</span></button>`;

export function stageOf(job) {
  if (job.status === 'cancelled' || job.status === 'no_show') return 'closed';
  if (job.status === 'scheduled') return job.offeredTimes?.length ? 'times' : 'request';
  if (job.status === 'confirmed') return 'booked';
  if (job.status === 'in_progress') return 'day';
  return job.paidAt ? 'paid' : 'wrap';
}

const firstName = (name = '') => name.trim().split(/\s+/)[0] || 'there';
const vehicleText = (v = {}) => [v.year, v.make, v.model].filter(Boolean).join(' ');
const shortVehicle = (v = {}) => [v.make, v.model].filter(Boolean).join(' ') || 'car';
const tierText = (v = {}) => (v.tier === 'premium' ? 'Trucks & Lux' : 'Cars & SUVs');
const stepsFor = (job) => [...env.steps.filter((s) => !s.fog || job.service === 'headfog'), ...(job.extraSteps ?? [])];
const resultsUrl = (job) => `${location.origin}/r/${job.shareToken}`;

function elapsedSeconds(job, now = Date.now()) {
  const running = job.timerStartedAt ? Math.max(0, (now - job.timerStartedAt.getTime()) / 1000) : 0;
  return Math.floor(job.workSeconds + running);
}

const hms = (s) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');

function jobTime(s) {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (s < 60) return 'Under 1m';
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

/** Complete pairs (before and after) by side, the side that shows first leading. */
function pairs(job) {
  return Object.keys(SIDES)
    .map((side) => ({
      side,
      before: job.photos.find((p) => p.side === side && p.kind === 'before'),
      after: job.photos.find((p) => p.side === side && p.kind === 'after'),
    }))
    .filter((p) => p.before && p.after)
    .sort((a, b) => (a.side === job.coverSide ? -1 : b.side === job.coverSide ? 1 : 0));
}

/** What's still needed before the job can be completed. */
function missing(job) {
  const out = [];
  if (!pairs(job).length) out.push('a before + after pair');
  const left = stepsFor(job).filter((s) => !stepDone(job, s)).length;
  if (left) out.push(`${left} checklist step${left > 1 ? 's' : ''}`);
  return out;
}

function warrantyEnd(job, months) {
  const d = job.completedAt ?? job.end;
  return new Date(d.getFullYear(), d.getMonth() + months, d.getDate());
}

function wrapMessage(job, business, user) {
  const me = user.firstName ? `${user.firstName} with ${business.name}` : business.name;
  return fillTemplate(business.templates, 'results', {
    first_name: firstName(job.clientName), me, vehicle: shortVehicle(job.vehicle), link: resultsUrl(job),
  });
}

const galleryUrl = (job) => `${location.origin}/g/${job.shareToken}`;

/** "today at 2 PM" · "tomorrow at 2 PM" · "on Tue, Dec 16 at 2 PM" */
function whenWords(start, now = new Date()) {
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(start) - day(now)) / 86400000);
  const time = clock(start).replace(':00', '');
  if (diff === 0) return `today at ${time}`;
  if (diff === 1) return `tomorrow at ${time}`;
  return `on ${shortDay(start)} at ${time}`;
}

function galleryMessage(job, business, user) {
  const me = user.firstName ? `${user.firstName} with ${business.name}` : business.name;
  return fillTemplate(business.templates, 'gallery', {
    first_name: firstName(job.clientName), me, vehicle: shortVehicle(job.vehicle), when: whenWords(job.start), link: galleryUrl(job),
  });
}

/** When the past-projects email goes out (or went out). */
function previewStatus(job, business) {
  if (job.previewSentAt) return `Emailed ${shortDay(job.previewSentAt)}, ${clock(job.previewSentAt)}`;
  if (!job.email) return 'No email on file · text it';
  const hours = business.previewHours;
  if (!hours) return 'Email is off in Settings';
  const sameDay = job.createdAt && job.createdAt.toDateString() === job.start.toDateString();
  if (sameDay) return 'Emails right after booking';
  return hours >= 24 ? 'Emails the day before' : `Emails ${hours} hours before`;
}

/** Booked: the "past projects" text to copy or send, and when the email goes. */
function galleryBlock(job, state) {
  const tel = dialable(job.phone);
  return `
    <section class="jd-block jd-gallery">
      <div class="jd-card__head"><h2 class="jd-h2">Past projects</h2><span class="jd-muted">${esc(previewStatus(job, state.business))}</span></div>
      <label class="field">
        <span class="field__label">Message · edit anything</span>
        <textarea class="field__input field__textarea jd-message" rows="6" data-gallery-message>${esc(state.galleryText)}</textarea>
      </label>
      <div class="jd-two">
        <button class="jd-ghost" type="button" data-job="copy-gallery">${ICONS.copy}<span>Copy</span></button>
        <a class="jd-ghost${tel ? '' : ' is-off'}" ${tel ? `href="sms:${tel}?&body=${encodeURIComponent(state.galleryText)}"` : 'aria-disabled="true"'} data-job="text-gallery">${ICONS.msg}<span>Text</span></a>
      </div>
      <div class="jd-link">
        <span class="jd-rows__icon">${ICONS.link}</span>
        <span class="jd-link__text"><b>${esc(galleryUrl(job).replace(/^https?:\/\//, ''))}</b><span>Past projects · says hi to ${esc(firstName(job.clientName))}</span></span>
        <a class="jd-link__open" href="g/${esc(job.shareToken)}" target="_blank" rel="noopener">Preview</a>
      </div>
    </section>`;
}

/** Wrap-up: whether this job's photos show in the gallery (a client can ask to be left out). */
function galleryToggle(job) {
  return `<label class="gl-switch jd-gallery-switch">
    <input type="checkbox" role="switch" data-job-gallery${job.galleryHidden ? '' : ' checked'}>
    <span class="gl-switch__track" aria-hidden="true"></span>
    <span class="gl-switch__label">${job.galleryHidden ? 'Hidden from gallery' : 'Shown in gallery'}</span>
  </label>`;
}

/* ---------- pieces ---------- */

function stepper(stage) {
  const at = STAGES.findIndex(([k]) => k === stage);
  return `
    <div class="jd-stepper" aria-label="Stage: ${esc(STAGES[at]?.[1] ?? 'Closed')}">
      <ol>${STAGES.map(([k], i) => `<li class="${i < at ? 'is-done' : i === at ? 'is-now' : ''}"></li>`).join('')}</ol>
      <div class="jd-stepper__labels">${STAGES.map(([, l]) => `<span>${esc(l)}</span>`).join('')}</div>
    </div>`;
}

// "Akshan Zonias" -> "Akshan Z." when the full name would run into the price.
function shortName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || '';
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

// Full name if it fits beside the price, else "First L."; CSS ellipsis covers the rest.
export function fitHeadName(root) {
  root.querySelectorAll('.jd-head__name[data-full]').forEach((h) => {
    h.textContent = h.dataset.full;
    if (h.scrollWidth > h.clientWidth + 1 && h.dataset.short) h.textContent = h.dataset.short;
  });
}

// One listener for the whole app: refit on resize and once the display font has loaded.
if (typeof window !== 'undefined') {
  let raf = 0;
  const refit = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => fitHeadName(document)); };
  window.addEventListener('resize', refit);
  document.fonts?.ready?.then(refit);
  document.fonts?.addEventListener?.('loadingdone', refit);
}

const ADD_ONS = [
  { key: 'fog', label: 'Fog Lights', price: (b) => b.fogCents },
  { key: 'emblem', label: 'Emblem', price: (b) => b.emblemCents },
];

/** What's on the job: { key: { cents, onsite } }. Fog booked online counts too. */
function addOnsOf(job) {
  const out = {};
  (job.addOnsAdded ?? []).forEach((a) => { out[a.key] = { cents: a.cents, onsite: a.onsite !== false }; });
  if (job.service === 'headfog' && !out.fog) out.fog = { cents: null, onsite: false };
  return out;
}

/** Add-ons the client agreed to on site: each a button that adds it to the total. */
function addOnsBlock(job, business) {
  if (job.paidAt) return '';
  const have = addOnsOf(job);
  return `
    <section class="jd-block jd-addons">
      <div class="jd-card__head"><h2 class="jd-h2">Add-ons</h2><span class="jd-muted">Only if they agreed</span></div>
      <div class="jd-addons__list">${ADD_ONS.map((a) => {
        const on = have[a.key];
        const cents = on?.cents ?? a.price(business);
        const note = on ? (on.onsite ? 'Added on site' : 'Booked online') : 'Tap to add';
        return `
        <button class="jd-addon${on ? ' is-on' : ''}" type="button" data-job="add-on" data-key="${a.key}" aria-pressed="${Boolean(on)}"${on && !on.onsite ? ' aria-disabled="true"' : ''}>
          <span class="jd-addon__text"><b>${esc(a.label)}</b><span>${esc(note)}</span></span>
          <span class="jd-addon__price">+${money(cents)}</span>
          <span class="jd-addon__mark" aria-hidden="true">${on ? ICONS.check : '+'}</span>
        </button>`;
      }).join('')}</div>
    </section>`;
}

function head(job) {
  const names = ADD_ONS.filter((a) => addOnsOf(job)[a.key]).map((a) => a.label);
  const fog = names.length ? ` + ${names.join(' + ')}` : '';
  return `
    <div class="jd-head">
      <div class="jd-head__who">
        <p class="eyebrow">${esc(vehicleText(job.vehicle) + fog)}</p>
        <h1 class="jd-head__name" data-full="${esc(job.clientName)}" data-short="${esc(shortName(job.clientName))}">${esc(job.clientName)}</h1>
      </div>
      <p class="jd-head__price">${money(job.priceCents)}</p>
    </div>`;
}

function contact(job) {
  const tel = dialable(job.phone);
  const a = parseAddress(job.address);
  const street = a.line1 || job.address;
  const cityLine = [[a.city, a.region].filter(Boolean).join(' '), a.postalCode].filter(Boolean).join(', ');
  return `
    <a class="address-link" ${mapsAttrs(job.address)} aria-label="Directions to ${esc(job.address)} (opens maps)">
      <span class="address-link__map"><img class="icon" src="assets/icons/map-01.svg" width="24" height="24" alt=""></span>
      <span class="address-link__text">
        <span class="address-link__street">${esc(street)}</span>
        <span class="address-link__city">${esc(cityLine || 'Tap for directions')}</span>
      </span>
      <span class="icon-box">${arrow(false)}</span>
    </a>
    ${contactButtons(job)}`;
}

/** Call · Text (· Email), the way they'd like to hear from us in lime. */
function contactButtons(job) {
  const tel = dialable(job.phone);
  const pref = job.preferredContact === 'call' ? 'call' : job.preferredContact === 'email' ? 'email' : 'text';
  const first = esc(firstName(job.clientName));
  const main = (way) => (way === pref ? ' is-main' : '');
  const buttons = [
    tel && `<a class="jd-ghost${main('call')}" href="tel:${tel}">${ICONS.phone}<span>Call${pref === 'email' ? '' : ` ${first}`}</span></a>`,
    tel && `<a class="jd-ghost${main('text')}" href="sms:${tel}">${ICONS.msg}<span>Text${pref === 'email' ? '' : ` ${first}`}</span></a>`,
    job.email && (pref === 'email' || !tel) && `<a class="jd-ghost${main('email')}" href="mailto:${esc(job.email)}">${ICONS.mail}<span>Email</span></a>`,
  ].filter(Boolean);
  if (!buttons.length) return '';
  const prefers = { text: 'Prefers texts', call: 'Prefers a call', email: 'Prefers email' }[pref];
  return `<div class="jd-contact">
      <div class="${buttons.length === 3 ? 'jd-three' : buttons.length === 2 ? 'jd-two' : ''}">${buttons.join('')}</div>
      <p class="jd-contact__pref">${esc(prefers)}</p>
    </div>`;
}

function details(job, team, history) {
  const tel = dialable(job.phone);
  const pref = job.preferredContact === 'call' ? 'call' : job.preferredContact === 'email' ? 'email' : 'text';
  const prefers = { text: 'Prefers texts', call: 'Prefers a call', email: 'Prefers email' }[pref];
  const phoneRow = tel && `
      <li><span class="jd-rows__icon">${ICONS.phone}</span>
        <span class="jd-rows__text"><b>${esc(job.phone)}</b><span>${pref === 'email' ? 'Phone' : prefers}</span></span>
        <span class="jd-rows__acts">
          <a class="jd-mini${pref === 'text' ? ' is-main' : ''}" href="sms:${tel}">${ICONS.msg}<span>Text</span></a>
          <a class="jd-mini${pref === 'call' ? ' is-main' : ''}" href="tel:${tel}">${ICONS.phone}<span>Call</span></a>
        </span></li>`;
  const emailRow = job.email && `
      <li><span class="jd-rows__icon">${ICONS.mail}</span>
        <span class="jd-rows__text"><b>${esc(job.email)}</b><span>${pref === 'email' ? prefers : 'Email'}</span></span>
        <span class="jd-rows__acts"><a class="jd-mini${pref === 'email' ? ' is-main' : ''}" href="mailto:${esc(job.email)}">${ICONS.mail}<span>Email</span></a></span></li>`;
  const contactRows = pref === 'email' ? [emailRow, phoneRow] : [phoneRow, emailRow];
  return `
    <ul class="jd-rows">
      <li><span class="jd-rows__icon">${ICONS.clock}</span><span class="jd-rows__text"><b>${esc(`${shortDay(job.start)} · ${clock(job.start)}–${clock(job.end)}`)}</b><span>${esc(`${tierText(job.vehicle)} · ${Math.round((job.durationMinutes / 60) * 10) / 10}-hour block`)}</span></span></li>
      ${whoRow(job, team)}
      ${contactRows.filter(Boolean).join('')}
      ${carHistoryRow(job, history)}
      ${job.notes ? `<li><span class="jd-rows__icon">${ICONS.note}</span><span class="jd-rows__text"><b>${esc(job.notes)}</b><span>Notes</span></span></li>` : ''}
      ${job.agreedAt ? `<li><span class="jd-rows__icon">${ICONS.shield}</span><span class="jd-rows__text"><b>${esc(`Agreed to pay · ${shortDay(job.agreedAt)}, ${clock(job.agreedAt)}`)}</b><span>${esc(job.agreementText)}</span></span></li>` : ''}
    </ul>`;
}

function whoRow(job, team) {
  const name = job.assignedTo ? nameOf(job.assignedTo) : '';
  const locked = job.assignedTo && !['scheduled'].includes(job.status);
  const sub = !job.assignedTo
    ? (job.calloutTech ? `${nameOf(job.calloutTech)} called out · needs coverage` : 'Who’s going · pick above')
    : locked ? 'Who’s going · locked in' : 'Who’s going';
  return `
      <li><span class="jd-rows__icon">${ICONS.user}</span>
        <span class="jd-rows__text"><b>${esc(name || 'Nobody yet')}${job.assignedTo === job.me ? ' (you)' : ''}</b><span>${esc(sub)}</span>
          ${team.length < 2 ? '<a class="jd-rows__hint" href="#app-settings/team">Add technicians in Settings → Team & workers</a>' : ''}</span></li>`;
}

/* ---------- who's going: the team picker ---------- */

/** Status rectangle: words and colour for why someone can or can't go. */
export const STATUS = {
  available: ['Available', 'ok'],
  booked: ['Booked', 'amber'],
  sick: ['Sick', 'red'],
  vacation: ['Vacation', 'sage'],
  time_off: ['Time off', 'sage'],
  day_off: ['Day off', 'muted'],
  hours: ['Outside hours', 'amber'],
  called_out: ['Called out', 'red'],
};
const people = new Map(); // user_id -> { name, first_name, avatar_path }
export const faces = new Map(); // user_id -> photo URL
const nameOf = (id) => people.get(id)?.name || people.get(id)?.first_name || 'Team member';
const firstOf = (id) => people.get(id)?.first_name || firstName(nameOf(id));
const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';

const statusTag = (status) => {
  const [text, tone] = STATUS[status] ?? [status, 'muted'];
  return `<span class="tp-tag tp-tag--${tone}">${esc(text)}</span>`;
};
const face = (id, name) => `<span class="tp__face">${faces.get(id) ? `<img src="${esc(faces.get(id))}" alt="">` : esc(initials(name))}</span>`;

/**
 * "Who's going?": everyone on the team, one row each (photo, name, their hours that day).
 * Anyone who can't go is greyed out with a lock and why; tap a free person to pick them.
 */
export function picker(rows, pick, me, hours) {
  if (!rows) return '<p class="who__loading">Checking who’s free…</p>';
  const label = (r) => `${esc(r.name || r.first_name || 'Team member')}${r.user_id === me ? ' <i>(you)</i>' : ''}`;
  const why = (r) => (r.status === 'hours' ? `${r.detail} · job needs ${hours} hrs` : (r.detail || '').replace(' (Called out)', ''));
  return `
    <div class="who" role="radiogroup" aria-label="Who’s going">
      ${rows.map((r) => {
        const ok = r.status === 'available';
        const on = ok && pick?.user_id === r.user_id;
        return `
      <button class="who__row" type="button" role="radio" aria-checked="${on}" aria-disabled="${!ok}" data-job="tp-pick" data-user="${esc(r.user_id)}">
        ${face(r.user_id, r.name)}
        <span class="tp__text"><b>${label(r)}</b><span>${esc(why(r))}</span></span>
        ${ok ? '' : statusTag(r.status)}
        <span class="who__radio">${on ? ICONS.check : ok ? '' : ICONS.lock}</span>
      </button>`;
      }).join('')}
    </div>`;
}

/** Drag the thumb to the end to do it (book, reassign, complete). */
export function slider(action, label, { ready, lockedText, aria }) {
  return `
    <div class="jd-swipe${ready ? '' : ' is-locked'}" data-swipe="${action}">
      <span class="jd-swipe__fill"></span>
      <span class="jd-swipe__label">${esc(ready ? label : lockedText)}</span>
      <button class="jd-swipe__thumb" type="button" aria-label="${esc(ready ? aria || label : lockedText)}"${ready ? '' : ' disabled'}>${ready ? ICONS.chevron : ICONS.lock}</button>
    </div>`;
}

const hm = (d) => `${d.getHours() % 12 || 12}${d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, '0')}` : ''}`;
const ampm = (d) => (d.getHours() < 12 ? 'am' : 'pm');
/** "1–3 pm", "11 am–1 pm" */
const range = (a, b) => (ampm(a) === ampm(b) ? `${hm(a)}–${hm(b)} ${ampm(b)}` : `${hm(a)} ${ampm(a)}–${hm(b)} ${ampm(b)}`);
const blockText = (job, start = job.start) => {
  const end = new Date(start.getTime() + job.durationMinutes * 60000);
  const h = Math.round((job.durationMinutes / 60) * 10) / 10;
  return `${h}-hour block · ${range(start, end)}`;
};

/** The heading, how many are free, and the list. */
function whoBlock(title, rows, pick, job) {
  const free = rows ? rows.filter((r) => r.status === 'available').length : null;
  const hours = Math.round((job.durationMinutes / 60) * 10) / 10;
  return `
      <div class="jd-card__head"><h2 class="jd-h2">${esc(title)}</h2>${rows ? `<span class="jd-muted">${free} of ${rows.length} free</span>` : ''}</div>
      ${picker(rows, pick, job.me, hours)}`;
}

const warn = (text) => `<p class="jd-warn">${ICONS.alert}<span>${esc(text)}</span></p>`;

/* ---------- stages ---------- */

function requestStage(job, state) {
  const past = job.end <= new Date();
  const rows = state.avail(job.start);
  const pick = state.pickFor(job.start, rows);
  const free = rows?.filter((r) => r.status === 'available').length;
  const first = firstName(job.clientName);
  const hours = Math.round((job.durationMinutes / 60) * 10) / 10;
  const nobody = rows && !free;
  return `
    <section class="jd-card">
      <div class="jd-card__head"><p class="eyebrow">They picked</p><span class="jd-muted">${job.cameFrom === 'card' ? 'Business card QR' : job.cameFrom === 'gallery' ? 'Gallery page' : job.source === 'website' ? 'Website calendar' : 'Booked in the CRM'}</span></div>
      <p class="jd-big">${esc(shortDay(job.start))} · ${esc(clock(job.start))}</p>
      <p class="jd-sub">${esc(`${blockText(job)} · ${tierText(job.vehicle)}`)}</p>
      ${past ? '<span class="chip chip--warning">That time has passed</span>' : nobody ? '<span class="chip chip--warning">Nobody’s free then</span>' : '<span class="chip chip--accent">Still open on your calendar</span>'}
    </section>
    <section class="jd-block jd-who">
      ${whoBlock('Who’s going?', rows, pick, job)}
      ${nobody
        ? `${cta('Offer 3 other times', { action: 'offer', icon: ICONS.calendar })}`
        : `${slider('confirm', 'Slide to book', { ready: Boolean(pick), lockedText: rows ? 'Pick who’s going first' : 'Checking who’s free…', aria: `Book ${shortDay(job.start)} at ${clock(job.start)}` })}
      <button class="jd-ghost" type="button" data-job="offer">${ICONS.calendar}<span>Offer 3 other times</span></button>`}
    </section>`;
}

/** Three times sent: tap the one they picked, pick who's going, book it. */
function timesStage(job, state) {
  const first = firstName(job.clientName);
  const chosen = state.chosen;
  const rows = chosen ? state.avail(chosen) : null;
  const pick = chosen ? state.pickFor(chosen, rows) : null;
  const free = rows?.filter((r) => r.status === 'available').length;
  const o = state.other;
  return `
    <section class="jd-card">
      <div class="jd-card__head"><p class="eyebrow">You offered</p><span class="jd-muted">${job.offeredAt ? `Sent ${esc(shortDay(job.offeredAt))}` : ''}</span></div>
      <p class="jd-note">Tap the time ${esc(first)} picked.</p>
      <div class="jd-slots">
        ${job.offeredTimes.map((t, i) => `
        <button class="jd-slot" type="button" data-job="pick-slot" data-i="${i}" aria-pressed="${!o && chosen?.getTime() === t.getTime()}">
          <span class="jd-slot__n">${i + 1}</span>
          <span class="jd-slot__t"><b>${esc(shortDay(t))} · ${esc(clock(t))}</b><span>${esc(blockText(job, t))}</span></span>
          <span class="jd-slot__check">${ICONS.check}</span>
        </button>`).join('')}
        <button class="jd-slot jd-slot--other" type="button" data-job="pick-other" aria-pressed="${Boolean(o)}">
          <span class="jd-slot__n">${ICONS.edit}</span>
          <span class="jd-slot__t"><b>They sent a different time</b><span>Enter the day and time they asked for</span></span>
          <span class="jd-slot__check">${ICONS.check}</span>
        </button>
        ${o ? `<div class="form-grid jd-slot__edit">
          <label class="field"><span class="field__label">Day</span><input class="field__input" type="date" min="${ymd(new Date())}" value="${esc(o.day)}" data-other="day"></label>
          <label class="field"><span class="field__label">Start time</span>${timeSelect(o.time, 'data-other="time"')}</label>
        </div>` : ''}
      </div>
    </section>
    ${chosen ? `<section class="jd-block jd-who">
      ${whoBlock('Who’s going?', rows, pick, job)}
      ${rows && !free
        ? warn(`Nobody can take ${shortDay(chosen)} at ${clock(chosen)}. Send ${first} new times.`)
        : `${slider('book-chosen', 'Slide to book', { ready: Boolean(pick), lockedText: rows ? 'Pick who’s going first' : 'Checking who’s free…', aria: `Book ${shortDay(chosen)} at ${clock(chosen)}` })}
`}
    </section>` : ''}
    <button class="jd-ghost" type="button" data-job="offer">${ICONS.calendar}<span>Send different times</span></button>`;
}

/** Who's on the job, locked in, with the way out if they can't make it. */
function techCard(job) {
  const id = job.assignedTo;
  return `
      <div class="jd-tech">
        ${face(id, nameOf(id))}
        <span class="tp__text"><b>${esc(nameOf(id))}${id === job.me ? ' <i>(you)</i>' : ''}</b><span>Assigned</span></span>
        <span class="jd-tech__lock" aria-label="Locked in">${ICONS.lock}</span>
      </div>
      ${cta('Need to reschedule', { action: 'resched', tone: 'danger', icon: ICONS.calendar })}`;
}

function bookedStage(job, state) {
  if (!job.assignedTo) return coverageStage(job, state);
  return `
    <section class="jd-card">
      <div class="jd-card__head"><p class="eyebrow">Booked</p><span class="chip chip--accent">Confirmed</span></div>
      <p class="jd-big">${esc(shortDay(job.start))} · ${esc(clock(job.start))}</p>
      <p class="jd-sub">${esc(blockText(job))}</p>
      ${techCard(job)}
    </section>
    ${galleryBlock(job, state)}
    ${addOnsBlock(job, env.business)}
    ${cta('Start job', { action: 'start', icon: ICONS.play })}`;
}

/** Confirmed, but nobody's on it: someone called out (or it was never assigned). */
function coverageStage(job, state) {
  const rows = state.avail(job.start);
  const pick = state.pickFor(job.start, rows);
  const free = rows?.filter((r) => r.status === 'available').length;
  const first = firstName(job.clientName);
  const out = job.calloutTech;
  const nobody = rows && !free;
  return `
    <section class="jd-card jd-card--alert">
      <div class="jd-card__head"><span class="jd-alert-tag">${ICONS.alert}${out ? 'Needs coverage' : 'Nobody assigned'}</span>${job.calloutAt ? `<span class="jd-muted">Called out ${esc(new Date().toDateString() === job.calloutAt.toDateString() ? clock(job.calloutAt) : shortDay(job.calloutAt))}</span>` : ''}</div>
      <p class="jd-sub">${out ? `<b>${esc(nameOf(out))} called out${job.calloutReason && job.calloutReason !== 'Called out' ? ` (${esc(job.calloutReason)})` : ''}.</b>` : '<b>Booked, but nobody is on it yet.</b>'}</p>
      <p class="jd-sub">${esc(shortDay(job.start))} · ${esc(blockText(job))}</p>
    </section>
    <section class="jd-block jd-who">
      ${whoBlock(`Who can cover ${clock(job.start)}?`, rows, pick, job)}
      ${nobody
        ? `<p class="jd-warn">${ICONS.alert}<span>Nobody else works then. Send ${esc(first)} new times.</span></p>
      ${cta(`Reschedule ${first}`, { action: 'resched', icon: ICONS.calendar })}`
        : `${slider('reassign', out ? 'Slide to reassign' : 'Slide to assign', { ready: Boolean(pick), lockedText: rows ? 'Pick who’s covering first' : 'Checking who’s free…', aria: `${out ? 'Reassign' : 'Assign'} to ${pick ? pick.first_name || firstName(pick.name) : ''}` })}
      <button class="jd-ghost" type="button" data-job="resched">${ICONS.calendar}<span>Reschedule ${esc(first)} instead</span></button>`}
    </section>`;
}

/* ---------- offer three times ---------- */

function timeSelect(value, attr) {
  return `<select class="field__input field__select" ${attr}>
            ${TIMES.map((t) => `<option value="${t}"${t === value ? ' selected' : ''}>${esc(clock(at('2000-01-01', t)))}</option>`).join('')}
          </select>`;
}

/** Why a booked job has to move: the first line of the text. */
/** Why a booked job has to move: picks the Reschedule text (Settings → Messages). */
const RESCHED_WHY = { ours: 'Something came up', weather: 'Weather' };

function offerMessage(job, slots, business, user, resched = false) {
  const me = user.firstName ? `${user.firstName} with ${business.name}` : business.name;
  const times = slots.filter(Boolean).map((t, i) => `${i + 1}) ${shortDay(t.start)} at ${clock(t.start)}`).join('\n');
  const key = resched ? `resched_${RESCHED_WHY[resched] ? resched : 'ours'}` : 'offer';
  return fillTemplate(business.templates, key, {
    first_name: firstName(job.clientName), me, when: `${shortDay(job.start)} at ${clock(job.start)}`, vehicle: shortVehicle(job.vehicle), times,
  });
}

/** Something came up / Weather: the same filter buttons as the Clients tab, above the card. */
const reasons = (o) => `
    <div class="cl-filters jd-reasons" role="group" aria-label="Reason">
      ${Object.entries(RESCHED_WHY).map(([k, label]) => `<button class="cl-filter" type="button" data-job="resched-why" data-why="${k}" aria-pressed="${o.resched === k}">${esc(label)}</button>`).join('')}
    </div>`;

function offerPanel(job, o) {
  const tel = dialable(job.phone);
  const first = firstName(job.clientName);
  if (!o.slots) {
    return `${o.resched ? reasons(o) : ''}<section class="jd-card jd-offer">${o.resched ? '' : '<div class="jd-card__head"><p class="eyebrow">Offer three times</p></div>'}<p class="jd-muted">Finding open times…</p></section>`;
  }
  const ready = o.slots.every(Boolean);
  const body = encodeURIComponent(o.message);
  return `
    ${o.resched ? reasons(o) : ''}
    <section class="jd-card jd-offer" aria-label="${o.resched ? 'Reschedule' : 'Offer three times'}">
      ${o.resched
        ? ''
        : `<div class="jd-card__head"><p class="eyebrow">Offer three times</p><span class="jd-muted">They asked for ${esc(shortDay(job.start))}, ${esc(clock(job.start))}</span></div>`}
      <div class="jd-slots">
        ${o.slots.map((t, i) => `
        <div class="jd-slot${t ? ' is-on' : ''}">
          <span class="jd-slot__n">${i + 1}</span>
          <span class="jd-slot__t">${t
            ? `<b>${esc(shortDay(t.start))} · ${esc(clock(t.start))}</b><span>${esc(blockText(job, t.start))}${t.free ? ` · ${t.free} free` : ''}</span>`
            : '<b>Set a time</b><span>No more open times in the next three weeks</span>'}</span>
          <span class="jd-slot__acts">
            <button class="jd-icon-btn" type="button" data-job="offer-swap" data-i="${i}" aria-label="Swap option ${i + 1}">${ICONS.swap}</button>
            <button class="jd-icon-btn" type="button" data-job="offer-edit" data-i="${i}" aria-label="Set option ${i + 1} by hand" aria-pressed="${o.editing === i}">${ICONS.edit}</button>
          </span>
        </div>
        ${o.editing === i ? `<div class="form-grid jd-slot__edit">
          <label class="field"><span class="field__label">Day</span><input class="field__input" type="date" min="${ymd(new Date())}" value="${esc(t ? ymd(t.start) : '')}" data-offer="day" data-i="${i}"></label>
          <label class="field"><span class="field__label">Start time</span>${timeSelect(t ? `${pad2(t.start.getHours())}:${pad2(t.start.getMinutes())}` : '09:00', `data-offer="time" data-i="${i}"`)}</label>
        </div>` : ''}`).join('')}
      </div>
      <label class="field"><span class="field__label">Text message · edit anything</span>
        <textarea class="field__input field__textarea" rows="9" data-offer="message">${esc(o.message)}</textarea></label>
      <div class="jd-three">
        <button class="jd-square" type="button" data-job="offer-send" data-how="copy"${ready ? '' : ' aria-disabled="true"'}>${ICONS.copy}<span>Copy</span></button>
        <a class="jd-square${tel && ready ? '' : ' is-off'}" ${tel && ready ? `href="sms:${tel}?&body=${body}"` : 'aria-disabled="true"'} data-job="offer-send" data-how="text" data-offer-link="sms">${ICONS.msg}<span>Text ${esc(first)}</span></a>
        <a class="jd-square${job.email && ready ? '' : ' is-off'}" ${job.email && ready ? `href="mailto:${esc(job.email)}?subject=${encodeURIComponent(o.resched ? 'New times for your appointment' : 'A few times for your appointment')}&body=${body}"` : 'aria-disabled="true"'} data-job="offer-send" data-how="email" data-offer-link="mail">${ICONS.mail}<span>Email</span></a>
      </div>
      <button class="btn btn--quiet" type="button" data-job="offer-close">Never mind</button>
    </section>`;
}

function photoSlot(job, side, kind) {
  const photo = job.photos.find((p) => p.side === side && p.kind === kind);
  const label = kind === 'before' ? 'Before' : 'After';
  const id = `ph-${side}-${kind}`;
  const input = `<input class="visually-hidden" id="${id}" type="file" accept="image/*" capture="environment" data-photo="${side}/${kind}">`;
  if (photo) {
    return `
      <label class="jd-photo is-filled" for="${id}">
        <img src="${esc(photo.url)}" alt="${label}, ${esc(SIDES[side].toLowerCase())}"${photo.mirror ? ' class="is-mirrored"' : ''}>
        <span class="ba-tag ba-tag--${kind} ba-tag--sm">${label}</span>
        <span class="jd-photo__cap">${photo.takenAt ? `${esc(clock(photo.takenAt))} · ` : ''}Retake</span>
        ${input}
      </label>`;
  }
  const hint = kind === 'after' && job.photos.some((p) => p.side === side && p.kind === 'before') ? 'Line up with before' : 'Tap to shoot';
  return `
    <label class="jd-photo" for="${id}">
      <span class="jd-photo__empty">${ICONS.camera}<b>${label}</b><span>${hint}</span></span>
      ${input}
    </label>`;
}

function photosBlock(job) {
  const done = pairs(job).length;
  return `
    <section class="jd-block">
      <div class="jd-card__head"><h2 class="jd-h2">Before & after</h2><span class="jd-muted">${done} of 2 sides done</span></div>
      <p class="jd-note">Shoot each side twice from the same spot: once before, once after. Each pair becomes a slider on the client’s page. The starred side shows first.</p>
      ${Object.keys(SIDES).map((side) => `
        <div class="jd-pair${job.coverSide === side ? ' is-cover' : ''}">
          <div class="jd-pair__head"><b>${SIDES[side]}</b>
            <button class="jd-star" type="button" data-job="cover" data-side="${side}" aria-pressed="${job.coverSide === side}">${ICONS.star} ${job.coverSide === side ? 'Shows first' : 'Show first'}</button>
          </div>
          <div class="jd-pair__grid">${photoSlot(job, side, 'before')}${photoSlot(job, side, 'after')}</div>
        </div>`).join('')}
    </section>`;
}

function materialPanel(job, step, locked) {
  const mats = stepMaterials(step);
  if (!job.checklist[step.key] || !mats.length) return '';
  const counts = mats.filter((m) => m.kind === 'count');
  const items = mats.filter((m) => m.kind !== 'count');
  const dis = locked ? ' disabled' : '';
  const used = (m) => Number(job.materialsUsed[m.id]) || 0;
  const n = counts.reduce((t, m) => t + used(m), 0);
  const cost = counts.reduce((t, m) => t + used(m) * perOne(m), 0);
  const grits = counts.length && counts.every(gritOf);
  const unit = counts[0]?.unit || 'one';
  const countBlock = counts.length ? `
        <div class="jc-mat__h"><span>${grits ? 'Discs used per grit' : `How many ${esc(unit)}s`} · tap − / + or type</span><span>${n} · ${money(Math.round(cost))}</span></div>
        ${counts.map((m) => `
        <div class="jc-grit${gritOf(m) ? '' : ' jc-grit--named'}">
          <b>${esc(gritOf(m) ?? titleCase(m.name))}</b>
          <span>${money(Math.round(perOne(m)))}/${esc(m.unit || 'each')} · ${Number(m.on_hand)} left</span>
          <span class="jc-qty">
            <button type="button" data-job="count" data-mat="${esc(m.id)}" data-d="-1" aria-label="One less, ${esc(m.name)}"${dis || (used(m) ? '' : ' disabled')}>−</button>
            <input type="number" inputmode="numeric" min="0" step="1" value="${used(m)}" data-count="${esc(m.id)}" aria-label="${esc(m.name)} used"${dis}>
            <button type="button" data-job="count" data-mat="${esc(m.id)}" data-d="1" aria-label="One more, ${esc(m.name)}"${dis}>+</button>
          </span>
        </div>`).join('')}
        ${!n && !locked ? `<p class="jc-need">Enter at least one ${esc(unit)} to finish this step.</p>` : ''}` : '';
  const itemBlock = items.map((m) => {
    const v = job.materialsUsed[m.id];
    const [keep, out] = wordsFor(m);
    const cars = m.cars_on_current ?? 0;
    return `
        <div class="jc-item">
          <div class="jc-item__text"><b>${esc(titleCase(m.name))}</b><span>This ${esc(m.unit || 'one')} has done ${cars} car${cars === 1 ? '' : 's'} · ${money(Math.round(perOne(m)))}/car</span></div>
          <div class="jc-two" role="group" aria-label="${esc(m.name)}">
            <button type="button" data-job="fin" data-mat="${esc(m.id)}" data-v="keep" aria-pressed="${v === 'keep'}"${dis}>${esc(keep)}</button>
            <button type="button" class="is-out" data-job="fin" data-mat="${esc(m.id)}" data-v="done" aria-pressed="${v === 'done'}"${dis}>${esc(out)}</button>
          </div>
          ${v || locked ? '' : '<p class="jc-need">Pick one to finish this step</p>'}
        </div>`;
  }).join('');
  return `<div class="jc-mat">${countBlock}${itemBlock}</div>`;
}

/** Whether the checklist is open. Kept while the job page is open, so redraws don't fold it back. */
let checklistOpen = true;
let detailsOpen = false; // folded: the same things are above it

function checklistBlock(job, locked = false) {
  const steps = stepsFor(job);
  const applied = Boolean(job.materialsAppliedAt) && job.materialsCostCents != null;
  const cost = applied ? job.materialsCostCents : materialsCost(job);
  const extraKeys = new Set((job.extraSteps ?? []).map((x) => x.key));
  const done = steps.filter((s) => stepDone(job, s)).length;
  return `
    <section class="jd-block jd-fold${checklistOpen ? '' : ' is-folded'}">
      <h2 class="jd-fold__title"><button class="jd-fold__head" type="button" data-job="fold-check" aria-expanded="${checklistOpen}" aria-controls="jc-body">
        <span class="jd-fold__name">Checklist</span>
        <span class="jd-fold__info"><span class="jd-fold__meta">${done} of ${steps.length} · materials ${money(cost)}</span><span class="jd-fold__icon">${ICONS.down}</span></span>
      </button></h2>
      <div class="jd-fold__body" id="jc-body"${checklistOpen ? '' : ' inert'}><div class="jd-fold__inner">
      <div class="jc-list">${steps.map((s) => {
        const on = Boolean(job.checklist[s.key]);
        const logs = stepMaterials(s).length > 0;
        const tag = on
          ? (stepDone(job, s) ? '<span class="jc-tag">Done</span>' : '<span class="jc-tag jc-tag--amber">Needs input</span>')
          : (extraKeys.has(s.key) ? '<span class="jc-hint">This job</span>' : logs ? '<span class="jc-hint">Logs materials</span>' : '');
        return `
        <div class="jc-step${on ? ' is-on' : ''}">
          <div class="jc-step__row">
            <button class="jc-check" type="button" role="checkbox" aria-checked="${on}" data-job="check" data-key="${esc(s.key)}"${locked ? ' disabled' : ''}>
              <span class="jc-check__box">${ICONS.check}</span><span class="jc-check__t">${esc(titleCase(s.label))}</span>${tag}
            </button>
            ${extraKeys.has(s.key) && !locked ? `<button class="jc-remove" type="button" data-job="remove-step" data-key="${esc(s.key)}" aria-label="Remove ${esc(s.label)}">×</button>` : ''}
          </div>
          ${materialPanel(job, s, locked)}
        </div>`;
      }).join('')}
      </div>
      ${locked ? '' : '<p class="jd-note">Change the steps and items in <a class="jd-rows__hint" href="#app-settings/inventory/checklist">Settings → Inventory & checklist</a></p>'}
      </div></div>
    </section>`;
}

function dayStage(job) {
  const running = Boolean(job.timerStartedAt);
  const left = missing(job);
  const ready = !left.length;
  return `
    <section class="jd-card">
      <div class="jd-card__head"><p class="eyebrow">Job timer</p><span class="jd-muted">${running ? 'Running' : 'Paused'}</span></div>
      <div class="jd-timer">
        <span class="jd-timer__clock${running ? ' is-running' : ''}" data-clock>${hms(elapsedSeconds(job))}</span>
        <button class="btn${running ? '' : ' btn--primary'}" type="button" data-job="${running ? 'pause' : 'resume'}">${running ? 'Pause' : 'Resume'}</button>
      </div>
      ${job.assignedTo ? techCard(job) : cta('Need to reschedule', { action: 'resched', tone: 'danger', icon: ICONS.calendar })}
    </section>
    ${addOnsBlock(job, env.business)}
    ${photosBlock(job)}
    ${checklistBlock(job)}
    ${slider('complete', 'Swipe to complete', { ready, lockedText: `Still needed: ${left.join(', ')}`, aria: 'Complete job' })}
`;
}

function wrapStage(job, business, state) {
  const paid = Boolean(job.paidAt);
  const until = warrantyEnd(job, business.warrantyMonths);
  const allPairs = pairs(job);
  const cover = allPairs.find((p) => p.side === state.baSide) ?? allPairs[0];
  const tel = dialable(job.phone);
  const message = state.message;
  const smsBody = encodeURIComponent(message);
  return `
    <section class="jd-card jd-card--${paid ? 'paid' : 'lime'}">
      <div class="jd-card__head">
        <span class="jd-done-tag">${paid ? `Paid${job.paidMethod ? ` · ${esc(METHODS[job.paidMethod] ?? '')}` : ''}` : 'Restoration complete'}</span>
        <span class="jd-card__date">${esc(longDay(job.completedAt ?? job.end))}</span>
      </div>
      <div class="jd-stats">
        <div><b>${esc(jobTime(job.workSeconds))}</b><span>Job time</span></div>
        <div><b>${money(paid ? job.paidCents ?? job.priceCents : job.priceCents)}</b><span>${paid ? (job.tipCents ? `Incl. ${money(job.tipCents)} tip` : 'Paid') : 'Due'}</span></div>
        <div><b>${business.warrantyMonths ? esc(until.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })) : '—'}</b><span>Warranty ends</span></div>
      </div>
    </section>
    ${cover ? `<section class="jd-ba">
      ${baCompare(cover.before, cover.after, `Compare before and after, ${SIDES[cover.side].toLowerCase()}`)}
      ${baPlace(job.vehicle, addressPlace(job.address))}
      ${allPairs.length > 1 ? `<div class="cl-filters jd-ba__sides" role="group" aria-label="Which side">${allPairs
        .map((p) => `<button class="cl-filter" type="button" data-job="ba-side" data-side="${p.side}" aria-pressed="${p === cover}">${esc(SIDES[p.side])}</button>`)
        .join('')}</div>` : ''}
      ${galleryToggle(job)}
    </section>` : ''}
    <section class="jd-block">
      <div class="jd-card__head"><h2 class="jd-h2">${paid ? 'Their results link' : 'Send the results'}</h2>${job.linkSentAt ? `<span class="jd-muted">Sent ${esc(shortDay(job.linkSentAt))}</span>` : ''}</div>
      <label class="field">
        <span class="field__label">Message · edit anything</span>
        <textarea class="field__input field__textarea jd-message" rows="9" data-message>${esc(message)}</textarea>
      </label>
      <div class="jd-three">
        <button class="jd-square" type="button" data-job="copy-message">${ICONS.copy}<span>Copy</span></button>
        <a class="jd-square${tel ? '' : ' is-off'}" ${tel ? `href="sms:${tel}?&body=${smsBody}"` : 'aria-disabled="true"'} data-job="sent" data-how="text">${ICONS.msg}<span>Text</span></a>
        <a class="jd-square${job.email ? '' : ' is-off'}" ${job.email ? `href="mailto:${esc(job.email)}?subject=${encodeURIComponent(`Your ${business.name} results`)}&body=${smsBody}"` : 'aria-disabled="true"'} data-job="sent" data-how="email">${ICONS.mail}<span>Email</span></a>
      </div>
      <div class="jd-link">
        <span class="jd-rows__icon">${ICONS.link}</span>
        <span class="jd-link__text"><b>${esc(resultsUrl(job).replace(/^https?:\/\//, ''))}</b><span>${esc(firstName(job.clientName))}’s private results page · no sign-in</span></span>
        <a class="jd-link__open" href="r/${esc(job.shareToken)}" target="_blank" rel="noopener" data-job="preview">Preview</a>
      </div>
    </section>
    ${paid ? receipt(job) : `${addOnsBlock(job, business)}${paymentForm(job, business)}`}`;
}

function paymentForm(job, business) {
  // The ones you take (Settings → Payments) first, then the rest, in case.
  const methods = [...new Set([...(business.methods ?? []), ...Object.keys(METHODS)])].filter((m) => METHODS[m]);
  return `
    <section class="jd-block">
      <h2 class="jd-h2">Record payment</h2>
      <form class="form" data-pay>
        <div class="form-grid">
          <label class="field"><span class="field__label">How they paid</span>
            <select class="field__input field__select" name="method">${methods.map((m) => `<option value="${m}"${m === 'cash' ? ' selected' : ''}>${METHODS[m]}</option>`).join('')}</select>
          </label>
          <label class="field"><span class="field__label">Amount</span>
            <span class="field__money"><input class="field__input field__input--money" name="amount" type="number" inputmode="decimal" step="0.01" min="0" value="${(job.priceCents / 100).toFixed(2)}" required></span>
          </label>
          <label class="field"><span class="field__label">Tip</span>
            <span class="field__money"><input class="field__input field__input--money" name="tip" type="number" inputmode="decimal" step="0.01" min="0" value="0.00"></span>
          </label>
        </div>
        <p class="error-box form__error" role="alert" hidden></p>
        ${cta('Mark paid', { action: 'pay', icon: ICONS.money, extra: ' data-submit' })}
      </form>
      <p class="jd-note">Online card payments arrive here by themselves once Stripe is connected. Paid cash, Zelle or a card reader? Record it here.</p>
    </section>`;
}

function receipt(job) {
  const tip = job.tipCents ?? 0;
  const total = job.paidCents ?? job.priceCents + tip;
  return `
    <section class="jd-block">
      <h2 class="jd-h2">Payment</h2>
      <dl class="jd-kv">
        <dt>Service</dt><dd>${money(total - tip)}</dd>
        ${tip ? `<dt>Tip</dt><dd>${money(tip)}</dd>` : ''}
        <dt>Paid</dt><dd>${money(total)}${job.paidMethod ? ` · ${esc(METHODS[job.paidMethod] ?? '')}` : ''}</dd>
        <dt>On</dt><dd>${esc(longDay(job.paidAt))}</dd>
      </dl>
      <button class="btn btn--quiet" type="button" data-job="unpay">Undo payment</button>
    </section>`;
}

function closedStage(job) {
  return `
    <section class="jd-card">
      <div class="jd-card__head"><p class="eyebrow">${job.status === 'no_show' ? 'No-show' : 'Cancelled'}</p></div>
      <p class="jd-note">This job doesn’t count toward the schedule or money.</p>
      <button class="btn" type="button" data-job="reopen">Put it back on the schedule</button>
    </section>`;
}

function endActions(stage) {
  if (stage === 'request' || stage === 'times') return `<div class="jd-end"><button class="btn btn--danger" type="button" data-job="decline">Decline booking</button></div>`;
  if (stage === 'booked') {
    return `<div class="jd-end">
      <button class="btn btn--quiet" type="button" data-job="no-show">Mark no-show</button>
      <button class="btn btn--danger" type="button" data-job="cancel">Cancel job</button>
    </div>`;
  }
  if (stage === 'wrap' || stage === 'paid') return `<div class="jd-end"><button class="btn btn--quiet" type="button" data-job="reopen-day">Back to job day</button></div>`;
  return '';
}

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const TIMES = Array.from({ length: 25 }, (_, i) => {
  const mins = 7 * 60 + i * 30; // 7:00 AM to 7:00 PM
  return `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}`;
});
const at = (day, time) => new Date(`${day}T${time}:00`);

/** "Past Honda Civics: 3 jobs · usually 1h 42m · $12.40 materials" */
function carHistoryRow(job, h) {
  const v = job.vehicle ?? {};
  if (!v.make || !v.model) return '';
  const name = `${v.make} ${v.model}`;
  if (!h || !h.jobs) {
    return `<li><span class="jd-rows__icon">${ICONS.car}</span><span class="jd-rows__text"><b>First ${esc(name)} on record</b><span>Its time and materials are saved when you finish, to price by car later</span></span></li>`;
  }
  const bits = [`${h.jobs} job${h.jobs === 1 ? '' : 's'}`];
  if (h.avg_seconds) bits.push(`usually ${jobTime(h.avg_seconds)}`);
  if (h.avg_materials_cents != null) bits.push(`${money(h.avg_materials_cents)} materials`);
  return `<li><span class="jd-rows__icon">${ICONS.car}</span><span class="jd-rows__text"><b>Past ${esc(name)}s: ${esc(bits.join(' · '))}</b><span>${h.fastest_seconds ? `Fastest ${esc(jobTime(h.fastest_seconds))} · ` : ''}from finished jobs on this make and model</span></span></li>`;
}

/* ---------- the page ---------- */

function view(state, data) {
  const { job, team, business } = state;
  const stage = stageOf(job);
  job.me = data.user.id;
  const body = {
    request: () => requestStage(job, state),
    times: () => timesStage(job, state),
    booked: () => bookedStage(job, state),
    day: () => dayStage(job),
    wrap: () => wrapStage(job, business, state),
    paid: () => wrapStage(job, business, state),
    closed: () => closedStage(job),
  }[stage]();
  return `
    <div class="jd">
      <a class="jd-back" href="#jobs/${esc(state.section)}">${ICONS.back}<span>${esc(state.sectionLabel)}</span></a>
      ${stage === 'closed' ? '' : stepper(stage)}
      ${head(job)}
      ${state.offer ? offerPanel(job, state.offer) : ''}
      ${stage === 'day' || stage === 'wrap' || stage === 'paid' ? '' : contact(job)}
      ${state.offer ? '' : body}
      ${stage === 'day' || stage === 'wrap' || stage === 'paid' ? `<div class="jd-after">${contact(job)}</div>` : ''}
      ${stage === 'wrap' || stage === 'paid' ? checklistBlock(job, true) : ''}
      <section class="jd-block jd-fold${detailsOpen ? '' : ' is-folded'}">
        <h2 class="jd-fold__title"><button class="jd-fold__head" type="button" data-job="fold-details" aria-expanded="${detailsOpen}" aria-controls="jd-details-body">
          <span class="jd-fold__name">Details</span>
          <span class="jd-fold__info">${job.notes ? '<span class="jd-fold__meta jd-fold__meta--note">Has notes</span>' : ''}<span class="jd-fold__icon">${ICONS.down}</span></span>
        </button></h2>
        <div class="jd-fold__body" id="jd-details-body"${detailsOpen ? '' : ' inert'}><div class="jd-fold__inner">${details(job, team, state.carHistory)}</div></div>
      </section>
      ${endActions(stage)}
    </div>`;
}

export const jobPage = {
  head: () => null,
  async mount(outer, data, ctx) {
    const el = document.createElement('div');
    outer.append(el);
    const id = ctx.route.itemId;
    const section = ctx.route.section?.id ?? 'today';
    const state = { section, sectionLabel: ctx.route.section?.label ?? 'Jobs', message: '' };
    checklistOpen = true;
    detailsOpen = false;
    el.innerHTML = '<section class="section"><p class="jd-muted">Opening the job…</p></section>';
    try {
      const [job, team, business, materials] = await Promise.all([
        getJob(data, id),
        getTeam(data).catch(() => []),
        getBusiness(data),
        getMaterials(data).catch(() => []),
      ]);
      state.carHistory = job ? await getCarHistory(data, job.vehicle).catch(() => null) : null;
      if (!job) {
        el.innerHTML = `<section class="section"><p class="empty-state">That job isn’t there any more. It may have been deleted.</p><a class="btn" href="#jobs/${esc(section)}">Back to ${esc(state.sectionLabel)}</a></section>`;
        return;
      }
      env.steps = business.jobSteps ?? DEFAULT_STEPS;
      env.business = business;
      env.materials = materials;
      // Nobody else on the team (or the list is admin-only): you can still put yourself on it.
      const crew = team.length ? team : [{ user_id: data.user.id, name: data.user.name, first_name: data.user.firstName, role: data.user.role ?? 'owner' }];
      Object.assign(state, { job, team: crew, business });
      // Open while the job's being done; folded once it's finished (tap to read it).
      checklistOpen = !['wrap', 'paid'].includes(stageOf(job));
      crew.forEach((m) => people.set(m.user_id, m));
    } catch (error) {
      el.innerHTML = `<section class="section"><p class="error-box">${esc(error.message || 'Couldn’t open the job.')}</p></section>`;
      return;
    }
    state.message = wrapMessage(state.job, state.business, data.user);
    state.galleryText = galleryMessage(state.job, state.business, data.user);

    const draw = () => {
      const y = window.scrollY;
      el.innerHTML = view(state, data);
      fitHeadName(el);
      window.scrollTo(0, y);
      bindSwipe();
    };
    // For things that arrive later (who's free, photos): don't redraw under someone typing.
    const softDraw = () => {
      if (!el.isConnected) return;
      const a = document.activeElement;
      if (a && el.contains(a) && a.matches('textarea, input')) return;
      draw();
    };

    const loadFace = (m) => {
      if (!m.avatar_path || faces.has(m.user_id)) return;
      faces.set(m.user_id, null);
      photoUrl(m.avatar_path).then((url) => {
        if (!url) return;
        faces.set(m.user_id, url);
        softDraw();
      }).catch(() => {});
    };
    state.team.forEach(loadFace);

    // Who can take a block: fetched once per start time, then kept until something's saved.
    const availCache = new Map();
    state.avail = (start) => {
      const key = `${start.getTime()}|${state.job.durationMinutes}|${state.job.calloutTech ?? ''}`;
      const hit = availCache.get(key);
      if (hit && hit !== 'loading') return hit;
      if (!hit) {
        availCache.set(key, 'loading');
        getStaffAvailability(data, start, state.job.durationMinutes, state.job)
          .then((rows) => {
            rows.forEach((r) => {
              people.set(r.user_id, { ...people.get(r.user_id), ...r });
              loadFace(r);
            });
            availCache.set(key, rows);
          })
          .catch(() => {
            // Couldn't check schedules: everyone on the team can still be picked.
            availCache.set(key, state.team.map((m) => ({ ...m, status: 'available', detail: 'Couldn’t check their schedule' })));
          })
          .finally(softDraw);
      }
      return null;
    };
    /** Who's picked for a start time: your pick, else who's on it already (if free), else the only person. */
    state.pickFor = (start, rows) => {
      if (!rows || !start) return null;
      const ok = (id) => rows.find((r) => r.user_id === id && r.status === 'available') ?? null;
      if (state.pick && state.pick.at === start.getTime()) return ok(state.pick.id);
      return ok(state.job.assignedTo) ?? (rows.length === 1 ? ok(rows[0].user_id) : null);
    };
    const pickStart = () => {
      return stageOf(state.job) === 'times' ? state.chosen : state.job.start;
    };
    const pickedNow = (start) => state.pickFor(start, start ? state.avail(start) : null);

    const refreshOffer = () => {
      const o = state.offer;
      o.message = offerMessage(state.job, o.slots, state.business, data.user, o.resched);
    };

    /** Three open times to text them: for a new request, or to move a booked job. */
    const openOffer = async (resched) => {
      const o = { slots: null, pool: [], next: 3, editing: null, message: '', resched };
      Object.assign(state, { offer: o, pick: null });
      draw();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      try {
        o.pool = await suggestTimes(data, state.job);
      } catch (error) {
        ctx.toast(`Couldn’t find open times: ${error.message || 'set them by hand'}`, 'error');
      }
      o.slots = [0, 1, 2].map((i) => o.pool[i] ?? null);
      if (!o.slots.every(Boolean)) o.editing = o.slots.findIndex((t) => !t);
      refreshOffer();
      if (state.offer === o) draw();
    };

    const save = async (changes, done) => {
      el.setAttribute('aria-busy', 'true');
      try {
        state.job = await saveJob(data, state.job, changes);
        availCache.clear();
        draw();
        if (done) ctx.toast(done);
        ctx.refresh(); // the lists and Today count it straight away
      } catch (error) {
        ctx.toast(error.message || 'Couldn’t save. Try again.', 'error');
      } finally {
        el.removeAttribute('aria-busy');
      }
    };

    const complete = async () => {
      const job = state.job;
      const now = new Date();
      await swipeUp({
        tag: 'Job complete',
        big: 'Restoration<br>complete',
        sub: `${job.clientName} · ${vehicleText(job.vehicle) || shortVehicle(job.vehicle)} · warranty starts today`,
        covered: async () => {
          checklistOpen = false; // done: the checklist folds away
          await save(
            { status: 'completed', completedAt: now, workSeconds: elapsedSeconds(job, now.getTime()), timerStartedAt: null },
            'Job complete. Send them their results.',
          );
          window.scrollTo(0, 0);
        },
      });
      // Take what it used off inventory (once, even if the job is reopened and finished again).
      if (state.job.status === 'completed' && !state.job.materialsAppliedAt) {
        try {
          const cost = await applyMaterials(data, state.job);
          Object.assign(state.job, { materialsAppliedAt: new Date(), materialsCostCents: cost ?? materialsCost(state.job) });
          if (el.isConnected) draw();
          ctx.refresh();
        } catch (error) {
          ctx.toast(`Inventory didn’t update: ${error.message || 'try again from Settings → Inventory'}`, 'error');
        }
      }
      window.scrollTo(0, 0);
    };

    /** Booked: the lime swipe-up, then the client's confirmation email. */
    const booked = async (changes, who) => {
      const name = who.first_name || firstName(who.name);
      const when = changes.start ?? state.job.start;
      await swipeUp({
        tag: 'Confirmed',
        big: 'Appointment<br>booked',
        sub: `${state.job.clientName} · ${shortDay(when)}, ${clock(when)} · ${name} is going`,
        covered: async () => {
          await save(changes, null);
          window.scrollTo(0, 0);
        },
      });
      if (state.job.status !== 'confirmed' || state.job.assignedTo !== who.user_id) return; // didn't save
      const client = firstName(state.job.clientName);
      if (!state.job.email) return ctx.toast(`Booked with ${name}. No email on file for ${client}, so text them the time.`, 'error');
      try {
        const res = await notifyBooking(data, state.job);
        if (res?.ok) ctx.toast(`Booked with ${name}. ${client}’s confirmation email is on its way.`);
        else if (res?.error === 'sample') ctx.toast(`Booked with ${name}. (Sample job: no email sent.)`);
        else if (res?.error === 'no_email') ctx.toast(`Booked with ${name}. No email on file for ${client}, so text them the time.`, 'error');
        else if (res?.error === 'off') ctx.toast(`Booked with ${name}. Confirmation emails are off in Settings → Messages → Notifications.`);
        else ctx.toast(`Booked with ${name}. The confirmation email didn’t send: ${res?.message || 'try again later'}`, 'error');
      } catch (error) {
        ctx.toast(`Booked with ${name}. The confirmation email didn’t send: ${error.message || 'try again later'}`, 'error');
      }
    };

    /** What the slide bars (and their keyboard press) do. */
    const act = {
      confirm: () => {
        const pick = pickedNow(state.job.start);
        if (!pick) return ctx.toast('Pick who’s going first.', 'error');
        state.pick = null;
        booked({ status: 'confirmed', assignedTo: pick.user_id, offeredTimes: [] }, pick);
      },
      'book-chosen': () => {
        const when = state.chosen;
        const pick = pickedNow(when);
        if (!when || Number.isNaN(when.getTime())) return ctx.toast('Pick the time they chose.', 'error');
        if (when < new Date()) return ctx.toast('That time has already passed.', 'error');
        if (!pick) return ctx.toast('Pick who’s going first.', 'error');
        state.chosen = null;
        state.other = null;
        state.pick = null;
        booked({ start: when, assignedTo: pick.user_id, status: 'confirmed', offeredTimes: [] }, pick);
      },
      reassign: () => {
        const pick = pickedNow(state.job.start);
        if (!pick) return ctx.toast('Pick who’s covering first.', 'error');
        state.pick = null;
        save({ assignedTo: pick.user_id }, `${pick.first_name || firstName(pick.name)} has it. ${firstName(state.job.clientName)}’s time stays the same.`);
      },
      complete: () => complete(),
    };

    // Slide bars: drag the thumb to the end (or press it with a keyboard).
    function bindSwipe() {
      const track = el.querySelector('[data-swipe]:not(.is-locked)');
      if (!track) return;
      const thumb = track.querySelector('.jd-swipe__thumb');
      const fill = track.querySelector('.jd-swipe__fill');
      let startX = null;
      const max = () => track.clientWidth - thumb.offsetWidth;
      const place = (x) => {
        thumb.style.transform = `translateX(${x}px)`;
        fill.style.width = `${x + thumb.offsetWidth}px`;
      };
      thumb.addEventListener('pointerdown', (e) => {
        startX = e.clientX;
        thumb.setPointerCapture(e.pointerId);
      });
      thumb.addEventListener('pointermove', (e) => {
        if (startX === null) return;
        place(Math.max(0, Math.min(max(), e.clientX - startX)));
      });
      const release = (e) => {
        if (startX === null) return;
        const x = Math.max(0, Math.min(max(), e.clientX - startX));
        startX = null;
        if (x >= max() * 0.85) {
          place(max());
          act[track.dataset.swipe]?.();
        } else {
          thumb.style.transition = fill.style.transition = 'transform .2s ease, width .2s ease';
          place(0);
          setTimeout(() => (thumb.style.transition = fill.style.transition = ''), 220);
        }
      };
      thumb.addEventListener('pointerup', release);
      thumb.addEventListener('pointercancel', release);
      thumb.addEventListener('click', (e) => {
        if (e.detail !== 0) return; // keyboard: Enter or Space on the thumb asks instead of sliding
        const label = thumb.getAttribute('aria-label');
        ask({ title: `${label}?`, yes: label.split(' ')[0], no: 'Go back', tone: 'plain' }).then((yes) => yes && act[track.dataset.swipe]?.());
      });
    }

    compareSlider(el);

    el.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-job]');
      if (!button) return;
      const job = state.job;
      const what = button.dataset.job;
      if (what === 'ba-side') {
        state.baSide = button.dataset.side;
        draw();
        return;
      }
      if (what === 'add-on') {
        const a = ADD_ONS.find((x) => x.key === button.dataset.key);
        const have = addOnsOf(job)[a.key];
        if (have && !have.onsite) return ctx.toast(`${a.label} was booked online. It’s already in the price.`);
        const cents = have ? have.cents : a.price(state.business);
        const total = job.priceCents + (have ? -cents : cents);
        const who = firstName(job.clientName);
        const ok = have
          ? await ask({ title: `Take off ${a.label}?`, text: `The total goes back to ${money(total)}.`, yes: 'Take it off', no: 'Keep it' })
          : await ask({ title: `Add ${a.label} for ${money(cents)}?`, text: `Only if ${who} said yes. Their total becomes ${money(total)}, and their link shows it was added on site.`, yes: `Add ${money(cents)}`, no: 'Go back', tone: 'plain' });
        if (!ok) return;
        el.setAttribute('aria-busy', 'true');
        try {
          state.job = await setAddOn(data, job, a.key, !have, cents);
          draw();
          ctx.toast(have ? `${a.label} taken off. Total ${money(state.job.priceCents)}.` : `${a.label} added. Total ${money(state.job.priceCents)}.`);
          ctx.refresh();
        } catch (error) {
          ctx.toast(error.message || 'Couldn’t change the add-ons. Try again.', 'error');
        } finally {
          el.removeAttribute('aria-busy');
        }
        return;
      }
      if (what === 'fold-check' || what === 'fold-details') {
        const open = what === 'fold-check' ? (checklistOpen = !checklistOpen) : (detailsOpen = !detailsOpen);
        button.setAttribute('aria-expanded', String(open));
        const fold = button.closest('.jd-fold');
        const body = el.querySelector(`#${button.getAttribute('aria-controls')}`);
        fold.classList.add('is-moving');
        const settle = (e) => {
          if (e && e.propertyName !== 'grid-template-rows') return;
          fold.classList.remove('is-moving');
          body.removeEventListener('transitionend', settle);
        };
        body.addEventListener('transitionend', settle);
        setTimeout(settle, 600); // no transition (reduced motion): don't stay clipped
        fold.classList.toggle('is-folded', !open);
        body.inert = !open;
        return;
      }
      const now = new Date();
      const first = firstName(job.clientName);
      if (what === 'tp-pick') {
        const start = pickStart();
        const r = start && state.avail(start)?.find((x) => x.user_id === button.dataset.user);
        if (!r) return;
        if (r.status !== 'available') {
          ctx.toast(`${r.first_name || r.name}: ${STATUS[r.status]?.[0] ?? 'not available'}${r.detail ? ` · ${r.detail}` : ''}`, 'error');
          return;
        }
        state.pick = { at: start.getTime(), id: r.user_id };
        draw();
        el.querySelector(`.who__row[data-user="${CSS.escape(r.user_id)}"]`)?.focus({ preventScroll: true });
      } else if (act[what]) {
        act[what]();
      } else if (what === 'offer') {
        openOffer(false);
      } else if (what === 'offer-swap') {
        const o = state.offer;
        const i = Number(button.dataset.i);
        const used = new Set(o.slots.filter(Boolean).map((t) => t.start.getTime()));
        let found = null;
        for (let k = 0; k < o.pool.length; k += 1) {
          const idx = (o.next + k) % o.pool.length;
          if (!used.has(o.pool[idx].start.getTime())) {
            found = idx;
            break;
          }
        }
        if (found === null) return ctx.toast('No other open times to swap in. Set one by hand.', 'error');
        o.slots[i] = o.pool[found];
        o.next = found + 1;
        refreshOffer();
        draw();
      } else if (what === 'offer-edit') {
        const i = Number(button.dataset.i);
        state.offer.editing = state.offer.editing === i ? null : i;
        draw();
      } else if (what === 'offer-close') {
        state.offer = null;
        draw();
      } else if (what === 'offer-send') {
        const o = state.offer;
        if (button.getAttribute('aria-disabled') === 'true') {
          event.preventDefault();
          if (!o.slots.every(Boolean)) ctx.toast('Set all three times first.', 'error');
          else ctx.toast(button.dataset.how === 'text' ? 'No phone number on this job.' : 'No email address on this job.', 'error');
          return;
        }
        if (button.dataset.how === 'copy') await copy(o.message, 'Message copied. Paste it into a text or email.');
        state.offer = null;
        state.chosen = null;
        state.other = null;
        const sent = { offeredTimes: o.slots.map((t) => t.start), offeredAt: now };
        if (o.resched) {
          // Back to waiting on their pick; whoever was on it is picked again with the new time.
          Object.assign(sent, { status: 'scheduled', assignedTo: null, calloutTech: null, calloutReason: null, calloutAt: null });
          if (job.status === 'in_progress') Object.assign(sent, { workSeconds: elapsedSeconds(job, now.getTime()), timerStartedAt: null });
        }
        save(sent, 'Times sent. Tap the one they pick when they answer.');
      } else if (what === 'pick-slot') {
        state.other = null;
        state.chosen = job.offeredTimes[Number(button.dataset.i)];
        draw();
      } else if (what === 'pick-other') {
        state.other = state.other ? null : { day: ymd(job.start), time: `${pad2(job.start.getHours())}:${pad2(Math.floor(job.start.getMinutes() / 30) * 30)}` };
        if (state.other && !TIMES.includes(state.other.time)) state.other.time = '09:00';
        state.chosen = state.other ? at(state.other.day, state.other.time) : null;
        draw();
      } else if (what === 'decline') {
        if (await ask({ title: 'Decline this booking?', text: `${firstName(job.clientName) || 'Their'}’s request comes off the schedule.`, yes: 'Decline', no: 'Keep it' })) save({ status: 'cancelled' }, 'Booking declined.');
      } else if (what === 'cancel') {
        if (await ask({ title: 'Cancel this job?', text: 'It comes off the schedule.', yes: 'Cancel job', no: 'Keep job' })) save({ status: 'cancelled' }, 'Job cancelled.');
      } else if (what === 'no-show') {
        if (await ask({ title: 'Mark as a no-show?', text: `${firstName(job.clientName) || 'The client'} wasn’t there for the job.`, yes: 'No-show', no: 'Go back' })) save({ status: 'no_show' }, 'Marked as a no-show.');
      } else if (what === 'reopen') save({ status: 'confirmed' }, 'Back on the schedule.');
      else if (what === 'reopen-day') {
        if (await ask({ title: 'Back to job day?', text: 'Its payment and photos stay.', yes: 'Move back', no: 'Go back', tone: 'plain' })) {
          checklistOpen = true;
          save({ status: 'in_progress', completedAt: null, timerStartedAt: null });
        }
      } else if (what === 'start') {
        save({ status: 'in_progress', startedAt: job.startedAt ?? now, timerStartedAt: now }, 'Timer started.');
        window.scrollTo(0, 0);
      } else if (what === 'pause') save({ workSeconds: elapsedSeconds(job, now.getTime()), timerStartedAt: null });
      else if (what === 'resume') save({ timerStartedAt: now });
      else if (what === 'cover') save({ coverSide: button.dataset.side });
      else if (what === 'check') {
        const key = button.dataset.key;
        const on = !job.checklist[key];
        const changes = { checklist: { ...job.checklist, [key]: on } };
        const step = stepsFor(job).find((st) => st.key === key);
        if (on) {
          // Items start on "Still has more" / "Still good": you only change what ran out.
          const used = { ...job.materialsUsed };
          stepMaterials(step ?? {}).filter((m) => m.kind !== 'count' && !used[m.id]).forEach((m) => (used[m.id] = 'keep'));
          changes.materialsUsed = used;
        } else {
          // Unticking a step forgets what it used (unless another ticked step uses it too).
          const still = new Set(stepsFor(job).filter((st) => st.key !== key && job.checklist[st.key]).flatMap((st) => st.materials ?? []));
          const used = { ...job.materialsUsed };
          (step?.materials ?? []).forEach((m) => { if (!still.has(m)) delete used[m]; });
          changes.materialsUsed = used;
        }
        save(changes);
      } else if (what === 'count') {
        const m = button.dataset.mat;
        const n = Math.max(0, (Number(job.materialsUsed[m]) || 0) + Number(button.dataset.d));
        save({ materialsUsed: { ...job.materialsUsed, [m]: n } });
      } else if (what === 'fin') {
        const m = button.dataset.mat;
        if (job.materialsUsed[m] === button.dataset.v) return;
        save({ materialsUsed: { ...job.materialsUsed, [m]: button.dataset.v } });
      } else if (what === 'remove-step') {
        const key = button.dataset.key;
        const step = job.extraSteps.find((st) => st.key === key);
        if (!(await ask({ title: 'Remove this step?', text: `“${step?.label ?? 'This step'}” comes off this job.`, yes: 'Remove', no: 'Keep it' }))) return;
        const checklist = { ...job.checklist };
        delete checklist[key];
        save({ extraSteps: job.extraSteps.filter((st) => st.key !== key), checklist }, 'Step removed.');
      } else if (what === 'resched') {
        openOffer('ours');
      } else if (what === 'resched-why') {
        state.offer.resched = button.dataset.why;
        refreshOffer();
        draw();
      } else if (what === 'copy-gallery') {
        copy(state.galleryText, 'Message copied. Paste it into a text.');
      } else if (what === 'text-gallery') {
        if (button.getAttribute('aria-disabled') === 'true') {
          event.preventDefault();
          ctx.toast('No phone number on this job.', 'error');
        }
      } else if (what === 'copy-message') {
        copy(state.message, 'Message copied. Paste it into a text or email.');
        if (!job.linkSentAt) save({ linkSentAt: now });
      } else if (what === 'sent') {
        if (button.getAttribute('aria-disabled') === 'true') {
          event.preventDefault();
          ctx.toast(button.dataset.how === 'text' ? 'No phone number on this job.' : 'No email address on this job.', 'error');
          return;
        }
        // Open the text or email app ourselves: saving "sent" redraws the page, and a link
        // that's gone from the page before the browser follows it does nothing.
        event.preventDefault();
        copy(state.message, button.dataset.how === 'email' ? 'Opening your email app. The message is copied too.' : undefined);
        window.location.href = button.getAttribute('href');
        if (!job.linkSentAt) save({ linkSentAt: now });
      } else if (what === 'unpay') {
        if (await ask({ title: 'Undo this payment?', text: 'The job goes back to unpaid.', yes: 'Undo payment', no: 'Keep it' })) save({ paidAt: null, paidCents: null, paidMethod: null, tipCents: 0 }, 'Payment removed.');
      } else if (what === 'pay') {
        event.preventDefault();
        const form = button.closest('form');
        const amount = Math.round(parseFloat(form.amount.value) * 100);
        const tip = Math.round((parseFloat(form.tip.value) || 0) * 100);
        const box = form.querySelector('.form__error');
        if (!(amount >= 0) || tip < 0) {
          box.textContent = 'Enter the amount they paid.';
          box.hidden = false;
          return;
        }
        save({ paidAt: now, paidCents: amount + tip, tipCents: tip, paidMethod: form.method.value }, 'Marked paid.');
      }
    });

    el.addEventListener('input', (event) => {
      if (event.target.matches('[data-offer="message"]')) {
        state.offer.message = event.target.value;
        const body = encodeURIComponent(state.offer.message);
        el.querySelectorAll('[data-offer-link]').forEach((a) => {
          if (a.href) a.href = a.href.replace(/body=.*$/, `body=${body}`);
        });
        return;
      }
      if (event.target.matches('[data-gallery-message]')) {
        state.galleryText = event.target.value;
        const a = el.querySelector('[data-job="text-gallery"][href]');
        if (a) a.href = a.href.replace(/body=.*$/, `body=${encodeURIComponent(state.galleryText)}`);
        return;
      }
      if (event.target.matches('[data-message]')) {
        state.message = event.target.value;
        // keep the Text and Email links in step with the edits
        const body = encodeURIComponent(state.message);
        el.querySelectorAll('[data-how]').forEach((a) => {
          if (a.href) a.href = a.href.replace(/body=.*$/, `body=${body}`);
        });
      }
    });

    el.addEventListener('change', async (event) => {
      const target = event.target;
      if (target.matches('[data-job-gallery]')) {
        const shown = target.checked;
        target.disabled = true;
        try {
          await setGalleryHidden(data, state.job.id, !shown);
          state.job.galleryHidden = !shown;
          ctx.toast(shown ? 'Shown in the gallery.' : 'Hidden from the gallery.');
        } catch (error) {
          target.checked = !shown;
          ctx.toast(error.message || 'Couldn’t save. Try again.', 'error');
        }
        draw();
        return;
      }
      if (target.matches('[data-other]')) {
        state.other[target.dataset.other] = target.value;
        const when = at(state.other.day, state.other.time);
        state.chosen = state.other.day && !Number.isNaN(when.getTime()) ? when : null;
        draw();
      } else if (target.matches('[data-offer="day"], [data-offer="time"]')) {
        const wrap = target.closest('.jd-slot__edit');
        const day = wrap.querySelector('[data-offer="day"]').value;
        const time = wrap.querySelector('[data-offer="time"]').value;
        const when = at(day, time);
        if (!day || Number.isNaN(when.getTime())) return;
        if (when < new Date()) return ctx.toast('That time has already passed.', 'error');
        const o = state.offer;
        o.slots[Number(target.dataset.i)] = { start: when, end: new Date(when.getTime() + state.job.durationMinutes * 60000), free: null };
        refreshOffer();
        draw();
      } else if (target.matches('[data-count]')) {
        const n = Math.max(0, Math.round(Number(target.value) || 0));
        save({ materialsUsed: { ...state.job.materialsUsed, [target.dataset.count]: n } });

      } else if (target.matches('[data-photo]')) {
        const file = target.files?.[0];
        if (!file) return;
        const [side, kind] = target.dataset.photo.split('/');
        const slot = target.closest('.jd-photo');
        slot.classList.add('is-busy');
        try {
          state.job.photos = await setJobPhoto(data, state.job, side, kind, file);
          // The first photo starts the timer if it wasn't running.
          draw();
        } catch (error) {
          slot.classList.remove('is-busy');
          ctx.toast(error.message || 'Couldn’t save the photo. Try again.', 'error');
        }
      }
    });

    async function copy(text, done) {
      try {
        await navigator.clipboard.writeText(text);
        if (done) ctx.toast(done);
      } catch {
        if (done) ctx.toast('Couldn’t copy here. Select the message and copy it by hand.', 'error');
      }
    }

    draw();
    const tick = setInterval(() => {
      if (!el.isConnected) return clearInterval(tick);
      const c = el.querySelector('[data-clock]');
      if (c && state.job.timerStartedAt) c.textContent = hms(elapsedSeconds(state.job));
    }, 1000);
  },
};
