import { config } from '../config.js';
import { NAV, routeFromHash } from './nav.js';
import { load, data as currentData, schedule, canDeleteJobs, deleteJob, JOB_STAGES, jobStage, jobHref } from './data/store.js';
import {
  signIn,
  signOut,
  REMEMBER_DAYS,
  MIN_PASSWORD,
  takeRedirect,
  passwordNeeded,
  setPassword,
  rememberSession,
  sendPasswordReset,
  currentUser,
} from './data/auth.js';
import { SETTINGS_PAGES, MOVED_SETTINGS } from './pages/settings.js';
import { teamPage } from './pages/team.js';
import { marketingPage } from './pages/marketing.js';
import { galleryPage } from './pages/gallery.js';
import { profilePage } from './pages/profile.js';
import { jobPage, picker, slider, STATUS, faces } from './pages/job.js';
import { getStaffAvailability, notifyBooking, getBusiness } from './data/records.js';
import { photoUrl } from './data/api.js';
import { CLIENT_PAGES, clientPage } from './pages/clients.js';
import { MONEY_PAGES } from './pages/money.js';
import { avatar, mapsAttrs, ICONS, shortDay, clock, ask, dragScroll } from './pages/ui.js';
import { swipeUp, wipe } from './swipeup.js';
import { holdSheetHeight } from './sheet-hold.js';

/* ---------- helpers ---------- */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const numberWord = (n) => NUMBER_WORDS[n] ?? String(n);

/** Whole dollars when there are no cents; thousands separators only from $10,000 up (matches the design's "$1490"). */
function formatMoney(cents) {
  const dollars = Math.abs(cents) / 100;
  const text = dollars.toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
    useGrouping: dollars >= 10000,
  });
  return `${cents < 0 ? '-' : ''}$${text}`;
}

/** 2:00 PM -> { time: "2:00", meridiem: "PM" } */
function clockParts(date) {
  const h = date.getHours();
  return { time: `${h % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`, meridiem: h < 12 ? 'AM' : 'PM' };
}

/** 2:00 PM -> "2 PM", 9:30 AM -> "9:30 AM" */
function shortTime(date) {
  const h = date.getHours();
  const m = date.getMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const localDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Jobs in order, bunched by day: [{ date: Date, jobs }] */
function byDay(jobs) {
  const days = [];
  jobs.forEach((job) => {
    const key = localDate(job.start);
    const day = days[days.length - 1];
    if (day?.key === key) day.jobs.push(job);
    else days.push({ key, date: job.start, jobs: [job] });
  });
  return days;
}

/** "today", "tomorrow", "on Monday" (this week), "on Dec 18" (later) */
function dayName(date, now) {
  const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) -
    new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  if (days > 1 && days < 7) return `on ${date.toLocaleDateString('en-US', { weekday: 'long' })}`;
  return `on ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

function greeting(date) {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Bar opacities, e.g. 3 -> [.2, .6, 1], 5 -> [.2, .6, .8, 1, 1]. */
function intensityRamp(count) {
  const ramp = [0.2, 0.6, 0.8];
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? 1 : ramp[i] ?? 1));
}

const mapsAddress = (a) => [a.line1, a.city, [a.region, a.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const cityLine = (a) => [[a.city, a.region].filter(Boolean).join(' '), a.postalCode].filter(Boolean).join(', ');

const plusIcon = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
  <path d="M12 4v16M4 12h16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round"/></svg>`;

const icon = (name, alt = '') =>
  `<img class="icon" src="assets/icons/${name}.svg" width="24" height="24" alt="${esc(alt)}">`;

/* ---------- jobs: how one reads ---------- */

const hours = (job) => job.durationMinutes / 60;
const serviceLabel = (job) => (job.tier === 'premium' ? 'Trucks & Lux' : 'Cars & SUVs');

/** What needs saying about a job beyond its time and price, if anything. */
function jobFlag(job, now) {
  if (job.needsCoverage && job.end > now) return { text: 'Needs coverage', tone: 'danger' };
  if (job.status === 'scheduled' && job.end > now) return job.timesSent ? { text: 'Times sent', tone: 'muted' } : { text: 'Request', tone: 'accent' };
  if (job.status === 'in_progress' && job.end > now) return { text: 'On now', tone: 'accent' };
  if (job.status !== 'completed' && job.end <= now) return { text: 'Not closed', tone: 'warning' };
  if (job.status === 'completed') return job.paid ? { text: 'Done', tone: 'muted' } : { text: 'Unpaid', tone: 'warning' };
  return null;
}

/* ---------- shared pieces ---------- */

function topBar(data) {
  const unread = data.unreadNotifications;
  return `
    <header class="topbar" data-part="topbar">
      <a class="topbar__logo" href="#today" aria-label="Regen Light, home">
        <img src="assets/images/logo.svg" width="202" height="44" alt="">
      </a>
      <div class="topbar__actions${unread ? ' has-badge' : ''}">
        <button class="topbar__bell" type="button" data-action="notifications"
          aria-label="Notifications${unread ? `, ${unread} unread` : ''}">
          ${icon('bell-02')}
          ${unread ? `<span class="topbar__badge" aria-hidden="true">${unread > 9 ? '9+' : unread}</span>` : ''}
        </button>
        <a class="avatar-link" href="#profile" aria-label="Your profile">${avatar(data.user)}</a>
      </div>
    </header>`;
}

/** Says where the numbers come from whenever they aren't the live CRM. */
function dataNote(data) {
  const notes = {
    sample: 'Sample jobs. Your real bookings show here once the CRM database is connected.',
    error: 'Couldn’t reach the CRM. Trying again every minute.',
    unsupported: 'The CRM address in config.js isn’t a Supabase project, so jobs can’t be read yet.',
  };
  const note = notes[data.mode];
  return note ? `<p class="data-note data-note--${data.mode}" role="status">${esc(note)}</p>` : '';
}

/* ---------- Today tab ---------- */

const COMING_MAX = 8; // booked jobs listed under Next up before "All upcoming"

function renderToday(data, now) {
  const s = schedule(data, now);
  const weekTotal = s.weekJobs.length;
  const dateLabel = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  // The booked job on now, else the next one; then everything booked after it.
  const next = s.booked[0];
  const coming = s.booked.slice(1, 1 + COMING_MAX);
  const more = s.booked.length - 1 - coming.length;
  const allToday = coming.every((j) => j.start.toDateString() === now.toDateString());

  return `
    <section class="today-hero" data-part="today-hero">
      <picture class="today-hero__photo" aria-hidden="true">
        <source srcset="assets/images/top-fold.webp 1440w, assets/images/top-fold-2560.webp 2560w" sizes="100vw" type="image/webp">
        <img src="assets/images/top-fold.jpg" alt="" fetchpriority="high">
      </picture>
      ${topBar(data)}
      <div class="today-hero__content">
        <p class="eyebrow today-hero__eyebrow">${esc(dateLabel)}</p>
        <h1 class="today-hero__title">
          ${esc(greeting(now))}${data.user.firstName ? ` ${esc(data.user.firstName)}` : ''}.<br class="today-hero__break"> ${weekTotal
            ? `<span class="accent">${weekTotal} ${weekTotal === 1 ? 'Job' : 'Jobs'}</span> this week.`
            : `<span class="accent">No jobs</span> this week.`}
        </h1>
        <button class="cta cta--primary hero-cta" type="button" data-action="add-appointment"
          aria-haspopup="dialog" aria-controls="booking-sheet">
          <span class="cta__label">New appointment</span>
          <span class="cta__icon">${plusIcon}</span>
        </button>
      </div>
      <div class="stat-bar" data-part="stat-bar">
        <img class="stat-bar__edge" src="assets/images/hero-footer.svg" width="390" height="32" alt="">
        <ul class="stat-bar__grid">
          <li class="stat"><strong class="stat__value">${formatMoney(s.bookedTodayCents)}</strong><span class="stat__label">Booked Today</span></li>
          <li class="stat"><strong class="stat__value">${numberWord(s.requests.length)}</strong><span class="stat__label">New ${s.requests.length === 1 ? 'Request' : 'Requests'}</span></li>
          <li class="stat"><strong class="stat__value stat__value--soft">${formatMoney(s.bookedWeekCents)}</strong><span class="stat__label">This Week</span></li>
        </ul>
      </div>
    </section>

    ${dataNote(data) ? `<div class="section section--note">${dataNote(data)}</div>` : ''}

    ${next ? nextUp(next, now) : ''}


    ${s.coverage.length ? `
    <div class="section section--tight">
      <a class="alert-card alert-card--danger" href="${s.coverage.length === 1 ? jobHref(s.coverage[0], now) : '#jobs/coverage'}" data-part="coverage-alert">
        <span class="icon-box">${icon('alert-triangle-amber', 'Emergency')}</span>
        <span class="alert-card__body">
          <span class="alert-card__title truncate">[${s.coverage.length}] Needs coverage</span>
          <span class="alert-card__text">A technician called out: ${esc(s.coverage.map((j) => `${j.clientName}, ${shortTime(j.start)}`).join(' · '))}. Reassign or reschedule.</span>
        </span>
        <span class="icon-box">${icon('chevron-right')}</span>
      </a>
    </div>` : ''}

    ${s.lowMaterials.length ? `
    <div class="section section--tight">
      <a class="alert-card" href="#app-settings/inventory" data-part="materials-alert">
        <span class="icon-box">${icon('alert-triangle-amber', 'Warning')}</span>
        <span class="alert-card__body">
          <span class="alert-card__title truncate">[${s.lowMaterials.length}] Materials Low</span>
          <span class="alert-card__text">${esc(s.lowMaterials.map((m) => m.name).join(', '))}.</span>
        </span>
        <span class="icon-box">${icon('chevron-right')}</span>
      </a>
    </div>` : ''}

    ${coming.length ? `
    <section class="section coming-head" aria-labelledby="coming-title">
      <h2 class="section__title" id="coming-title">${allToday ? 'Later Today' : 'Coming Up'}</h2>
    </section>
    ${dayList(coming, now)}
    ${more > 0 ? `<div class="section"><a class="btn coming-more" href="#jobs/scheduled">All scheduled · ${more} more</a></div>` : ''}` : ''}

    <section class="section section--last" aria-labelledby="todo-title">
      <h2 class="section__title" id="todo-title">To-Do List</h2>
      <ul class="todo-grid">
        ${todoCard(s.requests.length, s.requests.length === 1 ? 'Request' : 'Requests', 'Confirm the booking', '#jobs/requests')}
        ${todoCard(s.confirmed.length, 'Confirmed', 'Booked, not done yet', s.todayJobs.some((j) => j.status === 'confirmed' || j.status === 'in_progress') ? '#jobs/today' : '#jobs/scheduled')}
        ${todoCard(s.unpaid.length, 'Unpaid', 'Done, not paid yet', '#jobs/unpaid')}
      </ul>
    </section>

    <div class="section section--end">
      <button class="cta cta--danger" type="button" data-action="call-out-sick">
        <span class="cta__label">Call Out Sick</span>
        <span class="cta__icon">${icon('alert-triangle-dark')}</span>
      </button>
    </div>`;
}

function nextUp(job, now) {
  const { time, meridiem } = clockParts(job.start);
  const a = job.address;
  const addOns = job.addOns.length ? ` + [${job.addOns.join(', ')}]` : '';
  const day = dayName(job.start, now);
  const label = job.start <= now
    ? `On now · until ${shortTime(job.end)}`
    : `Next up · ${day === 'today' ? '' : `${day.replace(/^on /, '')} `}${time} ${meridiem}`;
  return `
    <section class="next-up" aria-labelledby="next-up-client">
      <article class="next-up__card" data-part="next-up">
        <div class="next-up__head">
          <div class="next-up__who">
            <p class="eyebrow">${esc(label)}</p>
            <h2 class="next-up__client" id="next-up-client">${esc(job.clientName)}</h2>
            <p class="next-up__vehicle">${esc(job.vehicle + addOns)}</p>
          </div>
          <p class="next-up__price">${formatMoney(job.priceCents)}</p>
        </div>
        <a class="address-link" ${mapsAttrs(mapsAddress(a))}
          aria-label="Directions to ${esc(mapsAddress(a))} (opens maps)">
          <span class="address-link__map">${icon('map-01')}</span>
          <span class="address-link__text">
            <span class="address-link__street">${esc(a.line1)}</span>
            <span class="address-link__city">${esc(cityLine(a) || 'Tap for directions')}</span>
          </span>
          <span class="icon-box">${icon('arrow-up-right-light')}</span>
        </a>
        <a class="cta cta--primary" href="${jobHref(job, now)}">
          <span class="cta__label">Open Job</span>
          <span class="cta__icon">${icon('arrow-up-right-dark')}</span>
        </a>
      </article>
    </section>`;
}

function jobRow(job, now, { focusId = null, flags = false, swipe = false } = {}) {
  const { time, meridiem } = clockParts(job.start);
  const bars = intensityRamp(Math.min(5, Math.ceil(hours(job)) + 1))
    .map((o) => `<i style="opacity:${o}"></i>`)
    .join('');
  const h = hours(job);
  const flag = flags ? jobFlag(job, now) : null;
  // Swipe left to show the bin (owners, admins and managers): see the Jobs list's swipe code.
  const bin = swipe
    ? `<button class="job-del" type="button" data-del="${esc(job.id)}" tabindex="-1" aria-hidden="true"
        aria-label="Delete ${esc(job.clientName)}'s job and client info">${ICONS.trash}</button>`
    : '';
  return `
    <li${swipe ? ' class="job-swipe"' : ''}>
      ${bin}
      <a class="job-row${job.id === focusId ? ' is-focused' : ''}" href="${jobHref(job, now)}" id="job-${esc(job.id)}"${swipe ? ' draggable="false"' : ''}>
        <span class="time-box" aria-label="${time} ${meridiem}">
          <span class="time-box__time">${time}</span>
          <span class="time-box__meridiem">${meridiem}</span>
        </span>
        <span class="job-row__info">
          <span class="job-row__client">${esc(job.clientName)}${flag ? ` <span class="job-flag job-flag--${flag.tone}">${esc(flag.text)}</span>` : ''}</span>
          <span class="job-row__meta truncate">${esc([job.vehicle, job.address.city].filter(Boolean).join(' · '))}</span>
          <span class="job-row__tag">
            <span class="truncate">${esc(`${serviceLabel(job)} · ${Number(h.toFixed(1))} ${h === 1 ? 'Hr' : 'Hrs'}`)}</span>
            <span class="job-row__bars" aria-hidden="true">${bars}</span>
          </span>
        </span>
        <span class="job-row__price">${formatMoney(job.priceCents)}</span>
      </a>
    </li>`;
}

function todoCard(count, title, hint, href) {
  return `
    <li>
      <a class="todo-card" href="${href}">
        <span class="todo-card__count">${count}</span>
        <span class="todo-card__title">${esc(title)}</span>
        <span class="todo-card__hint">${esc(hint)}</span>
      </a>
    </li>`;
}

/* ---------- Jobs tab: the same jobs the Today tab counts ---------- */

/** A page with the top bar, a heading and a line under it. */
function pageHead(data, { eyebrow, title, summary }) {
  return `
    <section class="plain-header">${topBar(data)}</section>
    <header class="section page-head">
      <p class="eyebrow">${esc(eyebrow)}</p>
      <h1 class="section__title page-head__title">${esc(title)}</h1>
      ${summary ? `<p class="page-head__summary">${esc(summary)}</p>` : ''}
      ${dataNote(data)}
    </header>`;
}

function dayList(jobs, now, opts) {
  return byDay(jobs)
    .map((day) => {
      const name = dayName(day.date, now).replace(/^on /, '');
      const date = day.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      const label = /^(today|tomorrow|yesterday)$/.test(name) ? `${name} · ${date}` : date;
      return `
        <section class="section day-group" aria-label="${esc(label)}">
          <h2 class="day-group__title">${esc(label)}
            <span class="day-group__total">${plural(day.jobs.length, 'job', 'jobs')} · ${formatMoney(day.jobs.reduce((t, j) => t + j.priceCents, 0))}</span>
          </h2>
          <ol class="job-list">${day.jobs.map((job) => jobRow(job, now, opts)).join('')}</ol>
        </section>`;
    })
    .join('');
}

const emptyState = (text) => `<div class="section"><p class="empty-state">${esc(text)}</p></div>`;

/*
 * The Jobs tab, by stage like the original: a row of stages with their counts, then the jobs
 * in the one you're on. Newest first once a job is done; soonest first before that.
 */
const LATEST_FIRST = new Set(['unpaid', 'paid', 'cancelled']);

function stageLists(data, now) {
  const lists = Object.fromEntries(JOB_STAGES.map((st) => [st.id, []]));
  data.jobs.forEach((job) => lists[jobStage(job, now)].push(job));
  LATEST_FIRST.forEach((id) => lists[id].reverse());
  return lists;
}

/** Where "#jobs" lands: whatever needs you first. */
function firstStage(lists) {
  return ['coverage', 'requests', 'waiting', 'today', 'scheduled'].find((id) => lists[id].length) ?? 'today';
}

function renderJobStage(stageId) {
  return (data, now, route) => {
    const lists = stageLists(data, now);
    const id = stageId ?? firstStage(lists);
    const stage = JOB_STAGES.find((st) => st.id === id);
    const jobs = lists[id];
    const shown = JOB_STAGES.filter((st) => !st.quiet || lists[st.id].length || st.id === id);
    const total = jobs.reduce((t, j) => t + j.priceCents, 0);
    return `
      ${pageHead(data, { eyebrow: 'Jobs', title: stage.label, summary: stage.text })}
      <nav class="section section--tight">
        <div class="cl-filters job-stages" aria-label="Stages">
          ${shown.map((st) => `<a class="cl-filter${st.id === 'coverage' ? ' cl-filter--danger' : ''}" href="#jobs/${st.id}"${st.id === id ? ' aria-current="page"' : ''}>${esc(st.label)}<span>${lists[st.id].length}</span></a>`).join('')}
        </div>
      </nav>
      ${jobs.length
        ? `${new Set(jobs.map((j) => j.start.toDateString())).size > 1 ? `<p class="section stage-total">${plural(jobs.length, 'job', 'jobs')} · ${formatMoney(total)}</p>` : ''}
          ${dayList(jobs, now, { focusId: route.itemId, flags: true, swipe: canDeleteJobs(data) })}`
        : emptyState('Nothing here right now.')}`;
  };
}

/** Keeps the stage you're on in view in the row of stages (it scrolls sideways on phones). */
function showCurrentStage(left) {
  const row = view.querySelector('.job-stages');
  const on = row?.querySelector('[aria-current]');
  if (!row || !on) return;
  if (left != null) row.scrollLeft = left;
  const a = on.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  if (a.left < r.left || a.right > r.right) row.scrollLeft += a.left - r.left - (r.width - a.width) / 2;
}

/* ---------- sign in (once the CRM is connected) ---------- */

function signInShell(inner) {
  return `
    <section class="signin" data-part="sign-in">
      <div class="signin__panel">
        <img class="signin__logo" src="assets/images/logo.svg" width="202" height="44" alt="Regen Light">
        ${inner}
      </div>
    </section>`;
}

let signInView = 'sign-in'; // or 'reset', 'reset-sent'
let signInNotice = null; // { error } or { message } from an email link
let resetEmail = '';

const checkbox = (name, label) => `
  <label class="check">
    <input class="check__input" type="checkbox" name="${name}">
    <span class="check__box" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18" focusable="false">
        <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </span>
    <span class="check__label">${esc(label)}</span>
  </label>`;

const submit = (label) => `
  <button class="cta cta--primary" type="submit">
    <span class="cta__label">${esc(label)}</span>
    <span class="cta__icon">${icon('arrow-up-right-dark')}</span>
  </button>`;

/** After an invite or "forgot password" link: choose a password before anything else. */
function renderSetPassword(kind) {
  const email = currentUser()?.email ?? '';
  return signInShell(`
    <p class="eyebrow">Team portal</p>
    <h1 class="signin__title">${kind === 'invite' ? 'Welcome' : 'New password'}</h1>
    <p class="signin__text">${kind === 'invite'
      ? `Choose a password to finish setting up your account${email ? ` for ${esc(email)}` : ''}.`
      : `Choose a new password${email ? ` for ${esc(email)}` : ''}.`}</p>
    <form class="signin__form" data-form="set-password" novalidate>
      <input type="email" name="username" value="${esc(email)}" autocomplete="username" hidden>
      <label class="field">
        <span class="field__label">Password</span>
        <input class="field__input" type="password" name="password" autocomplete="new-password" required>
        <span class="field__hint">At least ${MIN_PASSWORD} characters.</span>
      </label>
      <label class="field">
        <span class="field__label">Password again</span>
        <input class="field__input" type="password" name="confirm" autocomplete="new-password" required>
      </label>
      ${checkbox('remember', `Remember me for ${REMEMBER_DAYS} days`)}
      <p class="signin__error" role="alert" hidden></p>
      ${submit('Save password')}
    </form>`);
}

function renderSignIn(data) {
  if (data.mode === 'not-staff') {
    return signInShell(`
      <p class="eyebrow">Team portal</p>
      <h1 class="signin__title">${data.removed ? 'Access turned off' : 'Not on the team yet'}</h1>
      <p class="signin__text">${data.removed
        ? `Your access to the CRM (${esc(data.account?.email ?? 'this account')}) has been turned off. Ask the owner if that’s a mistake.`
        : `You’re signed in as ${esc(data.account?.email ?? 'this account')}, but it hasn’t been added to the team. Ask the owner to invite you.`}</p>
      <button class="cta cta--primary" type="button" data-action="sign-out">
        <span class="cta__label">Sign out</span>
        <span class="cta__icon">${icon('arrow-up-right-dark')}</span>
      </button>`);
  }
  const notice = signInNotice?.error
    ? `<p class="signin__error" role="alert">${esc(signInNotice.error)}</p>`
    : signInNotice?.message
      ? `<p class="signin__note" role="status">${esc(signInNotice.message)}</p>`
      : '';
  if (signInView === 'reset-sent') {
    return signInShell(`
      <p class="eyebrow">Team portal</p>
      <h1 class="signin__title">Check your email</h1>
      <p class="signin__text">If ${esc(resetEmail)} is on the team, a link to set a new password is on its way.
        It can take a minute; check spam too.</p>
      <button class="cta cta--primary" type="button" data-action="back-to-sign-in">
        <span class="cta__label">Back to sign in</span>
        <span class="cta__icon">${icon('arrow-up-right-dark')}</span>
      </button>`);
  }
  if (signInView === 'reset') {
    return signInShell(`
      <p class="eyebrow">Team portal</p>
      <h1 class="signin__title">Forgot password</h1>
      <p class="signin__text">Enter your email and we’ll send a link to set a new one.</p>
      <form class="signin__form" data-form="reset" novalidate>
        <label class="field">
          <span class="field__label">Email</span>
          <input class="field__input" type="email" name="email" autocomplete="username" inputmode="email"
            autocapitalize="off" spellcheck="false" value="${esc(resetEmail)}" required>
        </label>
        <p class="signin__error" role="alert" hidden></p>
        ${submit('Send link')}
      </form>
      <button class="signin__link" type="button" data-action="back-to-sign-in">Back to sign in</button>`);
  }
  return signInShell(`
    <p class="eyebrow">Team portal</p>
    <h1 class="signin__title">Sign in</h1>
    ${notice}
    <form class="signin__form" data-form="sign-in" novalidate>
      <label class="field">
        <span class="field__label">Email</span>
        <input class="field__input" type="email" name="email" autocomplete="username" inputmode="email"
          autocapitalize="off" spellcheck="false" required>
      </label>
      <label class="field">
        <span class="field__label">Password</span>
        <input class="field__input" type="password" name="password" autocomplete="current-password" required>
      </label>
      <label class="check">
        <input class="check__input" type="checkbox" name="remember">
        <span class="check__box" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" focusable="false">
            <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </span>
        <span class="check__label">Remember me for ${REMEMBER_DAYS} days</span>
      </label>
      <p class="signin__error" role="alert" hidden></p>
      <button class="cta cta--primary" type="submit">
        <span class="cta__label">Sign in</span>
        <span class="cta__icon">${icon('arrow-up-right-dark')}</span>
      </button>
    </form>
    <button class="signin__link" type="button" data-action="forgot-password">Forgot password?</button>
    <p class="signin__text signin__text--small">Accounts are set up by the owner: you’ll get an email invite.</p>`);
}

function formProblem(form, message) {
  const error = form.querySelector('.signin__error');
  error.textContent = message;
  error.hidden = false;
}

function setBusy(form, label) {
  const button = form.querySelector('button[type="submit"]');
  const text = button.querySelector('.cta__label');
  const original = text.textContent;
  button.disabled = true;
  text.textContent = label;
  return () => {
    button.disabled = false;
    text.textContent = original;
  };
}

document.getElementById('view').addEventListener('submit', async (event) => {
  const reset = event.target.closest('[data-form="reset"]');
  const choose = event.target.closest('[data-form="set-password"]');
  if (reset) {
    event.preventDefault();
    const email = reset.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return formProblem(reset, 'Enter the email you sign in with.');
    const done = setBusy(reset, 'Sending…');
    const problem = await sendPasswordReset(email);
    done();
    if (problem) return formProblem(reset, problem);
    resetEmail = email;
    signInView = 'reset-sent';
    render();
    return;
  }
  if (choose) {
    event.preventDefault();
    if (choose.password.value.length < MIN_PASSWORD) return formProblem(choose, `Use at least ${MIN_PASSWORD} characters.`);
    if (choose.password.value !== choose.confirm.value) return formProblem(choose, 'The passwords don’t match.');
    const done = setBusy(choose, 'Saving…');
    const problem = await setPassword(choose.password.value);
    if (problem) {
      done();
      return formProblem(choose, problem);
    }
    if (choose.remember.checked) rememberSession();
    location.hash = '#today';
    await refresh();
    showToast('Password saved. You’re all set.');
    window.scrollTo(0, 0);
    return;
  }
  const form = event.target.closest('[data-form="sign-in"]');
  if (!form) return;
  event.preventDefault();
  const email = form.email.value.trim();
  const password = form.password.value;
  const error = form.querySelector('.signin__error');
  const button = form.querySelector('button[type="submit"]');
  if (!email || !password) {
    error.textContent = 'Enter your email and password.';
    error.hidden = false;
    return;
  }
  button.disabled = true;
  button.querySelector('.cta__label').textContent = 'Signing in…';
  const problem = await signIn(email, password, form.remember.checked);
  if (problem) {
    error.textContent = problem;
    error.hidden = false;
    button.disabled = false;
    button.querySelector('.cta__label').textContent = 'Sign in';
    form.password.select();
    return;
  }
  signInNotice = null;
  // The lime swipe-up, with the app drawn underneath it.
  await swipeUp({
    ...welcomeWords(),
    covered: async () => {
      await refresh();
      revealActiveTab();
      window.scrollTo(0, 0);
    },
  });
});

/** The words on the swipe-up when you sign in or open the app. */
function welcomeWords() {
  const hour = new Date().getHours();
  return {
    tag: 'Regen Light',
    big: hour < 12 ? 'Good<br>morning' : hour < 17 ? 'Good<br>afternoon' : 'Good<br>evening',
    sub: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
  };
}

/* ---------- other tabs (not designed yet) ---------- */

function renderPlaceholder(data, title, parent = '') {
  return `
    <section class="plain-header">${topBar(data)}</section>
    <section class="section placeholder">
      ${parent ? `<p class="eyebrow">${esc(parent)}</p>` : ''}
      <h1 class="section__title placeholder__title">${esc(title)}</h1>
      <p class="placeholder__text">This ${parent ? 'section' : 'tab'} hasn’t been designed yet.</p>
      <a class="cta cta--primary" href="#today">
        <span class="cta__label">Back to Today</span>
        <span class="cta__icon">${icon('arrow-up-right-dark')}</span>
      </a>
    </section>`;
}

/* ---------- router ---------- */

/*
 * Screens that exist, by "tab" or "tab/section" (see scripts/nav.js). Anything in the nav
 * without an entry here shows the "not designed yet" page, so new sections work right away.
 * Each gets (data, now, route); route.itemId is a third part, e.g. "#jobs/today/1042".
 */
const VIEWS = {
  today: renderToday,
  jobs: renderJobStage(null),
  ...Object.fromEntries(JOB_STAGES.map((st) => [`jobs/${st.id}`, renderJobStage(st.id)])),
};

/*
 * Screens that load and save their own records (settings, team, profile). Each has
 * head(data) for the page heading and mount(element, data, ctx) to fill in the rest.
 */
const PAGES = {
  ...SETTINGS_PAGES,
  ...CLIENT_PAGES,
  ...MONEY_PAGES,
  'app-settings/team': teamPage,
  marketing: marketingPage,
  'marketing/email': marketingPage,
  'marketing/gallery': galleryPage,
  profile: profilePage,
};

/** Opening one thing inside a tab ("#jobs/today/1042", "#clients/customers/<id>"). */
const ITEM_PAGES = { jobs: jobPage, clients: clientPage };

const view = document.getElementById('view');
dragScroll(view, '.job-stages'); // a mouse can drag the row of stages sideways
let shownHtml = '';
let shownKey = '';

/** Draws the current screen from the data already loaded. Returns true if anything changed. */
function render() {
  const data = currentData();
  if (!data) return false;
  // Connected but not signed in (or not on the team): only the sign-in screen. Straight from
  // an invite or reset link: only "choose a password".
  const choosing = data.mode === 'live' && passwordNeeded();
  const locked = data.mode === 'signed-out' || data.mode === 'not-staff' || Boolean(choosing);
  document.body.classList.toggle('is-locked', locked);
  if (locked) {
    document.title = `${choosing ? 'Set your password' : 'Sign in'} · Regen Light`;
    const html = choosing ? renderSetPassword(choosing) : renderSignIn(data);
    if (html === shownHtml) return false;
    shownHtml = html;
    shownKey = '';
    view.innerHTML = html;
    // Mouse and keyboard: start in the email box. Phones: no, focusing scrolls the page and
    // pops up the keyboard before you've even looked at the screen.
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      view.querySelector('input')?.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
    return true;
  }
  // A Settings page that moved into a section's tabs: open it where it is now.
  const [, oldSection, ...rest] = location.hash.split('/');
  if (location.hash.startsWith('#app-settings/') && MOVED_SETTINGS[oldSection]) {
    history.replaceState(null, '', `#app-settings/${MOVED_SETTINGS[oldSection]}${rest.length ? `/${rest.join('/')}` : ''}`);
  }
  const { tab, section } = routeFromHash(location.hash);
  const itemId = decodeURIComponent(location.hash.replace(/^#/, '').split('/')[2] ?? '') || null;
  const key = section ? `${tab.id}/${section.id}` : tab.id;
  // Don't redraw over a form with unsaved changes (the data refreshes every minute).
  const page = (itemId && ITEM_PAGES[tab.id]) || PAGES[key];
  const screen = page ? null : VIEWS[key];
  const shown = itemId ? `${key}/${itemId}` : key; // a Settings tab, or one job or client
  if (shown === shownKey && view.querySelector('form[data-dirty]')) return false;
  const headInfo = page?.head(data);
  const html = page
    ? `${headInfo ? pageHead(data, headInfo) : `<section class="plain-header">${topBar(data)}</section>`}<div class="page-body" data-page="${esc(shown)}"></div>`
    : screen
      ? screen(data, new Date(), { tab, section, itemId })
      : section
        ? renderPlaceholder(data, section.label, tab.label)
        : renderPlaceholder(data, tab.label);
  document.title = `${section ? `${section.label} · ` : ''}${tab.label} · Regen Light`;
  markCurrentNav(tab, section);
  renderSidebarUser(data);
  if (html === shownHtml && shown === shownKey) return false;
  shownHtml = html;
  shownKey = shown;
  const stagesLeft = view.querySelector('.job-stages')?.scrollLeft;
  view.innerHTML = html;
  showCurrentStage(stagesLeft);
  page?.mount(view.querySelector('.page-body'), data, { toast: showToast, refresh, route: { tab, section, itemId } });
  return true;
}

/** Reads the data again and redraws if anything (or the time of day) changed it. */
async function refresh() {
  await load();
  render();
}

/* ---------- nav: built from scripts/nav.js ---------- */

const chevron = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
  <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function navItem(tab) {
  const link = `
    <a class="tabbar__item" href="#${tab.id}" data-tab="${tab.id}">
      <span class="tabbar__icon tabbar__icon--${tab.icon}" aria-hidden="true"></span>
      <span class="tabbar__label">${esc(tab.label)}</span>
    </a>`;
  if (!tab.sections?.length || tab.pageTabs) return `<div class="tabbar__group">${link}</div>`;
  return `
    <div class="tabbar__group has-sections" data-group="${tab.id}">
      ${link}
      <button class="tabbar__toggle" type="button" aria-expanded="false" aria-controls="nav-${tab.id}"
        aria-label="${esc(tab.label)} sections">${chevron}</button>
      <ul class="tabbar__sections" id="nav-${tab.id}" hidden>
        ${tab.sections
          .filter((s) => !s.quiet)
          .map((s) => `<li><a class="tabbar__section" href="#${tab.id}/${s.id}" data-section="${tab.id}/${s.id}">${esc(s.label)}</a></li>`)
          .join('')}
      </ul>
    </div>`;
}

const scrollerEl = document.querySelector('.tabbar__scroller');
scrollerEl.innerHTML = NAV.map(navItem).join('');
const tabLinks = scrollerEl.querySelectorAll('[data-tab]');
const sectionLinks = scrollerEl.querySelectorAll('[data-section]');

/** Opens one tab's drop-down (or none) and closes the rest, so the side bar stays short. */
function openOnlyGroup(target) {
  scrollerEl.querySelectorAll('.tabbar__group.has-sections').forEach((group) => {
    const open = group === target;
    group.classList.toggle('is-open', open);
    group.querySelector('.tabbar__toggle').setAttribute('aria-expanded', String(open));
    group.querySelector('.tabbar__sections').hidden = !open;
  });
}

// Desktop: the arrow opens or closes a tab's sections; the tab you're on opens by itself.
scrollerEl.addEventListener('click', (event) => {
  const toggle = event.target.closest('.tabbar__toggle');
  if (!toggle) return;
  const group = toggle.closest('.tabbar__group');
  openOnlyGroup(group.classList.contains('is-open') ? null : group);
});

function markCurrentNav(tab, section) {
  tabLinks.forEach((link) => {
    if (link.dataset.tab === tab.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const key = section ? `${tab.id}/${section.id}` : null;
  sectionLinks.forEach((link) => {
    if (link.dataset.section === key) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  openOnlyGroup(scrollerEl.querySelector(`[data-group="${tab.id}"]`));
}

/* Desktop side bar footer: who's signed in and unread notifications. */
function renderSidebarUser(data) {
  // Tabs only the owner and admins use (Marketing).
  NAV.filter((t) => t.adminOnly).forEach((t) => {
    scrollerEl.querySelectorAll(`[data-tab="${t.id}"]`).forEach((link) => {
      const group = link.closest('.tabbar__group') ?? link;
      if (group.hidden === !data.user.isAdmin) return;
      group.hidden = !data.user.isAdmin;
      // After this script has finished loading (the tab bar's helpers are defined below).
      requestAnimationFrame(() => {
        layoutTabbar();
        updateTabbarFades();
      });
    });
  });
  const unread = data.unreadNotifications;
  const photo = document.querySelector('[data-user="initials"]');
  const inner = data.user.avatarUrl ? `<img class="avatar__img" src="${esc(data.user.avatarUrl)}" alt="">` : esc(data.user.initials);
  if (photo.innerHTML !== inner) photo.innerHTML = inner;
  document.querySelector('[data-user="name"]').textContent = data.user.firstName;
  const badge = document.querySelector('[data-user="unread"]');
  badge.hidden = !unread;
  badge.textContent = unread > 9 ? '9+' : String(unread);
  badge.closest('button').setAttribute('aria-label', `Notifications${unread ? `, ${unread} unread` : ''}`);
}

/* ---------- tab bar: drag to scroll + edge fades ---------- */

const tabbar = document.querySelector('.tabbar');
const scroller = tabbar.querySelector('.tabbar__scroller');

/**
 * If the tabs can't all fit at their minimum width, switch to swipe mode and size the tabs so
 * the last visible one is cut in half: a cue that the row scrolls.
 */
const sidebarQuery = window.matchMedia('(min-width: 1024px)');

function layoutTabbar() {
  // On desktop the nav is a side bar: tabs stack, so there is nothing to swipe.
  if (sidebarQuery.matches) {
    scroller.classList.remove('is-overflowing');
    scroller.style.removeProperty('--pl-nav-item-w');
    return;
  }
  const items = scroller.querySelectorAll('.tabbar__group:not([hidden]) .tabbar__item');
  const style = getComputedStyle(scroller);
  const available = scroller.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const min = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pl-nav-item-min')) || 72;
  const overflowing = items.length * min > available + 0.5;
  scroller.classList.toggle('is-overflowing', overflowing);
  if (overflowing) {
    const whole = Math.max(1, Math.floor(available / min - 0.5));
    scroller.style.setProperty('--pl-nav-item-w', `${available / (whole + 0.5)}px`);
  } else {
    scroller.style.removeProperty('--pl-nav-item-w');
  }
}

function updateTabbarFades() {
  const max = scroller.scrollWidth - scroller.clientWidth;
  tabbar.classList.toggle('has-more-left', scroller.scrollLeft > 2);
  tabbar.classList.toggle('has-more-right', scroller.scrollLeft < max - 2);
}

/**
 * Slides the tab row sideways so the current tab is visible (only matters when the row
 * swipes). Sets the row's own scrollLeft: never scrollIntoView, which on iPhone Safari also
 * scrolls the page whenever the toolbar shows or hides, hiding the top of the screen.
 */
function revealActiveTab() {
  const active = scroller.querySelector('.tabbar__item[aria-current="page"]');
  const max = scroller.scrollWidth - scroller.clientWidth;
  if (!active || max <= 1) return;
  const left = active.offsetLeft; // the row is the offset parent (position: relative)
  const right = left + active.offsetWidth;
  const pad = parseFloat(getComputedStyle(scroller).paddingLeft) || 0;
  if (left - pad < scroller.scrollLeft) scroller.scrollLeft = left - pad;
  else if (right + pad > scroller.scrollLeft + scroller.clientWidth) {
    scroller.scrollLeft = right + pad - scroller.clientWidth;
  }
}

// Touch and trackpads scroll natively; this adds click-and-drag for a mouse.
let drag = null;
let suppressClick = false;
scroller.addEventListener('pointerdown', (event) => {
  suppressClick = false;
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  if (scroller.scrollWidth <= scroller.clientWidth) return;
  drag = { x: event.clientX, left: scroller.scrollLeft, moved: false };
});
window.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const dx = event.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) < 5) return;
  drag.moved = true;
  scroller.classList.add('is-dragging');
  scroller.scrollLeft = drag.left - dx;
});
window.addEventListener('pointerup', () => {
  if (!drag) return;
  suppressClick = drag.moved; // the click that ends a drag shouldn't switch tabs
  drag = null;
  scroller.classList.remove('is-dragging');
});
scroller.addEventListener('click', (event) => {
  if (!suppressClick) return;
  suppressClick = false;
  event.preventDefault();
  event.stopPropagation();
}, true);
scroller.addEventListener('dragstart', (event) => event.preventDefault());
scroller.addEventListener('scroll', updateTabbarFades, { passive: true });
const tabbarObserver = new ResizeObserver(() => {
  layoutTabbar();
  updateTabbarFades();
  revealActiveTab();
});
tabbarObserver.observe(scroller);

/* ---------- actions ---------- */

const toast = document.getElementById('toast');
let toastTimer;
/**
 * Only problems pop up: something didn't save or can't be done yet ('error'). "Saved",
 * "Booked" and other all-good confirmations don't show; the screen itself shows the change.
 */
function showToast(message, kind) {
  if (kind !== 'error' || !message) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 3500);
}

// Buttons in the page and in the desktop side bar share these actions.
function handleAction(event) {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  if (action === 'add-appointment') {
    openBooking();
  } else if (action === 'call-out-sick') {
    sickDialog.showModal();
  } else if (action === 'notifications') {
    showToast('Notifications are coming soon.');
  } else if (action === 'profile') {
    location.hash = '#profile';
  } else if (action === 'sign-out') {
    if (currentData()?.mode !== 'live') signOutAndRefresh();
    else ask({ title: 'Sign out?', text: 'You’ll need your email and password to get back in on this device.', yes: 'Sign out', no: 'Stay signed in', tone: 'plain' }).then((yes) => yes && signOutAndRefresh());
  } else if (action === 'forgot-password') {
    resetEmail = view.querySelector('[name="email"]')?.value.trim() ?? '';
    signInView = 'reset';
    render();
  } else if (action === 'back-to-sign-in') {
    signInView = 'sign-in';
    render();
  }
}
view.addEventListener('click', handleAction);

/* ---------- Jobs list: swipe a job left to show the bin, tap the bin to delete it ---------- */

const BIN = 88; // how far the row slides open (the bin's width)
let swiping = null; // { li, row, x, y, from, dx, dragging }
let swipedAt = 0; // a swipe ends in a click on the row: ignore it

function setOpen(li, open) {
  if (!li) return;
  li.classList.toggle('is-open', open);
  li.querySelector('.job-row').style.transform = open ? `translateX(-${BIN}px)` : '';
  const bin = li.querySelector('.job-del');
  bin.tabIndex = open ? 0 : -1;
  bin.setAttribute('aria-hidden', String(!open));
}
const closeSwiped = (except) =>
  view.querySelectorAll('.job-swipe.is-open').forEach((li) => li !== except && setOpen(li, false));

view.addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.job-swipe .job-row');
  if (!row || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const li = row.parentElement;
  closeSwiped(li);
  swiping = { li, row, x: e.clientX, y: e.clientY, from: li.classList.contains('is-open') ? -BIN : 0, dx: 0, dragging: false, id: e.pointerId };
});
view.addEventListener('pointermove', (e) => {
  const s = swiping;
  if (!s || e.pointerId !== s.id) return;
  const dx = e.clientX - s.x;
  const dy = e.clientY - s.y;
  if (!s.dragging) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swiping = null; return; } // scrolling
    if (Math.abs(dx) < 8) return;
    s.dragging = true;
    s.li.classList.add('is-dragging');
    s.row.setPointerCapture?.(e.pointerId);
  }
  // Past the bin it gets heavy, so it doesn't fly off the screen.
  let to = s.from + dx;
  if (to < -BIN) to = -BIN + (to + BIN) / 3;
  s.dx = Math.min(0, to);
  s.row.style.transform = `translateX(${s.dx}px)`;
});
const endSwipe = (e) => {
  const s = swiping;
  if (!s || e.pointerId !== s.id) return;
  swiping = null;
  if (!s.dragging) return;
  swipedAt = Date.now();
  s.li.classList.remove('is-dragging');
  setOpen(s.li, s.dx < -BIN / 2);
};
view.addEventListener('pointerup', endSwipe);
view.addEventListener('pointercancel', endSwipe);

view.addEventListener('click', async (e) => {
  const row = e.target.closest('.job-swipe .job-row');
  // A drag isn't a tap, and tapping an open row closes it instead of opening the job.
  if (row && (Date.now() - swipedAt < 400 || row.parentElement.classList.contains('is-open'))) {
    e.preventDefault();
    if (Date.now() - swipedAt >= 400) setOpen(row.parentElement, false);
    return;
  }
  const bin = e.target.closest('.job-del');
  if (!bin) {
    closeSwiped();
    return;
  }
  const li = bin.closest('.job-swipe');
  const job = currentData()?.jobs.find((j) => j.id === bin.dataset.del);
  if (!job || li.classList.contains('is-deleting')) return;
  li.classList.add('is-deleting');
  try {
    const { clientDeleted } = await deleteJob(job.id);
    showToast(clientDeleted ? `${job.clientName}'s job and client info deleted.` : `Job deleted. ${job.clientName} has other jobs, so their client info stays.`);
    render();
  } catch (error) {
    li.classList.remove('is-deleting');
    setOpen(li, false);
    showToast(error.message || 'Couldn’t delete the job. Try again.', 'error');
  }
});
// Swiped open on a keyboard? Escape closes it.
view.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSwiped();
});

async function signOutAndRefresh() {
  await signOut();
  location.hash = '#today';
  await refresh();
}
document.querySelector('.sidebar-footer').addEventListener('click', handleAction);

const sickDialog = document.getElementById('sick-dialog');
sickDialog.addEventListener('close', () => {
  if (sickDialog.returnValue === 'confirm') {
    // TODO: wire to the timesheets/availability API (docs/brain/09) once the backend exists.
    showToast('Demo only: call-out isn’t connected to scheduling yet.');
  }
});

/* ---------- "+" add appointment: the website's booking form, inside the CRM ---------- */

const bookingSheet = document.getElementById('booking-sheet');
const bookingRoot = document.getElementById('booking-root');
let bookingForm = null;
let bookingLoad = null;
let lastBooking = null;

let bookingToken = null;

function loadBookingForm() {
  // Signed-in staff book as staff (marked "crm", short notice allowed). The sign-in token is
  // renewed hourly, so a form made with an older one is made again.
  const token = currentData()?.token ?? null;
  if (bookingForm && token !== bookingToken) {
    bookingForm.unmount();
    bookingForm = null;
    bookingLoad = null;
  }
  bookingToken = token;
  // Loaded on first use only (React + the form are ~95 KB gzipped).
  // The Google key for address lookup is set in Settings → Booking.
  bookingLoad ??= Promise.all([
    import('../vendor/booking-form.js'),
    getBusiness(currentData() ?? {}).then((b) => b.googleKey || config.googleApiKey, () => config.googleApiKey),
  ])
    .then(([{ mountBookingForm }, googleApiKey]) => {
      bookingRoot.textContent = '';
      bookingForm = mountBookingForm(bookingRoot, {
        crmUrl: config.crmUrl,
        crmKey: config.crmKey,
        crmMode: config.crmMode,
        authToken: token ?? undefined,
        timezone: config.timezone,
        googleApiKey,
        submitUrl: config.submitUrl,
        onBooked: (result) => {
          lastBooking = result;
        },
        onReview: (info, send) => openWho(info, send),
      });
    })
    .catch(() => {
      bookingLoad = null;
      bookingRoot.innerHTML =
        '<p class="sheet__status error-box" role="alert">Couldn’t load the booking form. Check your connection and try again.</p>';
    });
  return bookingLoad;
}

/* After the client's details: "Who's going?", then slide to book. Saved as a confirmed
   appointment with that person on it (not a request), and the client gets their email. */
const bookingWho = document.getElementById('booking-who');
let review = null; // { info, send, rows, pick, busy }
const firstOf = (r) => r?.first_name || (r?.name || '').trim().split(/\s+/)[0] || 'They';

function showWho(on) {
  bookingWho.hidden = !on;
  bookingRoot.hidden = on;
}

function closeWho() {
  review = null;
  showWho(false);
  bookingWho.textContent = '';
}

function loadWho() {
  const r = review;
  r.rows = null;
  const d = currentData();
  getStaffAvailability(d, new Date(r.info.slotStart), r.info.minutes)
    .then((rows) => rows)
    .catch(() => (d?.team ?? []).map((m) => ({ ...m, status: 'available', detail: 'Couldn’t check their schedule' })))
    .then((rows) => {
      if (review !== r) return;
      r.rows = rows;
      // Only one person free: they're picked already.
      const free = rows.filter((x) => x.status === 'available');
      if (!free.some((x) => x.user_id === r.pick)) r.pick = free.length === 1 ? free[0].user_id : null;
      rows.forEach((m) => {
        if (!m.avatar_path || faces.has(m.user_id)) return;
        faces.set(m.user_id, null);
        photoUrl(m.avatar_path)
          .then((url) => {
            if (!url) return;
            faces.set(m.user_id, url);
            if (review === r) drawWho();
          })
          .catch(() => {});
      });
      drawWho();
    });
}

function openWho(info, send) {
  review = { info, send, rows: null, pick: null, busy: false };
  showWho(true);
  drawWho();
  bookingWho.scrollTop = 0;
  loadWho();
}

function drawWho() {
  const r = review;
  if (!r) return;
  const start = new Date(r.info.slotStart);
  const hours = Math.round((r.info.minutes / 60) * 10) / 10;
  const free = r.rows ? r.rows.filter((x) => x.status === 'available').length : null;
  const pick = r.rows?.find((x) => x.user_id === r.pick && x.status === 'available') ?? null;
  const nobody = r.rows && !free;
  const locked = r.busy ? 'Booking…' : !r.rows ? 'Checking who’s free…' : nobody ? 'Nobody’s free then' : 'Pick who’s going first';
  const focused = document.activeElement?.closest?.('.who__row')?.dataset.user;
  bookingWho.innerHTML = `
    <div class="booking-who__scroll">
      <section class="jd-card">
        <div class="jd-card__head"><p class="eyebrow">New appointment</p><span class="jd-muted">${hours}-hour block</span></div>
        <p class="jd-big">${esc(shortDay(start))} · ${esc(clock(start))}</p>
        <p class="jd-sub"><b>${esc(r.info.name)}</b>${r.info.vehicle ? ` · ${esc(r.info.vehicle)}` : ''}</p>
      </section>
      <section class="jd-who">
        <div class="jd-card__head"><h2 class="jd-h2">Who’s going?</h2>${r.rows ? `<span class="jd-muted">${free} of ${r.rows.length} free</span>` : ''}</div>
        ${picker(r.rows, pick, currentData()?.user?.id, hours)}
        ${nobody ? `<p class="jd-warn">${ICONS.alert}<span>Nobody’s free for this block. Go back and pick another time.</span></p>` : ''}
      </section>
    </div>
    <div class="booking-who__foot">
      ${slider('book', 'Slide to book', { ready: Boolean(pick) && !r.busy, lockedText: locked, aria: `Book ${shortDay(start)} at ${clock(start)}` })}
      <button class="jd-ghost" type="button" data-who="back"${r.busy ? ' disabled' : ''}>${ICONS.back}<span>Back</span></button>
    </div>`;
  if (focused) bookingWho.querySelector(`.who__row[data-user="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  bindWhoSwipe();
}

// Drag the thumb to the end to book (a keyboard press asks first), like the Open Job page.
function bindWhoSwipe() {
  const track = bookingWho.querySelector('[data-swipe]:not(.is-locked)');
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
      bookWho();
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
    ask({ title: `${label}?`, yes: label.split(' ')[0], no: 'Go back', tone: 'plain' }).then((yes) => yes && bookWho());
  });
}

async function bookWho() {
  const r = review;
  const pick = r?.rows?.find((x) => x.user_id === r.pick && x.status === 'available');
  if (!r || r.busy || !pick) return;
  r.busy = true;
  drawWho();
  let res;
  try {
    res = await r.send({ assignedTo: pick.user_id });
  } catch {
    res = { ok: false, error: 'failed' };
  }
  r.busy = false;
  if (review !== r) return;
  if (!res?.ok) {
    if (res?.error === 'slot_taken') {
      closeWho(); // the form is back on the times, with fresh ones
      showToast('That time was just taken. Pick another time.', 'error');
    } else if (res?.error === 'tech_unavailable') {
      showToast(`${firstOf(pick)} isn’t free then anymore. Pick someone else.`, 'error');
      r.pick = null;
      drawWho();
      loadWho();
    } else {
      drawWho();
      showToast('Couldn’t save the booking. Check the connection and try again.', 'error');
    }
    return;
  }
  const info = r.info;
  const start = new Date(info.slotStart);
  const tech = firstOf(pick);
  const client = (info.name || '').split(/\s+/)[0] || 'the client';
  await swipeUp({
    tag: 'Confirmed',
    big: 'Appointment<br>booked',
    sub: `${info.name} · ${shortDay(start)}, ${clock(start)} · ${tech} is going`,
    covered: async () => {
      lastBooking = null;
      closeWho();
      bookingSheet.close();
      bookingForm?.reset();
      await refresh(); // on Today and Jobs straight away
    },
  });
  if (res.demo) return showToast('Demo only: add the CRM URL and key in app/config.js to save bookings.', 'error');
  if (!info.email) return showToast(`Booked with ${tech}. No email on file for ${client}, so text them the time.`, 'error');
  try {
    const sent = await notifyBooking(currentData(), { id: res.id });
    if (sent?.ok || sent?.error === 'sample' || sent?.error === 'off') return;
    if (sent?.error === 'no_email') showToast(`Booked with ${tech}. No email on file for ${client}, so text them the time.`, 'error');
    else showToast(`Booked with ${tech}. The confirmation email didn’t send: ${sent?.message || 'try again later'}`, 'error');
  } catch (error) {
    showToast(`Booked with ${tech}. The confirmation email didn’t send: ${error.message || 'try again later'}`, 'error');
  }
}

bookingWho.addEventListener('click', (event) => {
  const r = review;
  if (!r || r.busy) return;
  const button = event.target.closest('[data-job="tp-pick"], [data-who]');
  if (!button) return;
  if (button.dataset.who === 'back') {
    closeWho();
    return;
  }
  const row = r.rows?.find((x) => x.user_id === button.dataset.user);
  if (!row) return;
  if (row.status !== 'available') {
    showToast(`${firstOf(row)}: ${STATUS[row.status]?.[0] ?? 'not available'}${row.detail ? ` · ${row.detail}` : ''}`, 'error');
    return;
  }
  r.pick = row.user_id;
  drawWho();
});

const bookingHold = holdSheetHeight(bookingSheet);

function openBooking() {
  bookingSheet.showModal();
  bookingHold.opened();
  loadBookingForm();
}

document.getElementById('add-appointment').addEventListener('click', openBooking);

bookingSheet.addEventListener('click', (event) => {
  if (event.target.closest('[data-sheet-close]')) bookingSheet.close();
});

bookingSheet.addEventListener('close', () => {
  if (review && !review.busy) closeWho();
  // After a booking, the next "+" starts a fresh form; otherwise a half-filled one is kept.
  if (!lastBooking) return;
  const { demo, status, when } = lastBooking;
  lastBooking = null;
  bookingForm?.reset();
  if (demo) {
    showToast('Demo only: add the CRM URL and key in app/config.js to save bookings.');
  } else {
    showToast(`${status === 'scheduled' ? 'Booked' : 'Saved'}${when ? `: ${when}` : ''}.`);
    refresh(); // show it on Today and Jobs straight away
  }
});

// Jobs: tapping from one stage to another swaps the list in place, like a filter.
const STAGE_LIST = /^#jobs(\/[a-z-]+)?$/;
const tabOf = (hash) => hash.replace(/^#/, '').split('/')[0] || 'today';
let lastHash = location.hash;

window.addEventListener('hashchange', () => {
  const fromStage = STAGE_LIST.test(lastHash) && STAGE_LIST.test(location.hash);
  const sameTab = tabOf(lastHash) === tabOf(location.hash);
  lastHash = location.hash;
  if (fromStage && !document.body.classList.contains('is-locked')) {
    render();
    revealActiveTab();
    return;
  }
  const show = () => {
    render();
    revealActiveTab();
    // A link to one job ("#jobs/today/1042") shows that job; anything else starts at the top.
    const focused = view.querySelector('.job-row.is-focused');
    if (focused) focused.scrollIntoView({ block: 'center' });
    else window.scrollTo(0, 0);
  };
  // Moving to another tab: the lime swipe-up, quick and without words. Within a tab (Money's
  // Overview to Payments, a Settings page, opening a job) the page just changes.
  if (document.body.classList.contains('is-locked') || sameTab) show();
  else wipe(show);
});

// A refresh always opens at the top of the page. Left to the browser, it puts back the old
// scroll position once the page has drawn, which hid the top bar (and the top of sign-in).
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// Read the data, then keep it current: every minute, and whenever the app comes back on screen.
// Back from an email link (invite, password reset, email change)? Sign in with it first.
// Opening the app while signed in: the swipe-up covers the screen while it loads.
const firstLoad = () => (hasSavedSession() ? swipeUp({ ...welcomeWords(), covered: refresh }) : refresh());

takeRedirect()
  .then((notice) => {
    if (notice) signInNotice = notice;
  })
  .then(firstLoad)
  .then(() => {
    // A link that worked for someone already signed in: say so on the page they land on.
    if (signInNotice && currentData()?.mode === 'live') {
      if (signInNotice.error) showToast(signInNotice.error, 'error');
      signInNotice = null;
    }
    revealActiveTab();
    const focused = view.querySelector('.job-row.is-focused');
    if (focused) focused.scrollIntoView({ block: 'center' });
    else window.scrollTo(0, 0);
  });
setInterval(refresh, 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh();
});

function hasSavedSession() {
  try {
    return Boolean(localStorage.getItem('pl.session') || sessionStorage.getItem('pl.session'));
  } catch {
    return false;
  }
}
