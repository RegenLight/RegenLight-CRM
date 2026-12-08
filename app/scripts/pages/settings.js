/**
 * Settings: the landing page (#app-settings) and each section (#app-settings/<section>).
 *
 * Most sections are a form over the one business_settings row, described below as fields;
 * a field either is a column or sits in one of its JSON groups (payments, communication,
 * branding, booking). Hours, days off, service areas and inventory are lists of rows.
 *
 * Everyone on the team can read settings; only the owner and admins can save (row level
 * security). Inventory is open to the whole team, since workers use up the materials.
 */
import { rest } from '../data/api.js';
import { forgetBusiness, sampleTemplates, SAMPLE_STEPS, SAMPLE_MATERIALS } from '../data/records.js';
import { TEMPLATES, WORDS, templateText } from '../data/templates.js';
import { esc, field, checkbox, panel, formError, saveButton, button, showError, busy, watchEdits, markSaved, readOnlyNote, ask, titleCase } from './ui.js';

/* ---------- the landing page ---------- */

// live: changes how the CRM or booking works today. saved: kept for a feature still to come.
export const SECTIONS = [
  { id: 'business', label: 'Business', text: 'Name, phone, email, address and time zone.', live: true },
  { id: 'services', label: 'Services & pricing', text: 'Prices and job lengths for each service.', live: true },
  { id: 'scheduling', label: 'Scheduling & hours', text: 'Open hours, start times and days off.', live: true },
  { id: 'booking', label: 'Booking site', text: 'Online booking on or off, notice and how far ahead.', live: true },
  { id: 'team', label: 'Team & workers', text: 'Invite people, set roles, turn access off.', live: true },
  { id: 'inventory', label: 'Inventory', text: 'Materials on hand, prices and when to reorder.', live: true },
  { id: 'checklist', label: 'Job checklist', text: 'Steps, the items each one logs, prices and how far they go.', live: true },
  { id: 'messages', label: 'Messages', text: 'The texts the CRM fills in: offering times, rescheduling, results.', live: true },
  { id: 'service-areas', label: 'Service areas', text: 'The cities and ZIP codes you cover.' },
  { id: 'payments', label: 'Payments', text: 'Deposits, payment methods, tips and receipts.' },
  { id: 'communication', label: 'Communication', text: 'Who hears about bookings, reminders, quiet hours.' },
  { id: 'branding', label: 'Branding', text: 'Your color, logo and email signature.' },
];

export const settingsHome = {
  head: (data) => ({
    eyebrow: 'Settings',
    title: 'Settings',
    summary: data.user.isAdmin ? 'How Regen Light runs: the business, booking, the team.' : 'How Regen Light runs. Only the owner and admins can change these.',
  }),
  mount(root) {
    root.innerHTML = `
      <section class="section">
        <ul class="settings-list">
          ${SECTIONS.map((s) => `
            <li>
              <a class="settings-link" href="#app-settings/${s.id}">
                <span class="settings-link__text">
                  <span class="settings-link__title">${esc(s.label)}</span>
                  <span class="settings-link__desc">${esc(s.text)}</span>
                </span>
                <span class="chip ${s.live ? 'chip--accent' : 'chip--muted'}">${s.live ? 'Live' : 'Saved for later'}</span>
              </a>
            </li>`).join('')}
        </ul>
        <p class="field__hint">Live: changes the CRM and the booking form right away. Saved for later: kept now, used when that feature is connected.</p>
      </section>`;
  },
};

/* ---------- forms over the business_settings row ---------- */

const TIMEZONES = [
  ['America/Los_Angeles', 'Pacific'],
  ['America/Denver', 'Mountain'],
  ['America/Phoenix', 'Arizona'],
  ['America/Chicago', 'Central'],
  ['America/New_York', 'Eastern'],
  ['America/Anchorage', 'Alaska'],
  ['Pacific/Honolulu', 'Hawaii'],
];

const FORMS = {
  business: {
    title: 'Business',
    groups: [
      {
        title: 'Your business',
        fields: [
          { key: 'business_name', label: 'Business name', required: true, maxlength: 80 },
          { key: 'business_phone', label: 'Phone', type: 'tel', maxlength: 30 },
          { key: 'business_email', label: 'Email', type: 'email', maxlength: 254 },
          { key: 'website', label: 'Website', type: 'url', placeholder: 'https://regenlights.com', maxlength: 200 },
          { key: 'business_address', label: 'Address', maxlength: 200, wide: true, hint: 'Where you work from. Leave it blank if you’re mobile only.' },
          { key: 'timezone', label: 'Time zone', type: 'select', options: TIMEZONES, wide: true, hint: 'Booking days start and end in this time zone.' },
        ],
      },
      {
        title: 'Reviews',
        fields: [
          { key: 'review_url', label: 'Review link', type: 'url', maxlength: 300, wide: true, placeholder: 'https://g.page/r/…/review', hint: 'Your Google review link. Each client’s results page asks for a review with it.' },
        ],
      },
    ],
  },
  services: {
    title: 'Services & pricing',
    intro: 'Every new booking (the website form and the + button) is priced and timed from these. Keep the prices on your website the same.',
    groups: [
      {
        title: 'Cars & SUVs (Standard)',
        fields: [
          { key: 'standard_price_cents', label: 'Price', type: 'money' },
          { key: 'standard_minutes', label: 'Time block (hours)', type: 'hours', min: 0.5, max: 10, step: 0.5, hint: 'The job plus the drive to the next one. Who’s going is checked against this block.' },
        ],
      },
      {
        title: 'Trucks & Lux (Premium)',
        fields: [
          { key: 'premium_price_cents', label: 'Price', type: 'money' },
          { key: 'premium_minutes', label: 'Time block (hours)', type: 'hours', min: 0.5, max: 10, step: 0.5, hint: 'Trucks, luxury and performance cars.' },
        ],
      },
      {
        title: 'Fog Lights add-on',
        fields: [
          { key: 'fog_price_cents', label: 'Price', type: 'money' },
          { key: 'fog_minutes', label: 'Extra time (minutes)', type: 'number', min: 0, max: 300, step: 5, hint: '0 keeps Fog Lights jobs inside the 2- or 4-hour block.' },
        ],
      },
      {
        title: 'Warranty',
        fields: [
          { key: 'warranty_months', label: 'Warranty (months)', type: 'number', min: 0, max: 120, step: 1, hint: 'Shown on each client’s results page and their client card. 0 for none.' },
        ],
      },
    ],
  },
  booking: {
    title: 'Booking site',
    groups: [
      {
        title: 'Online booking',
        fields: [
          {
            key: 'booking_enabled',
            label: 'Take bookings on the website',
            type: 'bool',
            hint: 'Off: the website form shows no open times and takes no bookings. You can still book from the CRM.',
          },
          { key: 'min_notice_minutes', label: 'Minimum notice (hours)', type: 'hours', min: 0, max: 336, step: 0.5, hint: 'How soon a customer can book. The team can always book sooner.' },
          { key: 'horizon_days', label: 'Book up to (days ahead)', type: 'number', min: 1, max: 365 },
          { json: 'booking', key: 'page_url', label: 'Booking page', type: 'url', wide: true, placeholder: 'https://regenlights.com/book', hint: 'Where your booking form lives, for the link below.' },
          { json: 'booking', key: 'google_api_key', label: 'Google API key', type: 'text', wide: true, maxlength: 60, placeholder: 'AIza…', autocapitalize: 'off', hint: 'Address lookup on the + booking form. On the website, paste the same key in the form’s Google API Key box in Framer.' },
        ],
      },
    ],
    after: (row) =>
      row.booking?.page_url
        ? `<section class="section"><a class="btn" href="${esc(row.booking.page_url)}" target="_blank" rel="noopener">Open the booking page</a></section>`
        : '',
  },
  payments: {
    title: 'Payments',
    intro: 'Saved now, and used once card payments are connected.',
    groups: [
      {
        title: 'Collecting',
        fields: [
          { json: 'payments', key: 'collect', label: 'When customers pay', type: 'select', default: 'after', options: [['after', 'After the job'], ['deposit', 'Deposit when booking, rest after'], ['upfront', 'In full when booking']] },
          { json: 'payments', key: 'deposit_percent', label: 'Deposit (%)', type: 'number', default: 25, min: 0, max: 100 },
          {
            json: 'payments',
            key: 'methods',
            label: 'Payment methods you take',
            type: 'multi',
            default: ['card', 'cash'],
            options: [['card', 'Card'], ['cash', 'Cash'], ['check', 'Check'], ['zelle', 'Zelle'], ['venmo', 'Venmo'], ['cashapp', 'Cash App']],
          },
        ],
      },
      {
        title: 'Tips and receipts',
        fields: [
          { json: 'payments', key: 'tips', label: 'Ask for a tip', type: 'bool', default: true },
          { json: 'payments', key: 'tip_presets', label: 'Tip choices (%)', default: '15, 20, 25', maxlength: 40, hint: 'Separate with commas.' },
          { json: 'payments', key: 'receipts', label: 'Send receipts by', type: 'select', default: 'email', options: [['email', 'Email'], ['text', 'Text'], ['both', 'Email and text'], ['none', 'Don’t send']] },
          { json: 'payments', key: 'refund_days', label: 'Refunds within (days)', type: 'number', default: 30, min: 0, max: 365 },
        ],
      },
    ],
  },
  communication: {
    title: 'Communication',
    intro: 'Saved now. Messages go out once email and text sending are connected.',
    groups: [
      {
        title: 'Tell the team',
        fields: [
          { json: 'communication', key: 'notify_by', label: 'New bookings, tell me by', type: 'multi', default: ['email'], options: [['email', 'Email'], ['text', 'Text']] },
          { json: 'communication', key: 'notify_email', label: 'Email to', type: 'email', maxlength: 254 },
          { json: 'communication', key: 'notify_phone', label: 'Text to', type: 'tel', maxlength: 30 },
        ],
      },
      {
        title: 'Customers',
        fields: [
          { json: 'communication', key: 'confirm_by', label: 'Booking confirmation by', type: 'multi', default: ['email', 'text'], options: [['email', 'Email'], ['text', 'Text']] },
          { json: 'communication', key: 'reminder_hours', label: 'Reminder before the job', type: 'select', default: '24', options: [['0', 'No reminder'], ['2', '2 hours before'], ['24', 'The day before'], ['48', 'Two days before']] },
          { json: 'communication', key: 'sender_name', label: 'From name', default: 'Regen Light', maxlength: 60 },
          { json: 'communication', key: 'reply_to', label: 'Replies go to', type: 'email', maxlength: 254 },
          { json: 'communication', key: 'quiet_start', label: 'Quiet hours from', type: 'time', default: '20:00' },
          { json: 'communication', key: 'quiet_end', label: 'Until', type: 'time', default: '08:00' },
        ],
      },
    ],
  },
  branding: {
    title: 'Branding',
    intro: 'Saved now, for emails, receipts and invoices once they’re connected. The portal keeps the Regen Light look.',
    groups: [
      {
        title: 'Look',
        fields: [
          { json: 'branding', key: 'accent', label: 'Accent color', type: 'color', default: '#d0fe38' },
          { json: 'branding', key: 'logo_url', label: 'Logo (link to an image)', type: 'url', maxlength: 300, wide: true },
        ],
      },
      {
        title: 'Words',
        fields: [
          { json: 'branding', key: 'email_signature', label: 'Email signature', type: 'textarea', maxlength: 500, wide: true },
          { json: 'branding', key: 'invoice_footer', label: 'Invoice and receipt footer', type: 'textarea', maxlength: 500, wide: true },
        ],
      },
    ],
  },
};

const valueOf = (row, f) => {
  const v = f.json ? row[f.json]?.[f.key] : row[f.key];
  return v === undefined || v === null ? f.default ?? (f.type === 'multi' ? [] : f.type === 'bool' ? false : '') : v;
};

function fieldHtml(f, row, disabled) {
  const v = valueOf(row, f);
  const name = f.json ? `${f.json}.${f.key}` : f.key;
  if (f.type === 'bool') return `<div class="field field--wide">${checkbox({ name, label: f.label, checked: Boolean(v), disabled, hint: f.hint })}</div>`;
  if (f.type === 'multi') {
    return `
      <fieldset class="field field--wide">
        <legend class="field__label">${esc(f.label)}</legend>
        <div class="check-row">${f.options.map(([val, text]) => checkbox({ name, value: val, label: text, checked: v.includes(val), disabled })).join('')}</div>
      </fieldset>`;
  }
  if (f.type === 'color') {
    return `
      <label class="field">
        <span class="field__label">${esc(f.label)}</span>
        <input class="field__input field__color" type="color" name="${esc(name)}" value="${esc(v)}"${disabled ? ' disabled' : ''}>
      </label>`;
  }
  const shown = f.type === 'money' ? (Number(v) / 100).toFixed(2) : f.type === 'hours' ? Number(v) / 60 : v;
  return field({ ...f, type: f.type === 'hours' ? 'number' : f.type, name, value: shown, disabled });
}

/** Reads the form back into a business_settings update (JSON groups merged, not replaced). */
function collect(form, spec, row) {
  const patch = {};
  for (const f of spec.groups.flatMap((g) => g.fields)) {
    const name = f.json ? `${f.json}.${f.key}` : f.key;
    let v;
    if (f.type === 'bool') v = form.querySelector(`[name="${name}"]`).checked;
    else if (f.type === 'multi') v = [...form.querySelectorAll(`[name="${name}"]:checked`)].map((i) => i.value);
    else {
      const raw = form.querySelector(`[name="${name}"]`).value.trim();
      if (f.required && !raw) throw new Error(`Enter the ${f.label.toLowerCase()}.`);
      if (f.type === 'money' || f.type === 'number' || f.type === 'hours') {
        const n = Number(raw);
        if (raw === '' || !Number.isFinite(n) || n < 0) throw new Error(`Enter a number for ${f.label.toLowerCase()}.`);
        if (f.min !== undefined && (f.type === 'hours' ? n : n) < f.min) throw new Error(`${f.label} can’t be under ${f.min}.`);
        if (f.max !== undefined && n > f.max) throw new Error(`${f.label} can’t be over ${f.max}.`);
        v = f.type === 'money' ? Math.round(n * 100) : f.type === 'hours' ? Math.round(n * 60) : Math.round(n);
      } else {
        if (f.type === 'email' && raw && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw)) throw new Error(`${f.label}: enter a valid email address.`);
        if (f.type === 'url' && raw && !/^https?:\/\/\S+\.\S+/.test(raw)) throw new Error(`${f.label}: enter a full link, starting with https://`);
        if (f.key === 'google_api_key' && raw && !/^AIza[\w-]{30,}$/.test(raw)) throw new Error('That doesn’t look like a Google API key. It starts with AIza.');
        v = f.json ? raw : raw || null;
      }
    }
    if (f.json) patch[f.json] = { ...(patch[f.json] ?? row[f.json] ?? {}), [f.key]: v };
    else patch[f.key] = v;
  }
  return patch;
}

async function loadSettings() {
  const [row] = await rest('business_settings?select=*&id=eq.true');
  if (!row) throw new Error('Settings are missing from the database.');
  return row;
}

const loading = (text) => `<div class="section"><p class="empty-state">${esc(text)}</p></div>`;
const failed = (error) => `<div class="section"><p class="error-box" role="alert">${esc(error.message)}</p></div>`;

function formPage(id) {
  const spec = FORMS[id];
  return {
    head: () => ({ eyebrow: 'Settings', title: spec.title, summary: spec.intro }),
    async mount(root, data, ctx) {
      root.innerHTML = loading('Loading…');
      let row;
      try {
        row = await loadSettings();
      } catch (error) {
        root.innerHTML = failed(error);
        return;
      }
      const locked = !data.user.isAdmin;
      root.innerHTML = `
        <form class="form" data-form="settings" novalidate>
          ${locked ? `<div class="section">${readOnlyNote(data)}</div>` : ''}
          ${spec.groups.map((g) => panel(g.title, `<div class="form-grid">${g.fields.map((f) => fieldHtml(f, row, locked)).join('')}</div>`)).join('')}
          ${locked ? '' : `<section class="section">${formError()}<div class="form__actions">${saveButton()}</div></section>`}
        </form>
        ${spec.after?.(row) ?? ''}`;
      watchEdits(root);
      const form = root.querySelector('form');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        let patch;
        try {
          patch = collect(form, spec, row);
        } catch (error) {
          return showError(form, error.message);
        }
        showError(form, '');
        const done = busy(form);
        try {
          const [saved] = await rest('business_settings?id=eq.true', { method: 'PATCH', body: patch });
          if (!saved) throw new Error('Only the owner and admins can change this.');
          row = saved;
          markSaved(form);
          ctx.toast('Saved.');
        } catch (error) {
          showError(form, error.message);
        }
        done();
      });
    },
  };
}

/* ---------- Scheduling & hours: open hours per weekday, start-time spacing, days off ---------- */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const hm = (t) => (t ?? '').slice(0, 5);

const schedulingPage = {
  head: () => ({ eyebrow: 'Settings', title: 'Scheduling & hours', summary: 'The booking calendar offers a time only when it’s inside these hours and someone on the team is working and free for the whole job.' }),
  async mount(root, data, ctx) {
    root.innerHTML = loading('Loading…');
    let row, hours, offDays;
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    try {
      [row, hours, offDays] = await Promise.all([
        loadSettings(),
        rest('business_hours?select=*'),
        rest(`blackout_dates?select=*&day=gte.${todayIso}&order=day`),
      ]);
    } catch (error) {
      root.innerHTML = failed(error);
      return;
    }
    const locked = !data.user.isAdmin;
    const dis = locked ? ' disabled' : '';
    const byDay = new Map(hours.map((h) => [h.weekday, h]));
    root.innerHTML = `
      ${locked ? `<div class="section">${readOnlyNote(data)}</div>` : ''}
      <form class="form" data-form="hours" novalidate>
        ${panel('Open hours', `
          <div class="hours">
            ${ORDER.map((d) => {
              const h = byDay.get(d);
              return `
                <div class="hours__row${h ? '' : ' is-closed'}" data-day="${d}">
                  ${checkbox({ name: `open-${d}`, label: WEEKDAYS[d], checked: Boolean(h), disabled: locked })}
                  <label class="hours__time"><span class="visually-hidden">${WEEKDAYS[d]} opens</span>
                    <input class="field__input" type="time" name="first-${d}" value="${hm(h?.first_start) || '09:00'}" step="900"${dis}></label>
                  <span class="hours__to" aria-hidden="true">to</span>
                  <label class="hours__time"><span class="visually-hidden">${WEEKDAYS[d]} closes</span>
                    <input class="field__input" type="time" name="last-${d}" value="${hm(h?.closes) || '18:00'}" step="900"${dis}></label>
                </div>`;
            }).join('')}
          </div>`, { hint: 'When you open and close each day. Jobs start from opening and have to <em>finish</em> by closing, so a 4-hour job is offered until 2 PM on a 9 to 6 day. Who works which days and hours is set per person in <a href="#app-settings/team">Team & workers</a> (anyone not set works these hours).' })}
        ${panel('Start times', `
          <div class="form-grid">
            ${field({
              name: 'slot_interval_minutes',
              label: 'Start times every',
              type: 'select',
              value: row.slot_interval_minutes,
              disabled: locked,
              options: [[15, '15 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, 'Hour'], [90, '90 minutes'], [120, '2 hours']],
            })}
          </div>`, { hint: 'How far apart the start times on the booking calendar are. How many jobs can run at once comes from who’s working.' })}
        ${locked ? '' : `<section class="section">${formError()}<div class="form__actions">${saveButton()}</div></section>`}
      </form>
      ${panel('Days off', `
        <ul class="row-list">
          ${offDays.map((o) => `
            <li class="row-item">
              <span class="row-item__main">${esc(new Date(`${o.day}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</span>
              <span class="row-item__sub">${esc(o.reason ?? '')}</span>
              ${locked ? '' : button('Remove', { action: 'remove-day', tone: 'quiet', extra: ` data-day="${esc(o.day)}"` })}
            </li>`).join('') || '<li class="row-item row-item--empty">No days off coming up.</li>'}
        </ul>
        ${locked ? '' : `
        <form class="form" data-form="day-off" novalidate>
          <div class="form-grid">
            ${field({ name: 'day', label: 'Date', type: 'date', min: todayIso, required: true })}
            ${field({ name: 'reason', label: 'Reason (optional)', maxlength: 80, placeholder: 'Holiday' })}
          </div>
          ${formError()}
          <div class="form__actions">${saveButton('Add day off')}</div>
        </form>`}`, { hint: 'No bookings on these dates. Jobs already booked stay booked.' })}`;
    watchEdits(root);

    const hoursForm = root.querySelector('[data-form="hours"]');
    hoursForm.addEventListener('change', (event) => {
      const box = event.target.closest('[name^="open-"]');
      if (box) box.closest('.hours__row').classList.toggle('is-closed', !box.checked);
    });
    hoursForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const open = [];
      const closed = [];
      for (const d of ORDER) {
        if (!hoursForm[`open-${d}`].checked) {
          closed.push(d);
          continue;
        }
        const first = hoursForm[`first-${d}`].value;
        const last = hoursForm[`last-${d}`].value;
        if (!first || !last) return showError(hoursForm, `Enter both times for ${WEEKDAYS[d]}.`);
        if (last <= first) return showError(hoursForm, `${WEEKDAYS[d]}: closing has to be after opening.`);
        // last_start follows closing (the database sets it); a job still has to finish by closing.
        open.push({ weekday: d, first_start: first, closes: last, last_start: first });
      }
      showError(hoursForm, '');
      const done = busy(hoursForm);
      try {
        await Promise.all([
          open.length && rest('business_hours', { method: 'POST', body: open, headers: { Prefer: 'resolution=merge-duplicates,return=representation' } }),
          closed.length && rest(`business_hours?weekday=in.(${closed.join(',')})`, { method: 'DELETE' }),
          rest('business_settings?id=eq.true', { method: 'PATCH', body: { slot_interval_minutes: Number(hoursForm.slot_interval_minutes.value) } }),
        ]);
        markSaved(hoursForm);
        ctx.toast('Hours saved.');
      } catch (error) {
        showError(hoursForm, error.message);
      }
      done();
    });

    const dayForm = root.querySelector('[data-form="day-off"]');
    dayForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!dayForm.day.value) return showError(dayForm, 'Pick a date.');
      showError(dayForm, '');
      const done = busy(dayForm, 'Adding…');
      try {
        await rest('blackout_dates', { method: 'POST', body: { day: dayForm.day.value, reason: dayForm.reason.value.trim() || null } });
        ctx.toast('Day off added.');
        schedulingPage.mount(root, data, ctx);
      } catch (error) {
        done();
        showError(dayForm, error.status === 409 ? 'That date is already a day off.' : error.message);
      }
    });
    root.querySelectorAll('[data-action="remove-day"]').forEach((b) =>
      b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          await rest(`blackout_dates?day=eq.${b.dataset.day}`, { method: 'DELETE' });
          ctx.toast('Day off removed.');
          schedulingPage.mount(root, data, ctx);
        } catch (error) {
          b.disabled = false;
          ctx.toast(error.message, 'error');
        }
      }),
    );
  },
};

/* ---------- lists of rows: service areas and inventory ---------- */

/**
 * One small form per row (edit in place, Save / Remove), then a button at the bottom that
 * opens a blank one to add a row.
 * spec: { table, order, fields: [{ key, label, type, ... }], toRow(form), empty, canEdit(data),
 *         sample (rows to show before the CRM is connected) }
 */
const sampleRows = {};

function listPage(spec) {
  const page = {
    head: (data) => ({ eyebrow: 'Settings', title: spec.title, summary: spec.summary?.(data) }),
    async mount(root, data, ctx) {
      root.innerHTML = loading('Loading…');
      let rows;
      const live = data.mode === 'live' || !spec.sample;
      try {
        rows = live ? await rest(`${spec.table}?select=*&order=${spec.order}`) : (sampleRows[spec.table] ??= spec.sample());
      } catch (error) {
        root.innerHTML = failed(error);
        return;
      }
      const editable = spec.canEdit(data);
      const rowForm = (r) => `
        <form class="form row-form" data-id="${esc(r?.id ?? '')}" novalidate>
          ${spec.badge?.(r) ?? ''}
          <div class="form-grid form-grid--${spec.columns ?? 2}">
            ${spec.fields.map((f) => (f.type === 'bool'
              ? `<div class="field field--wide">${checkbox({ name: f.key, label: f.label, checked: r ? Boolean(r[f.key]) : f.default ?? true, disabled: !editable })}</div>`
              : field({ ...f, name: f.key, value: r ? spec.show?.(f, r[f.key]) ?? r[f.key] ?? '' : f.default ?? '', disabled: !editable }))).join('')}
          </div>
          ${formError()}
          ${editable ? `<div class="form__actions">${r ? `${saveButton('Save')}${button('Remove', { action: 'remove-row', tone: 'quiet' })}` : `${saveButton(spec.addLabel)}${button('Cancel', { action: 'cancel-add', tone: 'quiet' })}`}</div>` : ''}
        </form>`;
      root.innerHTML = `
        ${editable ? '' : `<div class="section">${readOnlyNote(data)}</div>`}
        ${spec.intro ? `<div class="section"><p class="field__hint">${esc(spec.intro)}</p></div>` : ''}
        <section class="section">
          <h2 class="panel__title">${esc(spec.listTitle)}</h2>
          ${rows.length ? `<div class="row-forms">${rows.map((r) => `<div class="panel panel--row${spec.flag?.(r) ? ' is-flagged' : ''}">${rowForm(r)}</div>`).join('')}</div>` : `<p class="empty-state">${esc(spec.empty)}</p>`}
        </section>
        ${editable ? `
          <div class="section add-row" data-add-row>${button(`+ ${spec.addTitle}`, { action: 'open-add', tone: 'quiet' })}</div>
          <div data-add-form hidden>${panel(spec.addTitle, rowForm(null))}</div>` : ''}`;
      watchEdits(root);
      // The add form stays closed until you ask for it.
      const addRow = root.querySelector('[data-add-row]');
      const addForm = root.querySelector('[data-add-form]');
      root.querySelector('[data-action="open-add"]')?.addEventListener('click', () => {
        addRow.hidden = true;
        addForm.hidden = false;
        addForm.querySelector('input:not([type="hidden"])')?.focus();
      });
      root.querySelector('[data-action="cancel-add"]')?.addEventListener('click', () => {
        addForm.querySelector('form').reset();
        addForm.querySelector('form').removeAttribute('data-dirty');
        addForm.hidden = true;
        addRow.hidden = false;
      });

      root.querySelectorAll('.row-form').forEach((form) => {
        const id = form.dataset.id;
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          let body;
          try {
            body = spec.toRow(form);
          } catch (error) {
            return showError(form, error.message);
          }
          showError(form, '');
          const done = busy(form, id ? 'Saving…' : 'Adding…');
          try {
            if (!live) {
              const list = sampleRows[spec.table];
              if (id) Object.assign(list.find((r) => String(r.id) === id), body);
              else list.push({ ...body, id: `new-${Date.now().toString(36)}` });
            } else if (id) await rest(`${spec.table}?id=eq.${id}`, { method: 'PATCH', body });
            else await rest(spec.table, { method: 'POST', body });
            ctx.toast(id ? 'Saved.' : 'Added.');
            markSaved(form);
            if (spec.after) await spec.after(ctx);
            page.mount(root, data, ctx);
          } catch (error) {
            done();
            showError(form, error.message);
          }
        });
        form.querySelector('[data-action="remove-row"]')?.addEventListener('click', async () => {
          const name = form.querySelector('[name="name"]')?.value || 'this';
          if (!(await ask({ title: `Remove ${name}?`, yes: 'Remove', no: 'Keep it' }))) return;
          const done = busy(form, 'Removing…');
          try {
            if (live) await rest(`${spec.table}?id=eq.${id}`, { method: 'DELETE' });
            else sampleRows[spec.table] = sampleRows[spec.table].filter((r) => String(r.id) !== id);
            ctx.toast('Removed.');
            if (spec.after) await spec.after(ctx);
            page.mount(root, data, ctx);
          } catch (error) {
            done();
            showError(form, error.message);
          }
        });
      });
    },
  };
  return page;
}

const text = (form, key, label, { required = false } = {}) => {
  const v = form[key].value.trim();
  if (required && !v) throw new Error(`Enter the ${label}.`);
  return v;
};
const amount = (form, key, label) => {
  const raw = form[key].value.trim();
  const n = Number(raw);
  if (raw === '' || !Number.isFinite(n) || n < 0) throw new Error(`Enter a number for ${label} (0 or more).`);
  return n;
};

/** "amazon.com/dp/123" → "https://amazon.com/dp/123"; empty → null. */
const buyLink = (form) => {
  const raw = (form.buy_url?.value ?? '').trim();
  if (!raw) return null;
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let ok = false;
  try {
    const u = new URL(url);
    ok = /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !/\s/.test(url) && url.length <= 1000;
  } catch {}
  if (!ok) throw new Error('Enter the link to where you buy it, like amazon.com/…');
  return url;
};

const serviceAreasPage = listPage({
  title: 'Service areas',
  table: 'service_areas',
  order: 'name',
  intro: 'The places you drive to. Saved now; the booking form will use them to check addresses and add travel fees.',
  canEdit: (data) => data.user.isAdmin,
  addTitle: 'Add an area',
  addLabel: 'Add area',
  listTitle: 'Your areas',
  empty: 'No service areas yet.',
  fields: [
    { key: 'name', label: 'Area name', required: true, maxlength: 80, placeholder: 'Tri-Valley' },
    { key: 'travel_fee_cents', label: 'Travel fee', type: 'money', default: '0.00' },
    { key: 'places', label: 'Cities and ZIP codes', type: 'textarea', rows: 2, wide: true, maxlength: 1000, placeholder: 'San Ramon, Danville, 94583, 94526' },
    { key: 'active', label: 'Serving this area', type: 'bool', default: true },
  ],
  show: (f, v) => (f.type === 'money' ? (Number(v) / 100).toFixed(2) : v),
  flag: (r) => !r.active,
  toRow: (form) => ({
    name: text(form, 'name', 'area name', { required: true }),
    travel_fee_cents: Math.round(amount(form, 'travel_fee_cents', 'the travel fee') * 100),
    places: text(form, 'places', 'places') || null,
    active: form.active.checked,
  }),
});

const inventoryPage = listPage({
  title: 'Inventory',
  table: 'materials',
  order: 'sort,name',
  intro: 'Counted materials (like sanding discs) are counted one by one on a job. Bottles, rolls and pads are marked “still has more” or “finished” on a job, and the cost per car comes from how many cars past ones lasted.',
  summary: (data) => {
    const low = data.materials.filter((m) => m.onHand <= m.reorderAt).length;
    return low ? `${low} ${low === 1 ? 'material is' : 'materials are'} at or below the reorder point` : 'Everything’s stocked';
  },
  canEdit: () => true,
  columns: 4,
  addTitle: 'Add a material',
  addLabel: 'Add material',
  sample: () => SAMPLE_MATERIALS.map((m) => ({ ...m, buy_url: null })),
  listTitle: 'Materials',
  empty: 'No materials added yet.',
  fields: [
    { key: 'name', label: 'Name', required: true, maxlength: 80, wide: true },
    { key: 'unit', label: 'Unit', default: 'each', maxlength: 20 },
    { key: 'on_hand', label: 'On hand', type: 'number', min: 0, step: 'any', inputmode: 'decimal', default: 0, hint: 'Single ones, not packs' },
    { key: 'reorder_at', label: 'Reorder at', type: 'number', min: 0, step: 'any', inputmode: 'decimal', default: 0 },
    { key: 'kind', label: 'On a job', type: 'select', default: 'item', options: [['item', 'Still has more / Finished it'], ['wear', 'Still good / Trashed'], ['count', 'Count how many (discs)']] },
    { key: 'buy_url', label: 'Where to buy it', type: 'url', maxlength: 1000, wide: true, placeholder: 'amazon.com/…', hint: 'Adds a Reorder button to the running-low email' },
    { key: 'per_pack', label: 'How many in a pack', type: 'number', min: 1, step: 1, inputmode: 'numeric', default: 1, hint: 'Wool pads: 3. Discs: 50' },
    { key: 'price_cents', label: 'Price for the pack', type: 'money', default: '0.00' },
  ],
  show: (f, v) => (f.key === 'name' ? titleCase(v) : f.type === 'money' ? (Number(v) / 100).toFixed(2) : v),
  flag: (r) => Number(r.on_hand) <= Number(r.reorder_at),
  badge: (r) => (r && Number(r.on_hand) <= Number(r.reorder_at) ? '<p class="chip chip--warning">Reorder</p>' : ''),
  toRow: (form) => ({
    name: titleCase(text(form, 'name', 'name', { required: true })),
    unit: text(form, 'unit', 'unit') || 'each',
    on_hand: amount(form, 'on_hand', 'on hand'),
    reorder_at: amount(form, 'reorder_at', 'reorder at'),
    kind: ['count', 'wear'].includes(form.kind.value) ? form.kind.value : 'item',
    price_cents: Math.round(amount(form, 'price_cents', 'the price') * 100),
    per_pack: Math.max(1, Math.round(amount(form, 'per_pack', 'how many in a pack') || 1)),
    buy_url: buyLink(form),
  }),
  after: (ctx) => ctx.refresh(), // the Today page's low-stock alert
});

/* ---------- Job checklist: the steps, and the items each one logs ---------- */

const LOG_WAYS = [
  ['item', 'Still has more / Finished it'],
  ['wear', 'Still good / Trashed'],
  ['count', 'Count how many (− / +)'],
];
const NEW_ITEM = { name: '', kind: 'item', unit: '', price_cents: 0, per_pack: 1, est_cars: 20, on_hand: 0, reorder_at: 0, buy_url: '' };
const ITEM_COLS = 'id,name,unit,kind,price_cents,per_pack,est_cars,on_hand,reorder_at,buy_url,cars_on_current,cars_per_unit,sort';

/** "Lasts about 24 cars · $0.58/car" from the real average once there is one. */
function itemCostLine(m) {
  if (m.kind === 'count') return `$${(m.price_cents / Math.max(1, m.per_pack) / 100).toFixed(2)} per ${m.unit || 'one'} · ${Number(m.on_hand)} on hand`;
  const done = (m.cars_per_unit ?? []).filter((n) => n > 0);
  const cars = done.length ? done.reduce((a, n) => a + n, 0) / done.length : m.est_cars || 20;
  const basis = done.length ? `from ${done.length} finished` : 'your first guess';
  const one = m.price_cents / Math.max(1, m.per_pack);
  return `Lasts about ${Math.round(cars)} cars (${basis}) · $${(one / Math.max(1, cars) / 100).toFixed(2)}/car`;
}

function itemForm(m, locked, { isNew = false, forStep = null, usedIn = null } = {}) {
  const dis = locked ? ' disabled' : '';
  const count = m.kind === 'count';
  const where = usedIn == null ? '' : usedIn.length
    ? `<p class="cs-item__used">On ${usedIn.map(esc).join(', ')}</p>`
    : '<p class="cs-item__used cs-item__used--loose">Not on any step, so jobs don’t track it</p>';
  return `
    <form class="form cs-item${isNew ? ' cs-item--new' : ''}${usedIn && !usedIn.length ? ' is-loose' : ''}" data-item="${esc(m.id ?? '')}"${forStep != null ? ` data-for-step="${forStep}"` : ''} novalidate>
      ${isNew ? '<h3 class="cs-item__title">New item</h3>' : `<p class="cs-item__cost">${esc(itemCostLine(m))}</p>${where}`}
      <div class="form-grid cs-item__grid">
        <label class="field field--wide"><span class="field__label">Item</span>
          <input class="field__input" name="name" maxlength="80" value="${esc(titleCase(m.name))}" placeholder="Alcohol Spray" required${dis}></label>
        <label class="field field--wide"><span class="field__label">On a job, it’s</span>
          <select class="field__input field__select" name="kind"${dis}>${LOG_WAYS.map(([v, t]) => `<option value="${v}"${v === m.kind ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">Unit</span>
          <input class="field__input" name="unit" maxlength="20" value="${esc(m.unit ?? '')}" placeholder="${count ? 'disc' : 'bottle'}"${dis}>
          <span class="field__hint" data-hint="unit">${count ? 'disc, sheet' : 'bottle, pad, roll, towel'}</span></label>
        <label class="field" data-show="item"${count ? ' hidden' : ''}><span class="field__label">Cars one lasts</span>
          <input class="field__input" name="est_cars" type="number" inputmode="numeric" min="1" step="1" value="${Number(m.est_cars) || 20}"${dis}>
          <span class="field__hint">A first guess. Finishing a few makes it exact.</span></label>
        <label class="field"><span class="field__label">On hand</span>
          <input class="field__input" name="on_hand" type="number" inputmode="decimal" min="0" step="any" value="${Number(m.on_hand) || 0}"${dis}>
          <span class="field__hint">Single ones, not packs</span></label>
        <label class="field"><span class="field__label">Reorder at</span>
          <input class="field__input" name="reorder_at" type="number" inputmode="decimal" min="0" step="any" value="${Number(m.reorder_at) || 0}"${dis}></label>
        <label class="field field--wide"><span class="field__label">Where to buy it</span>
          <input class="field__input" name="buy_url" type="url" maxlength="1000" value="${esc(m.buy_url ?? '')}" placeholder="amazon.com/…" autocomplete="off" autocapitalize="off" spellcheck="false"${dis}>
          <span class="field__hint">Adds a Reorder button to the running-low email</span></label>
        <label class="field"><span class="field__label">How many in a pack</span>
          <input class="field__input" name="per_pack" type="number" inputmode="numeric" min="1" step="1" value="${Number(m.per_pack) || 1}"${dis}>
          <span class="field__hint">Wool pads: 3. Discs: 50</span></label>
        <label class="field"><span class="field__label">Price for the pack</span>
          <span class="field__money"><input class="field__input field__input--money" name="price" type="number" inputmode="decimal" step="0.01" min="0" value="${(Number(m.price_cents) / 100).toFixed(2)}"${dis}></span></label>
      </div>
      ${formError()}
      ${locked ? '' : `<div class="form__actions">${isNew
        ? `${saveButton(forStep != null ? 'Add to this step' : 'Add item')}${button('Cancel', { action: 'cancel-item', tone: 'quiet' })}`
        : `${saveButton('Save')}${button('Remove', { action: 'remove-item', tone: 'quiet' })}`}</div>`}
    </form>`;
}

function readItem(form) {
  const name = form.name.value.trim();
  if (!name) throw new Error('Give the item a name.');
  const num = (key, label, min = 0) => {
    const n = Number(form[key].value);
    if (form[key].value.trim() === '' || !Number.isFinite(n) || n < min) throw new Error(`Enter a number for ${label}${min ? ` (${min} or more)` : ''}.`);
    return n;
  };
  const kind = form.kind.value;
  return {
    name: titleCase(name),
    kind,
    unit: form.unit.value.trim() || (kind === 'count' ? 'each' : kind === 'wear' ? 'pad' : 'bottle'),
    price_cents: Math.round(num('price', 'the price') * 100),
    per_pack: Math.max(1, Math.round(num('per_pack', 'how many in a pack', 1))),
    est_cars: Math.max(1, Math.round(num('est_cars', 'cars one lasts', 1))),
    on_hand: num('on_hand', 'on hand'),
    reorder_at: num('reorder_at', 'reorder at'),
    buy_url: buyLink(form),
  };
}

/*
 * Two tabs:
 *   Steps   the order a job goes in, and which items each step logs. Drag a step by its
 *           handle to reorder it; drag an item from "Your items" onto a step to log it there,
 *           between steps to move it, or back onto "Your items" to take it off. Tapping works
 *           too: "+ Add item" on a step, × on an item.
 *   Items   every item: what it costs, how many come in a pack, where to buy it, how many
 *           are on the shelf. "+ New item" at the bottom opens the form.
 * An item no step logs is flagged in both tabs, so nothing you buy goes untracked.
 */
const sampleChecklist = { steps: null, items: null };
let checklistListeners = null;

/** Where the page reads and saves: the database, or (before it's connected) the sample. */
function checklistStore(data) {
  if (data.mode === 'live') {
    return {
      async load() {
        const [row, mats] = await Promise.all([loadSettings(), rest(`materials?select=${ITEM_COLS}&order=sort,name`)]);
        return { steps: Array.isArray(row.job_steps) ? row.job_steps : [], items: mats };
      },
      async saveSteps(steps) {
        const [saved] = await rest('business_settings?id=eq.true', { method: 'PATCH', body: { job_steps: steps } });
        if (!saved) throw new Error('Only the owner and admins can change this.');
      },
      async saveItem(id, body) {
        const [row] = await rest(`materials?id=eq.${id}&select=${ITEM_COLS}`, { method: 'PATCH', body });
        return row;
      },
      async addItem(body) {
        const [row] = await rest(`materials?select=${ITEM_COLS}`, { method: 'POST', body });
        return row;
      },
      removeItem: (id) => rest(`materials?id=eq.${id}`, { method: 'DELETE' }),
    };
  }
  sampleChecklist.steps ??= SAMPLE_STEPS.map((st) => ({ ...st, materials: [...st.materials] }));
  sampleChecklist.items ??= SAMPLE_MATERIALS.map((m) => ({ ...m }));
  const copy = () => ({ steps: sampleChecklist.steps.map((st) => ({ ...st, materials: [...st.materials] })), items: sampleChecklist.items.map((m) => ({ ...m })) });
  return {
    load: async () => copy(),
    async saveSteps(steps) {
      sampleChecklist.steps = steps.map((st) => ({ ...st, materials: [...st.materials] }));
    },
    async saveItem(id, body) {
      sampleChecklist.items = sampleChecklist.items.map((m) => (m.id === id ? { ...m, ...body } : m));
      return sampleChecklist.items.find((m) => m.id === id);
    },
    async addItem(body) {
      const row = { cars_on_current: 0, cars_per_unit: [], ...body, id: `s-new-${Date.now().toString(36)}` };
      sampleChecklist.items.push(row);
      return row;
    },
    async removeItem(id) {
      sampleChecklist.items = sampleChecklist.items.filter((m) => m.id !== id);
    },
  };
}

const GRIP = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><g fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g></svg>';

const checklistPage = {
  head: () => ({
    eyebrow: 'Settings',
    title: 'Job checklist',
    summary: 'The steps on every job, in order, and the items each one logs.',
  }),
  async mount(root, data, ctx) {
    root.innerHTML = loading('Loading…');
    const store = checklistStore(data);
    let steps;
    let items;
    try {
      ({ steps, items } = await store.load());
      steps = steps.map((st) => ({ ...st, materials: [...(st.materials ?? [])] }));
    } catch (error) {
      root.innerHTML = failed(error);
      return;
    }
    const locked = !data.user.isAdmin;
    let tab = sessionStorage.getItem('checklist-tab') === 'items' ? 'items' : 'steps';
    let picking = null; // the step whose "+ Add item" list is open
    let newFor = null; // a step index, or 'list', with the new-item form open

    const item = (id) => items.find((m) => m.id === id);
    const usedIn = (id) => steps.filter((st) => st.materials.includes(id));
    const untracked = () => items.filter((m) => !usedIn(m.id).length);
    const group = (fog) => steps.map((st, i) => (Boolean(st.fog) === fog ? i : -1)).filter((i) => i >= 0);
    const name = (m) => esc(titleCase(m.name));

    const stepItems = (st, i) => `
      <div class="cs-chips cs-drop" data-step-items="${i}">
        ${st.materials.map(item).filter(Boolean).map((m) => `
          <span class="cs-chip cs-chip--on" data-drag="item" data-id="${esc(m.id)}" data-from="${i}">
            <span>${name(m)}</span>
            ${locked ? '' : `<button class="cs-chip__x" type="button" data-cs="take-off" data-i="${i}" data-id="${esc(m.id)}" aria-label="Take ${esc(titleCase(m.name))} off this step">×</button>`}
          </span>`).join('')}
        ${locked ? '' : `<button class="cs-chip cs-chip--new" type="button" data-cs="pick" data-i="${i}" aria-expanded="${picking === i}">+ Add item</button>`}
      </div>
      ${picking === i ? `
        <div class="cs-pick">
          <p class="cs-step__logs">Tap to add:</p>
          <div class="cs-chips">
            ${items.filter((m) => !st.materials.includes(m.id)).map((m) => `<button class="cs-chip" type="button" data-cs="add-to" data-i="${i}" data-id="${esc(m.id)}">${name(m)}</button>`).join('')}
            <button class="cs-chip cs-chip--new" type="button" data-cs="new-item" data-i="${i}">+ New item</button>
          </div>
        </div>` : ''}
      ${newFor === i ? itemForm(NEW_ITEM, false, { isNew: true, forStep: i }) : ''}`;

    const stepCard = (st, i, g) => `
      <div class="panel cs-step" data-step="${i}" data-fog="${st.fog ? 1 : 0}">
        <div class="cs-step__head">
          ${locked ? '' : `<button class="cs-grip" type="button" data-drag="step" data-i="${i}" aria-label="Move ${esc(titleCase(st.label) || 'this step')}. Drag, or use the arrow keys.">${GRIP}</button>`}
          <span class="cs-step__num">${g.indexOf(i) + 1}</span>
          <label class="cs-step__label"><span class="visually-hidden">Step name</span>
            <input class="field__input" name="label" maxlength="80" value="${esc(titleCase(st.label))}" placeholder="What gets done" data-i="${i}"${locked ? ' disabled' : ''}></label>
          ${locked ? '' : `<button class="cs-icon" type="button" data-cs="remove" data-i="${i}" aria-label="Remove step">×</button>`}
        </div>
        ${stepItems(st, i)}
      </div>`;

    const stepGroup = (fog) => {
      const g = group(fog);
      return `
        <section class="section cs-group" data-group="${fog ? 1 : 0}">
          <div class="cs-group__head"><h2 class="panel__title">${fog ? 'Fog Lights add-on' : 'Every job'}</h2>
            <span class="field__hint">${fog ? 'Only when Fog Lights were booked.' : 'In order.'}</span></div>
          <div class="cs-steps">${g.map((i) => stepCard(steps[i], i, g)).join('') || `<p class="empty-state">${fog ? 'No Fog Lights steps.' : 'No steps yet.'}</p>`}</div>
          ${locked ? '' : button(fog ? '+ Add a Fog Lights step' : '+ Add a step', { action: 'add-step', extra: ` data-fog="${fog ? 1 : 0}"` })}
        </section>`;
    };

    const tray = () => {
      const loose = untracked();
      return `
        <section class="section cs-group">
          <div class="cs-group__head"><h2 class="panel__title">Your items</h2>
            <span class="field__hint">${locked ? '' : 'Drag onto a step. Drag back here to take off.'}</span></div>
          ${loose.length ? `<p class="cs-loose">${loose.length} not on any step yet, so ${loose.length === 1 ? 'it isn’t' : 'they aren’t'} tracked on jobs.</p>` : ''}
          <div class="cs-chips cs-drop cs-tray" data-tray>
            ${items.map((m) => `<span class="cs-chip${usedIn(m.id).length ? '' : ' cs-chip--loose'}" data-drag="item" data-id="${esc(m.id)}"><span>${name(m)}</span></span>`).join('') || '<p class="empty-state">No items yet. Add them in the Items tab.</p>'}
          </div>
        </section>`;
    };

    const itemsTab = () => {
      const loose = untracked().length;
      return `
        <section class="section cs-group">
          <div class="cs-group__head"><h2 class="panel__title">Items</h2>
            <span class="field__hint">${items.length} item${items.length === 1 ? '' : 's'}${loose ? ` · ${loose} not on a step` : ''}</span></div>
          <div class="cs-items">${items.map((m) => {
            const where = usedIn(m.id).map((st) => titleCase(st.label));
            return itemForm(m, locked, { usedIn: where });
          }).join('') || '<p class="empty-state">No items yet.</p>'}</div>
          ${locked ? '' : newFor === 'list' ? itemForm(NEW_ITEM, false, { isNew: true }) : button('+ New item', { action: 'new-item-list', tone: 'quiet', extra: ' data-wide' })}
        </section>`;
    };

    const draw = () => {
      const y = window.scrollY;
      root.innerHTML = `
        ${locked ? `<div class="section">${readOnlyNote(data)}</div>` : ''}
        <div class="section section--tight">
          <div class="cl-filters" role="tablist" aria-label="Checklist">
            <button class="cl-filter" type="button" role="tab" data-cs="tab" data-tab="steps" aria-selected="${tab === 'steps'}" aria-pressed="${tab === 'steps'}">Steps<span>${steps.length}</span></button>
            <button class="cl-filter" type="button" role="tab" data-cs="tab" data-tab="items" aria-selected="${tab === 'items'}" aria-pressed="${tab === 'items'}">Items<span>${items.length}</span></button>
          </div>
        </div>
        ${tab === 'steps' ? `${stepGroup(false)}${stepGroup(true)}${tray()}` : itemsTab()}`;
      window.scrollTo(0, y);
    };
    draw();

    const saveSteps = async (done = 'Saved.') => {
      try {
        await store.saveSteps(steps.map((st) => ({ key: st.key, label: titleCase(st.label) || 'Untitled Step', fog: Boolean(st.fog), materials: st.materials })));
        forgetBusiness();
        if (done) ctx.toast(done);
      } catch (error) {
        ctx.toast(error.message || 'Couldn’t save. Try again.', 'error');
      }
    };

    /** Moves step i to sit before (or after) step j, in the same group. */
    const moveStep = (i, j, after) => {
      if (i === j) return false;
      const [st] = steps.splice(i, 1);
      let at = steps.indexOf(steps[j > i ? j - 1 : j]);
      if (after) at += 1;
      steps.splice(at, 0, st);
      return true;
    };

    /** Puts an item on step i (at index `at`), taking it off step `from` if it came from one. */
    const placeItem = (id, i, at, from) => {
      const st = steps[i];
      if (from != null && from !== i) steps[from].materials = steps[from].materials.filter((x) => x !== id);
      const was = st.materials.indexOf(id);
      if (was >= 0) {
        st.materials.splice(was, 1);
        if (at > was) at -= 1;
      }
      st.materials.splice(Math.max(0, Math.min(at ?? st.materials.length, st.materials.length)), 0, id);
    };

    /* ---------- drag and drop (mouse, pen and touch) ---------- */

    // Steps drag by their handle straight away. Items drag with a mouse straight away, and with
    // a finger after a short press, so swiping over them still scrolls the page.
    let drag = null;
    let press = null;
    checklistListeners?.abort(); // the page was opened before: drop its window listeners
    checklistListeners = new AbortController();
    const on = { signal: checklistListeners.signal };
    const tabbar = () => (matchMedia('(min-width: 1024px)').matches ? 0 : document.querySelector('.tabbar')?.offsetHeight ?? 0);

    const clearMarks = () => root.querySelectorAll('.is-drop, .drop-before, .drop-after').forEach((el) => el.classList.remove('is-drop', 'drop-before', 'drop-after'));

    function startDrag(el, e) {
      const r = el.getBoundingClientRect();
      const ghost = el.cloneNode(true);
      ghost.classList.add('cs-ghost');
      ghost.style.width = `${r.width}px`;
      document.body.append(ghost);
      drag = { el, kind: el.dataset.drag, ghost, dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, target: null };
      el.classList.add('is-dragging');
      document.body.classList.add('is-dragging-cs');
      moveDrag(e);
      scrollLoop();
    }

    function moveDrag(e) {
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px)`;
      clearMarks();
      drag.target = null;
      const under = document.elementFromPoint(e.clientX, e.clientY);
      if (drag.kind === 'step') {
        const card = under?.closest('.cs-step');
        const from = Number(drag.el.dataset.i);
        if (card && card.dataset.fog === drag.el.closest('.cs-step').dataset.fog && Number(card.dataset.step) !== from) {
          const r = card.getBoundingClientRect();
          const after = e.clientY > r.top + r.height / 2;
          card.classList.add(after ? 'drop-after' : 'drop-before');
          drag.target = { step: Number(card.dataset.step), after };
        }
        return;
      }
      if (under?.closest('[data-tray]')) {
        if (drag.el.dataset.from != null) {
          under.closest('[data-tray]').classList.add('is-drop');
          drag.target = { tray: true };
        }
        return;
      }
      const card = under?.closest('.cs-step');
      if (!card) return;
      const i = Number(card.dataset.step);
      const chips = [...card.querySelectorAll('[data-step-items] [data-drag="item"]')].filter((c) => c !== drag.el);
      const over = under.closest('[data-drag="item"]');
      let at = chips.length;
      if (over && chips.includes(over)) {
        const r = over.getBoundingClientRect();
        const after = e.clientX > r.left + r.width / 2;
        over.classList.add(after ? 'drop-after' : 'drop-before');
        at = steps[i].materials.indexOf(over.dataset.id) + (after ? 1 : 0);
      }
      card.classList.add('is-drop');
      drag.target = { step: i, at };
    }

    function scrollLoop() {
      if (!drag) return;
      const edge = 72;
      const bottom = window.innerHeight - tabbar();
      const speed = drag.y < edge ? -(edge - drag.y) / 4 : drag.y > bottom - edge ? (drag.y - (bottom - edge)) / 4 : 0;
      if (speed) {
        window.scrollBy(0, speed);
        moveDrag({ clientX: drag.x, clientY: drag.y });
      }
      requestAnimationFrame(scrollLoop);
    }

    function endDrag(drop) {
      const d = drag;
      drag = null;
      d.ghost.remove();
      d.el.classList.remove('is-dragging');
      document.body.classList.remove('is-dragging-cs');
      clearMarks();
      if (!drop || !d.target) return;
      if (d.kind === 'step') {
        if (moveStep(Number(d.el.dataset.i), d.target.step, d.target.after)) {
          picking = null;
          draw();
          saveSteps(null);
        }
        return;
      }
      const id = d.el.dataset.id;
      const from = d.el.dataset.from != null ? Number(d.el.dataset.from) : null;
      if (d.target.tray) {
        steps[from].materials = steps[from].materials.filter((x) => x !== id);
        draw();
        saveSteps(`${titleCase(item(id)?.name ?? 'Item')} taken off.`);
        return;
      }
      const added = !steps[d.target.step].materials.includes(id);
      placeItem(id, d.target.step, d.target.at, from);
      draw();
      saveSteps(added ? `${titleCase(item(id)?.name ?? 'Item')} added to ${titleCase(steps[d.target.step].label) || 'the step'}.` : null);
    }

    root.addEventListener('pointerdown', (e) => {
      if (locked || drag || e.button > 0) return;
      const el = e.target.closest('[data-drag]');
      if (!el || e.target.closest('.cs-chip__x')) return;
      const now = el.dataset.drag === 'step' || e.pointerType === 'mouse';
      press = { el, id: e.pointerId, x: e.clientX, y: e.clientY, timer: null };
      if (now) {
        if (e.pointerType === 'mouse') e.preventDefault(); // no text selection
        press.armed = true;
      } else {
        press.timer = setTimeout(() => {
          if (!press) return;
          press.armed = true;
          navigator.vibrate?.(10);
          startDrag(press.el, { clientX: press.x, clientY: press.y });
        }, 280);
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!root.isConnected) return;
      if (drag) {
        moveDrag(e);
        return;
      }
      if (!press || e.pointerId !== press.id) return;
      const far = Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6;
      if (!far) return;
      if (press.armed) startDrag(press.el, e);
      else {
        clearTimeout(press.timer); // a swipe: let the page scroll
        press = null;
      }
    }, on);
    const lift = (drop) => (e) => {
      if (press && e.pointerId === press.id) {
        clearTimeout(press.timer);
        press = null;
      }
      if (drag) endDrag(drop);
    };
    window.addEventListener('pointerup', lift(true), on);
    window.addEventListener('pointercancel', lift(false), on);
    // While dragging with a finger, the page doesn't scroll under it (it scrolls at the edges).
    document.addEventListener('touchmove', (e) => {
      if (drag) e.preventDefault();
    }, { passive: false, ...on });
    root.addEventListener('contextmenu', (e) => {
      if (e.target.closest('[data-drag]')) e.preventDefault(); // no long-press menu on items
    });
    // A drag that ended on a button isn't a tap on it.
    root.addEventListener('click', (e) => {
      if (document.body.classList.contains('is-dragging-cs')) e.stopImmediatePropagation();
    }, true);

    // Keyboard: arrow keys on a step's handle move it.
    root.addEventListener('keydown', (e) => {
      const grip = e.target.closest('.cs-grip');
      if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const i = Number(grip.dataset.i);
      const g = group(Boolean(steps[i].fog));
      const j = g[g.indexOf(i) + (e.key === 'ArrowUp' ? -1 : 1)];
      if (j === undefined) return;
      const st = steps[i];
      moveStep(i, j, e.key === 'ArrowDown');
      draw();
      saveSteps(null);
      root.querySelector(`.cs-grip[data-i="${steps.indexOf(st)}"]`)?.focus();
    });

    /* ---------- taps ---------- */

    root.addEventListener('click', async (event) => {
      const b = event.target.closest('[data-cs], [data-action]');
      if (!b) return;
      const what = b.dataset.cs ?? b.dataset.action;
      if (what === 'tab') {
        tab = b.dataset.tab;
        sessionStorage.setItem('checklist-tab', tab);
        picking = null;
        newFor = null;
        draw();
        return;
      }
      if (locked) return;
      const i = Number(b.dataset.i);
      if (what === 'pick') {
        picking = picking === i ? null : i;
        newFor = null;
        draw();
      } else if (what === 'add-to') {
        placeItem(b.dataset.id, i, null, null);
        draw();
        saveSteps(null);
      } else if (what === 'take-off') {
        steps[i].materials = steps[i].materials.filter((x) => x !== b.dataset.id);
        draw();
        saveSteps(null);
      } else if (what === 'remove') {
        if (!(await ask({ title: 'Remove this step?', text: `“${titleCase(steps[i].label) || 'This step'}” comes off the checklist. Jobs already done keep theirs.`, yes: 'Remove', no: 'Keep it' }))) return;
        steps.splice(i, 1);
        picking = null;
        newFor = null;
        draw();
        saveSteps('Step removed.');
      } else if (what === 'add-step') {
        steps.push({ key: `s-${Date.now().toString(36)}`, label: '', fog: b.dataset.fog === '1', materials: [] });
        picking = null;
        newFor = null;
        draw();
        root.querySelector(`input[name="label"][data-i="${steps.length - 1}"]`)?.focus();
      } else if (what === 'new-item') {
        newFor = i;
        draw();
        root.querySelector('.cs-item--new [name="name"]')?.focus();
      } else if (what === 'new-item-list') {
        newFor = 'list';
        draw();
        root.querySelector('.cs-item--new [name="name"]')?.focus();
      } else if (what === 'cancel-item') {
        newFor = null;
        draw();
      } else if (what === 'remove-item') {
        const form = b.closest('form');
        const m = item(form.dataset.item);
        if (!(await ask({ title: `Remove ${titleCase(m?.name ?? 'this item')}?`, text: 'It comes off every step and out of inventory.', yes: 'Remove', no: 'Keep it' }))) return;
        const done = busy(form, 'Removing…');
        try {
          await store.removeItem(m.id);
          items = items.filter((x) => x.id !== m.id);
          const used = steps.some((st) => st.materials.includes(m.id));
          steps.forEach((st) => (st.materials = st.materials.filter((id) => id !== m.id)));
          draw();
          if (used) await saveSteps(null);
          ctx.toast('Item removed.');
          ctx.refresh();
        } catch (error) {
          done();
          showError(form, error.message);
        }
      }
    });

    // Step names save when you leave the box, in Title Case.
    root.addEventListener('change', (event) => {
      const t = event.target;
      if (t.matches('input[name="label"][data-i]')) {
        t.value = titleCase(t.value);
        steps[Number(t.dataset.i)].label = t.value;
        saveSteps(t.value ? 'Saved.' : null);
        return;
      }
      if (t.matches('.cs-item [name="name"]')) t.value = titleCase(t.value);
      if (t.matches('.cs-item [name="kind"]')) {
        const form = t.closest('form');
        const count = t.value === 'count';
        form.querySelector('[data-show="item"]').hidden = count;
        form.querySelector('[data-hint="unit"]').textContent = count ? 'disc, sheet' : 'bottle, pad, roll, towel';
      }
    });
    root.addEventListener('input', (event) => {
      const t = event.target;
      if (t.matches('input[name="label"][data-i]')) steps[Number(t.dataset.i)].label = t.value;
      t.closest('form')?.setAttribute('data-dirty', '');
    });

    root.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target.closest('.cs-item');
      if (!form || locked) return;
      let body;
      try {
        body = readItem(form);
      } catch (error) {
        return showError(form, error.message);
      }
      showError(form, '');
      const id = form.dataset.item;
      const done = busy(form, id ? 'Saving…' : 'Adding…');
      try {
        if (id) {
          const row = await store.saveItem(id, body);
          items = items.map((x) => (x.id === id ? row ?? { ...x, ...body } : x));
          ctx.toast('Saved.');
        } else {
          const row = await store.addItem({ ...body, sort: items.length + 100 });
          items.push(row);
          if (form.dataset.forStep !== undefined) {
            steps[Number(form.dataset.forStep)].materials.push(row.id);
            await saveSteps(null);
          }
          ctx.toast(form.dataset.forStep !== undefined ? 'Item added to the step.' : 'Item added.');
          newFor = null;
          picking = null;
        }
        draw();
        ctx.refresh();
      } catch (error) {
        done();
        showError(form, error.message);
      }
    });
  },
};

/* ---------- Messages: the default texts the job page fills in ---------- */

const messagesPage = {
  head: () => ({
    eyebrow: 'Settings',
    title: 'Messages',
    summary: 'The texts the CRM writes for you. Words in {braces} are filled in for each client. You can still edit a text before you send it.',
  }),
  async mount(root, data, ctx) {
    root.innerHTML = loading('Loading…');
    let row;
    try {
      row = data.mode === 'live' ? await loadSettings() : { communication: { templates: sampleTemplates } };
    } catch (error) {
      root.innerHTML = failed(error);
      return;
    }
    const locked = !data.user.isAdmin;
    const saved = row.communication?.templates ?? {};
    root.innerHTML = `
      ${locked ? `<div class="section">${readOnlyNote(data)}</div>` : ''}
      <form class="form" data-form="messages" novalidate>
        ${TEMPLATES.map((t) => panel(t.label, `
          <label class="field field--wide"><span class="visually-hidden">${esc(t.label)}</span>
            <textarea class="field__input field__textarea" rows="10" maxlength="1200" name="${t.key}"${locked ? ' disabled' : ''}>${esc(templateText(saved, t.key))}</textarea></label>
          <div class="msg-words">${t.words.map((w) => `<code title="${esc(WORDS[w])}"${locked ? '' : ` role="button" tabindex="0" data-word="${w}" data-for="${t.key}"`}>{${w}}</code>`).join('')}</div>
          ${locked ? '' : button('Back to the default', { action: 'reset', tone: 'quiet', extra: ` data-for="${t.key}"` }).replace('class="btn', 'class="btn msg-reset')}`,
        { hint: esc(t.hint) })).join('')}
        ${locked ? '' : `<section class="section">${formError()}<div class="form__actions">${saveButton()}</div></section>`}
      </form>
      <section class="section"><p class="field__hint">${Object.entries(WORDS).map(([w, what]) => `<b>{${w}}</b> ${esc(what)}`).join(' · ')}</p></section>`;
    watchEdits(root);
    const form = root.querySelector('[data-form="messages"]');
    const insert = (key, word) => {
      const box = form[key];
      const at = box.selectionStart ?? box.value.length;
      box.value = `${box.value.slice(0, at)}{${word}}${box.value.slice(box.selectionEnd ?? at)}`;
      box.focus();
      box.selectionStart = box.selectionEnd = at + word.length + 2;
      form.setAttribute('data-dirty', '');
    };
    form.addEventListener('click', (event) => {
      const word = event.target.closest('[data-word]');
      if (word) return insert(word.dataset.for, word.dataset.word);
      const reset = event.target.closest('[data-action="reset"]');
      if (reset) {
        form[reset.dataset.for].value = TEMPLATES.find((t) => t.key === reset.dataset.for).text;
        form.setAttribute('data-dirty', '');
      }
    });
    form.addEventListener('keydown', (event) => {
      const word = event.target.closest('[data-word]');
      if (word && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        insert(word.dataset.for, word.dataset.word);
      }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      // Only texts that differ from the default are kept, so a later default change reaches the rest.
      const templates = {};
      for (const t of TEMPLATES) {
        const v = form[t.key].value.trim();
        if (v && v !== t.text.trim()) templates[t.key] = v;
      }
      showError(form, '');
      const done = busy(form);
      try {
        if (data.mode === 'live') {
          const [fresh] = await rest('business_settings?select=communication&id=eq.true');
          const [savedRow] = await rest('business_settings?id=eq.true', { method: 'PATCH', body: { communication: { ...(fresh?.communication ?? {}), templates } } });
          if (!savedRow) throw new Error('Only the owner and admins can change this.');
        } else {
          Object.keys(sampleTemplates).forEach((k) => delete sampleTemplates[k]);
          Object.assign(sampleTemplates, templates);
        }
        forgetBusiness();
        markSaved(form);
        ctx.toast('Messages saved. New texts use them right away.');
      } catch (error) {
        showError(form, error.message);
      }
      done();
    });
  },
};

export const SETTINGS_PAGES = {
  'app-settings': settingsHome,
  'app-settings/business': formPage('business'),
  'app-settings/services': formPage('services'),
  'app-settings/booking': formPage('booking'),
  'app-settings/payments': formPage('payments'),
  'app-settings/communication': formPage('communication'),
  'app-settings/branding': formPage('branding'),
  'app-settings/scheduling': schedulingPage,
  'app-settings/service-areas': serviceAreasPage,
  'app-settings/inventory': inventoryPage,
  'app-settings/checklist': checklistPage,
  'app-settings/messages': messagesPage,
};
