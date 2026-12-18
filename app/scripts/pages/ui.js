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
  <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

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

/** Line icons drawn like the website's (regenlights.com): 2px lines, rounded ends and corners. */
const line = (d, size = 20, box = '0 0 24 24') =>
  `<svg class="i" viewBox="${box}" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const ICONS = {
  // The website's phone
  phone: line('M14.189 4.667C16.529 5.121 18.359 6.944 18.815 9.275M14.189 0C19.083 .541 22.948 4.388 23.498 9.264M9.714 13.841C8.345 12.48 7.219 10.898 6.381 9.162 6.328 9.063 6.284 8.959 6.249 8.852 6.156 8.508 6.219 8.141 6.421 7.847 6.477 7.768 6.544 7.702 6.678 7.568 7.088 7.161 7.292 6.957 7.426 6.752 7.931 5.979 7.931 4.981 7.426 4.208 7.292 4.003 7.088 3.798 6.678 3.391L6.449 3.164C5.827 2.544 5.516 2.234 5.182 2.065 4.518 1.73 3.733 1.73 3.069 2.065 2.734 2.234 2.423 2.544 1.801 3.164L1.617 3.348C.996 3.965.686 4.274.45 4.694.169 5.227.016 5.817 0 6.419 0 6.901.095 7.23.283 7.889 1.324 11.543 3.288 14.871 5.988 17.553 8.679 20.244 12.019 22.201 15.686 23.239 16.347 23.426 16.678 23.519 17.162 23.52 17.765 23.504 18.357 23.351 18.892 23.072 19.313 22.836 19.623 22.527 20.243 21.909L20.428 21.725C21.05 21.105 21.361 20.795 21.53 20.462 21.866 19.8 21.866 19.018 21.53 18.356 21.361 18.023 21.05 17.713 20.428 17.093L20.199 16.866C19.791 16.458 19.586 16.254 19.38 16.12 18.604 15.617 17.603 15.617 16.827 16.12 16.622 16.254 16.416 16.458 16.008 16.866 15.874 16.999 15.807 17.066 15.729 17.121 15.433 17.323 15.065 17.385 14.719 17.293 14.612 17.258 14.508 17.214 14.408 17.161 12.666 16.327 11.079 15.204 9.714 13.841Z', 20, '0 0 23.5 23.52'),
  msg: line('M3 5h18v13H8l-5 4z'),
  mail: line('M3 5h18v14H3zM3 7l9 6.5L21 7'),
  copy: line('M9 9h11v11H9zM15 9V4H4v11h5'),
  link: line('M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1'),
  camera: line('M3 8h4l2-3h6l2 3h4v12H3zM12 10.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z'),
  check: line('M4 12.5l5 5L20 6.5'),
  play: line('M7 4.5l13 7.5-13 7.5z'),
  pause: line('M8 5v14M16 5v14'),
  lock: line('M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11'),
  chevron: line('M9 6l6 6-6 6'),
  down: line('M6 9l6 6 6-6'),
  swap: line('M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4'),
  edit: line('M4 20v-4L15 5a2.83 2.83 0 0 1 4 4L8 20zM13 7l4 4'),
  download: line('M12 4v11M7 10l5 5 5-5M4 20h16'),
  // The website's warning triangle (Untitled UI, like the CRM's other icons)
  alert: line('M12 9v4M12 17h.01M10.6151 3.89171L2.39019 18.0983C1.93398 18.8863 1.70588 19.2803 1.73959 19.6037 1.769 19.8857 1.91677 20.142 2.14613 20.3088 2.40908 20.5 2.86435 20.5 3.77487 20.5H20.2246C21.1352 20.5 21.5904 20.5 21.8534 20.3088 22.0827 20.142 22.2305 19.8857 22.2599 19.6037 22.2936 19.2803 22.0655 18.8863 21.6093 18.0983L13.3844 3.89171C12.9299 3.10654 12.7026 2.71396 12.4061 2.58211 12.1474 2.4671 11.8521 2.4671 11.5935 2.58211 11.2969 2.71396 11.0696 3.10655 10.6151 3.89171Z'),
  back: line('M15 6l-6 6 6 6'),
  star: line('M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z', 14),
  clock: line('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2'),
  sun: line('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'),
  tag: line('M3 3h8l10 10-8 8L3 11zM7.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z'),
  note: line('M5 3h14v18H5zM9 8h6M9 12h6M9 16h4'),
  shield: line('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5'),
  money: line('M2 6h20v12H2zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 12h.01M18 12h.01'),
  user: line('M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0'),
  car: line('M3 13l2.2-5.5A2 2 0 0 1 7.1 6h9.8a2 2 0 0 1 1.9 1.5L21 13v5H3zM3 13h18M7 15.5h.01M17 15.5h.01M6 18v2M18 18v2'),
  calendar: line('M4 6h16v15H4zM4 10h16M8 3v4M16 3v4'),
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
