/**
 * The quote form on the gallery page (portal.regenlights.com/g and /g/card, the business card's
 * QR code). Same booking as the website's form: car → price, a day and time from the real
 * calendar, contact details, the agreement. It lands in the CRM as a new request, with the
 * "new request" email, tagged where it came from (gallery_booking,
 * supabase/migrations/20261218010000_gallery_order_quote.sql).
 *
 * The tier rules are the website form's (RegenQuoteForm.tsx, vehicleTier). Keep them in step.
 */
import { config } from '../config.js';

const base = config.crmUrl.replace(/\/+$/, '');
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

/* ---------- which cars get the higher price (same as the website's form) ---------- */
const PREMIUM_MAKES = [
  'porsche', 'ferrari', 'lamborghini', 'mclaren', 'maserati', 'bentley', 'rolls royce', 'aston martin', 'lotus',
  'bugatti', 'pagani', 'koenigsegg', 'rivian', 'land rover', 'ram', 'hummer', 'maybach',
];
const MODEL_RULES = {
  chevrolet: /corvette|camaro|silverado|tahoe|suburban|avalanche|express|kodiak/,
  ford: /f ?150|f ?250|f ?350|f ?450|super ?duty|raptor|expedition|excursion|shelby|gt ?500|gt ?350|lightning|tremor|^gt$|ford gt/,
  gmc: /sierra|yukon|hummer|savana/,
  dodge: /\bram\b|viper|hellcat|srt|demon|trx/,
  toyota: /tundra|sequoia|land ?cruiser|supra/,
  nissan: /titan|armada|gt ?r\b|nismo/,
  cadillac: /escalade|blackwing|ct[45] ?v\b|\bv series/,
  lincoln: /navigator|mark lt/,
  lexus: /\blx\b|\blx ?\d|\blc\b|\blc ?\d|lfa|\b(is|rc|gs) ?f\b/,
  mercedes: /amg|\bg ?\d{2,3}\b|g ?class|g ?wagon|gwagon|\bs ?\d{3}\b|s ?class|maybach|\bsl\b|\bsl ?\d|\bgt\b|eqs|\bcls\b|\bgls\b|gls ?\d/,
  bmw: /\bm\d|\bx[3-7] ?m\b|\bxm\b|i8|\b7 ?series|\b7\d\d|\b8 ?series|\b8\d\d|\bx7\b|alpina/,
  audi: /\br8\b|\brs ?\d|\brs ?q|e ?tron ?gt/,
  jeep: /wagoneer|gladiator|trackhawk|srt/,
  infiniti: /qx ?80/,
  acura: /nsx/,
  tesla: /cybertruck|plaid/,
};
const ANY_MODEL = /\bamg\b|\bsrt\b|hellcat|\btrx\b|raptor|shelby|nismo|\b(2500|3500|4500)\b|\bhd\b|heavy duty|dually/;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const clean = (s) => String(s || '').trim().replace(/\s+/g, ' ');
function normMake(m) {
  const n = norm(m);
  if (n === 'chevy') return 'chevrolet';
  if (n === 'vw') return 'volkswagen';
  if (/^(mercedes|mercedes benz|benz|mb)$/.test(n)) return 'mercedes';
  if (n === 'range rover') return 'land rover';
  if (/^(rolls|rolls royce)$/.test(n)) return 'rolls royce';
  return n;
}
export function vehicleTier(make, model) {
  const mk = normMake(make);
  const md = norm(model);
  if (PREMIUM_MAKES.includes(mk)) return 'premium';
  if (ANY_MODEL.test(md)) return 'premium';
  const rule = MODEL_RULES[mk];
  return rule && rule.test(md) ? 'premium' : 'standard';
}
const TIER_LABELS = { standard: 'Cars & SUVs', premium: 'Trucks, luxury & performance' };

const AGREEMENT_VERSION = '2026-12-08'; // same as the website's form
const WEBSITE_BOOKING = 'https://regenlights.com/#booking_scroll';
const CONTACTS = [['text', 'Text'], ['call', 'Call'], ['email', 'Email']];
const CONTACT_VERB = { text: 'text', call: 'call', email: 'email' };
const DAYS_AT_ONCE = 14;

const svg = (path, size = 20) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square"/></svg>`;
const ARROW = svg('M7 17L17 7M9 7h8v8');
const MSG = svg('M4 5h16v11H9l-5 4z');

const dollars = (cents) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
const dial = (phone) => String(phone ?? '').replace(/[^\d+]/g, '').replace(/^(\d{10})$/, '+1$1');
const prettyPhone = (phone) => String(phone ?? '').replace(/^\+?1?(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');

async function rpc(name, args) {
  const res = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: config.crmKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const error = new Error(body?.message || String(res.status));
    error.status = res.status;
    error.detail = body?.message ?? '';
    throw error;
  }
  return body;
}

/** "2026-12-18" for a date in the business's time zone */
const ymd = (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (date, n) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
};
const dayLabel = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, 12));
  return {
    week: t.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' }),
    day: t.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }),
  };
};
const timeLabel = (iso, tz) => new Date(iso).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).replace(':00', '');
const whenLabel = (iso, tz) =>
  `${new Date(iso).toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' })} at ${timeLabel(iso, tz)}`;

/** Made-up open times for /g/sample */
function sampleDays(from, count, tz) {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(from, i);
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (dow === 0) return { date, status: 'closed', slots: [] };
    const slots = [9, 11, 13, 15].filter((h, k) => (i + k) % 3 !== 0).map((h) => {
      const start = new Date(`${date}T${String(h).padStart(2, '0')}:00:00`);
      const offset = new Date(start.toLocaleString('en-US', { timeZone: tz })).getTime() - start.getTime();
      return { start: new Date(start.getTime() - offset).toISOString() };
    });
    return { date, status: slots.length ? 'open' : 'full', slots };
  });
}

/**
 * Puts the quote card in `el`. business: public_gallery's business ({ phone, timezone, booking,
 * horizon_days, prices, terms_url }); from: 'gallery' | 'card'; sample: no real booking.
 */
export function mountQuote(el, { business = {}, from = 'gallery', sample = false }) {
  const tz = business.timezone || config.timezone || 'America/Los_Angeles';
  const prices = business.prices ?? { standard: 14900, premium: 26900, fog: 3000 };
  const horizon = Math.max(7, Number(business.horizon_days) || 60);
  const tel = dial(business.phone);
  const phoneText = prettyPhone(business.phone);
  const terms = /^https:\/\//.test(business.terms_url ?? '') ? business.terms_url : 'https://regenlights.com/policies/terms_of_service';
  const canBook = sample || (business.booking !== false && Boolean(base));

  const st = {
    open: false,
    year: '', make: '', model: '', fog: false,
    name: '', phone: '', email: '', address: '', preferred: '',
    agreed: false,
    days: [], daysFor: '', loadingDays: false, daysError: false, until: null,
    date: '', slot: '',
    sending: false, error: '', bad: new Set(),
    requestId: '',
    done: null,
  };

  const carReady = () => /^\d{4}$/.test(st.year) && clean(st.make).length >= 2 && clean(st.model).length >= 1;
  const tier = () => vehicleTier(st.make, st.model);
  const totalCents = () => (tier() === 'premium' ? prices.premium : prices.standard) + (st.fog ? prices.fog : 0);
  const agreementText = () =>
    `I agree to the Terms of Service and will pay ${dollars(totalCents())} when the job is done. Unpaid balances may be sent to collections.`;

  /* ---------- the calendar ---------- */
  const today = () => ymd(new Date(), tz);
  async function loadDays(more = false) {
    if (!carReady()) return;
    const key = `${tier()}|${st.fog}`;
    if (!more && st.daysFor === key && st.days.length) return;
    const start = more && st.until ? addDays(st.until, 1) : today();
    const last = addDays(today(), horizon - 1);
    if (start > last) return;
    let to = addDays(start, DAYS_AT_ONCE - 1);
    if (to > last) to = last;
    st.loadingDays = true;
    st.daysError = false;
    if (!more) {
      st.daysFor = key;
      st.days = [];
    }
    drawCalendar();
    try {
      const count = Math.round((Date.parse(to) - Date.parse(start)) / 864e5) + 1;
      const res = sample ? { days: sampleDays(start, count, tz) } : await rpc('get_availability', { p_from: start, p_to: to, p_tier: tier(), p_fog: st.fog });
      if (st.daysFor !== key) return; // the car changed while it loaded
      const days = (res?.days ?? []).map((d) => ({ date: d.date, slots: (d.slots ?? []).map((s) => s.start) }));
      st.days = more ? [...st.days, ...days] : days;
      st.until = to;
      // Still free? Keep it; otherwise pick again.
      const pick = st.days.find((d) => d.date === st.date);
      if (!pick || !pick.slots.length) st.date = '';
      if (!pick?.slots.includes(st.slot)) st.slot = '';
    } catch {
      st.daysError = true;
    }
    st.loadingDays = false;
    drawCalendar();
  }

  /* ---------- drawing ---------- */
  const fieldHtml = (name, label, { type = 'text', auto, mode, max, placeholder = '' } = {}) => `
    <label class="g-field">
      <span class="g-field__label">${label}</span>
      <input class="g-field__input${st.bad.has(name) ? ' is-invalid' : ''}" name="${name}" type="${type}" value="${esc(st[name])}"
        ${auto ? `autocomplete="${auto}"` : ''} ${mode ? `inputmode="${mode}"` : ''} ${max ? `maxlength="${max}"` : ''} placeholder="${esc(placeholder)}"
        ${st.bad.has(name) ? 'aria-invalid="true"' : ''}>
    </label>`;

  const priceHtml = () => {
    if (!carReady()) return '<p class="g-price is-empty"><span>Your price</span><b>$149–$299</b></p>';
    return `<p class="g-price"><span>${esc(TIER_LABELS[tier()])}${st.fog ? ' + fog lights' : ''}</span><b>${dollars(totalCents())}</b></p>`;
  };

  function calendarHtml() {
    if (!carReady()) return '<p class="r-small">Add your car to see open times.</p>';
    if (st.daysError) return `<p class="r-error">Couldn’t load the calendar. <button type="button" class="g-textbtn" data-q="retry-days">Try again</button></p>`;
    if (st.loadingDays && !st.days.length) return '<p class="r-small">Loading open times…</p>';
    const open = st.days.filter((d) => d.slots.length);
    const moreLeft = st.until && st.until < addDays(today(), horizon - 1);
    if (!open.length) {
      return `<p class="r-small">${moreLeft ? 'Nothing open in the next two weeks.' : 'Nothing open right now.'}${tel ? ` Text us at <a class="g-inline" href="sms:${esc(tel)}">${esc(phoneText)}</a>.` : ''}</p>
        ${moreLeft ? `<button type="button" class="r-chip" data-q="more-days">Later dates</button>` : ''}`;
    }
    const day = open.find((d) => d.date === st.date);
    return `
      <div class="g-days" role="group" aria-label="Day">
        ${open.map((d) => {
          const l = dayLabel(d.date);
          return `<button type="button" class="g-day" data-day="${d.date}" aria-pressed="${d.date === st.date}"><span>${l.week}</span><b>${l.day}</b></button>`;
        }).join('')}
        ${moreLeft ? `<button type="button" class="g-day g-day--more" data-q="more-days"${st.loadingDays ? ' disabled' : ''}><span>More</span><b>days</b></button>` : ''}
      </div>
      ${day ? `<div class="g-times${st.bad.has('slot') ? ' is-invalid' : ''}" role="group" aria-label="Time">${day.slots.map((s) => `<button type="button" class="r-chip" data-slot="${esc(s)}" aria-pressed="${s === st.slot}">${esc(timeLabel(s, tz))}</button>`).join('')}</div>`
        : `<p class="r-small${st.bad.has('slot') ? ' g-bad' : ''}">Pick a day.</p>`}`;
  }

  function formHtml() {
    return `
      <form class="r-card g-quote" novalidate data-q-form>
        <div class="r-card__head"><h2 class="r-h3">Get your quote</h2></div>

        <fieldset class="g-step">
          <legend class="g-step__title">Your car</legend>
          <div class="g-row3">
            ${fieldHtml('year', 'Year', { mode: 'numeric', max: 4, placeholder: '2015' })}
            ${fieldHtml('make', 'Make', { max: 60, placeholder: 'Toyota' })}
            ${fieldHtml('model', 'Model', { max: 80, placeholder: 'Camry' })}
          </div>
          <button type="button" class="g-toggle" data-q="fog" aria-pressed="${st.fog}">
            <span class="g-toggle__box" aria-hidden="true"></span>
            <span>Add fog lights</span><b>+${dollars(prices.fog)}</b>
          </button>
          <div data-q-price>${priceHtml()}</div>
        </fieldset>

        <fieldset class="g-step">
          <legend class="g-step__title">Day and time</legend>
          <div data-q-calendar>${calendarHtml()}</div>
        </fieldset>

        <fieldset class="g-step">
          <legend class="g-step__title">Your details</legend>
          ${fieldHtml('name', 'Full name', { auto: 'name', max: 120 })}
          <div class="g-row2">
            ${fieldHtml('phone', 'Phone', { type: 'tel', auto: 'tel', mode: 'tel', max: 20 })}
            ${fieldHtml('email', 'Email', { type: 'email', auto: 'email', max: 254 })}
          </div>
          ${fieldHtml('address', 'Address where we’ll do the job', { auto: 'street-address', max: 300 })}
          <div class="g-field">
            <span class="g-field__label">Best way to reach you</span>
            <div class="g-chips${st.bad.has('preferred') ? ' is-invalid' : ''}" role="group" aria-label="Best way to reach you">
              ${CONTACTS.map(([k, l]) => `<button type="button" class="r-chip" data-contact="${k}" aria-pressed="${st.preferred === k}">${l}</button>`).join('')}
            </div>
          </div>
          <label class="g-trap" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
        </fieldset>

        <label class="g-agree${st.bad.has('agreed') ? ' is-invalid' : ''}">
          <input type="checkbox" name="agreed"${st.agreed ? ' checked' : ''}>
          <span class="g-agree__box" aria-hidden="true"></span>
          <span data-q-agree>${esc(agreementText()).replace('Terms of Service', `<a href="${esc(terms)}" target="_blank" rel="noopener">Terms of Service</a>`)}</span>
        </label>

        ${st.error ? `<p class="r-error" role="alert">${st.error}</p>` : ''}
        <button class="r-cta" type="submit"${st.sending ? ' disabled' : ''}><span>${st.sending ? 'Sending…' : 'Request my appointment'}</span><i>${ARROW}</i></button>
      </form>`;
  }

  function doneHtml() {
    const d = st.done;
    return `
      <div class="r-card g-done" tabindex="-1">
        <p class="r-eyebrow">Request sent</p>
        <h2 class="r-h3">Thanks, ${esc(d.first)}.</h2>
        <p class="r-text">We’ll ${CONTACT_VERB[d.preferred] ?? 'reach'} you shortly to confirm your appointment on ${esc(d.when)}.</p>
        <p class="r-small">${esc(d.car)} · ${esc(dollars(d.total))}</p>
        ${tel ? `<a class="r-cta r-cta--ghost" href="sms:${esc(tel)}"><span>Text us</span><i>${MSG}</i></a>` : ''}
      </div>`;
  }

  function closedHtml() {
    return `
      <div class="r-card">
        <h2 class="r-h3">Your car could be next</h2>
        <p class="r-small">We come to you, right in your driveway.</p>
        <a class="r-cta" href="${canBook ? '#quote' : WEBSITE_BOOKING}" ${canBook ? 'data-q="open"' : 'target="_blank" rel="noopener"'}><span>Get your quote</span><i>${ARROW}</i></a>
        ${tel ? `<a class="r-cta r-cta--ghost" href="sms:${esc(tel)}"><span>Text us</span><i>${MSG}</i></a>` : ''}
      </div>`;
  }

  function draw() {
    el.innerHTML = st.done ? doneHtml() : st.open ? formHtml() : closedHtml();
  }
  function drawCalendar() {
    const box = el.querySelector('[data-q-calendar]');
    if (box) box.innerHTML = calendarHtml();
  }
  function drawPrice() {
    const box = el.querySelector('[data-q-price]');
    if (box) box.innerHTML = priceHtml();
    const agree = el.querySelector('[data-q-agree]');
    if (agree) agree.innerHTML = esc(agreementText()).replace('Terms of Service', `<a href="${esc(terms)}" target="_blank" rel="noopener">Terms of Service</a>`);
  }

  /** Opens the form and brings it into view. */
  function open() {
    if (!canBook) {
      window.open(WEBSITE_BOOKING, '_blank', 'noopener');
      return;
    }
    if (!st.open && !st.done) {
      st.open = true;
      draw();
    }
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    if (st.open && !st.done) setTimeout(() => el.querySelector('[name="year"]')?.focus({ preventScroll: true }), 400);
  }

  /* ---------- typing and tapping ---------- */
  let carTimer = null;
  el.addEventListener('input', (e) => {
    const input = e.target;
    if (!input.name || !(input.name in st)) return;
    if (input.name === 'agreed') return;
    if (input.name === 'year') input.value = input.value.replace(/\D/g, '').slice(0, 4);
    st[input.name] = input.value;
    if (st.bad.delete(input.name)) input.classList.remove('is-invalid');
    if (['year', 'make', 'model'].includes(input.name)) {
      drawPrice();
      clearTimeout(carTimer);
      carTimer = setTimeout(() => {
        if (carReady()) loadDays();
        else drawCalendar();
      }, 450);
    }
  });
  el.addEventListener('change', (e) => {
    if (e.target.name === 'agreed') {
      st.agreed = e.target.checked;
      if (st.bad.delete('agreed')) e.target.closest('.g-agree').classList.remove('is-invalid');
    }
  });
  el.addEventListener('click', (e) => {
    const t = e.target;
    const q = t.closest('[data-q]')?.dataset.q;
    if (q === 'open') {
      e.preventDefault();
      open();
      return;
    }
    if (q === 'fog') {
      st.fog = !st.fog;
      t.closest('[data-q]').setAttribute('aria-pressed', String(st.fog));
      drawPrice();
      loadDays();
      return;
    }
    if (q === 'more-days') return loadDays(true);
    if (q === 'retry-days') {
      st.daysFor = '';
      return loadDays();
    }
    const day = t.closest('[data-day]');
    if (day) {
      st.date = day.dataset.day;
      st.slot = '';
      drawCalendar();
      return;
    }
    const slot = t.closest('[data-slot]');
    if (slot) {
      st.slot = slot.dataset.slot;
      st.bad.delete('slot');
      drawCalendar();
      return;
    }
    const contact = t.closest('[data-contact]');
    if (contact) {
      st.preferred = contact.dataset.contact;
      st.bad.delete('preferred');
      el.querySelectorAll('[data-contact]').forEach((b) => b.setAttribute('aria-pressed', String(b === contact)));
      contact.parentElement.classList.remove('is-invalid');
    }
  });

  const fail = (message, fields = []) => {
    st.sending = false;
    st.error = message;
    st.bad = new Set(fields);
    draw();
    const first = fields.length ? el.querySelector(`[name="${fields[0]}"]`) : null;
    (first ?? el.querySelector('.r-error'))?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    first?.focus({ preventScroll: true });
  };

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (st.sending) return;
    const form = e.target;
    // Read what's in the boxes (autofill doesn't always fire input events).
    ['year', 'make', 'model', 'name', 'phone', 'email', 'address'].forEach((k) => { st[k] = form.elements[k].value; });
    st.agreed = form.elements.agreed.checked;
    const digits = st.phone.replace(/\D/g, '').replace(/^1(\d{10})$/, '$1');
    const bad = [];
    const thisYear = new Date().getFullYear();
    if (!/^\d{4}$/.test(st.year) || Number(st.year) < 1950 || Number(st.year) > thisYear + 1) bad.push('year');
    if (clean(st.make).length < 2) bad.push('make');
    if (!clean(st.model)) bad.push('model');
    if (!st.slot) bad.push('slot');
    if (clean(st.name).split(' ').length < 2) bad.push('name');
    if (!/^\d{10}$/.test(digits)) bad.push('phone');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean(st.email))) bad.push('email');
    if (clean(st.address).length < 6) bad.push('address');
    if (!st.preferred) bad.push('preferred');
    if (!st.agreed) bad.push('agreed');
    if (bad.length) {
      const words = {
        year: 'the year', make: 'the make', model: 'the model', slot: 'a time', name: 'your full name', phone: 'a 10-digit phone',
        email: 'your email', address: 'the address', preferred: 'how to reach you', agreed: 'your OK to the terms',
      };
      const list = bad.map((k) => words[k]);
      if (list.length > 3) return fail('Fill in the boxes marked in red.', bad);
      return fail(`Add ${list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]}.`, bad);
    }

    const done = () => {
      st.done = {
        first: clean(st.name).split(' ')[0],
        preferred: st.preferred,
        when: whenLabel(st.slot, tz),
        car: [clean(st.year), clean(st.make), clean(st.model)].join(' '),
        total: totalCents(),
      };
      st.sending = false;
      draw();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.querySelector('.g-done')?.focus({ preventScroll: true });
    };
    if (form.elements.website.value) return done(); // a bot filled the hidden box: send nothing

    st.sending = true;
    st.error = '';
    st.bad = new Set();
    draw();
    if (sample) {
      await new Promise((r) => setTimeout(r, 600));
      return done();
    }
    st.requestId ||= crypto.randomUUID();
    const total = totalCents();
    const booking = {
      requestId: st.requestId,
      source: 'website',
      from,
      vehicle: { year: clean(st.year), make: clean(st.make), model: clean(st.model), tier: tier(), tierLabel: TIER_LABELS[tier()] },
      service: st.fog ? 'headfog' : 'head',
      priceCents: total,
      schedule: { slotStart: st.slot, date: st.date, timezone: tz, label: whenLabel(st.slot, tz) },
      contact: { name: clean(st.name), phone: digits, email: clean(st.email), address: clean(st.address), preferred: st.preferred },
      agreement: { accepted: true, text: agreementText(), version: AGREEMENT_VERSION, totalCents: total },
    };
    let res;
    try {
      res = await rpc('gallery_booking', { p_booking: booking });
    } catch (error) {
      const field = String(error.detail).match(/invalid_booking: (\w+)/)?.[1];
      const map = { year: 'year', make: 'make', model: 'model', name: 'name', phone: 'phone', email: 'email', address: 'address', slotStart: 'slot', preferred: 'preferred' };
      if (field && map[field]) return fail('Check the highlighted box.', [map[field]]);
      return fail(`Couldn’t send it. Check your connection and try again${tel ? `, or text us at <a class="g-inline" href="sms:${esc(tel)}">${esc(phoneText)}</a>` : ''}.`);
    }
    if (res?.ok) return done();
    st.requestId = ''; // nothing was booked: the next try is a new request
    const textUs = tel ? `Text us at <a class="g-inline" href="sms:${esc(tel)}">${esc(phoneText)}</a>` : 'Text us';
    if (res?.error === 'out_of_area') {
      let cities = '';
      try {
        const area = await rpc('service_area_check', { p_address: clean(st.address) });
        const list = area?.cities ?? [];
        cities = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] ?? '';
      } catch { /* the message still works without the list */ }
      return fail(`We only book online in ${esc(cities || 'our service area')}. Outside that? Text us your city${tel ? ` at <a class="g-inline" href="sms:${esc(tel)}">${esc(phoneText)}</a>` : ''} and we’ll send you a custom quote.`, ['address']);
    }
    if (res?.error === 'slot_taken' || res?.error === 'tech_unavailable') {
      st.slot = '';
      st.daysFor = '';
      loadDays();
      return fail('That time was just taken. Pick another one.', ['slot']);
    }
    if (res?.error === 'rate_limited') return fail(`Too many tries in a row. ${textUs} and we’ll book you in.`);
    if (res?.error === 'booking_closed') return fail(`Online booking is paused right now. ${textUs} and we’ll book you in.`);
    return fail(`Couldn’t send it. ${textUs}.`);
  });

  draw();
  return { open };
}
