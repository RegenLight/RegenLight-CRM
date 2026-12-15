/**
 * Marketing → Gallery: what clients see at portal.regenlights.com/g.
 *
 * Every finished job with a before and after photo of the same side shows up on its own; a
 * switch hides one (a client who asked not to be shown). Work from before the CRM goes in with
 * "Add a past project": the car, the city, and the photos per side.
 */
import {
  getGallery, galleryPhoto, gallerySides, setGalleryHidden, addGalleryProject, setProjectHidden, deleteGalleryProject,
} from '../data/records.js';
import { esc, field, button, ask, ICONS } from './ui.js';
import { marketingTabs } from './marketing.js';

export const GALLERY_URL = 'https://portal.regenlights.com/g';

const SLOTS = [
  ['driver-before', 'Driver side', 'Before'],
  ['driver-after', 'Driver side', 'After'],
  ['passenger-before', 'Passenger side', 'Before'],
  ['passenger-after', 'Passenger side', 'After'],
];
const SIDE_NAMES = { driver: 'Driver', passenger: 'Passenger' };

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
  return item.photos.find((p) => p.side === side && p.kind === 'after');
};

function toggle(kind, id, shown, name) {
  return `<label class="gl-switch">
    <input type="checkbox" role="switch" data-gl-${kind}="${esc(id)}"${shown ? ' checked' : ''} aria-label="Show ${esc(name)} in the gallery">
    <span class="gl-switch__track" aria-hidden="true"></span>
    <span class="gl-switch__label">${shown ? 'Shown' : 'Hidden'}</span>
  </label>`;
}

function card({ kind, id, title, lines, item, shown, href, extra = '' }) {
  const photo = cover(item);
  const sides = gallerySides(item.photos).map((s) => SIDE_NAMES[s]).join(' · ');
  return `<li class="gl-card${shown ? '' : ' is-hidden'}">
    <div class="gl-thumb">${photo ? `<img alt="" data-gl-photo="${esc(photo.path)}"${photo.url ? ` src="${esc(photo.url)}"` : ''}${photo.mirror ? ' class="is-mirrored"' : ''}>` : ''}<span class="gl-thumb__sides">${esc(sides)}</span></div>
    <div class="gl-card__text">
      ${href ? `<a href="${esc(href)}"><b>${esc(title)}</b></a>` : `<b>${esc(title)}</b>`}
      <span>${lines.filter(Boolean).map(esc).join(' · ')}</span>
    </div>
    <div class="gl-card__actions">${toggle(kind, id, shown, title)}${extra}</div>
  </li>`;
}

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
    const st = { adding: false, files: {}, saving: false };
    const allPaths = () => [...g.jobs, ...g.projects];

    const summary = () => {
      const shown = g.jobs.filter((j) => !j.hidden).length + g.projects.filter((p) => !p.hidden && gallerySides(p.photos).length).length;
      const hidden = g.jobs.length + g.projects.length - shown;
      return `${shown} car${shown === 1 ? '' : 's'} shown${hidden ? ` · ${hidden} hidden` : ''}`;
    };

    const jobCards = () =>
      g.jobs.length
        ? `<ul class="gl-grid">${g.jobs
          .map((j) => card({
            kind: 'job', id: j.id, title: carName(j.vehicle), item: j, shown: !j.hidden,
            lines: [j.clientName, j.city, shortDate(j.done)], href: `#jobs/paid/${encodeURIComponent(j.id)}`,
          }))
          .join('')}</ul>`
        : '<p class="empty-state">Finished jobs with a before and after photo show up here.</p>';

    const projectCards = () =>
      g.projects.length
        ? `<ul class="gl-grid">${g.projects
          .map((p) => card({
            kind: 'project', id: p.id, title: carName(p), item: p, shown: !p.hidden,
            lines: [p.city, dayOnly(p.doneOn)],
            extra: `<button type="button" class="jd-ghost gl-delete" data-gl-delete="${esc(p.id)}" aria-label="Delete ${esc(carName(p))}">${ICONS.trash ?? 'Delete'}</button>`,
          }))
          .join('')}</ul>`
        : '';

    const slot = ([key, side, kind]) => {
      const f = st.files[key];
      return `<label class="gl-slot${f ? ' has-photo' : ''}">
        <input type="file" accept="image/*" data-gl-slot="${key}">
        ${f ? `<img src="${esc(f.preview)}" alt="">` : `<span class="gl-slot__plus" aria-hidden="true">+</span>`}
        <span class="gl-slot__label"><b>${kind}</b> ${side}</span>
      </label>`;
    };

    const form = () => `
      <form class="panel gl-form" data-gl-form novalidate>
        <h3 class="panel__title">Add a past project</h3>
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
          ${button(st.saving ? 'Saving…' : 'Add to gallery', { type: 'submit', tone: 'primary', disabled: st.saving })}
          ${button('Cancel', { extra: ' data-gl-cancel' })}
        </div>
      </form>`;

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
              <button type="button" class="jd-ghost" data-gl-copy>${ICONS.copy ?? ''}<span>Copy</span></button>
              <a class="jd-ghost" href="${GALLERY_URL}" target="_blank" rel="noopener">${ICONS.link ?? ''}<span>Open</span></a>
            </div>
            <p class="gl-link__count">${summary()}</p>
          </div>
        </section>
        <section class="section">
          <h2 class="panel__title">From jobs</h2>
          ${jobCards()}
        </section>
        <section class="section">
          <div class="gl-head">
            <h2 class="panel__title">Past projects</h2>
            ${st.adding ? '' : button('Add a past project', { tone: 'primary', extra: ' data-gl-add' })}
          </div>
          ${st.adding ? form() : ''}
          ${projectCards()}
        </section>`;
      Object.entries(typed).forEach(([name, value]) => {
        const el = root.querySelector(`[data-gl-form] [name="${name}"]`);
        if (el) el.value = value;
      });
      root.querySelectorAll('img[data-gl-photo]:not([src])').forEach(async (img) => {
        const item = allPaths().find((it) => it.photos.some((p) => p.path === img.dataset.glPhoto));
        const photo = item?.photos.find((p) => p.path === img.dataset.glPhoto);
        const url = photo && (await galleryPhoto(data, photo));
        if (url) img.src = url;
      });
    };
    draw();

    const formError = (message) => {
      const el = root.querySelector('[data-gl-error]');
      if (!el) return;
      el.textContent = message ?? '';
      el.hidden = !message;
      if (message) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };

    root.addEventListener('change', async (event) => {
      const el = event.target;
      if (el.matches('[data-gl-slot]')) {
        const file = el.files?.[0];
        const key = el.dataset.glSlot;
        if (st.files[key]) URL.revokeObjectURL(st.files[key].preview);
        st.files[key] = file ? Object.assign(file, { preview: URL.createObjectURL(file) }) : undefined;
        draw();
        return;
      }
      const jobId = el.dataset.glJob;
      const projectId = el.dataset.glProject;
      if (!jobId && !projectId) return;
      const item = jobId ? g.jobs.find((j) => j.id === jobId) : g.projects.find((p) => p.id === projectId);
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
      if (t.closest('[data-gl-copy]')) {
        const b = t.closest('button');
        await navigator.clipboard?.writeText(GALLERY_URL).catch(() => {});
        b.querySelector('span').textContent = 'Copied';
        setTimeout(() => { b.querySelector('span').textContent = 'Copy'; }, 2000);
        return;
      }
      if (t.closest('[data-gl-add]')) {
        st.adding = true;
        draw();
        root.querySelector('[data-gl-form] [name="year"]')?.focus();
        return;
      }
      if (t.closest('[data-gl-cancel]')) {
        Object.values(st.files).forEach((f) => f && URL.revokeObjectURL(f.preview));
        st.adding = false;
        st.files = {};
        root.querySelectorAll('[data-gl-form] [name]').forEach((el) => { el.value = ''; });
        draw();
        return;
      }
      const del = t.closest('[data-gl-delete]');
      if (del) {
        const p = g.projects.find((x) => x.id === del.dataset.glDelete);
        const yes = await ask({ title: `Delete the ${carName(p)}?`, text: 'Its photos come out of the gallery for good.', yes: 'Delete', no: 'Keep it' });
        if (!yes) return;
        try {
          await deleteGalleryProject(data, p);
          g.projects = g.projects.filter((x) => x !== p);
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
      const pairs = ['driver', 'passenger'].filter((s) => st.files[`${s}-before`] && st.files[`${s}-after`]);
      if (!pairs.length) return formError('Add a before and an after photo of the same side.');
      st.saving = true;
      draw();
      try {
        const project = await addGalleryProject(data, fields, st.files);
        g.projects = [project, ...g.projects];
        Object.values(st.files).forEach((file) => file && URL.revokeObjectURL(file.preview));
        st.files = {};
        st.adding = false;
        st.saving = false;
        root.querySelectorAll('[data-gl-form] [name]').forEach((el) => { el.value = ''; });
        draw();
      } catch (error) {
        st.saving = false;
        draw();
        formError(error.message || 'Couldn’t add it. Try again.');
      }
    });
  },
};
