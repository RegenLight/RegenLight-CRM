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
import { forgetBusiness, sampleTemplates } from '../data/records.js';
import { TEMPLATES, WORDS, templateText } from '../data/templates.js';
import { esc, field, checkbox, panel, formError, saveButton, button, showError, busy, watchEdits, markSaved, readOnlyNote, ask } from './ui.js';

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
 * One small form per row (edit in place, Save / Remove), and a blank one to add a row.
 * spec: { table, order, fields: [{ key, label, type, ... }], toRow(form), empty, canEdit(data) }
 */
function listPage(spec) {
  const page = {
    head: (data) => ({ eyebrow: 'Settings', title: spec.title, summary: spec.summary?.(data) }),
    async mount(root, data, ctx) {
      root.innerHTML = loading('Loading…');
      let rows;
      try {
        rows = await rest(`${spec.table}?select=*&order=${spec.order}`);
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
          ${editable ? `<div class="form__actions">${r ? `${saveButton('Save')}${button('Remove', { action: 'remove-row', tone: 'quiet' })}` : saveButton(spec.addLabel)}</div>` : ''}
        </form>`;
      root.innerHTML = `
        ${editable ? '' : `<div class="section">${readOnlyNote(data)}</div>`}
        ${spec.intro ? `<div class="section"><p class="field__hint">${esc(spec.intro)}</p></div>` : ''}
        ${editable ? panel(spec.addTitle, rowForm(null)) : ''}
        <section class="section">
          <h2 class="panel__title">${esc(spec.listTitle)}</h2>
          ${rows.length ? `<div class="row-forms">${rows.map((r) => `<div class="panel panel--row${spec.flag?.(r) ? ' is-flagged' : ''}">${rowForm(r)}</div>`).join('')}</div>` : `<p class="empty-state">${esc(spec.empty)}</p>`}
        </section>`;
      watchEdits(root);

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
            if (id) await rest(`${spec.table}?id=eq.${id}`, { method: 'PATCH', body });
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
            await rest(`${spec.table}?id=eq.${id}`, { method: 'DELETE' });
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
  listTitle: 'Materials',
  empty: 'No materials added yet.',
  fields: [
    { key: 'name', label: 'Name', required: true, maxlength: 80, wide: true },
    { key: 'unit', label: 'Unit', default: 'each', maxlength: 20 },
    { key: 'on_hand', label: 'On hand', type: 'number', min: 0, step: 'any', inputmode: 'decimal', default: 0 },
    { key: 'reorder_at', label: 'Reorder at', type: 'number', min: 0, step: 'any', inputmode: 'decimal', default: 0 },
    { key: 'kind', label: 'On a job', type: 'select', default: 'item', options: [['item', 'Still has more / Finished it'], ['wear', 'Still good / Trashed'], ['count', 'Count how many (discs)']] },
    { key: 'price_cents', label: 'Price you pay', type: 'money', default: '0.00', hint: 'Per pack if counted, else each' },
    { key: 'per_pack', label: 'How many in a pack', type: 'number', min: 1, step: 1, inputmode: 'numeric', default: 1, hint: 'Counted materials only' },
    { key: 'buy_url', label: 'Where to buy it', type: 'url', maxlength: 1000, wide: true, placeholder: 'amazon.com/…', hint: 'Adds a Reorder button to the running-low email' },
  ],
  show: (f, v) => (f.type === 'money' ? (Number(v) / 100).toFixed(2) : v),
  flag: (r) => Number(r.on_hand) <= Number(r.reorder_at),
  badge: (r) => (r && Number(r.on_hand) <= Number(r.reorder_at) ? '<p class="chip chip--warning">Reorder</p>' : ''),
  toRow: (form) => ({
    name: text(form, 'name', 'name', { required: true }),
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
  return `Lasts about ${Math.round(cars)} cars (${basis}) · $${(m.price_cents / Math.max(1, cars) / 100).toFixed(2)}/car`;
}

function itemForm(m, locked, { isNew = false, forStep = null } = {}) {
  const dis = locked ? ' disabled' : '';
  const count = m.kind === 'count';
  return `
    <form class="form cs-item${isNew ? ' cs-item--new' : ''}" data-item="${esc(m.id ?? '')}"${forStep != null ? ` data-for-step="${forStep}"` : ''} novalidate>
      ${isNew ? '' : `<p class="cs-item__cost">${esc(itemCostLine(m))}</p>`}
      <div class="form-grid cs-item__grid">
        <label class="field field--wide"><span class="field__label">Item</span>
          <input class="field__input" name="name" maxlength="80" value="${esc(m.name)}" placeholder="Alcohol spray" required${dis}></label>
        <label class="field field--wide"><span class="field__label">On a job, it’s</span>
          <select class="field__input field__select" name="kind"${dis}>${LOG_WAYS.map(([v, t]) => `<option value="${v}"${v === m.kind ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label class="field"><span class="field__label">Unit</span>
          <input class="field__input" name="unit" maxlength="20" value="${esc(m.unit ?? '')}" placeholder="${count ? 'disc' : 'bottle, refill, pad, towel'}"${dis}></label>
        <label class="field"><span class="field__label">Price you pay</span>
          <span class="field__money"><input class="field__input field__input--money" name="price" type="number" inputmode="decimal" step="0.01" min="0" value="${(Number(m.price_cents) / 100).toFixed(2)}"${dis}></span>
          <span class="field__hint" data-hint="price">${count ? 'For one pack' : 'For one full bottle, refill or pad'}</span></label>
        <label class="field" data-show="count"${count ? '' : ' hidden'}><span class="field__label">How many in a pack</span>
          <input class="field__input" name="per_pack" type="number" inputmode="numeric" min="1" step="1" value="${Number(m.per_pack) || 1}"${dis}></label>
        <label class="field" data-show="item"${count ? ' hidden' : ''}><span class="field__label">Cars one lasts</span>
          <input class="field__input" name="est_cars" type="number" inputmode="numeric" min="1" step="1" value="${Number(m.est_cars) || 20}"${dis}>
          <span class="field__hint">A first guess. Finishing a few makes it exact.</span></label>
        <label class="field"><span class="field__label">On hand</span>
          <input class="field__input" name="on_hand" type="number" inputmode="decimal" min="0" step="any" value="${Number(m.on_hand) || 0}"${dis}></label>
        <label class="field"><span class="field__label">Reorder at</span>
          <input class="field__input" name="reorder_at" type="number" inputmode="decimal" min="0" step="any" value="${Number(m.reorder_at) || 0}"${dis}></label>
        <label class="field field--wide"><span class="field__label">Where to buy it</span>
          <input class="field__input" name="buy_url" type="url" maxlength="1000" value="${esc(m.buy_url ?? '')}" placeholder="amazon.com/…" autocomplete="off" autocapitalize="off" spellcheck="false"${dis}>
          <span class="field__hint">Adds a Reorder button to the running-low email</span></label>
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
    name,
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

const checklistPage = {
  head: () => ({
    eyebrow: 'Settings',
    title: 'Job checklist',
    summary: 'The steps on every job and the items each step logs, so you know what each car used and what it cost.',
  }),
  async mount(root, data, ctx) {
    root.innerHTML = loading('Loading…');
    let steps;
    let items;
    try {
      const [row, mats] = await Promise.all([loadSettings(), rest(`materials?select=${ITEM_COLS}&order=sort,name`)]);
      steps = (Array.isArray(row.job_steps) ? row.job_steps : []).map((st) => ({ ...st, materials: [...(st.materials ?? [])] }));
      items = mats;
    } catch (error) {
      root.innerHTML = failed(error);
      return;
    }
    const locked = !data.user.isAdmin;
    let newFor = null; // a step index (or 'list') with its "new item" form open

    const chips = (st, i) => `
      <div class="cs-chips">
        ${items.map((m) => `<button class="cs-chip" type="button" data-cs="toggle-item" data-i="${i}" data-id="${esc(m.id)}" aria-pressed="${st.materials.includes(m.id)}"${locked ? ' disabled' : ''}>${esc(m.name)}</button>`).join('')}
        ${locked ? '' : `<button class="cs-chip cs-chip--new" type="button" data-cs="new-item" data-i="${i}">+ New item</button>`}
      </div>
      ${newFor === i ? itemForm(NEW_ITEM, false, { isNew: true, forStep: i }) : ''}`;

    const stepCard = (st, i, group) => {
      const first = group[0] === i;
      const last = group[group.length - 1] === i;
      return `
        <div class="panel cs-step" data-i="${i}">
          <div class="cs-step__head">
            <span class="cs-step__num">${group.indexOf(i) + 1}</span>
            <label class="cs-step__label"><span class="visually-hidden">Step name</span>
              <input class="field__input" name="label" maxlength="80" value="${esc(st.label)}" placeholder="What gets done" data-i="${i}"${locked ? ' disabled' : ''}></label>
            ${locked ? '' : `<span class="cs-step__moves">
              <button class="cs-icon" type="button" data-cs="up" data-i="${i}" aria-label="Move up"${first ? ' disabled' : ''}>↑</button>
              <button class="cs-icon" type="button" data-cs="down" data-i="${i}" aria-label="Move down"${last ? ' disabled' : ''}>↓</button>
              <button class="cs-icon" type="button" data-cs="remove" data-i="${i}" aria-label="Remove step">×</button>
            </span>`}
          </div>
          <p class="cs-step__logs">${st.materials.length ? `Logs ${st.materials.length} item${st.materials.length === 1 ? '' : 's'}. Tap to add or take off:` : 'Just a check-off. Tap items it uses:'}</p>
          ${chips(st, i)}
        </div>`;
    };

    const group = (fog) => steps.map((st, i) => (Boolean(st.fog) === fog ? i : -1)).filter((i) => i >= 0);

    const draw = () => {
      const every = group(false);
      const fog = group(true);
      const y = window.scrollY;
      root.innerHTML = `
        ${locked ? `<div class="section">${readOnlyNote(data)}</div>` : ''}
        <section class="section cs-group">
          <div class="cs-group__head"><h2 class="panel__title">Every job</h2><span class="field__hint">In order. Changes save as you go.</span></div>
          <div class="cs-steps">${every.map((i) => stepCard(steps[i], i, every)).join('') || '<p class="empty-state">No steps yet.</p>'}</div>
          ${locked ? '' : button('+ Add a step', { action: 'add-step', extra: ' data-fog="0"' })}
        </section>
        <section class="section cs-group">
          <div class="cs-group__head"><h2 class="panel__title">Fog Lights add-on</h2><span class="field__hint">Only on jobs where Fog Lights were booked.</span></div>
          <div class="cs-steps">${fog.map((i) => stepCard(steps[i], i, fog)).join('') || '<p class="empty-state">No Fog Lights steps.</p>'}</div>
          ${locked ? '' : button('+ Add a Fog Lights step', { action: 'add-step', extra: ' data-fog="1"' })}
        </section>
        <section class="section cs-group">
          <div class="cs-group__head"><h2 class="panel__title">Items</h2><span class="field__hint">What steps log, what you pay, and how far it goes.</span></div>
          ${newFor === 'list' ? itemForm(NEW_ITEM, false, { isNew: true }) : locked ? '' : button('+ New item', { action: 'new-item-list' })}
          <div class="cs-items">${items.map((m) => itemForm(m, locked)).join('') || '<p class="empty-state">No items yet.</p>'}</div>
        </section>`;
      window.scrollTo(0, y);
    };
    draw();

    const saveSteps = async (done = 'Saved.') => {
      try {
        const body = { job_steps: steps.map((st) => ({ key: st.key, label: st.label.trim() || 'Untitled step', fog: Boolean(st.fog), materials: st.materials })) };
        const [saved] = await rest('business_settings?id=eq.true', { method: 'PATCH', body });
        if (!saved) throw new Error('Only the owner and admins can change this.');
        forgetBusiness();
        if (done) ctx.toast(done);
      } catch (error) {
        ctx.toast(error.message || 'Couldn’t save. Try again.', 'error');
      }
    };

    root.addEventListener('click', async (event) => {
      const b = event.target.closest('[data-cs], [data-action]');
      if (!b || locked) return;
      const i = Number(b.dataset.i);
      const what = b.dataset.cs ?? b.dataset.action;
      if (what === 'toggle-item') {
        const st = steps[i];
        const id = b.dataset.id;
        st.materials = st.materials.includes(id) ? st.materials.filter((m) => m !== id) : [...st.materials, id];
        draw();
        saveSteps(null);
      } else if (what === 'up' || what === 'down') {
        const g = group(Boolean(steps[i].fog));
        const j = g[g.indexOf(i) + (what === 'up' ? -1 : 1)];
        if (j === undefined) return;
        [steps[i], steps[j]] = [steps[j], steps[i]];
        draw();
        saveSteps(null);
      } else if (what === 'remove') {
        if (!(await ask({ title: 'Remove this step?', text: `“${steps[i].label || 'This step'}” comes off the checklist. Jobs already done keep theirs.`, yes: 'Remove', no: 'Keep it' }))) return;
        steps.splice(i, 1);
        newFor = null;
        draw();
        saveSteps('Step removed.');
      } else if (what === 'add-step') {
        steps.push({ key: `s-${Date.now().toString(36)}`, label: '', fog: b.dataset.fog === '1', materials: [] });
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
        const m = items.find((x) => x.id === form.dataset.item);
        if (!(await ask({ title: `Remove ${m?.name ?? 'this item'}?`, text: 'It comes off every step and out of inventory.', yes: 'Remove', no: 'Keep it' }))) return;
        const done = busy(form, 'Removing…');
        try {
          await rest(`materials?id=eq.${m.id}`, { method: 'DELETE' });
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

    // Step names save when you leave the box.
    root.addEventListener('change', (event) => {
      const t = event.target;
      if (t.matches('input[name="label"][data-i]')) {
        steps[Number(t.dataset.i)].label = t.value;
        saveSteps(t.value.trim() ? 'Saved.' : null);
        return;
      }
      if (t.matches('.cs-item [name="kind"]')) {
        const form = t.closest('form');
        const count = t.value === 'count';
        form.querySelector('[data-show="count"]').hidden = !count;
        form.querySelector('[data-show="item"]').hidden = count;
        form.querySelector('[data-hint="price"]').textContent = count ? 'For one pack' : 'For one full bottle, refill or pad';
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
          const [row] = await rest(`materials?id=eq.${id}&select=${ITEM_COLS}`, { method: 'PATCH', body });
          items = items.map((x) => (x.id === id ? row ?? { ...x, ...body } : x));
          ctx.toast('Saved.');
        } else {
          const [row] = await rest(`materials?select=${ITEM_COLS}`, { method: 'POST', body: { ...body, sort: items.length + 100 } });
          items.push(row);
          if (form.dataset.forStep !== undefined) {
            steps[Number(form.dataset.forStep)].materials.push(row.id);
            await saveSteps(null);
          }
          ctx.toast(form.dataset.forStep !== undefined ? 'Item added to the step.' : 'Item added.');
          newFor = null;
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
