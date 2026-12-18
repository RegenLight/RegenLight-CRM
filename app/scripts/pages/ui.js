/**
 * Building blocks for the settings, team and profile screens: fields in the sign-in style
 * (dark field on a card, lime focus), the lime checkbox, cards, buttons and error boxes.
 */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

const attrs = (pairs) =>
  Object.entries(pairs)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`))
    .join('');

/**
 * A labelled input. type: text, email, tel, url, number, money, time, date, select, textarea.
 * Money is typed in dollars and saved in cents by the caller.
 */
export function field({ name, label, type = 'text', value = '', hint = '', options = [], disabled = false, wide = false, ...rest }) {
  let control;
  const common = { name, disabled, id: rest.id, required: rest.required, 'aria-label': rest.ariaLabel };
  if (type === 'select') {
    control = `<select class="field__input field__select"${attrs(common)}>
      ${options.map(([v, text]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('')}
    </select>`;
  } else if (type === 'textarea') {
    control = `<textarea class="field__input field__textarea" rows="${rest.rows ?? 3}"${attrs({ ...common, maxlength: rest.maxlength, placeholder: rest.placeholder })}>${esc(value)}</textarea>`;
  } else {
    const money = type === 'money';
    const input = `<input class="field__input${money ? ' field__input--money' : ''}"${attrs({
      ...common,
      type: money ? 'number' : type,
      value,
      inputmode: money ? 'decimal' : rest.inputmode,
      step: money ? '0.01' : rest.step,
      min: money ? '0' : rest.min,
      max: rest.max,
      maxlength: rest.maxlength,
      placeholder: rest.placeholder,
      autocomplete: rest.autocomplete ?? 'off',
      autocapitalize: type === 'email' || type === 'url' ? 'off' : rest.autocapitalize,
      spellcheck: type === 'email' || type === 'url' ? 'false' : undefined,
    })}>`;
    control = money ? `<span class="field__money">${input}</span>` : input;
  }
  return `
    <label class="field${wide ? ' field--wide' : ''}">
      <span class="field__label">${esc(label)}</span>
      ${control}
      ${hint ? `<span class="field__hint">${esc(hint)}</span>` : ''}
    </label>`;
}

const tick = `<svg viewBox="0 0 24 24" width="18" height="18" focusable="false">
  <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>`;

/** The square lime checkbox (as on the sign-in screen). */
export function checkbox({ name, label, checked = false, value, disabled = false, hint = '' }) {
  return `
    <label class="check${disabled ? ' is-disabled' : ''}">
      <input class="check__input" type="checkbox"${attrs({ name, value, checked, disabled })}>
      <span class="check__box" aria-hidden="true">${tick}</span>
      <span class="check__label">${esc(label)}${hint ? `<span class="check__hint">${esc(hint)}</span>` : ''}</span>
    </label>`;
}

/** A card with a title. */
export const panel = (title, body, { hint = '', id } = {}) => `
  <section class="section">
    <div class="panel"${id ? ` id="${esc(id)}"` : ''}>
      ${title ? `<h2 class="panel__title">${esc(title)}</h2>` : ''}
      ${hint ? `<p class="panel__hint">${hint}</p>` : ''}
      ${body}
    </div>
  </section>`;

export const formError = () => '<p class="error-box form__error" role="alert" hidden></p>';

export const button = (label, { type = 'button', action, tone = '', disabled = false, extra = '' } = {}) =>
  `<button class="btn${tone ? ` btn--${tone}` : ''}" type="${type}"${action ? ` data-action="${esc(action)}"` : ''}${disabled ? ' disabled' : ''}${extra}>${esc(label)}</button>`;

export const saveButton = (label = 'Save changes', disabled = false) => button(label, { type: 'submit', tone: 'primary', disabled });

export function showError(form, message) {
  const box = form.querySelector('.form__error');
  if (!box) return;
  box.textContent = message ?? '';
  box.hidden = !message;
  if (message) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** Disables a form's buttons while it saves; returns a function that undoes it. */
export function busy(form, label = 'Saving…') {
  const submit = form.querySelector('[type="submit"]');
  const original = submit?.textContent;
  form.querySelectorAll('button').forEach((b) => (b.disabled = true));
  if (submit) submit.textContent = label;
  form.setAttribute('aria-busy', 'true');
  return () => {
    form.querySelectorAll('button').forEach((b) => (b.disabled = false));
    if (submit) submit.textContent = original;
    form.removeAttribute('aria-busy');
  };
}

/** Marks forms with unsaved edits, so the minute-by-minute refresh doesn't redraw over them. */
export function watchEdits(root) {
  root.addEventListener('input', (event) => {
    event.target.closest('form')?.setAttribute('data-dirty', '');
  });
}
export const markSaved = (form) => form.removeAttribute('data-dirty');

export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', manager: 'Manager', worker: 'Worker' };

export const ROLE_HELP = {
  owner: 'Everything, including the team and every setting. There’s one owner.',
  admin: 'Runs things with the owner: jobs, clients, settings and the team.',
  manager: 'Jobs, schedule, clients and inventory. Sees settings but can’t change them.',
  worker: 'Does the jobs: schedule, clients and inventory. Can’t change settings or the team.',
};

export const initialsOf = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

/** A square photo, or initials when there's no photo. */
export const avatar = (user, size = '') => `
  <span class="avatar${size ? ` avatar--${size}` : ''}"${user.calendarColor ? ` style="--avatar-ring:${esc(user.calendarColor)}"` : ''}>${
    user.avatarUrl ? `<img class="avatar__img" src="${esc(user.avatarUrl)}" alt="">` : esc(user.initials || initialsOf(user.name))
  }</span>`;

export const readOnlyNote = (data) =>
  data.user.isAdmin ? '' : '<p class="data-note">Only the owner and admins can change these. Ask them if something needs updating.</p>';

/** Whole dollars when there are no cents: $149, $149.50, $12,400. */
export function money(cents) {
  const dollars = Math.abs(cents ?? 0) / 100;
  const text = dollars.toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
    useGrouping: dollars >= 10000,
  });
  return `${cents < 0 ? '-' : ''}$${text}`;
}

/** 9:30 AM */
export const clock = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Wed, Dec 2 */
export const shortDay = (d) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** Dec 2, 2026 */
export const longDay = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** "(925) 555-0142" -> "+19255550142" for tel: and sms: links */
export function dialable(phone = '') {
  const digits = String(phone).replace(/\D/g, '');
  return digits.length === 10 ? `+1${digits}` : digits ? `+${digits}` : '';
}

/** Small line icons, drawn like the website's (square ends). */
const line = (d, size = 20) =>
  `<svg class="i" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square"/></svg>`;
export const ICONS = {
  phone: line('M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z'),
  msg: line('M4 5h16v11H9l-5 4z'),
  mail: line('M3 5h18v14H3zM3 7l9 6 9-6'),
  copy: line('M8 8h12v12H8zM16 8V4H4v12h4'),
  link: line('M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1'),
  camera: line('M4 7h4l2-3h4l2 3h4v13H4zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'),
  check: line('M5 12l5 5 9-10'),
  play: line('M8 5l11 7-11 7z'),
  pause: line('M8 5v14M16 5v14'),
  lock: line('M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4'),
  chevron: line('M9 5l7 7-7 7'),
  down: line('M5 9l7 7 7-7'),
  swap: line('M4 8h14l-4-4M20 16H6l4 4'),
  edit: line('M4 20h4L19 9l-4-4L4 16zM13 7l4 4'),
  download: line('M12 4v11M7 10l5 5 5-5M4 20h16'),
  alert: line('M12 3l10 18H2zM12 10v5M12 17.5v.5'),
  back: line('M15 5l-7 7 7 7'),
  star: line('M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 17l-5.6 3 1.3-6.2L3 9.5l6.3-.7z', 14),
  clock: line('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2'),
  sun: line('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2'),
  tag: line('M3 3h8l10 10-8 8L3 11zM7.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z'),
  note: line('M5 3h14v18H5zM9 8h6M9 12h6M9 16h4'),
  shield: line('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5'),
  money: line('M2 6h20v12H2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'),
  user: line('M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0'),
  car: line('M3 13l2-6h14l2 6v5H3zM3 13h18M7 18v2M17 18v2'),
  calendar: line('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'),
  pin: line('M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12zM12 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'),
  search: line('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4'),
  trash: line('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', 26),
};

/**
 * Lets a mouse drag a sideways-scrolling row (fingers and trackpads already can). Delegated
 * from root, so it keeps working after the row is redrawn. A drag doesn't count as a tap.
 */
export function dragScroll(root, selector) {
  let row = null;
  let startX = 0;
  let startLeft = 0;
  let moved = false;
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    row = e.target.closest(selector);
    if (!row || row.scrollWidth <= row.clientWidth) return (row = null);
    startX = e.clientX;
    startLeft = row.scrollLeft;
    moved = false;
  });
  root.addEventListener('pointermove', (e) => {
    if (!row) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) < 5) return;
    moved = true;
    row.classList.add('is-dragging');
    row.scrollLeft = startLeft - dx;
  });
  const end = () => {
    row?.classList.remove('is-dragging');
    row = null;
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointerleave', end);
  root.addEventListener('click', (e) => {
    if (moved && e.target.closest(selector)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    moved = false;
  }, true);
}

/**
 * Directions to an address in the phone's own maps app: Apple Maps on iPhone, iPad and Mac,
 * the default maps app on Android (geo:), Google Maps in the browser anywhere else.
 */
export function mapsLink(address = '') {
  const q = encodeURIComponent(address);
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod|Macintosh/.test(ua)) return { href: `https://maps.apple.com/?daddr=${q}`, newTab: false };
  if (/Android/.test(ua)) return { href: `geo:0,0?q=${q}`, newTab: false };
  return { href: `https://www.google.com/maps/dir/?api=1&destination=${q}`, newTab: true };
}

/** The href (and new tab, for the browser one) for an address link. */
export const mapsAttrs = (address) => {
  const m = mapsLink(address);
  return `href="${esc(m.href)}"${m.newTab ? ' target="_blank"' : ''} rel="noopener"`;
};

/* ---------- before & after: the same look as the website and the client's results page ---------- */

/**
 * The before/after slider: before on the left with a black BEFORE tag, after on the right with
 * a lime AFTER tag, the lime line and square between. Photos: { url, mirror }.
 */
export function baCompare(before, after, label = 'Compare before and after') {
  const pic = (p, alt) => `<img src="${esc(p.url)}" alt="${esc(alt)}"${p.mirror ? ' class="is-mirrored"' : ''} draggable="false">`;
  return `
    <div class="ba-compare" style="--pos:50%">
      ${pic(before, 'Before')}
      <div class="ba-compare__after">${pic(after, 'After')}</div>
      <span class="ba-tag ba-tag--before">Before</span>
      <span class="ba-tag ba-tag--after">After</span>
      <span class="ba-compare__line" aria-hidden="true"></span>
      <span class="ba-compare__grip" aria-hidden="true"></span>
      <input class="ba-compare__range" type="range" min="0" max="100" step="0.5" value="50" aria-label="${esc(label)}">
    </div>`;
}

/** Under the slider: "2012 PRIUS" on the left, "SAN RAMON, CA" on the right. vehicle: { year, model }. */
export function baPlace(vehicle = {}, place = {}) {
  const car = `<span>${vehicle.year ? `<b>${esc(vehicle.year)}</b> ` : ''}${esc(vehicle.model ?? '')}</span>`;
  const where = place.city ? `<span><b>${esc(place.city)}${place.region ? ',' : ''}</b>${place.region ? ` ${esc(place.region)}` : ''}</span>` : '';
  return `<p class="ba-place">${car}${where}</p>`;
}

/** Makes every .ba-compare under root draggable (delegated, so it survives redraws). */
export function compareSlider(root) {
  const setPos = (box, pct) => {
    const pos = Math.max(0, Math.min(100, pct));
    box.style.setProperty('--pos', `${pos}%`);
    const range = box.querySelector('.ba-compare__range');
    if (range) range.value = String(pos);
  };
  let drag = null;
  root.addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.ba-compare');
    if (!box || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const onGrip = Boolean(e.target.closest('.ba-compare__grip'));
    drag = { box, rect: box.getBoundingClientRect(), id: e.pointerId, x: e.clientX, live: onGrip || e.pointerType === 'mouse' };
    box.setPointerCapture?.(e.pointerId);
    if (drag.live) {
      e.preventDefault();
      box.classList.add('is-dragging');
      if (!onGrip) setPos(box, ((e.clientX - drag.rect.left) / drag.rect.width) * 100);
    }
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.live) {
      if (Math.abs(e.clientX - drag.x) < 6) return; // up-down is left to the page
      drag.live = true;
      drag.box.classList.add('is-dragging');
    }
    setPos(drag.box, ((e.clientX - drag.rect.left) / drag.rect.width) * 100);
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.box.classList.remove('is-dragging');
    drag = null;
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  root.addEventListener('input', (e) => {
    if (e.target.matches('.ba-compare__range')) setPos(e.target.closest('.ba-compare'), Number(e.target.value));
  });
}

/* ---------- confirm: the branded yes/no box (instead of the browser's own pop-up) ---------- */

/**
 * Asks before something that can't be taken back. Resolves true when they confirm,
 * false when they keep it (the keep button, Escape, or a tap outside the box).
 *
 *   if (await ask({ title: 'Cancel this job?', text: 'It comes off the schedule.', yes: 'Cancel job', no: 'Keep job' })) …
 *
 * tone 'danger' (default): red frame and a red confirm button. 'plain': lime confirm button.
 */
export function ask({ title, text = '', yes = 'Confirm', no = 'Go back', tone = 'danger' }) {
  return new Promise((resolve) => {
    const box = document.createElement('dialog');
    box.className = `dialog${tone === 'plain' ? ' dialog--plain' : ''}`;
    box.setAttribute('aria-labelledby', 'ask-title');
    box.innerHTML = `
      <form method="dialog">
        <h2 class="dialog__title" id="ask-title">${esc(title)}</h2>
        ${text ? `<p class="dialog__text">${esc(text)}</p>` : ''}
        <div class="dialog__actions">
          <button class="dialog__button" value="no" autofocus>${esc(no)}</button>
          <button class="dialog__button dialog__button--${tone === 'plain' ? 'go' : 'danger'}" value="yes">${esc(yes)}</button>
        </div>
      </form>`;
    box.addEventListener('click', (event) => {
      if (event.target === box) box.close('no'); // the dimmed area around the box
    });
    box.addEventListener('close', () => {
      resolve(box.returnValue === 'yes');
      box.remove();
    });
    document.body.append(box);
    box.showModal();
  });
}

/*
 * Names of checklist steps and items in Title Case: "prep & clean the lenses" →
 * "Prep & Clean the Lenses", "2-step compound" → "2-Step Compound". Only first letters are
 * raised, so "PlastX", "3M" and "UV" stay as typed. Small words stay small unless first.
 */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
export function titleCase(text = '') {
  return String(text).replace(/\s+/g, ' ').trim().split(' ').map((word, i) => {
    if (i > 0 && SMALL_WORDS.has(word.toLowerCase())) return word.toLowerCase();
    return word.replace(/(^|-)([a-z])/g, (_, dash, ch) => dash + ch.toUpperCase());
  }).join(' ');
}
