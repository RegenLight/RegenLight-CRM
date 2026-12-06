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
import { getJob, saveJob, setJobPhoto, getBusiness, getTeam } from '../data/records.js';
import { esc, money, clock, shortDay, longDay, dialable, ICONS, ROLE_LABELS } from './ui.js';

const STAGES = [
  ['request', 'Request'],
  ['booked', 'Booked'],
  ['day', 'Job day'],
  ['wrap', 'Wrap-up'],
  ['paid', 'Paid'],
];

const SIDES = { driver: 'Driver side', passenger: 'Passenger side' };

const CHECKLIST = [
  { key: 'mask', label: 'Masked off paint & trim' },
  { key: 'sand', label: 'Multi-stage sanding' },
  { key: 'polish', label: '2-step compound & polish' },
  { key: 'seal', label: 'UV-protective sealant' },
  { key: 'fog', label: 'Fog lights', fog: true },
];

const LENS = { hazy: 'Light haze', cloudy: 'Cloudy or yellowed', severe: 'Severe' };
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
const stepsFor = (job) => CHECKLIST.filter((s) => !s.fog || job.service === 'headfog');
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
  const left = stepsFor(job).filter((s) => !job.checklist[s.key]).length;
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

function details(job, team) {
  const who = team.find((m) => m.user_id === job.assignedTo);
  const rows = [
    [ICONS.clock, `${shortDay(job.start)} · ${clock(job.start)}–${clock(job.end)}`, `${tierText(job.vehicle)} · ${Math.round((job.durationMinutes / 60) * 10) / 10}-hour block`],
    [ICONS.user, who ? `${who.first_name || who.name}${who.user_id === job.me ? ' (you)' : ''}` : 'Nobody assigned yet', 'Who’s going'],
    job.lens && [ICONS.sun, `Lens: ${LENS[job.lens] ?? job.lens}`, 'From the booking form'],
    [ICONS.tag, job.source === 'website' ? 'Booked on the website' : 'Booked in the CRM', job.createdAt ? `On ${longDay(job.createdAt)}` : ''],
    job.email && [ICONS.mail, job.email, `Prefers ${job.preferredContact === 'call' ? 'a call' : job.preferredContact === 'email' ? 'email' : 'texts'}`],
    job.notes && [ICONS.note, job.notes, 'Notes'],
  ].filter(Boolean);
  return `
    <ul class="jd-rows">${rows.map(([icon, main, sub]) => `
      <li><span class="jd-rows__icon">${icon}</span><span class="jd-rows__text"><b>${esc(main)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></li>`).join('')}
    </ul>`;
}

function teamSelect(job, team) {
  if (team.length < 2) return '';
  return `
    <label class="field">
      <span class="field__label">Who’s going</span>
      <select class="field__input field__select" data-job-field="assignedTo">
        <option value="">Nobody yet</option>
        ${team.map((m) => `<option value="${esc(m.user_id)}"${m.user_id === job.assignedTo ? ' selected' : ''}>${esc(m.name)} · ${esc(ROLE_LABELS[m.role] ?? m.role)}</option>`).join('')}
      </select>
    </label>`;
}

/* ---------- stages ---------- */

function requestStage(job, team) {
  const past = job.end <= new Date();
  return `
    <section class="jd-card">
      <div class="jd-card__head"><p class="eyebrow">They picked</p><span class="jd-muted">${job.source === 'website' ? 'Website booking' : 'Booked in the CRM'}</span></div>
      <p class="jd-big">${esc(shortDay(job.start))} · ${esc(clock(job.start))}</p>
      ${past ? '<span class="chip chip--warning">That time has passed</span>' : '<span class="chip chip--accent">Held on your calendar</span>'}
      ${teamSelect(job, team)}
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
      ${teamSelect(job, team)}
      ${cta('Start job', { action: 'start', icon: ICONS.play })}
      <p class="jd-note">${today ? 'Start it when you get there: the timer runs while you work.' : 'You can start it early if you’re ahead of schedule.'}</p>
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

function checklistBlock(job, locked = false) {
  const steps = stepsFor(job);
  const done = steps.filter((s) => job.checklist[s.key]).length;
  return `
    <section class="jd-block">
      <div class="jd-card__head"><h2 class="jd-h2">Checklist</h2><span class="jd-muted">${done} of ${steps.length} done</span></div>
      <ul class="jd-checks">${steps.map((s) => `
        <li><button class="jd-check" type="button" role="checkbox" aria-checked="${Boolean(job.checklist[s.key])}" data-job="check" data-key="${s.key}"${locked ? ' disabled' : ''}>
          <span class="jd-check__box">${ICONS.check}</span><span class="jd-check__label">${esc(s.label)}</span>
        </button></li>`).join('')}
      </ul>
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
      <p class="jd-note">Started ${esc(clock(job.startedAt ?? job.start))}. A two-day job keeps adding to the same timer.</p>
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

/* ---------- the page ---------- */

function view(state, data) {
  const { job, team, business } = state;
  const stage = stageOf(job);
  job.me = data.user.id;
  const body = {
    request: () => requestStage(job, team),
    booked: () => bookedStage(job, team),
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
      ${stage === 'day' || stage === 'wrap' || stage === 'paid' ? '' : contact(job)}
      ${body}
      ${stage === 'day' || stage === 'wrap' || stage === 'paid' ? contact(job) : ''}
      ${stage === 'wrap' || stage === 'paid' ? checklistBlock(job, true) : ''}
      <section class="jd-block"><h2 class="jd-h2">Details</h2>${details(job, team)}</section>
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
      const [job, team, business] = await Promise.all([getJob(data, id), getTeam(data).catch(() => []), getBusiness(data)]);
      if (!job) {
        el.innerHTML = `<section class="section"><p class="empty-state">That job isn’t there any more. It may have been deleted.</p><a class="btn" href="#jobs/${esc(section)}">Back to ${esc(state.sectionLabel)}</a></section>`;
        return;
      }
      Object.assign(state, { job, team, business });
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
        save({ checklist: { ...job.checklist, [key]: !job.checklist[key] } });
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
      if (target.matches('[data-job-field="assignedTo"]')) {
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
