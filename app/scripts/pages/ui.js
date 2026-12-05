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
