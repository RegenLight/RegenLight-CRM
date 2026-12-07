/**
 * The page a client gets after their job: portal.regenlights.com/r/<link code>.
 *
 * Before and after photos (a slider per side), what they owe or a receipt, their photos to
 * save, a review link and the warranty. No sign-in: the link code is the key, and the
 * database only answers for a finished job (public_job, see
 * supabase/migrations/20261205040000_job_workflow.sql). Someone on the team who's signed in
 * on this device can preview a job before it's finished.
 *
 * /r/sample shows a made-up job, to see the page without a real one.
 */
import { config } from '../config.js';
import { accessToken } from './data/auth.js';

const page = document.getElementById('page');
const base = config.crmUrl.replace(/\/+$/, '');

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

function money(cents) {
  const dollars = Math.abs(cents) / 100;
  return `${cents < 0 ? '-' : ''}$${dollars.toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/** "2028-12-05" -> "Dec 5, 2028" */
function longDate(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const img = (p, alt, extra = '') =>
  `<img src="${esc(p.url)}" alt="${esc(alt)}"${p.mirror ? ' class="is-mirrored"' : ''}${extra}>`;

const SIDES = { driver: 'Driver side', passenger: 'Passenger side' };
const METHODS = { cash: 'Cash', check: 'Check', zelle: 'Zelle', venmo: 'Venmo', cashapp: 'Cash App', card: 'Card', other: 'Other' };

const svg = (path, size = 20) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square"/></svg>`;
const ICON = {
  shield: svg('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5', 16),
  arrow: svg('M7 17L17 7M9 7h8v8'),
  lock: svg('M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4'),
  star: svg('M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 17l-5.6 3 1.3-6.2L3 9.5l6.3-.7z'),
  down: svg('M12 4v12M6 11l6 6 6-6M4 20h16', 16),
  back: svg('M15 5l-7 7 7 7'),
};

/* ---------- reading the job ---------- */

function tokenFromUrl() {
  const fromPath = location.pathname.match(/\/r\/([A-Za-z0-9_-]+)\/?$/)?.[1];
  const fromHash = location.hash.replace(/^#/, '');
  const fromQuery = new URLSearchParams(location.search).get('t');
  return (fromPath || fromQuery || fromHash || '').trim();
}

const SAMPLE_PHOTO = (name) => `/assets/images/samples/${name}.jpg`;
const sampleJob = () => {
  const done = new Date();
  const until = new Date(done.getFullYear() + 2, done.getMonth(), done.getDate());
  return {
    ok: true,
    sample: true,
    business: {
      name: 'Regen Light',
      phone: '',
      website: 'https://regenlights.com',
      review_url: 'https://g.page/r/CRxgKYH8QIy4EAE/review',
      tips: true,
      tip_presets: '15, 20, 25',
      methods: ['card', 'cash', 'zelle'],
    },
    job: {
      first_name: 'Luis',
      vehicle: '2013 Ford F-150',
      year: 2013,
      model: 'F-150',
      city: 'Danville',
      region: 'CA',
      tier: 'premium',
      service: 'headfog',
      price_cents: 29900,
      fog_cents: 3000,
      completed_at: done.toISOString(),
      warranty_months: 24,
      warranty_until: `${until.getFullYear()}-${String(until.getMonth() + 1).padStart(2, '0')}-${String(until.getDate()).padStart(2, '0')}`,
      paid: false,
      paid_cents: null,
      tip_cents: 0,
      cover_side: 'driver',
    },
    photos: [
      { side: 'driver', kind: 'before', url: SAMPLE_PHOTO('f150b') },
      { side: 'driver', kind: 'after', url: SAMPLE_PHOTO('f150a') },
      // (the same truck, mirrored, stands in for the other side)
      { side: 'passenger', kind: 'before', url: SAMPLE_PHOTO('f150b'), mirror: true },
      { side: 'passenger', kind: 'after', url: SAMPLE_PHOTO('f150a'), mirror: true },
    ],
  };
};

async function headers() {
  // Signed in to the CRM on this device: preview jobs that aren't finished yet.
  const token = await accessToken().catch(() => null);
  return { apikey: config.crmKey, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

async function fetchJob(token) {
  if (token === 'sample') return sampleJob();
  if (!token || !base) return { ok: false, error: 'not_found' };
  const res = await fetch(`${base}/rest/v1/rpc/public_job`, {
    method: 'POST',
    headers: { ...(await headers()), 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token }),
  });
  if (!res.ok) throw new Error(String(res.status));
  const job = await res.json();
  if (job.ok) {
    const h = await headers();
    await Promise.all(
      job.photos.map(async (p) => {
        const file = await fetch(`${base}/storage/v1/object/authenticated/job-photos/${p.path}`, { headers: h })
          .then((r) => (r.ok ? r.blob() : null))
          .catch(() => null);
        p.url = file ? URL.createObjectURL(file) : null;
      }),
    );
    job.photos = job.photos.filter((p) => p.url);
  }
  return job;
}

/* ---------- the page ---------- */

const state = { side: null, step: 'bill', tip: null, other: '' };
let job = null;

/** Before/after pairs by side, the side shown first leading. */
function pairs() {
  const bySide = {};
  job.photos.forEach((p) => {
    (bySide[p.side] ??= {})[p.kind] = p;
  });
  return Object.keys(SIDES)
    .filter((s) => bySide[s]?.before && bySide[s]?.after)
    .sort((a, b) => (a === job.job.cover_side ? -1 : b === job.job.cover_side ? 1 : 0))
    .map((side) => ({ side, ...bySide[side] }));
}

const presets = () =>
  String(job.business.tip_presets ?? '')
    .split(',')
    .map((n) => Number(n.trim()))
    .filter((n) => n > 0 && n <= 100)
    .slice(0, 3);

const tipCents = () => {
  const due = job.job.price_cents;
  if (state.tip === 'other') return Math.max(0, Math.round((parseFloat(state.other) || 0) * 100));
  return state.tip ? Math.round((due * state.tip) / 100) : 0;
};

/** Under the photo, like the website: "2012 PRIUS" on the left, "SAN RAMON, CA" on the right. */
function place() {
  const j = job.job;
  const year = j.year ? String(j.year) : (String(j.vehicle ?? '').match(/^\d{4}\b/)?.[0] ?? '');
  const model = j.model || String(j.vehicle ?? '').replace(/^\d{4}\s+/, '');
  const car = year || model ? `<span>${year ? `<b>${esc(year)}</b> ` : ''}${esc(model)}</span>` : '<span></span>';
  const where = j.city ? `<span><b>${esc(j.city)}${j.region ? ',' : ''}</b>${j.region ? ` ${esc(j.region)}` : ''}</span>` : '';
  return `<p class="r-place">${car}${where}</p>`;
}

function hero(list) {
  const pair = list.find((p) => p.side === state.side) ?? list[0];
  if (!pair) {
    const after = job.photos.find((p) => p.kind === 'after') ?? job.photos[0];
    return `<section class="r-hero">
      <div class="r-compare r-compare--single">${after ? img(after, 'Your headlights after') : '<img src="/assets/images/top-fold.jpg" alt="">'}
        ${after ? '<span class="r-compare__tag r-compare__tag--after">After</span>' : ''}</div>
      ${place()}
    </section>`;
  }
  // Like the website's slider: before on the left, after on the right, the lime line between.
  return `<section class="r-hero">
    <div class="r-compare" style="--pos:50%">
      ${img(pair.before, `Before, ${SIDES[pair.side].toLowerCase()}`)}
      <div class="r-compare__after">${img(pair.after, `After, ${SIDES[pair.side].toLowerCase()}`)}</div>
      <span class="r-compare__tag r-compare__tag--before">Before</span>
      <span class="r-compare__tag r-compare__tag--after">After</span>
      <span class="r-compare__line" aria-hidden="true"></span>
      <span class="r-compare__grip" aria-hidden="true"></span>
      <input class="r-compare__range" type="range" min="0" max="100" step="0.5" value="50" aria-label="Compare before and after">
    </div>
    ${place()}
  </section>
  ${list.length > 1 ? `<div class="r-sides" role="group" aria-label="Which side">${list
    .map((p) => `<button class="r-chip" type="button" data-side="${p.side}" aria-pressed="${p === pair}">${esc(SIDES[p.side])}</button>`)
    .join('')}</div>` : ''}`;
}

function lines() {
  const j = job.job;
  const fog = j.fog_cents || 0;
  return `<dl class="r-kv">
    <dt>Headlight Restoration</dt><dd>${money(j.price_cents - fog)}</dd>
    ${fog ? `<dt>Fog Lights</dt><dd>${money(fog)}</dd>` : ''}
  </dl>`;
}

function payCard() {
  const j = job.job;
  const b = job.business;
  const name = esc(b.name || 'us');
  if (j.paid) {
    const paid = j.paid_cents ?? j.price_cents + (j.tip_cents || 0);
    return `<section class="r-card">
      <div class="r-card__head"><p class="r-eyebrow">Receipt</p><span class="r-tag r-tag--green">Paid${j.paid_method ? ` · ${esc(METHODS[j.paid_method] ?? '')}` : ''}</span></div>
      ${lines()}
      ${j.tip_cents ? `<dl class="r-kv"><dt>Tip</dt><dd>${money(j.tip_cents)}</dd></dl>` : ''}
      <div class="r-total"><span>Paid</span><b>${money(paid)}</b></div>
      <p class="r-small">Thank you, ${esc(j.first_name)}.</p>
    </section>`;
  }
  const others = (b.methods ?? []).filter((m) => m !== 'card').map((m) => METHODS[m]).filter(Boolean);
  const tips = b.tips && presets().length;
  if (state.step === 'bill') {
    return `<section class="r-card">
      <p class="r-eyebrow">Your total</p>
      ${lines()}
      <div class="r-total"><span>Due</span><b>${money(j.price_cents)}</b></div>
      <button class="r-cta" type="button" data-step="${tips ? 'tip' : 'checkout'}"><span>Pay online</span><i>${ICON.arrow}</i></button>
      <p class="r-small r-center">Paying cash? We’re right outside.</p>
    </section>`;
  }
  if (state.step === 'tip') {
    const due = j.price_cents;
    if (state.tip === null) state.tip = presets()[1] ?? presets()[0] ?? 0;
    const tip = tipCents();
    return `<section class="r-card">
      <div class="r-card__head"><p class="r-eyebrow">Add a tip?</p><button class="r-link" type="button" data-step="bill">${ICON.back} Back</button></div>
      <div class="r-tips">
        ${presets().map((p) => `<button type="button" data-tip="${p}" aria-pressed="${state.tip === p}"><b>${p}%</b><span>${money(Math.round((due * p) / 100))}</span></button>`).join('')}
        <button type="button" data-tip="0" aria-pressed="${state.tip === 0}"><b class="r-tips__word">No tip</b><span>$0</span></button>
        <button type="button" data-tip="other" aria-pressed="${state.tip === 'other'}" class="r-tips__wide"><b class="r-tips__word">Other amount</b><span>Type any amount</span></button>
      </div>
      ${state.tip === 'other' ? `<label class="r-field"><span>Tip amount ($)</span><input id="other-tip" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(state.other)}" placeholder="0.00"></label>` : ''}
      <dl class="r-kv"><dt>Service</dt><dd>${money(due)}</dd><dt>Tip</dt><dd data-show="tip">${money(tip)}</dd></dl>
      <div class="r-total"><span>Total</span><b data-show="total">${money(due + tip)}</b></div>
      <button class="r-cta" type="button" data-step="checkout"><span>Continue to secure checkout</span><i>${ICON.lock}</i></button>
    </section>`;
  }
  // Checkout: Stripe's own card form (the card number never touches our pages or servers),
  // in the Regen Light colors. Each payment is a Stripe invoice: service, fog lights, tip.
  const total = j.price_cents + tipCents();
  const back = `<button class="r-link" type="button" data-step="${tips ? 'tip' : 'bill'}">${ICON.back} Back</button>`;
  if (state.cardOff) {
    return `<section class="r-card">
      <div class="r-card__head"><p class="r-eyebrow">Pay ${money(total)}</p>${back}</div>
      <p class="r-text">Card payment online is coming soon.${others.length ? ` For now you can pay ${name} by ${esc(others.join(', ').replace(/, ([^,]*)$/, ' or $1'))}.` : ''}</p>
      ${b.phone ? `<a class="r-cta r-cta--ghost" href="tel:${esc(b.phone.replace(/[^\d+]/g, ''))}"><span>Call ${name}</span><i>${ICON.arrow}</i></a>` : ''}
    </section>`;
  }
  const fog = j.fog_cents || 0;
  const parts = [`Restoration ${money(j.price_cents - fog)}`, fog && `Fog Lights ${money(fog)}`, tipCents() && `tip ${money(tipCents())}`].filter(Boolean);
  return `<section class="r-card r-pay" aria-label="Secure checkout">
    <div class="r-card__head"><p class="r-eyebrow">Secure checkout</p>${back}</div>
    <div class="r-pay__amount"><b>${money(total)}</b><span>${esc(parts.join(' + '))}</span></div>
    <div class="r-pay__element" id="pay-element">${job.sample ? sampleCardForm() : '<p class="r-small" data-show="pay-loading">Loading the secure card form…</p>'}</div>
    <p class="r-error" role="alert" data-show="pay-error" hidden></p>
    <button class="r-cta" type="button" data-pay${job.sample ? '' : ' disabled'}><span>Pay ${money(total)}</span><i>${ICON.lock}</i></button>
    <p class="r-pay__secure">${ICON.lock} Secured by Stripe. Your card details go straight to Stripe, never to us.</p>
    ${job.sample ? '<p class="r-small r-center">Sample page: no card is charged.</p>' : ''}
  </section>`;
}

/** What Stripe's card form looks like on this page, drawn for the sample (no Stripe needed). */
function sampleCardForm() {
  return `<div class="r-mock">
    <label class="r-field"><span>Card number</span><input inputmode="numeric" placeholder="1234 1234 1234 1234" autocomplete="off"></label>
    <div class="r-mock__row">
      <label class="r-field"><span>Expiration</span><input inputmode="numeric" placeholder="MM / YY" autocomplete="off"></label>
      <label class="r-field"><span>CVC</span><input inputmode="numeric" placeholder="CVC" autocomplete="off"></label>
    </div>
    <div class="r-mock__row">
      <label class="r-field"><span>Country</span><input value="United States" readonly></label>
      <label class="r-field"><span>ZIP</span><input inputmode="numeric" placeholder="94583" autocomplete="off"></label>
    </div>
  </div>`;
}

/* ---------- paying with Stripe ---------- */

const FONT = (file) => `url(${location.origin}/assets/fonts/${file})`;

/** Stripe's card form, dressed like the rest of the page. */
const APPEARANCE = {
  theme: 'night',
  labels: 'above',
  variables: {
    colorPrimary: '#d0fe38',
    colorBackground: '#0b1e14',
    colorText: '#f8f7ef',
    colorTextSecondary: '#b5cab7',
    colorTextPlaceholder: 'rgba(181, 202, 183, 0.52)',
    colorDanger: '#d23235',
    colorIcon: '#b5cab7',
    fontFamily: "'Clash Display', 'Helvetica Neue', Arial, sans-serif",
    fontSizeBase: '17px',
    borderRadius: '0px',
    spacingUnit: '4px',
    gridRowSpacing: '14px',
    focusBoxShadow: 'none',
  },
  rules: {
    '.Label': {
      fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif",
      fontWeight: '700',
      fontSize: '14px',
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      color: '#b5cab7',
      marginBottom: '6px',
    },
    '.Input': { border: '1px solid #34473b', boxShadow: 'none', padding: '13px 12px' },
    '.Input:focus': { border: '1px solid #d0fe38', boxShadow: 'none' },
    '.Input--invalid': { border: '1px solid #d23235', color: '#d23235', boxShadow: 'none' },
    '.Error': { color: '#d23235' },
    '.Tab': { border: '1px solid #34473b', backgroundColor: '#0b1e14', boxShadow: 'none' },
    '.Tab:hover': { border: '1px solid rgba(208, 254, 56, 0.52)' },
    '.Tab--selected, .Tab--selected:focus, .Tab--selected:hover': {
      border: '1px solid #d0fe38',
      backgroundColor: '#d0fe38',
      color: '#010902',
      boxShadow: 'none',
    },
    '.TabIcon--selected': { fill: '#010902' },
    '.TabLabel': { fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif", fontWeight: '700', letterSpacing: '0.04em', textTransform: 'uppercase' },
  },
};
const FONTS = [
  { family: 'Clash Display', src: FONT('clash-display-400.woff2'), weight: '400' },
  { family: 'Clash Display', src: FONT('clash-display-700.woff2'), weight: '700' },
  { family: 'Barlow Condensed', src: FONT('barlow-condensed-700.woff2'), weight: '700' },
];

let stripeScript = null;
function loadStripe() {
  stripeScript ??= new Promise((resolve, reject) => {
    if (window.Stripe) return resolve(window.Stripe);
    const tag = document.createElement('script');
    tag.src = 'https://js.stripe.com/v3/';
    tag.onload = () => (window.Stripe ? resolve(window.Stripe) : reject(new Error('stripe')));
    tag.onerror = () => {
      stripeScript = null;
      reject(new Error('stripe'));
    };
    document.head.append(tag);
  });
  return stripeScript;
}

async function callPay(body) {
  const res = await fetch(`${base}/functions/v1/job-pay`, {
    method: 'POST',
    headers: { apikey: config.crmKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: tokenFromUrl(), ...body }),
  });
  return res.json().catch(() => ({ error: 'bad_response' }));
}

let checkout = null; // { tip, stripe, elements }
let starting = null;

function payError(text) {
  const box = page.querySelector('[data-show="pay-error"]');
  if (!box) return;
  box.textContent = text ?? '';
  box.hidden = !text;
}

/** Puts Stripe's card form on the page (making the invoice first if the tip changed). */
async function startCheckout() {
  const tip = tipCents();
  if (!checkout || checkout.tip !== tip) {
    if (starting) return;
    starting = (async () => {
      const [res, Stripe] = await Promise.all([callPay({ action: 'start', tip_cents: tip }), loadStripe().catch(() => null)]);
      if (res.error === 'not_configured') {
        state.cardOff = true;
        return render();
      }
      if (res.error === 'already_paid') return reload();
      if (!res.client_secret || !Stripe) {
        page.querySelector('[data-show="pay-loading"]')?.remove();
        return payError(res.message || 'The card form didn’t load. Check your connection and try again.');
      }
      const stripe = Stripe(res.publishable_key);
      checkout = { tip, stripe, elements: stripe.elements({ clientSecret: res.client_secret, appearance: APPEARANCE, fonts: FONTS }) };
    })()
      .catch(() => payError('The card form didn’t load. Check your connection and try again.'))
      .finally(() => (starting = null));
    await starting;
    if (!checkout || checkout.tip !== tip) return;
  }
  const box = page.querySelector('#pay-element');
  if (!box || box.dataset.mounted) return;
  box.dataset.mounted = '1';
  checkout.elements.getElement('payment')?.destroy();
  const element = checkout.elements.create('payment', {
    layout: 'tabs',
    wallets: { applePay: 'auto', googlePay: 'auto' },
    terms: { card: 'never' },
  });
  element.on('ready', () => {
    page.querySelector('[data-show="pay-loading"]')?.remove();
    const button = page.querySelector('[data-pay]');
    if (button) button.disabled = false;
  });
  element.mount(box);
}

async function pay(button) {
  if (job.sample) {
    // Sample: show what they see after paying.
    Object.assign(job.job, { paid: true, paid_cents: job.job.price_cents + tipCents(), tip_cents: tipCents(), paid_method: 'card' });
    state.step = 'bill';
    render();
    page.querySelector('.r-card')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  if (!checkout) return;
  button.disabled = true;
  const label = button.querySelector('span');
  const was = label.textContent;
  label.textContent = 'Paying…';
  payError('');
  const { error } = await checkout.stripe.confirmPayment({
    elements: checkout.elements,
    confirmParams: { return_url: `${location.origin}${location.pathname}?paid=1` },
    redirect: 'if_required',
  });
  if (error) {
    payError(error.message || 'The payment didn’t go through. Try again or use another card.');
    label.textContent = was;
    button.disabled = false;
    return;
  }
  label.textContent = 'Paid. One moment…';
  await finishPaid();
}

/** After the card went through: mark the job paid and show the receipt. */
async function finishPaid() {
  const res = await callPay({ action: 'confirm' }).catch(() => ({}));
  checkout = null;
  state.step = 'bill';
  await reload();
  if (!res.paid && !job?.job.paid) {
    // Stripe hasn't caught up yet: the receipt shows on the next visit.
    job.job.paid = true;
    job.job.paid_method = 'card';
    render();
  }
  page.querySelector('.r-card')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function reload() {
  const fresh = await fetchJob(tokenFromUrl()).catch(() => null);
  if (fresh?.ok) job = fresh;
  render();
}

function gallery() {
  const shots = Object.keys(SIDES).flatMap((side) =>
    ['before', 'after'].map((kind) => job.photos.find((p) => p.side === side && p.kind === kind)).filter(Boolean),
  );
  if (!shots.length) return '';
  return `<section class="r-section">
    <div class="r-card__head"><h2 class="r-h3">Your photos</h2><span class="r-small">${shots.length} photo${shots.length === 1 ? '' : 's'}</span></div>
    <div class="r-gallery">${shots
      .map((p) => {
        const cap = `${p.kind === 'before' ? 'Before' : 'After'} · ${SIDES[p.side]}`;
        return `<figure>${img(p, cap, ' loading="lazy"')}
          <figcaption><span>${esc(cap)}</span><a class="r-save" href="${esc(p.url)}" download="regen-light-${p.kind}-${p.side}.jpg" data-save aria-label="Save ${esc(cap)} to your photos">${ICON.down} Save</a></figcaption></figure>`;
      })
      .join('')}</div>
  </section>`;
}

function render() {
  const j = job.job;
  const b = job.business;
  const list = pairs();
  if (!state.side || !list.some((p) => p.side === state.side)) state.side = list[0]?.side ?? null;
  const months = j.warranty_months;
  const term = months % 12 === 0 ? `${months / 12}-year` : `${months}-month`;
  document.title = `${j.first_name}, your headlights · ${b.name || 'Regen Light'}`;
  page.innerHTML = `
    ${job.sample ? '<p class="r-banner">Sample page · this is what a client sees</p>' : ''}
    ${job.preview ? '<p class="r-banner">Preview · the client can open this once the job is marked done</p>' : ''}
    ${hero(list)}
    <header class="r-section r-title">
      ${j.warranty_months > 0 ? `<p class="r-eyebrow">Covered until ${esc(longDate(j.warranty_until))}</p>` : ''}
      <h1 class="r-h1">${esc(j.first_name)}, your headlights are <span class="r-accent">clear again.</span></h1>
      ${list.length ? '<p class="r-small">Drag the line to compare.</p>' : ''}
    </header>
    <div class="r-section">${payCard()}</div>
    ${gallery()}
    ${b.review_url ? `<section class="r-section"><div class="r-card">
      <h2 class="r-h3">We hope you love your results</h2>
      <p class="r-small">We’d be very thankful if you left us a Google review. It only takes a minute, and it helps a small local business more than anything.</p>
      <a class="r-cta" href="${esc(b.review_url)}" target="_blank" rel="noopener"><span>Write a Google review</span><i>${ICON.star}</i></a>
    </div></section>` : ''}
    <footer class="r-section r-foot">
      ${months > 0 ? `<p><b>Your ${term} warranty.</b> If these lenses turn yellow again before ${esc(longDate(j.warranty_until))}, we’ll restore them one more time for free. That’s one free redo during the warranty. Cracks, deep chips and moisture inside the housing aren’t covered.</p>` : ''}
      ${b.footer ? `<p>${esc(b.footer)}</p>` : ''}
      ${b.phone || b.website ? `<p class="r-foot__biz">${[
        b.phone ? `<a href="tel:${esc(b.phone.replace(/[^\d+]/g, ''))}">${esc(b.phone)}</a>` : '',
        b.website ? `<a href="${esc(b.website)}" target="_blank" rel="noopener">${esc(b.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>` : '',
      ].filter(Boolean).join(' · ')}</p>` : ''}
    </footer>
    <div class="r-legal">
      <p>© ${new Date().getFullYear()} ${esc(b.name || 'Regen Light')}. All rights reserved.</p>
      <p>This page is only for ${esc(j.first_name)}. Please don’t share the link.</p>
    </div>`;
  if (state.step === 'checkout' && !j.paid && !job.sample && !state.cardOff) startCheckout();
}

function message(title, text) {
  page.innerHTML = `<section class="r-section r-message"><h1 class="r-h1">${esc(title)}</h1><p class="r-text">${esc(text)}</p></section>`;
}

/* ---------- interaction ---------- */

/*
 * The slider: grab the square (or anywhere on the photo) and drag left or right. On a phone,
 * dragging up or down from the photo still scrolls the page; from the square it only slides.
 */
function setPos(box, pct) {
  const pos = Math.max(0, Math.min(100, pct));
  box.style.setProperty('--pos', `${pos}%`);
  const range = box.querySelector('.r-compare__range');
  if (range) range.value = String(pos);
}

let drag = null;
page.addEventListener('pointerdown', (event) => {
  const box = event.target.closest('.r-compare:not(.r-compare--single)');
  if (!box || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const rect = box.getBoundingClientRect();
  const onGrip = Boolean(event.target.closest('.r-compare__grip'));
  drag = { box, rect, id: event.pointerId, onGrip, x: event.clientX, y: event.clientY, live: onGrip || event.pointerType === 'mouse' };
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
    // A touch on the photo: sideways means slide, up-down is left to the page.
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
  if (event.target.matches('.r-compare__range')) {
    setPos(event.target.closest('.r-compare'), Number(event.target.value));
  } else if (event.target.id === 'other-tip') {
    state.other = event.target.value;
    page.querySelector('[data-show="tip"]').textContent = money(tipCents());
    page.querySelector('[data-show="total"]').textContent = money(job.job.price_cents + tipCents());
  }
});

// "Save to Photos": the phone's share sheet (Save Image on iPhone, Photos/Gallery on Android);
// a plain download where that isn't offered.
page.addEventListener('click', async (event) => {
  const link = event.target.closest('a[data-save]');
  if (!link || !navigator.canShare) return;
  event.preventDefault();
  try {
    const blob = await fetch(link.href).then((r) => r.blob());
    const file = new File([blob], link.getAttribute('download'), { type: blob.type || 'image/jpeg' });
    if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else link.cloneNode().click();
  } catch (error) {
    if (error?.name !== 'AbortError') {
      const a = document.createElement('a');
      a.href = link.href;
      a.download = link.getAttribute('download');
      a.click();
    }
  }
});

page.addEventListener('click', (event) => {
  const el = event.target.closest('button');
  if (!el) return;
  if (el.dataset.side) {
    state.side = el.dataset.side;
    render();
  } else if (el.dataset.step) {
    state.step = el.dataset.step;
    render();
    page.querySelector('.r-card, .r-checkout')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } else if (el.dataset.tip !== undefined) {
    state.tip = el.dataset.tip === 'other' ? 'other' : Number(el.dataset.tip);
    render();
    if (state.tip === 'other') page.querySelector('#other-tip')?.focus();
  } else if (el.hasAttribute('data-pay')) {
    pay(el);
  }
});

/* ---------- start ---------- */

const back = new URLSearchParams(location.search);
fetchJob(tokenFromUrl())
  .then((result) => {
    if (result.ok) {
      job = result;
      render();
      // Back from the bank's card check: finish up.
      if (back.has('payment_intent') && back.get('redirect_status') === 'succeeded' && !job.job.paid) {
        history.replaceState(null, '', location.pathname);
        finishPaid();
      }
    } else if (result.error === 'not_ready') {
      message('Almost there', 'Your results show here as soon as the job is finished.');
    } else {
      message('Link not found', 'This link doesn’t work. Check you have the whole link from your message, or reply to it and we’ll send it again.');
    }
  })
  .catch(() => message('Couldn’t load', 'Check your connection and refresh the page.'));
