import { sampleToday } from './data/sample-today.js';
import { config } from '../config.js';
import { NAV, routeFromHash } from './nav.js';

/* ---------- helpers ---------- */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const numberWord = (n) => NUMBER_WORDS[n] ?? String(n);

/** Whole dollars when there are no cents; thousands separators only from $10,000 up (matches the design's "$1490"). */
function formatMoney(cents, { signed = false } = {}) {
  const abs = Math.abs(cents);
  const dollars = abs / 100;
  const text = dollars.toLocaleString('en-US', {
    minimumFractionDigits: abs % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
    useGrouping: dollars >= 10000,
  });
  const sign = cents < 0 ? '-' : signed && cents > 0 ? '+' : '';
  return `${sign}$${text}`;
}

/** "14:00" -> { time: "2:00", meridiem: "PM" } */
function splitTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return { time: `${h % 12 || 12}:${String(m).padStart(2, '0')}`, meridiem: h < 12 ? 'AM' : 'PM' };
}

/** "14:00" -> "2 PM", "09:30" -> "9:30 AM" */
function shortTime(minutes) {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Today's jobs with start/end in minutes, in order. */
function todayTimeline(jobs) {
  return jobs
    .map((job) => ({ job, start: toMinutes(job.start), end: toMinutes(job.start) + job.durationHours * 60 }))
    .sort((a, b) => a.start - b.start);
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function listJoin(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * The hero, from the next 7 days of bookings (today + 6): how many jobs, and one or two
 * sentences on how they fall: where today stands, then the days after.
 */
function weekSummary(data, now) {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = todayTimeline(data.jobs);
  const todayKey = localDate(now);
  const lastKey = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6));
  const later = (data.upcoming ?? [])
    .filter((j) => j.date > todayKey && j.date <= lastKey)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const days = [];
  later.forEach((job) => {
    const day = days.find((d) => d.date === job.date);
    if (day) day.jobs.push(job);
    else days.push({ date: job.date, jobs: [job] });
  });
  const total = today.length + later.length;

  if (!total) {
    return { total, text: 'The next 7 days are wide open. New bookings land here as soon as they come in.' };
  }

  const dayName = (date) => {
    const d = new Date(`${date}T12:00:00`);
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return localDate(d) === localDate(tomorrow) ? 'tomorrow' : `on ${d.toLocaleDateString('en-US', { weekday: 'long' })}`;
  };
  const sentences = [];

  if (today.length) {
    const wrap = `wrapping up around ${shortTime(today[today.length - 1].end)}`;
    const current = today.find((d) => d.start <= nowMin && nowMin < d.end);
    const next = today.find((d) => d.start > nowMin);
    if (current) {
      sentences.push(`On the clock with ${current.job.clientName.split(' ')[0]} in ${current.job.address.city} until ${shortTime(current.end)}, ${wrap}.`);
    } else if (next === today[0]) {
      sentences.push(`${plural(today.length, 'job', 'jobs')} today from ${shortTime(next.start)} in ${next.job.address.city}, ${wrap}.`);
    } else if (next) {
      sentences.push(`Next stop ${shortTime(next.start)} in ${next.job.address.city}, ${wrap}.`);
    } else {
      sentences.push(`Today’s ${today.length === 1 ? 'job is' : 'jobs are'} done.`);
    }
    sentences.push(days.length ? `Then ${listJoin(days.map((d) => `${d.jobs.length} ${dayName(d.date)}`))}.` : 'The rest of the week is open.');
  } else {
    const [first, ...rest] = days;
    const firstJob = first.jobs[0];
    const more = first.jobs.length > 1 ? ` (${plural(first.jobs.length, 'job', 'jobs')} that day)` : '';
    sentences.push(`Nothing on today. Next up ${dayName(first.date).replace(/^on /, '')} at ${shortTime(toMinutes(firstJob.start))} in ${firstJob.address.city}${more}.`);
    if (rest.length) sentences.push(`Then ${listJoin(rest.map((d) => `${d.jobs.length} ${dayName(d.date)}`))}.`);
  }
  return { total, text: sentences.join(' ') };
}

/** Google Maps directions through today's stops that haven't finished yet, in order. */
function routeUrl(jobs, now) {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const stops = todayTimeline(jobs)
    .filter((d) => d.end > nowMin)
    .map(({ job: { address: a } }) => `${a.line1}, ${a.city}, ${a.region} ${a.postalCode}`);
  if (!stops.length) return null;
  const params = new URLSearchParams({ api: '1', destination: stops[stops.length - 1], travelmode: 'driving' });
  if (stops.length > 1) params.set('waypoints', stops.slice(0, -1).join('|'));
  return `https://www.google.com/maps/dir/?${params}`;
}

const localDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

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

const mapsUrl = (a) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${a.line1}, ${a.city}, ${a.region} ${a.postalCode}`)}`;

const icon = (name, alt = '') =>
  `<img class="icon" src="assets/icons/${name}.svg" width="24" height="24" alt="${esc(alt)}">`;

/* ---------- shared pieces ---------- */

function topBar(data) {
  const unread = data.unreadNotifications;
  return `
    <header class="topbar" data-part="topbar">
      <a class="topbar__logo" href="#today" aria-label="Regen Light, home">
        <img src="assets/images/logo.svg" width="202" height="44" alt="">
      </a>
      <div class="topbar__actions">
        <button class="topbar__bell" type="button" data-action="notifications"
          aria-label="Notifications${unread ? `, ${unread} unread` : ''}">
          ${icon('bell-02')}
          ${unread ? `<span class="topbar__badge" aria-hidden="true">${unread > 9 ? '9+' : unread}</span>` : ''}
        </button>
        <button class="avatar" type="button" data-action="profile" aria-label="Your profile">${esc(data.user.initials)}</button>
      </div>
    </header>`;
}

/* ---------- Today tab ---------- */

function renderToday(data, now) {
  const [next, ...later] = data.jobs;
  const week = weekSummary(data, now);
  const route = routeUrl(data.jobs, now);
  const dateLabel = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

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
          ${esc(greeting(now))} ${esc(data.user.firstName)}.<br>
          ${week.total
            ? `<span class="accent">${week.total} ${week.total === 1 ? 'Job' : 'Jobs'}</span> this week.`
            : `<span class="accent">No jobs</span> this week yet.`}
        </h1>
        <p class="today-hero__sub">${esc(week.text)}</p>
        <div class="today-hero__actions">
          <a class="hero-btn hero-btn--primary" href="#jobs/upcoming">
            <span class="hero-btn__label" data-short="Schedule"><span>Open schedule</span></span>
            <span class="hero-btn__icon hero-btn__icon--arrow" aria-hidden="true"></span>
          </a>
          ${route ? `
          <a class="hero-btn hero-btn--ghost" href="${esc(route)}" target="_blank" rel="noopener">
            <span class="hero-btn__label" data-short="Route"><span>Start route</span></span>
            <span class="hero-btn__icon hero-btn__icon--map" aria-hidden="true"></span>
          </a>` : `
          <button class="hero-btn hero-btn--ghost" type="button" data-action="add-appointment">
            <span class="hero-btn__label" data-short="Book"><span>New appointment</span></span>
            <span class="hero-btn__icon hero-btn__icon--plus" aria-hidden="true"></span>
          </button>`}
        </div>
      </div>
      <div class="stat-bar" data-part="stat-bar">
        <img class="stat-bar__edge" src="assets/images/hero-footer.svg" width="390" height="32" alt="">
        <ul class="stat-bar__grid">
          <li class="stat"><strong class="stat__value">${formatMoney(data.stats.bookedTodayCents)}</strong><span class="stat__label">Booked Today</span></li>
          <li class="stat"><strong class="stat__value">${numberWord(data.stats.newRequestsToday)}</strong><span class="stat__label">New ${data.stats.newRequestsToday === 1 ? 'Request' : 'Requests'}</span></li>
          <li class="stat"><strong class="stat__value stat__value--soft">${formatMoney(data.stats.weekDeltaCents, { signed: true })}</strong><span class="stat__label">This Week</span></li>
        </ul>
      </div>
    </section>

    ${next ? nextUp(next) : ''}

    ${later.length ? `
    <section class="section" aria-labelledby="later-title">
      <h2 class="section__title" id="later-title">Later Today</h2>
      <ol class="job-list">${later.map(jobRow).join('')}</ol>
    </section>` : ''}

    ${data.lowMaterials.length ? `
    <div class="section section--tight">
      <a class="alert-card" href="#app-settings-inventory" data-part="materials-alert">
        <span class="icon-box">${icon('alert-triangle-amber', 'Warning')}</span>
        <span class="alert-card__body">
          <span class="alert-card__title truncate">[${data.lowMaterials.length}] Materials Low</span>
          <span class="alert-card__text">${esc(data.lowMaterials.join(', '))}.</span>
        </span>
        <span class="icon-box">${icon('chevron-right')}</span>
      </a>
    </div>` : ''}

    <section class="section section--last" aria-labelledby="todo-title">
      <h2 class="section__title" id="todo-title">To-Do List</h2>
      <ul class="todo-grid">
        ${todoCard(data.todo.requests, data.todo.requests === 1 ? 'Request' : 'Requests', 'Book or offer times', '#jobs-requests')}
        ${todoCard(data.todo.waiting, 'Waiting', 'On client’s time selection', '#jobs-waiting')}
        ${todoCard(data.todo.unpaid, 'Unpaid', 'Payment Link sent', '#money-unpaid')}
      </ul>
    </section>

    <div class="section section--end">
      <button class="cta cta--danger" type="button" data-action="call-out-sick">
        <span class="cta__label">Call Out Sick</span>
        <span class="cta__icon">${icon('alert-triangle-dark')}</span>
      </button>
    </div>`;
}

function nextUp(job) {
  const { time, meridiem } = splitTime(job.start);
  const a = job.address;
  const addOns = job.addOns.length ? ` + [${job.addOns.join(', ')}]` : '';
  return `
    <section class="next-up" aria-labelledby="next-up-client">
      <article class="next-up__card" data-part="next-up">
        <div class="next-up__head">
          <div class="next-up__who">
            <p class="eyebrow">Next up · ${time} ${meridiem}</p>
            <h2 class="next-up__client" id="next-up-client">${esc(job.clientName)}</h2>
            <p class="next-up__vehicle">${esc(job.vehicle + addOns)}</p>
          </div>
          <p class="next-up__price">${formatMoney(job.priceCents)}</p>
        </div>
        <a class="address-link" href="${mapsUrl(a)}" rel="noopener"
          aria-label="Directions to ${esc(`${a.line1}, ${a.city}`)} (opens maps)">
          <span class="address-link__map">${icon('map-01')}</span>
          <span class="address-link__text">
            <span class="address-link__street">${esc(a.line1)}</span>
            <span class="address-link__city">${esc(`${a.city} ${a.region}, ${a.postalCode}`)}</span>
          </span>
          <span class="icon-box">${icon('arrow-up-right-light')}</span>
        </a>
        <a class="cta cta--primary" href="#jobs-${esc(job.id)}">
          <span class="cta__label">Open Job</span>
          <span class="cta__icon">${icon('arrow-up-right-dark')}</span>
        </a>
      </article>
    </section>`;
}

function jobRow(job) {
  const { time, meridiem } = splitTime(job.start);
  const bars = intensityRamp(job.intensity)
    .map((o) => `<i style="opacity:${o}"></i>`)
    .join('');
  return `
    <li>
      <a class="job-row" href="#jobs-${esc(job.id)}">
        <span class="time-box" aria-label="${time} ${meridiem}">
          <span class="time-box__time">${time}</span>
          <span class="time-box__meridiem">${meridiem}</span>
        </span>
        <span class="job-row__info">
          <span class="job-row__client">${esc(job.clientName)}</span>
          <span class="job-row__meta truncate">${esc(`${job.vehicle} · ${job.address.city}`)}</span>
          <span class="job-row__tag">
            <span class="truncate">${esc(`${job.serviceLabel} · ${job.durationHours} ${job.durationHours === 1 ? 'Hr' : 'Hrs'}`)}</span>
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
 */
const VIEWS = {
  today: (data) => renderToday(data, new Date()),
};

const view = document.getElementById('view');

function render() {
  const { tab, section } = routeFromHash(location.hash);
  const data = sampleToday;
  const key = section ? `${tab.id}/${section.id}` : tab.id;
  const screen = VIEWS[key];
  view.innerHTML = screen
    ? screen(data)
    : section
      ? renderPlaceholder(data, section.label, tab.label)
      : renderPlaceholder(data, tab.label);
  document.title = `${section ? `${section.label} · ` : ''}${tab.label} · Regen Light`;
  markCurrentNav(tab, section);
  renderSidebarUser(data);
}

/* ---------- nav: built from scripts/nav.js ---------- */

const chevron = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
  <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/></svg>`;

function navItem(tab) {
  const link = `
    <a class="tabbar__item" href="#${tab.id}" data-tab="${tab.id}">
      <span class="tabbar__icon tabbar__icon--${tab.icon}" aria-hidden="true"></span>
      <span class="tabbar__label">${esc(tab.label)}</span>
    </a>`;
  if (!tab.sections?.length) return `<div class="tabbar__group">${link}</div>`;
  return `
    <div class="tabbar__group has-sections" data-group="${tab.id}">
      ${link}
      <button class="tabbar__toggle" type="button" aria-expanded="false" aria-controls="nav-${tab.id}"
        aria-label="${esc(tab.label)} sections">${chevron}</button>
      <ul class="tabbar__sections" id="nav-${tab.id}" hidden>
        ${tab.sections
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
  const unread = data.unreadNotifications;
  document.querySelector('[data-user="initials"]').textContent = data.user.initials;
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
  const items = scroller.querySelectorAll('.tabbar__item');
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

function revealActiveTab() {
  const active = scroller.querySelector('[aria-current="page"]');
  if (active && scroller.scrollWidth > scroller.clientWidth) {
    active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
function showToast(message) {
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
    showToast('Profile is coming soon.');
  }
}
view.addEventListener('click', handleAction);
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

function loadBookingForm() {
  // Loaded on first use only (React + the form are ~95 KB gzipped).
  bookingLoad ??= import('../vendor/booking-form.js')
    .then(({ mountBookingForm }) => {
      bookingRoot.textContent = '';
      bookingForm = mountBookingForm(bookingRoot, {
        crmUrl: config.crmUrl,
        crmKey: config.crmKey,
        crmMode: config.crmMode,
        timezone: config.timezone,
        googleApiKey: config.googleApiKey,
        submitUrl: config.submitUrl,
        onBooked: (result) => {
          lastBooking = result;
        },
      });
    })
    .catch(() => {
      bookingLoad = null;
      bookingRoot.innerHTML =
        '<p class="sheet__status">Couldn’t load the booking form. Check your connection and try again.</p>';
    });
  return bookingLoad;
}

function openBooking() {
  bookingSheet.showModal();
  loadBookingForm();
}

document.getElementById('add-appointment').addEventListener('click', openBooking);

bookingSheet.addEventListener('click', (event) => {
  if (event.target.closest('[data-sheet-close]')) bookingSheet.close();
});

bookingSheet.addEventListener('close', () => {
  // After a booking, the next "+" starts a fresh form; otherwise a half-filled one is kept.
  if (!lastBooking) return;
  const { demo, status, when } = lastBooking;
  lastBooking = null;
  bookingForm?.reset();
  if (demo) {
    showToast('Demo only: add the CRM URL and key in app/config.js to save bookings.');
  } else {
    showToast(`${status === 'scheduled' ? 'Booked' : 'Saved'}${when ? `: ${when}` : ''}.`);
  }
});

window.addEventListener('hashchange', () => {
  render();
  revealActiveTab();
  window.scrollTo(0, 0);
});
render();
