/**
 * Marketing → Gallery: what clients see at portal.regenlights.com/g.
 *
 * One list, in the order the page shows it (4 cars a page): drag a car by its handle to move it.
 * Every finished job with a before and after photo of the same side shows up on its own, on top;
 * a switch hides one (a client who asked not to be shown). Work from before the CRM goes in with
 * "Add a past project", and the pencil changes one.
 *
 * The business card's QR code opens portal.regenlights.com/g/card: the same gallery, and its
 * quote form tags the request "From the business card".
 */
import {
  getGallery, galleryPhoto, gallerySides, setGalleryHidden, addGalleryProject, updateGalleryProject,
  setGalleryOrder, setProjectHidden, deleteGalleryProject,
} from '../data/records.js';
import { esc, field, button, ask, ICONS } from './ui.js';
import { marketingTabs } from './marketing.js';

export const GALLERY_URL = 'https://portal.regenlights.com/g';
export const CARD_URL = 'https://portal.regenlights.com/g/card';
const PER_PAGE = 4; // matches the gallery page

const SLOTS = [
  ['driver-before', 'Driver side', 'Before'],
  ['driver-after', 'Driver side', 'After'],
  ['passenger-before', 'Passenger side', 'Before'],
  ['passenger-after', 'Passenger side', 'After'],
];
const SIDE_NAMES = { driver: 'Driver', passenger: 'Passenger' };
const GRIP = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><g fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g></svg>';

const carName = (v = {}) => [v.year, v.make, v.model].filter(Boolean).join(' ') || 'Vehicle';
const shortDate = (d) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
/** "2026-12-14" (a date column) without the time zone moving it a day */
const dayOnly = (iso) => {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
};

const cover = (item) => {
  const sides = gallerySides(item.photos);
  const side = sides.includes(item.coverSide) ? item.coverSide : sides[0];
  return item.photos.find((p) => p.side === side && p.kind === 'after') ?? item.photos.find((p) => p.kind === 'after') ?? item.photos[0];
};

let galleryListeners = null; // window listeners for dragging, dropped when the page is opened again

export const galleryPage = {
  head: () => ({ eyebrow: 'Marketing', title: 'Gallery' }),

  async mount(outer, data) {
    outer.replaceChildren();
    const tabs = outer.appendChild(document.createElement('nav'));
    tabs.className = 'section section--tight';
    tabs.innerHTML = marketingTabs('gallery');
    const root = outer.appendChild(document.createElement('div'));
    if (!data.user.isAdmin) {
      root.innerHTML = '<div class="section"><p class="data-note">Only the owner and admins can change the gallery.</p></div>';
      return;
    }
    root.innerHTML = '<div class="section"><p class="empty-state">Loading the gallery…</p></div>';
    let g;
    try {
      g = await getGallery(data);
    } catch (error) {
      root.innerHTML = `<div class="section"><p class="error-box" role="alert">${esc(error.message)}</p></div>`;
      return;
    }

    /* ---------- one ordered list: what the gallery page shows, top to bottom ---------- */
    const when = (it) => String(it.kind === 'job' ? it.done ?? '' : it.doneOn ?? it.created ?? '');
    // Not moved yet (new) first, newest first; then the order you set. Same as the page.
    let order = [
      ...g.jobs.map((j) => ({ ...j, kind: 'job' })),
      ...g.projects.map((p) => ({ ...p, kind: 'project' })),
    ].sort((a, b) => (b.rank == null) - (a.rank == null) || (a.rank ?? 0) - (b.rank ?? 0) || when(b).localeCompare(when(a)));
    const keyOf = (it) => `${it.kind}:${it.id}`;
    const showable = (it) => !it.hidden && gallerySides(it.photos).length > 0;

    // form: null, or { mode: 'add' | 'edit', id, files: { slot: File }, removed: Set(slot), saving }
    let form = null;

    const summary = () => {
      const shown = order.filter(showable).length;
      const hidden = order.length - shown;
      const pages = Math.ceil(shown / PER_PAGE);
      return `${shown} car${shown === 1 ? '' : 's'} shown${pages > 1 ? ` on ${pages} pages` : ''}${hidden ? ` · ${hidden} hidden` : ''}`;
    };

    const toggle = (it) => {
      const name = it.kind === 'job' ? carName(it.vehicle) : carName(it);
      return `<label class="gl-switch">
        <input type="checkbox" role="switch" data-gl-${it.kind}="${esc(it.id)}"${it.hidden ? '' : ' checked'} aria-label="Show ${esc(name)} in the gallery">
        <span class="gl-switch__track" aria-hidden="true"></span>
        <span class="gl-switch__label">${it.hidden ? 'Hidden' : 'Shown'}</span>
      </label>`;
    };

    const row = (it, i) => {
      const isJob = it.kind === 'job';
      const name = isJob ? carName(it.vehicle) : carName(it);
      const photo = cover(it);
      const sides = gallerySides(it.photos).map((s) => SIDE_NAMES[s]).join(' · ');
      const lines = isJob ? [it.clientName, it.city, shortDate(it.done)] : ['Past project', it.city, dayOnly(it.doneOn)];
      const editing = form?.mode === 'edit' && form.id === it.id;
      return `<li class="gl-row${it.hidden ? ' is-hidden' : ''}${editing ? ' is-editing' : ''}" data-key="${esc(keyOf(it))}">
        <button type="button" class="cs-grip gl-grip" data-gl-grip="${i}" aria-label="Move ${esc(name)}. Drag, or use the arrow keys.">${GRIP}</button>
        <div class="gl-thumb">${photo ? `<img alt="" draggable="false" data-gl-photo="${esc(photo.path)}"${photo.url ? ` src="${esc(photo.url)}"` : ''}${photo.mirror ? ' class="is-mirrored"' : ''}>` : ''}</div>
        <div class="gl-card__text">
          ${isJob ? `<a href="#jobs/paid/${encodeURIComponent(it.id)}"><b>${esc(name)}</b></a>` : `<b>${esc(name)}</b>`}
          <span>${lines.filter(Boolean).map(esc).join(' · ')}</span>
          ${sides ? `<span class="gl-row__sides">${esc(sides)}</span>` : '<span class="gl-row__sides is-missing">Needs a before and after</span>'}
        </div>
        <div class="gl-card__actions">
          ${toggle(it)}
          ${isJob ? '' : `<button type="button" class="jd-ghost gl-icon" data-gl-edit="${esc(it.id)}" aria-label="Edit ${esc(name)}">${ICONS.edit}</button>
          <button type="button" class="jd-ghost gl-icon" data-gl-delete="${esc(it.id)}" aria-label="Delete ${esc(name)}">${ICONS.trash}</button>`}
        </div>
      </li>`;
    };

    const list = () => {
      if (!order.length) return '<p class="empty-state">Finished jobs with a before and after photo show up here.</p>';
      let shown = 0;
      return `<ol class="gl-list">${order.map((it, i) => {
        let mark = '';
        if (showable(it)) {
          if (shown % PER_PAGE === 0) mark = `<li class="gl-page" aria-hidden="true">Page ${shown / PER_PAGE + 1}</li>`;
          shown += 1;
        }
        return mark + row(it, i);
      }).join('')}</ol>`;
    };

    const editing = () => (form?.mode === 'edit' ? order.find((it) => it.kind === 'project' && it.id === form.id) : null);

    /** What's in a photo slot of the form: a new file, the saved photo, or nothing. */
    const slotPhoto = (key) => {
      if (form.files[key]) return { url: form.files[key].preview };
      if (form.removed.has(key)) return null;
      const [side, kind] = key.split('-');
      return editing()?.photos.find((p) => p.side === side && p.kind === kind) ?? null;
    };

    const slot = ([key, side, kind]) => {
      const p = slotPhoto(key);
      return `<div class="gl-slot${p ? ' has-photo' : ''}">
        <label class="gl-slot__pick">
          <input type="file" accept="image/*" data-gl-slot="${key}" aria-label="${p ? 'Replace' : 'Add'} the ${kind.toLowerCase()} photo, ${side.toLowerCase()}">
          ${p ? `<img alt="" ${p.url ? `src="${esc(p.url)}"` : `data-gl-photo="${esc(p.path)}"`}>` : '<span class="gl-slot__plus" aria-hidden="true">+</span>'}
          <span class="gl-slot__label"><b>${kind}</b> ${side}</span>
        </label>
        ${p ? `<button type="button" class="gl-slot__x" data-gl-clear="${key}" aria-label="Take out the ${kind.toLowerCase()} photo, ${side.toLowerCase()}">×</button>` : ''}
      </div>`;
    };

    const formHtml = () => {
      const edit = form.mode === 'edit';
      return `
      <form class="panel gl-form" data-gl-form novalidate>
        <h3 class="panel__title">${edit ? `Edit the ${esc(carName(editing()))}` : 'Add a past project'}</h3>
        <div class="form-grid">
          ${field({ name: 'year', label: 'Year', type: 'number', min: 1950, max: 2100, inputmode: 'numeric', placeholder: '2015' })}
          ${field({ name: 'make', label: 'Make', maxlength: 40, placeholder: 'Toyota' })}
          ${field({ name: 'model', label: 'Model', maxlength: 60, placeholder: 'Camry' })}
          ${field({ name: 'city', label: 'City', maxlength: 60, placeholder: 'San Ramon' })}
          ${field({ name: 'doneOn', label: 'Done on (optional)', type: 'date' })}
        </div>
        <div class="gl-slots">${SLOTS.map(slot).join('')}</div>
        <p class="error-box" data-gl-error role="alert" hidden></p>
        <div class="gl-form__btns">
          ${button(form.saving ? 'Saving…' : edit ? 'Save changes' : 'Add to gallery', { type: 'submit', tone: 'primary', disabled: form.saving })}
          ${button('Cancel', { extra: ' data-gl-cancel' })}
        </div>
      </form>`;
    };

    const loadPhotos = () => {
      root.querySelectorAll('img[data-gl-photo]:not([src])').forEach(async (img) => {
        const path = img.dataset.glPhoto;
        const photo = order.flatMap((it) => it.photos).find((p) => p.path === path);
        const url = photo && (await galleryPhoto(data, photo));
        if (url && img.isConnected) img.src = url;
      });
    };

    const draw = () => {
      // Keep what's typed in the form across redraws.
      const typed = {};
      root.querySelectorAll('[data-gl-form] [name]').forEach((el) => { typed[el.name] = el.value; });
      root.innerHTML = `
        <section class="section">
          <div class="panel gl-link">
            <h2 class="panel__title">Gallery link</h2>
            <div class="gl-link__row">
              <span class="gl-link__url">${esc(GALLERY_URL.replace(/^https:\/\//, ''))}</span>
              <button type="button" class="jd-ghost" data-gl-copy="${GALLERY_URL}">${ICONS.copy}<span>Copy</span></button>
              <a class="jd-ghost" href="${GALLERY_URL}" target="_blank" rel="noopener">${ICONS.link}<span>Open</span></a>
            </div>
            <p class="gl-link__count">${summary()}</p>
          </div>
        </section>
        <section class="section">
          <div class="panel gl-qr">
            <img class="gl-qr__code" src="/assets/qr/gallery-qr.svg" alt="QR code for ${esc(CARD_URL.replace(/^https:\/\//, ''))}" width="132" height="132">
            <div class="gl-qr__text">
              <h2 class="panel__title">Business card QR code</h2>
              <p>Opens the gallery with a quote form. Requests from it say “From the business card”.</p>
              <div class="gl-qr__btns">
                <a class="jd-ghost" href="/assets/qr/gallery-qr.png" download="regen-light-gallery-qr.png">${ICONS.download}<span>PNG</span></a>
                <a class="jd-ghost" href="/assets/qr/gallery-qr.svg" download="regen-light-gallery-qr.svg">${ICONS.download}<span>SVG</span></a>
                <a class="jd-ghost" href="/assets/qr/gallery-qr-lime.png" download="regen-light-gallery-qr-lime.png">${ICONS.download}<span>Lime PNG</span></a>
              </div>
            </div>
          </div>
        </section>
        <section class="section">
          <div class="gl-head">
            <h2 class="panel__title">In the gallery</h2>
            ${form?.mode === 'add' ? '' : button('Add a past project', { tone: 'primary', extra: ' data-gl-add' })}
          </div>
          <p class="gl-hint">Drag to change the order. New jobs go on top.</p>
          ${form ? formHtml() : ''}
          ${list()}
        </section>`;
      Object.entries(typed).forEach(([name, value]) => {
        const el = root.querySelector(`[data-gl-form] [name="${name}"]`);
        if (el) el.value = value;
      });
      loadPhotos();
    };
    draw();

    const formError = (message) => {
      const el = root.querySelector('[data-gl-error]');
      if (!el) return;
      el.textContent = message ?? '';
      el.hidden = !message;
      if (message) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };

    const closeForm = () => {
      Object.values(form?.files ?? {}).forEach((f) => f && URL.revokeObjectURL(f.preview));
      form = null;
      root.querySelectorAll('[data-gl-form] [name]').forEach((el) => { el.value = ''; });
    };

    const openForm = (mode, project) => {
      closeForm();
      form = { mode, id: project?.id ?? null, files: {}, removed: new Set(), saving: false };
      draw();
      const f = root.querySelector('[data-gl-form]');
      if (project) {
        f.year.value = project.year ?? '';
        f.make.value = project.make ?? '';
        f.model.value = project.model ?? '';
        f.city.value = project.city ?? '';
        f.doneOn.value = project.doneOn ? String(project.doneOn).slice(0, 10) : '';
      }
      f.scrollIntoView({ block: 'start', behavior: 'smooth' });
      f.year.focus({ preventScroll: true });
    };

    const saveOrder = async () => {
      try {
        await setGalleryOrder(data, order);
        order.forEach((it, i) => { it.rank = i + 1; });
      } catch (error) {
        await ask({ title: 'Couldn’t save the order', text: error.message, yes: 'OK', no: 'Close', tone: 'plain' });
      }
    };

    root.addEventListener('change', async (event) => {
      const el = event.target;
      if (el.matches('[data-gl-slot]')) {
        const file = el.files?.[0];
        const key = el.dataset.glSlot;
        if (form.files[key]) URL.revokeObjectURL(form.files[key].preview);
        form.files[key] = file ? Object.assign(file, { preview: URL.createObjectURL(file) }) : undefined;
        if (file) form.removed.delete(key);
        draw();
        return;
      }
      const jobId = el.dataset.glJob;
      const projectId = el.dataset.glProject;
      if (!jobId && !projectId) return;
      const item = order.find((it) => it.id === (jobId ?? projectId) && it.kind === (jobId ? 'job' : 'project'));
      const shown = el.checked;
      el.disabled = true;
      try {
        if (jobId) await setGalleryHidden(data, jobId, !shown);
        else await setProjectHidden(data, projectId, !shown);
        item.hidden = !shown;
      } catch (error) {
        el.checked = !shown;
        await ask({ title: 'Couldn’t save', text: error.message, yes: 'OK', no: 'Close', tone: 'plain' });
      }
      draw();
    });

    root.addEventListener('click', async (event) => {
      const t = event.target;
      const copy = t.closest('[data-gl-copy]');
      if (copy) {
        await navigator.clipboard?.writeText(copy.dataset.glCopy).catch(() => {});
        copy.querySelector('span').textContent = 'Copied';
        setTimeout(() => { copy.querySelector('span').textContent = 'Copy'; }, 2000);
        return;
      }
      if (t.closest('[data-gl-add]')) return openForm('add');
      const edit = t.closest('[data-gl-edit]');
      if (edit) return openForm('edit', order.find((it) => it.kind === 'project' && it.id === edit.dataset.glEdit));
      if (t.closest('[data-gl-cancel]')) {
        closeForm();
        draw();
        return;
      }
      const clear = t.closest('[data-gl-clear]');
      if (clear) {
        const key = clear.dataset.glClear;
        if (form.files[key]) URL.revokeObjectURL(form.files[key].preview);
        delete form.files[key];
        form.removed.add(key);
        draw();
        return;
      }
      const del = t.closest('[data-gl-delete]');
      if (del) {
        const p = order.find((it) => it.kind === 'project' && it.id === del.dataset.glDelete);
        const yes = await ask({ title: `Delete the ${carName(p)}?`, text: 'Its photos come out of the gallery for good.', yes: 'Delete', no: 'Keep it' });
        if (!yes) return;
        try {
          await deleteGalleryProject(data, p);
          order = order.filter((it) => it !== p);
          if (form?.id === p.id) closeForm();
          draw();
        } catch (error) {
          await ask({ title: 'Couldn’t delete', text: error.message, yes: 'OK', no: 'Close', tone: 'plain' });
        }
      }
    });

    root.addEventListener('submit', async (event) => {
      event.preventDefault();
      const f = event.target;
      const fields = {
        year: Number(f.year.value) || null,
        make: f.make.value.trim(),
        model: f.model.value.trim(),
        city: f.city.value.trim(),
        doneOn: f.doneOn.value || null,
      };
      f.querySelectorAll('.field__input').forEach((el) => el.classList.remove('is-invalid'));
      if (!fields.make) {
        f.make.classList.add('is-invalid');
        return formError('Add the make.');
      }
      if (fields.year && (fields.year < 1950 || fields.year > 2100)) {
        f.year.classList.add('is-invalid');
        return formError('That year doesn’t look right.');
      }
      const pairs = ['driver', 'passenger'].filter((s) => slotPhoto(`${s}-before`) && slotPhoto(`${s}-after`));
      if (!pairs.length) return formError('Add a before and an after photo of the same side.');
      form.saving = true;
      draw();
      try {
        if (form.mode === 'edit') {
          const old = editing();
          const next = await updateGalleryProject(data, old, fields, form.files, [...form.removed]);
          order = order.map((it) => (it === old ? { ...it, ...next, kind: 'project' } : it));
        } else {
          const project = await addGalleryProject(data, fields, form.files);
          order = [{ ...project, kind: 'project', rank: null }, ...order];
        }
        closeForm();
        draw();
      } catch (error) {
        form.saving = false;
        draw();
        formError(error.message || 'Couldn’t save it. Try again.');
      }
    });

    /* ---------- drag a car up or down by its handle (mouse, pen and touch), or arrow keys ---------- */
    let drag = null;
    galleryListeners?.abort();
    galleryListeners = new AbortController();
    const on = { signal: galleryListeners.signal };
    const tabbar = () => (matchMedia('(min-width: 1024px)').matches ? 0 : document.querySelector('.tabbar')?.offsetHeight ?? 0);
    const clearMarks = () => root.querySelectorAll('.drop-before, .drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));

    /** Moves order[from] to sit before order[to] (to = order.length: the end). */
    const move = (from, to) => {
      if (to < 0 || to > order.length || to === from || to === from + 1) return false;
      const [it] = order.splice(from, 1);
      order.splice(to > from ? to - 1 : to, 0, it);
      return true;
    };

    function moveDrag(e) {
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.ghost.style.transform = `translate(${drag.left}px, ${e.clientY - drag.dy}px)`;
      clearMarks();
      drag.to = null;
      const rows = [...root.querySelectorAll('.gl-row')].filter((r) => r !== drag.el);
      for (const r of rows) {
        const box = r.getBoundingClientRect();
        if (e.clientY < box.top + box.height / 2) {
          r.classList.add('drop-before');
          drag.to = order.findIndex((it) => keyOf(it) === r.dataset.key);
          return;
        }
      }
      const last = rows[rows.length - 1];
      if (last) {
        last.classList.add('drop-after');
        drag.to = order.length;
      }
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

    root.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('[data-gl-grip]');
      if (!grip || drag || e.button > 0) return;
      e.preventDefault();
      const el = grip.closest('.gl-row');
      const r = el.getBoundingClientRect();
      const ghost = el.cloneNode(true);
      ghost.classList.add('cs-ghost', 'gl-ghost');
      ghost.style.width = `${r.width}px`;
      document.body.append(ghost);
      drag = { el, id: e.pointerId, from: Number(grip.dataset.glGrip), ghost, left: r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, to: null };
      el.classList.add('is-dragging');
      document.body.classList.add('is-dragging-cs');
      moveDrag(e);
      scrollLoop();
    });
    window.addEventListener('pointermove', (e) => {
      if (drag && e.pointerId === drag.id && root.isConnected) moveDrag(e);
    }, on);
    const lift = (drop) => (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      d.ghost.remove();
      d.el.classList.remove('is-dragging');
      document.body.classList.remove('is-dragging-cs');
      clearMarks();
      if (drop && d.to != null && move(d.from, d.to)) {
        draw();
        saveOrder();
      }
    };
    window.addEventListener('pointerup', lift(true), on);
    window.addEventListener('pointercancel', lift(false), on);
    document.addEventListener('touchmove', (e) => {
      if (drag) e.preventDefault();
    }, { passive: false, ...on });

    root.addEventListener('keydown', (e) => {
      const grip = e.target.closest('[data-gl-grip]');
      if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const i = Number(grip.dataset.glGrip);
      const it = order[i];
      if (!move(i, e.key === 'ArrowUp' ? i - 1 : i + 2)) return;
      draw();
      saveOrder();
      root.querySelector(`.gl-row[data-key="${CSS.escape(keyOf(it))}"] [data-gl-grip]`)?.focus();
    });
  },
};
