/**
 * Past projects: portal.regenlights.com/g (anyone), /g/card (the business card's QR code) or
 * /g/<link code> (a client before their appointment: "Hey Luis, your Pilot is next").
 *
 * Every finished job with a before/after pair, plus past projects added by hand in the CRM
 * (Marketing → Gallery), in the order set there, 4 cars a page (?p=2). Just the car and the
 * city, never names or addresses (public_gallery). A side without both photos is grayed out.
 *
 * "Get your quote" opens a booking form right here (gallery-quote.js): it lands in the CRM as
 * a request, tagged "From the gallery" or "From the business card".
 *
 * /g/sample shows made-up cars, to see the page without real ones (as a booked client);
 * /g/sample-card as someone who scanned the business card, with the quote form (nothing is sent).
 */
import { config } from '../config.js';
import { mountQuote } from './gallery-quote.js';
import { intro } from './swipeup.js';

const page = document.getElementById('page');
const base = config.crmUrl.replace(/\/+$/, '');

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

const SIDES = { driver: 'Driver side', passenger: 'Passenger side' };
const PER_PAGE = 4;

// Line icons drawn like the website's: 2px lines, rounded ends and corners.
const svg = (path, size = 20, box = '0 0 24 24') =>
  `<svg viewBox="${box}" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON = {
  arrow: svg('M6 18L18 6M18 18V6H6'),
  msg: svg('M3 5h18v13H8l-5 4z'),
  prev: svg('M15 5l-7 7 7 7'),
  next: svg('M9 5l7 7-7 7'),
};

function tokenFromUrl() {
  const fromPath = location.pathname.match(/\/g\/([A-Za-z0-9_-]+)\/?$/)?.[1];
  const fromQuery = new URLSearchParams(location.search).get('t');
  return (fromPath || fromQuery || '').trim();
}

/* ---------- reading the gallery ---------- */

const SAMPLE = (name) => `/assets/images/samples/${name}.jpg`;
function sampleGallery(client) {
  const soon = new Date(Date.now() + 4 * 3600e3);
  soon.setMinutes(0, 0, 0);
  return {
    ok: true,
    sample: true,
    hi: client ? { first_name: 'Luis', year: 2013, make: 'Ford', model: 'F-150', starts_at: soon.toISOString(), upcoming: true } : null,
    business: {
      name: 'Regen Light', phone: '7603337716', website: 'https://regenlights.com', timezone: config.timezone, booking: true,
      horizon_days: 60, prices: { standard: 14900, premium: 26900, fog: 3000 }, terms_url: 'https://regenlights.com/policies/terms_of_service',
    },
    items: [
      {
        year: 2013, make: 'Ford', model: 'F-150', city: 'Danville', cover: 'driver',
        photos: [
          { side: 'driver', kind: 'before', url: SAMPLE('f150b') },
          { side: 'driver', kind: 'after', url: SAMPLE('f150a') },
          { side: 'passenger', kind: 'before', url: SAMPLE('f150b'), mirror: true },
          { side: 'passenger', kind: 'after', url: SAMPLE('f150a'), mirror: true },
        ],
      },
      {
        year: 2007, make: 'Porsche', model: 'Cayman', city: 'San Ramon', cover: 'passenger',
        photos: [
          { side: 'passenger', kind: 'before', url: SAMPLE('boxb') },
          { side: 'passenger', kind: 'after', url: SAMPLE('boxa') },
        ],
      },
      {
        year: 2006, make: 'Mercedes-Benz', model: 'CLK 350', city: 'Dublin', cover: 'driver',
        photos: [
          { side: 'driver', kind: 'before', url: SAMPLE('clkb') },
          { side: 'driver', kind: 'after', url: SAMPLE('clka') },
        ],
      },
      {
        year: 2016, make: 'Ford', model: 'F-150', city: 'Pleasanton', cover: 'passenger',
        photos: [
          { side: 'passenger', kind: 'before', url: SAMPLE('f150b'), mirror: true },
          { side: 'passenger', kind: 'after', url: SAMPLE('f150a'), mirror: true },
        ],
      },
      {
        year: 2009, make: 'Porsche', model: 'Cayman S', city: 'Alamo', cover: 'passenger',
        photos: [
          { side: 'passenger', kind: 'before', url: SAMPLE('boxb') },
          { side: 'passenger', kind: 'after', url: SAMPLE('boxa') },
        ],
      },
    ],
  };
}

async function fetchGallery(token) {
  if (token === 'sample' || token === 'sample-card') return sampleGallery(token === 'sample');
  if (!base) return { ok: false };
  const res = await fetch(`${base}/rest/v1/rpc/public_gallery`, {
    method: 'POST',
    headers: { apikey: config.crmKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token || null }),
  });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/* The photos are private: fetched as files when a card comes near the screen. */
const blobs = new Map(); // path -> Promise<url|null>
function photoUrl(p) {
  if (p.url) return Promise.resolve(p.url);
  if (!blobs.has(p.path)) {
    blobs.set(
      p.path,
      fetch(`${base}/storage/v1/object/authenticated/job-photos/${p.path}`, { headers: { apikey: config.crmKey } })
        .then((r) => (r.ok ? r.blob() : null))
        .then((b) => (b ? URL.createObjectURL(b) : null))
        .catch(() => null),
    );
  }
  return blobs.get(p.path);
}

/* ---------- the page ---------- */

let data = null;
let pageNo = 1;
let quote = null;

const pages = () => Math.max(1, Math.ceil(data.items.length / PER_PAGE));
const pageFromUrl = () => {
  const n = Number(new URLSearchParams(location.search).get('p'));
  return Number.isInteger(n) && n >= 1 ? n : 1;
};

/** Before/after per side, and which sides have both. */
function sidesOf(item) {
  const by = {};
  (item.photos ?? []).forEach((p) => {
    (by[p.side] ??= {})[p.kind] = p;
  });
  const ready = Object.keys(SIDES).filter((s) => by[s]?.before && by[s]?.after);
  return { by, ready };
}

function vehicleName(v) {
  return [v.make, v.model].filter(Boolean).join(' ');
}

/** "Tue, Dec 16 at 10 AM", in the business's time zone */
function when(iso, tz) {
  const d = new Date(iso);
  const opts = { timeZone: tz || config.timezone };
  const day = d.toLocaleDateString('en-US', { ...opts, weekday: 'short', month: 'short', day: 'numeric' });
  const today = new Date().toLocaleDateString('en-US', { ...opts, weekday: 'short', month: 'short', day: 'numeric' });
  const time = d
    .toLocaleTimeString('en-US', { ...opts, hour: 'numeric', minute: '2-digit' })
    .replace(':00', '');
  return `${day === today ? 'today' : day} at ${time}`;
}

function card(item, i) {
  const { ready } = sidesOf(item);
  const side = ready.includes(item.cover) ? item.cover : ready[0];
  item.side = side;
  const name = vehicleName(item);
  return `<article class="g-item" data-i="${i}">
    <div class="r-compare g-compare is-loading" style="--pos:50%" data-photo></div>
    <p class="r-place"><span>${item.year ? `<b>${esc(item.year)}</b> ` : ''}${esc(name)}</span>${item.city ? `<span><b>${esc(item.city)}</b></span>` : ''}</p>
    <div class="r-sides g-sides" role="group" aria-label="Which side of the ${esc(name)}">${Object.keys(SIDES)
      .map((s) => {
        const has = ready.includes(s);
        return `<button class="r-chip" type="button" data-side="${s}" aria-pressed="${s === side}"${has ? '' : ' disabled title="No photos of this side"'}>${SIDES[s]}</button>`;
      })
      .join('')}</div>
  </article>`;
}

async function fill(article) {
  const item = data.items[Number(article.dataset.i)];
  const box = article.querySelector('[data-photo]');
  const pair = sidesOf(item).by[item.side];
  if (!pair) return;
  const want = item.side;
  box.classList.add('is-loading');
  const [before, after] = await Promise.all([photoUrl(pair.before), photoUrl(pair.after)]);
  if (item.side !== want) return; // they switched sides while it loaded
  box.classList.remove('is-loading');
  if (!before || !after) {
    box.classList.add('is-missing');
    box.innerHTML = '';
    return;
  }
  const label = `${vehicleName(item)}, ${SIDES[item.side].toLowerCase()}`;
  const mir = (p) => (p.mirror ? ' class="is-mirrored"' : '');
  const pos = box.style.getPropertyValue('--pos') || '50%';
  box.innerHTML = `
    <img src="${esc(before)}" alt="Before, ${esc(label)}"${mir(pair.before)}>
    <div class="r-compare__after"><img src="${esc(after)}" alt="After, ${esc(label)}"${mir(pair.after)}></div>
    <span class="r-compare__tag r-compare__tag--before">Before</span>
    <span class="r-compare__tag r-compare__tag--after">After</span>
    <span class="r-compare__line" aria-hidden="true"></span>
    <span class="r-compare__grip" aria-hidden="true"></span>
    <input class="r-compare__range" type="range" min="0" max="100" step="0.5" value="${parseFloat(pos)}" aria-label="Compare before and after, ${esc(label)}">`;
}

const dial = (phone) => String(phone ?? '').replace(/[^\d+]/g, '').replace(/^(\d{10})$/, '+1$1');

function render() {
  const b = data.business ?? {};
  const hi = data.hi;
  const tel = dial(b.phone);
  const count = data.items.length;
  const mine = hi?.model || hi?.make;
  document.title = hi?.first_name ? `${hi.first_name}, our past projects · ${b.name || 'Regen Light'}` : `Past projects · ${b.name || 'Regen Light'}`;
  const quoteLink = '<a class="r-link g-quote-link" href="#quote" data-q-open>Get your quote' + ICON.arrow + '</a>';

  const head = hi?.first_name
    ? `${hi.upcoming && hi.starts_at ? `<p class="r-eyebrow">See you ${esc(when(hi.starts_at, b.timezone))}</p>` : '<p class="r-eyebrow">Past projects</p>'}
      ${hi.upcoming
        ? `<h1 class="r-h1">Hey ${esc(hi.first_name)}, ${mine ? `your <span class="g-nowrap">${esc(mine)}</span> is` : 'you’re'} <span class="r-accent">next.</span></h1>
      <p class="r-text">Here’s some of our past work, so you know what to expect. Drag the line on any photo to compare.</p>`
        : `<h1 class="r-h1">Hey ${esc(hi.first_name)}, see our <span class="r-accent">latest work.</span></h1>
      <p class="r-text">Real cars we restored, before and after. Drag the line on any photo to compare.</p>${quoteLink}`}`
    : `<p class="r-eyebrow">Past projects</p>
      <h1 class="r-h1">Real cars. <span class="r-accent">Real results.</span></h1>
      <p class="r-text">Every photo here is a real car we restored. Drag the line on any photo to compare.</p>${quoteLink}`;

  const ask = hi?.upcoming
    ? `<section class="r-section"><div class="r-card g-next">
        <div class="g-next__text">
          <h2 class="g-next__title">Questions before <span class="r-accent">we come?</span></h2>
          <p class="g-next__sub">Text us anytime. We’ll see you ${esc(when(hi.starts_at, b.timezone))}.</p>
        </div>
        ${tel ? `<div class="g-ctas"><a class="r-cta r-cta--ghost" href="sms:${esc(tel)}"><span>Text us</span><i>${ICON.msg}</i></a></div>` : ''}
      </div></section>`
    : '<section class="r-section g-quote-wrap" id="quote" data-quote></section>';

  page.innerHTML = `
    ${data.sample ? '<p class="r-banner">Sample page · this is what a client sees</p>' : ''}
    <header class="r-section r-title g-head">${head}</header>
    ${count ? '<div class="g-list" data-list></div>' : '<p class="r-section r-text">Our first projects are on their way. Check back soon.</p>'}
    ${ask}
    <footer class="r-section r-foot g-foot">
      <p>© ${new Date().getFullYear()} ${esc(b.name || 'Regen Light')}. Mobile headlight restoration.</p>
    </footer>`;

  if (count) renderList();
  const box = page.querySelector('[data-quote]');
  if (box) {
    const from = tokenFromUrl() === 'card' ? 'card' : 'gallery';
    quote = mountQuote(box, { business: b, from, sample: Boolean(data.sample) });
    if (location.hash === '#quote') quote.open();
  }
}

const seen = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    seen.unobserve(e.target);
    fill(e.target);
  }),
  { rootMargin: '600px 0px' },
);

/** The cars on this page, and the page buttons. */
function renderList() {
  const list = page.querySelector('[data-list]');
  const total = pages();
  pageNo = Math.min(Math.max(1, pageNo), total);
  const from = (pageNo - 1) * PER_PAGE;
  const shown = data.items.slice(from, from + PER_PAGE);
  const count = data.items.length;
  const nums = Array.from({ length: total }, (_, i) => i + 1);
  list.innerHTML = `
    <p class="r-section r-small g-count">${count} ${count === 1 ? 'vehicle' : 'vehicles'}${total > 1 ? ` · Page ${pageNo} of ${total}` : ''}</p>
    <div class="g-grid">${shown.map((item, k) => card(item, from + k)).join('')}</div>
    ${total > 1
      ? `<nav class="r-section g-pager" aria-label="Pages">
        <button type="button" class="g-pager__step" data-page="${pageNo - 1}"${pageNo === 1 ? ' disabled' : ''} aria-label="Previous page">${ICON.prev}</button>
        ${nums.map((n) => `<button type="button" class="g-pager__num" data-page="${n}"${n === pageNo ? ' aria-current="page"' : ''} aria-label="Page ${n}">${n}</button>`).join('')}
        <button type="button" class="g-pager__step" data-page="${pageNo + 1}"${pageNo === total ? ' disabled' : ''} aria-label="Next page">${ICON.next}</button>
      </nav>`
      : ''}`;
  list.querySelectorAll('.g-item').forEach((el) => seen.observe(el));
}

function goTo(n, { push = true } = {}) {
  const next = Math.min(Math.max(1, n), pages());
  if (next === pageNo) return;
  pageNo = next;
  if (push) {
    const url = new URL(location.href);
    if (pageNo === 1) url.searchParams.delete('p');
    else url.searchParams.set('p', String(pageNo));
    url.hash = '';
    history.pushState({ p: pageNo }, '', url);
  }
  renderList();
  const list = page.querySelector('[data-list]');
  const top = list.getBoundingClientRect().top + window.scrollY - 12;
  window.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

window.addEventListener('popstate', () => {
  if (data) goTo(pageFromUrl(), { push: false });
});

function message(title, text) {
  page.innerHTML = `<section class="r-section r-message"><h1 class="r-h1">${esc(title)}</h1><p class="r-text">${esc(text)}</p></section>`;
}

/* ---------- interaction (the same slider as the results page) ---------- */

function setPos(box, pct) {
  const pos = Math.max(0, Math.min(100, pct));
  box.style.setProperty('--pos', `${pos}%`);
  const range = box.querySelector('.r-compare__range');
  if (range) range.value = String(pos);
}

let drag = null;
page.addEventListener('pointerdown', (event) => {
  const box = event.target.closest('.r-compare:not(.is-loading):not(.is-missing)');
  if (!box || !box.querySelector('img') || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const rect = box.getBoundingClientRect();
  const onGrip = Boolean(event.target.closest('.r-compare__grip'));
  drag = { box, rect, id: event.pointerId, x: event.clientX, live: onGrip || event.pointerType === 'mouse' };
  box.setPointerCapture(event.pointerId);
  if (drag.live) {
    event.preventDefault();
    box.classList.add('is-dragging');
    if (!onGrip) setPos(box, ((event.clientX - rect.left) / rect.width) * 100);
  }
});
page.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  if (!drag.live) {
    if (Math.abs(event.clientX - drag.x) < 6) return;
    drag.live = true;
    drag.box.classList.add('is-dragging');
  }
  setPos(drag.box, ((event.clientX - drag.rect.left) / drag.rect.width) * 100);
});
const endDrag = (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  drag.box.classList.remove('is-dragging');
  drag = null;
};
page.addEventListener('pointerup', endDrag);
page.addEventListener('pointercancel', endDrag);
page.addEventListener('input', (event) => {
  if (event.target.matches('.r-compare__range')) setPos(event.target.closest('.r-compare'), Number(event.target.value));
});

page.addEventListener('click', (event) => {
  const step = event.target.closest('button[data-page]');
  if (step && !step.disabled) {
    goTo(Number(step.dataset.page));
    return;
  }
  if (event.target.closest('[data-q-open]')) {
    event.preventDefault();
    quote?.open();
    return;
  }
  const chip = event.target.closest('button[data-side]');
  if (!chip || chip.disabled) return;
  const article = chip.closest('.g-item');
  const item = data.items[Number(article.dataset.i)];
  if (item.side === chip.dataset.side) return;
  item.side = chip.dataset.side;
  article.querySelectorAll('button[data-side]').forEach((b) => b.setAttribute('aria-pressed', String(b === chip)));
  fill(article);
});

/* ---------- start ---------- */

const load = () => fetchGallery(tokenFromUrl())
  .then((result) => {
    if (!result?.ok) return message('Couldn’t load', 'Check your connection and refresh the page.');
    data = result;
    data.items = (data.items ?? []).filter((item) => sidesOf(item).ready.length);
    pageNo = pageFromUrl();
    render();
  })
  .catch(() => message('Couldn’t load', 'Check your connection and refresh the page.'));

// The CRM's lime swipe-up covers the page while it loads, then leaves with the cars underneath.
intro({ big: 'See the<br>difference', sub: 'Loading real before and afters from our past projects', covered: load });
