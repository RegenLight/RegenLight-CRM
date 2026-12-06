/**
 * Open Job: one appointment, from the request to paid (docs/brain/04 §3.3, §3.13–3.14).
 *
 *   Request   a website booking: confirm it (or decline).
 *   Booked    who's going; Start job when you get there.
 *   Job day   the timer, before + after photos per side, the checklist, swipe to complete.
 *   Wrap-up   the message with the client's results link (text, email or copy), and
 *             recording payment.
 *   Paid      the receipt; the link stays live for the warranty.
 *
 * Reached at "#jobs/<section>/<id>". Everything is saved as you go.
 */
import { getJob, saveJob, setJobPhoto, getBusiness, getTeam, getMaterials, applyMaterials, getCarHistory, DEFAULT_STEPS } from '../data/records.js';
import { esc, money, clock, shortDay, longDay, dialable, ICONS, ROLE_LABELS } from './ui.js';

const STAGES = [
  ['request', 'Request'],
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
/** What one disc costs, or what an item costs per car (from how many cars past ones lasted). */
const perOne = (m) => (m.kind === 'count' ? m.price_cents / Math.max(1, m.per_pack) : m.price_cents / Math.max(1, avgCars(m)));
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
  if (job.status === 'scheduled') return 'request';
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
  const sender = user.firstName ? `${user.firstName}, ${business.name}` : business.name;
  return `Hi ${firstName(job.clientName)}, we just finished your ${shortVehicle(job.vehicle)}! You can pay online, or pay cash since we're right outside and happy to show you the results. If you're happy with them, a quick review would mean a lot. Thank you!
– ${sender}

Your before & after photos, payment and review are all here:
${resultsUrl(job)}`;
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

function head(job) {
  const fog = job.service === 'headfog' ? ' + fog lights' : '';
  return `
    <div class="jd-head">
      <div class="jd-head__who">
        <p class="eyebrow">${esc(vehicleText(job.vehicle) + fog)}</p>
        <h1 class="jd-head__name">${esc(job.clientName)}</h1>
      </div>
      <p class="jd-head__price">${money(job.priceCents)}</p>
    </div>`;
}

function contact(job) {
  const tel = dialable(job.phone);
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}`;
  const [street, ...rest] = job.address.split(',');
  return `
    <a class="address-link" href="${maps}" target="_blank" rel="noopener" aria-label="Directions to ${esc(job.address)} (opens maps)">
      <span class="address-link__map"><img class="icon" src="assets/icons/map-01.svg" width="24" height="24" alt=""></span>
      <span class="address-link__text">
        <span class="address-link__street">${esc(street)}</span>
        <span class="address-link__city">${esc(rest.join(',').trim() || 'Tap for directions')}</span>
      </span>
      <span class="icon-box">${arrow(false)}</span>
    </a>
    ${tel ? `<div class="jd-two">
      <a class="jd-ghost" href="tel:${tel}">${ICONS.phone}<span>Call ${esc(firstName(job.clientName))}</span></a>
      <a class="jd-ghost" href="sms:${tel}">${ICONS.msg}<span>Text ${esc(firstName(job.clientName))}</span></a>
    </div>` : ''}`;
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
      <li class="jd-rows__assign"><span class="jd-rows__icon">${ICONS.user}</span>
        <span class="jd-rows__text"><label for="jd-assign">Who’s going</label>${teamSelect(job, team)}
          ${team.length < 2 ? '<a class="jd-rows__hint" href="#app-settings/team">Add technicians in Settings → Team & workers</a>' : ''}</span></li>
      ${contactRows.filter(Boolean).join('')}
      ${carHistoryRow(job, history)}
      ${job.notes ? `<li><span class="jd-rows__icon">${ICONS.note}</span><span class="jd-rows__text"><b>${esc(job.notes)}</b><span>Notes</span></span></li>` : ''}
    </ul>`;
}

function teamSelect(job, team) {
  const label = (m) => `${m.name || m.first_name || 'Team member'}${m.user_id === job.me ? ' (you)' : ''}${ROLE_LABELS[m.role] ? ` · ${ROLE_LABELS[m.role]}` : ''}`;
  return `
          <select class="field__input field__select jd-assign" id="jd-assign" data-job-field="assignedTo">
            <option value="">Nobody yet</option>
            ${team.map((m) => `<option value="${esc(m.user_id)}"${m.user_id === job.assignedTo ? ' selected' : ''}>${esc(label(m))}</option>`).join('')}
          </select>`;
}

/* ---------- stages ---------- */

function requestStage(job, team) {
  const past = job.end <= new Date();
  return `
    <section class="jd-card">
      <div class="jd-card__head"><p class="eyebrow">They picked</p><span class="jd-muted">${job.source === 'website' ? 'Website booking' : 'Booked in the CRM'}</span></div>
      <p class="jd-big">${esc(shortDay(job.start))} · ${esc(clock(job.start))}</p>
      ${past ? '<span class="chip chip--warning">That time has passed</span>' : '<span class="chip chip--accent">Held on your calendar</span>'}
      ${cta(`Confirm ${shortDay(job.start)}, ${clock(job.start)}`, { action: 'confirm', icon: ICONS.check })}
      <p class="jd-note">Confirming tells ${esc(firstName(job.clientName))} they’re booked (once messages are switched on in Settings → Communication). The time was held the moment they picked it.</p>
    </section>`;
}

function bookedStage(job, team) {
  const today = new Date().toDateString() === job.start.toDateString();
  return `
    <section class="jd-card">
      <div class="jd-card__head"><p class="eyebrow">Booked</p><span class="chip chip--accent">Confirmed</span></div>
      <p class="jd-big">${esc(shortDay(job.start))} · ${esc(clock(job.start))}</p>
      ${cta('Start job', { action: 'start', icon: ICONS.play })}
      <p class="jd-note">${today ? 'Start it when you get there: the timer runs while you work.' : 'You can start it early if you’re ahead of schedule.'}</p>
      ${cta('Need to reschedule', { action: 'resched', tone: 'danger', icon: ICONS.calendar })}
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
        <span class="jd-photo__cap">${label}${photo.takenAt ? ` · ${esc(clock(photo.takenAt))}` : ''} · Retake</span>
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
          <b>${esc(gritOf(m) ?? m.name)}</b>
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
          <div class="jc-item__text"><b>${esc(m.name)}</b><span>This ${esc(m.unit || 'one')} has done ${cars} car${cars === 1 ? '' : 's'} · ${money(Math.round(perOne(m)))}/car</span></div>
          <div class="jc-two" role="group" aria-label="${esc(m.name)}">
            <button type="button" data-job="fin" data-mat="${esc(m.id)}" data-v="keep" aria-pressed="${v === 'keep'}"${dis}>${esc(keep)}</button>
            <button type="button" class="is-out" data-job="fin" data-mat="${esc(m.id)}" data-v="done" aria-pressed="${v === 'done'}"${dis}>${esc(out)}</button>
          </div>
          ${v || locked ? '' : '<p class="jc-need">Pick one to finish this step</p>'}
        </div>`;
  }).join('');
  return `<div class="jc-mat">${countBlock}${itemBlock}</div>`;
}

function checklistBlock(job, locked = false) {
  const steps = stepsFor(job);
  const applied = Boolean(job.materialsAppliedAt) && job.materialsCostCents != null;
  const cost = applied ? job.materialsCostCents : materialsCost(job);
  const extraKeys = new Set((job.extraSteps ?? []).map((x) => x.key));
  const done = steps.filter((s) => stepDone(job, s)).length;
  return `
    <section class="jd-block">
      <div class="jd-card__head"><h2 class="jd-h2">Checklist</h2><span class="jd-muted">${done} of ${steps.length} · materials ${money(cost)}</span></div>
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
              <span class="jc-check__box">${ICONS.check}</span><span class="jc-check__t">${esc(s.label)}</span>${tag}
            </button>
            ${extraKeys.has(s.key) && !locked ? `<button class="jc-remove" type="button" data-job="remove-step" data-key="${esc(s.key)}" aria-label="Remove ${esc(s.label)}">×</button>` : ''}
          </div>
          ${materialPanel(job, s, locked)}
        </div>`;
      }).join('')}
      </div>
      ${locked ? '' : `
      <form class="jc-add" data-add-step>
        <label class="field"><span class="field__label">Add a step to this job</span>
          <input class="field__input" name="label" maxlength="80" placeholder="e.g. Final wipe-down" autocomplete="off"></label>
        <button class="btn" type="submit">Add step</button>
      </form>
      <p class="jd-note">Steps and the items they log for every job: <a class="jd-rows__hint" href="#app-settings/checklist">Settings → Job checklist</a></p>`}
    </section>`;
}

function dayStage(job, history) {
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
      <p class="jd-note">Started ${esc(clock(job.startedAt ?? job.start))}. A two-day job keeps adding to the same timer.${history?.avg_seconds ? ` ${esc(`${job.vehicle.make} ${job.vehicle.model}`)}s usually take ${esc(jobTime(history.avg_seconds))}.` : ''}</p>
      ${cta('Need to reschedule', { action: 'resched', tone: 'danger', icon: ICONS.calendar })}
    </section>
    ${photosBlock(job)}
    ${checklistBlock(job)}
    <div class="jd-swipe${ready ? '' : ' is-locked'}" data-swipe>
      <span class="jd-swipe__fill"></span>
      <span class="jd-swipe__label">${ready ? 'Swipe to complete' : `Still needed: ${esc(left.join(', '))}`}</span>
      <button class="jd-swipe__thumb" type="button" aria-label="${ready ? 'Complete job' : 'Locked until the photos and checklist are done'}"${ready ? '' : ' disabled'}>${ready ? ICONS.chevron : ICONS.lock}</button>
    </div>
    <p class="jd-note">Unlocks once there’s a before + after pair and every checklist step is done.</p>`;
}

function wrapStage(job, business, state) {
  const paid = Boolean(job.paidAt);
  const until = warrantyEnd(job, business.warrantyMonths);
  const cover = pairs(job)[0];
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
    ${cover ? `<div class="jd-thumbs">
      <figure>${`<img src="${esc(cover.before.url)}" alt="Before"${cover.before.mirror ? ' class="is-mirrored"' : ''}>`}<figcaption class="chip-tag chip-tag--sage">Before</figcaption></figure>
      <figure>${`<img src="${esc(cover.after.url)}" alt="After"${cover.after.mirror ? ' class="is-mirrored"' : ''}>`}<figcaption class="chip-tag">After</figcaption></figure>
    </div>` : ''}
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
    ${paid ? receipt(job) : paymentForm(job, business)}`;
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
  if (stage === 'request') return `<div class="jd-end"><button class="btn btn--danger" type="button" data-job="decline">Decline booking</button></div>`;
  if (stage === 'booked') {
    return `<div class="jd-end">
      <button class="btn btn--quiet" type="button" data-job="no-show">Mark no-show</button>
      <button class="btn btn--danger" type="button" data-job="cancel">Cancel job</button>
    </div>`;
  }
  if (stage === 'wrap' || stage === 'paid') return `<div class="jd-end"><button class="btn btn--quiet" type="button" data-job="reopen-day">Back to job day</button></div>`;
  return '';
}

/* ---------- need to reschedule ---------- */

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const TIMES = Array.from({ length: 25 }, (_, i) => {
  const mins = 7 * 60 + i * 30; // 7:00 AM to 7:00 PM
  return `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}`;
});
const at = (day, time) => new Date(`${day}T${time}:00`);
const whenText = (d) => `${shortDay(d)} at ${clock(d)}`;

function reschedMessage(job, r, business, user) {
  const from = user.firstName ? `${user.firstName} from ${business.name}` : business.name;
  return `Hi ${firstName(job.clientName)}, it's ${from}. Something came up and we need to move your ${whenText(r.from)} appointment. Would ${whenText(at(r.day, r.time))} work instead? Sorry about that!`;
}

function reschedPanel(job, r) {
  const tel = dialable(job.phone);
  const moved = r.movedTo && r.movedTo.getTime() === job.start.getTime();
  return `
    <section class="jd-card jd-resched" aria-label="Reschedule">
      <div class="jd-card__head"><p class="eyebrow">Reschedule</p><span class="jd-muted">Currently ${esc(whenText(r.from))}</span></div>
      <div class="form-grid">
        <label class="field"><span class="field__label">New day</span>
          <input class="field__input" type="date" min="${ymd(new Date())}" value="${esc(r.day)}" data-resched="day"></label>
        <label class="field"><span class="field__label">Start time</span>
          <select class="field__input field__select" data-resched="time">
            ${TIMES.map((t) => `<option value="${t}"${t === r.time ? ' selected' : ''}>${esc(clock(at('2000-01-01', t)))}</option>`).join('')}
          </select></label>
      </div>
      ${moved
        ? `<p class="chip chip--accent">Moved to ${esc(whenText(job.start))}</p>`
        : cta(`Move to ${shortDay(at(r.day, r.time))}, ${clock(at(r.day, r.time))}`, { action: 'resched-save', icon: ICONS.check })}
      <label class="field"><span class="field__label">Text message · edit anything</span>
        <textarea class="field__input field__textarea" rows="5" data-resched="message">${esc(r.message)}</textarea></label>
      <div class="jd-two">
        <button class="jd-ghost" type="button" data-job="resched-copy">${ICONS.copy}<span>Copy</span></button>
        <a class="jd-ghost${tel ? '' : ' is-off'}" ${tel ? `href="sms:${tel}?&body=${encodeURIComponent(r.message)}"` : 'aria-disabled="true"'} data-resched-sms>${ICONS.msg}<span>Text ${esc(firstName(job.clientName))}</span></a>
      </div>
      <button class="btn btn--quiet" type="button" data-job="resched-close">${moved ? 'Done' : 'Never mind'}</button>
    </section>`;
}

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
    request: () => requestStage(job, team),
    booked: () => bookedStage(job, team),
    day: () => dayStage(job, state.carHistory),
    wrap: () => wrapStage(job, business, state),
    paid: () => wrapStage(job, business, state),
    closed: () => closedStage(job),
  }[stage]();
  return `
    <div class="jd">
      <a class="jd-back" href="#jobs/${esc(state.section)}">${ICONS.back}<span>${esc(state.sectionLabel)}</span></a>
      ${stage === 'closed' ? '' : stepper(stage)}
      ${head(job)}
      ${state.resched ? reschedPanel(job, state.resched) : ''}
      ${stage === 'day' || stage === 'wrap' || stage === 'paid' ? '' : contact(job)}
      ${state.resched ? '' : body}
      ${stage === 'day' || stage === 'wrap' || stage === 'paid' ? contact(job) : ''}
      ${stage === 'wrap' || stage === 'paid' ? checklistBlock(job, true) : ''}
      <section class="jd-block"><h2 class="jd-h2">Details</h2>${details(job, team, state.carHistory)}</section>
      ${endActions(stage)}
    </div>`;
}

export const jobPage = {
  head: () => null,
  async mount(outer, data, ctx) {
    const el = document.createElement('div');
    outer.append(el);
    const id = ctx.route.itemId;
    const section = ctx.route.section?.id ?? 'upcoming';
    const state = { section, sectionLabel: ctx.route.section?.label ?? 'Jobs', message: '' };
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
      env.materials = materials;
      // Nobody else on the team (or the list is admin-only): you can still put yourself on it.
      const crew = team.length ? team : [{ user_id: data.user.id, name: data.user.name, first_name: data.user.firstName, role: data.user.role ?? 'owner' }];
      Object.assign(state, { job, team: crew, business });
    } catch (error) {
      el.innerHTML = `<section class="section"><p class="error-box">${esc(error.message || 'Couldn’t open the job.')}</p></section>`;
      return;
    }
    state.message = wrapMessage(state.job, state.business, data.user);

    const draw = () => {
      const y = window.scrollY;
      el.innerHTML = view(state, data);
      window.scrollTo(0, y);
      bindSwipe();
    };

    const save = async (changes, done) => {
      el.setAttribute('aria-busy', 'true');
      try {
        state.job = await saveJob(data, state.job, changes);
        draw();
        if (done) ctx.toast(done);
        ctx.refresh(); // the lists and Today count it straight away
      } catch (error) {
        ctx.toast(error.message || 'Couldn’t save. Try again.');
      } finally {
        el.removeAttribute('aria-busy');
      }
    };

    const complete = async () => {
      const job = state.job;
      const now = new Date();
      celebrate(firstName(job.clientName), shortVehicle(job.vehicle));
      await save(
        { status: 'completed', completedAt: now, workSeconds: elapsedSeconds(job, now.getTime()), timerStartedAt: null },
        'Job complete. Send them their results.',
      );
      // Take what it used off inventory (once, even if the job is reopened and finished again).
      if (state.job.status === 'completed' && !state.job.materialsAppliedAt) {
        try {
          const cost = await applyMaterials(data, state.job);
          Object.assign(state.job, { materialsAppliedAt: new Date(), materialsCostCents: cost ?? materialsCost(state.job) });
          if (el.isConnected) draw();
          ctx.refresh();
        } catch (error) {
          ctx.toast(`Inventory didn’t update: ${error.message || 'try again from Settings → Inventory'}`);
        }
      }
      window.scrollTo(0, 0);
    };

    // Swipe to complete: drag the thumb to the end (or press it with a keyboard).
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
          complete();
        } else {
          thumb.style.transition = fill.style.transition = 'transform .2s ease, width .2s ease';
          place(0);
          setTimeout(() => (thumb.style.transition = fill.style.transition = ''), 220);
        }
      };
      thumb.addEventListener('pointerup', release);
      thumb.addEventListener('pointercancel', release);
      thumb.addEventListener('click', (e) => {
        if (e.detail === 0 && confirm('Mark this job complete?')) complete(); // keyboard
      });
    }

    el.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-job]');
      if (!button) return;
      const job = state.job;
      const what = button.dataset.job;
      const now = new Date();
      if (what === 'confirm') save({ status: 'confirmed' }, 'Booking confirmed.');
      else if (what === 'decline') {
        if (confirm(`Decline ${firstName(job.clientName)}’s booking? It comes off the schedule.`)) save({ status: 'cancelled' }, 'Booking declined.');
      } else if (what === 'cancel') {
        if (confirm('Cancel this job? It comes off the schedule.')) save({ status: 'cancelled' }, 'Job cancelled.');
      } else if (what === 'no-show') {
        if (confirm(`Mark ${firstName(job.clientName)} as a no-show?`)) save({ status: 'no_show' }, 'Marked as a no-show.');
      } else if (what === 'reopen') save({ status: 'confirmed' }, 'Back on the schedule.');
      else if (what === 'reopen-day') {
        if (confirm('Move this job back to job day? Its payment and photos stay.')) save({ status: 'in_progress', completedAt: null, timerStartedAt: null });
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
        if (!confirm(`Remove “${step?.label ?? 'this step'}” from this job?`)) return;
        const checklist = { ...job.checklist };
        delete checklist[key];
        save({ extraSteps: job.extraSteps.filter((st) => st.key !== key), checklist }, 'Step removed.');
      } else if (what === 'resched') {
        const from = job.start;
        state.resched = { from, day: ymd(from), time: `${pad2(from.getHours())}:${pad2(Math.floor(from.getMinutes() / 30) * 30)}`, movedTo: null };
        if (!TIMES.includes(state.resched.time)) state.resched.time = '09:00';
        state.resched.message = reschedMessage(job, state.resched, state.business, data.user);
        draw();
        el.querySelector('.jd-resched')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } else if (what === 'resched-close') {
        state.resched = null;
        draw();
      } else if (what === 'resched-copy') {
        copy(state.resched.message, 'Message copied.');
      } else if (what === 'resched-save') {
        const r = state.resched;
        const to = at(r.day, r.time);
        if (!r.day || Number.isNaN(to.getTime())) return ctx.toast('Pick a day and time.');
        if (to < new Date()) return ctx.toast('That time has already passed.');
        const changes = { start: to };
        if (job.status === 'in_progress') {
          // Back to booked: the time worked so far stays on the timer.
          Object.assign(changes, { status: 'confirmed', workSeconds: elapsedSeconds(job, now.getTime()), timerStartedAt: null });
        }
        r.movedTo = to;
        await save(changes, `Moved to ${whenText(to)}. Text ${firstName(job.clientName)} so they know.`);
      } else if (what === 'copy-message') {
        copy(state.message, 'Message copied. Paste it into a text or email.');
        if (!job.linkSentAt) save({ linkSentAt: now });
      } else if (what === 'sent') {
        if (button.getAttribute('aria-disabled') === 'true') {
          event.preventDefault();
          ctx.toast(button.dataset.how === 'text' ? 'No phone number on this job.' : 'No email address on this job.');
          return;
        }
        copy(state.message);
        if (!job.linkSentAt) save({ linkSentAt: now });
      } else if (what === 'unpay') {
        if (confirm('Undo this payment? The job goes back to unpaid.')) save({ paidAt: null, paidCents: null, paidMethod: null, tipCents: 0 }, 'Payment removed.');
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
      if (event.target.matches('[data-resched="message"]')) {
        state.resched.message = event.target.value;
        const a = el.querySelector('[data-resched-sms]');
        if (a?.href) a.href = a.href.replace(/body=.*$/, `body=${encodeURIComponent(state.resched.message)}`);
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

    el.addEventListener('submit', (event) => {
      const form = event.target.closest('[data-add-step]');
      if (!form) return;
      event.preventDefault();
      const label = form.label.value.trim();
      if (!label) return form.label.focus();
      const key = `x-${Date.now().toString(36)}`;
      save({ extraSteps: [...state.job.extraSteps, { key, label, materials: [] }] }, 'Step added.');
    });

    el.addEventListener('change', async (event) => {
      const target = event.target;
      if (target.matches('[data-resched="day"], [data-resched="time"]')) {
        const r = state.resched;
        r[target.dataset.resched] = target.value;
        r.movedTo = null;
        r.message = reschedMessage(state.job, r, state.business, data.user);
        draw();
      } else if (target.matches('[data-count]')) {
        const n = Math.max(0, Math.round(Number(target.value) || 0));
        save({ materialsUsed: { ...state.job.materialsUsed, [target.dataset.count]: n } });
      } else if (target.matches('[data-job-field="assignedTo"]')) {
        save({ assignedTo: target.value || null }, target.value ? 'Assigned.' : 'Unassigned.');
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
          ctx.toast(error.message || 'Couldn’t save the photo. Try again.');
        }
      }
    });

    async function copy(text, done) {
      try {
        await navigator.clipboard.writeText(text);
        if (done) ctx.toast(done);
      } catch {
        if (done) ctx.toast('Couldn’t copy here. Select the message and copy it by hand.');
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

/** The full-screen lime "Restoration complete" moment. */
function celebrate(name, vehicle) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div');
  el.className = 'jd-celebrate';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<span class="jd-celebrate__tag">Job complete</span><span class="jd-celebrate__big">Restoration<br>complete</span><span class="jd-celebrate__sub">${esc(name)}’s ${esc(vehicle)}</span>`;
  document.body.append(el);
  setTimeout(() => el.remove(), 1700);
}
