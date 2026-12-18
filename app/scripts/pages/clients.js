/**
 * Clients: everyone who has booked (docs/brain/07).
 *
 *   Customers   search by name, phone or vehicle; filter by warranty.
 *   Leads       booked but nothing finished yet.
 *   Vehicles    every car on file and whose it is.
 *   Archived    clients the owner archived: hidden from the lists above, jobs untouched.
 *   One client  "#clients/customers/<id>": contact, vehicles, warranty, every job, notes.
 *               The owner can archive them there, and restore or delete an archived one.
 */
import { getClients, saveClient, getBusiness, canArchiveClients, archiveClient, deleteClient } from '../data/records.js';
import { jobHref } from '../data/store.js';
import { esc, money, shortDay, longDay, dialable, ICONS, watchEdits, markSaved, showError, busy, dragScroll, ask } from './ui.js';

const DAY = 86400000;
const SOON_DAYS = 60;

const vehicleText = (v = {}) => [v.year, v.make, v.model].filter(Boolean).join(' ');
const firstName = (name = '') => name.trim().split(/\s+/)[0] || '';
const STATUS = {
  scheduled: ['Request', 'accent'],
  confirmed: ['Booked', 'accent'],
  in_progress: ['On now', 'accent'],
  completed: ['Done', 'muted'],
  cancelled: ['Cancelled', 'muted'],
  no_show: ['No-show', 'warning'],
};

/** The client's warranty: from their latest finished job. */
function warranty(client, months) {
  const done = client.jobs.filter((j) => j.status === 'completed').map((j) => j.completedAt ?? j.start);
  if (!done.length || !months) return null;
  const last = new Date(Math.max(...done.map((d) => d.getTime())));
  const until = new Date(last.getFullYear(), last.getMonth() + months, last.getDate());
  const left = Math.ceil((until - new Date()) / DAY);
  return { last, until, left, state: left < 0 ? 'expired' : left <= SOON_DAYS ? 'soon' : 'covered' };
}

const WARRANTY_CHIP = {
  covered: ['Covered', 'accent'],
  soon: ['Ending soon', 'warning'],
  expired: ['Expired', 'muted'],
};


const spent = (client) =>
  client.jobs.filter((j) => j.status === 'completed').reduce((t, j) => t + (j.priceCents ?? 0), 0);

/* ---------- lists ---------- */

function clientRow(client, months) {
  const w = warranty(client, months);
  const v = client.vehicles[0];
  const chip = client.archivedAt
    ? ['Archived', 'muted']
    : w ? WARRANTY_CHIP[w.state] : client.jobs.some((j) => ['scheduled', 'confirmed', 'in_progress'].includes(j.status)) ? ['Booked', 'accent'] : null;
  const done = client.jobs.filter((j) => j.status === 'completed').length;
  return `
    <li><a class="cl-row" href="#clients/${client.archivedAt ? 'archived' : 'customers'}/${encodeURIComponent(client.id)}">
      <span class="cl-row__avatar" aria-hidden="true">${esc((client.name.match(/\b\w/g) ?? ['?']).slice(0, 2).join('').toUpperCase())}</span>
      <span class="cl-row__text">
        <b>${esc(client.name)}</b>
        <span>${esc([v ? vehicleText(v) : '', client.phone].filter(Boolean).join(' · '))}</span>
      </span>
      <span class="cl-row__end">
        ${chip ? `<span class="chip chip--${chip[1]}">${chip[0]}</span>` : ''}
        <span class="cl-row__meta">${done ? `${done} job${done > 1 ? 's' : ''} · ${money(spent(client))}` : 'No jobs done yet'}</span>
      </span>
    </a></li>`;
}

function vehicleRow(v, client) {
  return `
    <li><a class="cl-row" href="#clients/customers/${encodeURIComponent(client.id)}">
      <span class="cl-row__avatar cl-row__avatar--icon" aria-hidden="true">${ICONS.car}</span>
      <span class="cl-row__text"><b>${esc(vehicleText(v) || 'Vehicle')}</b><span>${esc(client.name)}</span></span>
      <span class="cl-row__end"><span class="chip chip--muted">${v.tier === 'premium' ? 'Trucks & Lux' : 'Cars & SUVs'}</span></span>
    </a></li>`;
}

const FILTERS = [
  ['all', 'All'],
  ['covered', 'Covered'],
  ['soon', 'Ending soon'],
  ['expired', 'Expired'],
];

function listView(kind, everyone, months, state) {
  // Archived clients only show under Archived.
  const clients = everyone.filter((c) => Boolean(c.archivedAt) === (kind === 'archived'));
  const q = state.query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const matches = (c) =>
    !q ||
    c.name.toLowerCase().includes(q) ||
    (digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits)) ||
    c.vehicles.some((v) => vehicleText(v).toLowerCase().includes(q)) ||
    c.email.toLowerCase().includes(q);

  if (kind === 'vehicles') {
    const rows = clients.filter(matches).flatMap((c) => c.vehicles.map((v) => vehicleRow(v, c)));
    return rows.length ? `<ol class="cl-list">${rows.join('')}</ol>` : empty(q ? 'No vehicles match that search.' : 'No vehicles yet. They’re added with each booking.');
  }

  let list = clients.filter(matches);
  if (kind === 'archived') {
    list.sort((a, b) => b.archivedAt - a.archivedAt);
    return list.length
      ? `<ol class="cl-list">${list.map((c) => clientRow(c, months)).join('')}</ol>`
      : empty(q ? 'Nobody matches that.' : 'No archived clients. Archive one from their page to tidy up your lists.');
  }
  if (kind === 'leads') list = list.filter((c) => !c.jobs.some((j) => j.status === 'completed'));
  else if (state.filter !== 'all') list = list.filter((c) => warranty(c, months)?.state === state.filter);
  const counts = Object.fromEntries(FILTERS.map(([id]) => [id, id === 'all' ? clients.length : clients.filter((c) => warranty(c, months)?.state === id).length]));
  return `
    ${kind === 'customers' ? `<div class="cl-filters" role="group" aria-label="Warranty">
      ${FILTERS.map(([id, label]) => `<button class="cl-filter" type="button" data-filter="${id}" aria-pressed="${state.filter === id}">${label}<span>${counts[id]}</span></button>`).join('')}
    </div>` : ''}
    ${list.length
      ? `<ol class="cl-list">${list.map((c) => clientRow(c, months)).join('')}</ol>`
      : empty(q || state.filter !== 'all' ? 'Nobody matches that.' : kind === 'leads' ? 'No leads. Everyone who booked has had a job done.' : 'No customers yet. Everyone who books shows up here.')}`;
}

const empty = (text) => `<p class="empty-state">${esc(text)}</p>`;

const LIST_HEADS = {
  customers: { eyebrow: 'Clients', title: 'Customers', summary: 'Everyone who has booked, with their cars, warranty and every job.' },
  leads: { eyebrow: 'Clients', title: 'Leads', summary: 'People who booked but haven’t had a job finished yet.' },
  vehicles: { eyebrow: 'Clients', title: 'Vehicles', summary: 'Every car on file and whose it is.' },
  archived: { eyebrow: 'Clients', title: 'Archived', summary: 'Hidden from your lists. The owner can restore them, or delete them for good.' },
};

// The four lists, as tabs at the top of each one (like the Jobs stages).
const LISTS = [['customers', 'Customers'], ['leads', 'Leads'], ['vehicles', 'Vehicles'], ['archived', 'Archived']];

function listTabs(kind, clients) {
  const active = clients?.filter((c) => !c.archivedAt);
  const counts = clients && {
    customers: active.length,
    leads: active.filter((c) => !c.jobs.some((j) => j.status === 'completed')).length,
    vehicles: active.reduce((n, c) => n + c.vehicles.length, 0),
    archived: clients.length - active.length,
  };
  return `<div class="cl-filters job-stages" aria-label="Clients">
    ${LISTS.map(([id, label]) => `<a class="cl-filter" href="#clients/${id}"${id === kind ? ' aria-current="page"' : ''}>${label}${counts ? `<span>${counts[id]}</span>` : ''}</a>`).join('')}
  </div>`;
}

function listPage(kind) {
  return {
    head: () => LIST_HEADS[kind],
    async mount(outer, data) {
      const tabs = document.createElement('nav');
      tabs.className = 'section section--tight';
      tabs.innerHTML = listTabs(kind);
      const el = document.createElement('div');
      outer.append(tabs, el);
      el.className = 'section cl';
      const state = { query: '', filter: 'all' };
      el.innerHTML = `
        <label class="cl-search">
          ${ICONS.search}
          <input class="cl-search__input" type="search" placeholder="${kind === 'vehicles' ? 'Search make, model or owner' : 'Search name, phone or vehicle'}" aria-label="Search" autocomplete="off">
        </label>
        <div data-results><p class="jd-muted">Loading…</p></div>`;
      const results = el.querySelector('[data-results]');
      let clients;
      let months;
      try {
        [clients, { warrantyMonths: months }] = await Promise.all([getClients(data), getBusiness(data)]);
      } catch (error) {
        results.innerHTML = `<p class="error-box">${esc(error.message || 'Couldn’t load clients.')}</p>`;
        return;
      }
      tabs.innerHTML = listTabs(kind, clients);
      tabs.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      // Redraws keep the filter row where it was scrolled to.
      const draw = () => {
        const left = results.querySelector('.cl-filters')?.scrollLeft ?? 0;
        results.innerHTML = listView(kind, clients, months, state);
        const row = results.querySelector('.cl-filters');
        if (row) row.scrollLeft = left;
      };
      dragScroll(el, '.cl-filters');
      draw();
      el.querySelector('input').addEventListener('input', (e) => {
        state.query = e.target.value;
        draw();
      });
      el.addEventListener('click', (e) => {
        const f = e.target.closest('[data-filter]');
        if (!f) return;
        state.filter = f.dataset.filter;
        draw();
        results.querySelector('.cl-filter[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      });
    },
  };
}

export const CLIENT_PAGES = {
  clients: listPage('customers'),
  'clients/customers': listPage('customers'),
  'clients/leads': listPage('leads'),
  'clients/vehicles': listPage('vehicles'),
  'clients/archived': listPage('archived'),
};

/* ---------- one client ---------- */

/** The owner's clean-up controls at the bottom of a client's page. */
function archiveBlock(client, owner) {
  if (client.archivedAt) {
    return `
      <section class="jd-block cl-archive" aria-label="Archived">
        <h2 class="jd-h2">Archived</h2>
        <p class="cl-archive__note">Archived ${esc(longDay(client.archivedAt))}. Hidden from your client lists${owner ? '. Restore them, or delete them and everything they had for good.' : ' by the owner.'}</p>
        ${owner ? `<p class="error-box" role="alert" data-archive-error hidden></p>
        <div class="cl-archive__actions">
          <button class="btn btn--go" type="button" data-client="restore">Restore client</button>
          <button class="btn btn--danger" type="button" data-client="delete">Delete for good</button>
        </div>` : ''}
      </section>`;
  }
  if (!owner) return '';
  return `
    <section class="jd-block cl-archive" aria-label="Clean up">
      <h2 class="jd-h2">Clean up</h2>
      <p class="cl-archive__note">Archiving hides them from your client lists. Their jobs stay. You can restore them any time.</p>
      <p class="error-box" role="alert" data-archive-error hidden></p>
      <div class="cl-archive__actions">
        <button class="btn btn--quiet" type="button" data-client="archive">Archive client</button>
      </div>
    </section>`;
}

function detailView(client, business, owner) {
  const w = warranty(client, business.warrantyMonths);
  const tel = dialable(client.phone);
  const first = firstName(client.name);
  const done = client.jobs.filter((j) => j.status === 'completed');
  const rows = [
    client.phone && [ICONS.phone, client.phone, client.preferredContact === 'call' ? 'Prefers a call' : client.preferredContact === 'text' ? 'Prefers texts' : 'Phone'],
    client.email && [ICONS.mail, client.email, client.preferredContact === 'email' ? 'Prefers email' : 'Email'],
    client.address && [ICONS.pin, client.address, 'Where we go'],
    client.createdAt && [ICONS.clock, `Customer since ${longDay(client.createdAt)}`, `${done.length} job${done.length === 1 ? '' : 's'} done · ${money(spent(client))}`],
  ].filter(Boolean);

  return `
    <div class="jd">
      <a class="jd-back" href="#clients/${client.archivedAt ? 'archived' : 'customers'}">${ICONS.back}<span>${client.archivedAt ? 'Archived' : 'Customers'}</span></a>
      <div class="jd-head">
        <div class="jd-head__who">
          <p class="eyebrow">${esc(client.vehicles.map(vehicleText).join(' · ') || 'Customer')}</p>
          <h1 class="jd-head__name">${esc(client.name)}</h1>
        </div>
      </div>
      ${tel ? `<div class="jd-two">
        <a class="jd-ghost" href="tel:${tel}">${ICONS.phone}<span>Call ${esc(first)}</span></a>
        <a class="jd-ghost" href="sms:${tel}">${ICONS.msg}<span>Text ${esc(first)}</span></a>
      </div>` : ''}

      <section class="jd-card${w && w.state !== 'expired' ? ' jd-card--lime' : ''}">
        <div class="jd-card__head">
          <span class="jd-done-tag">${ICONS.shield} Warranty</span>
          ${w ? `<span class="jd-card__date">${w.state === 'expired' ? 'Ended' : 'Until'} ${esc(longDay(w.until))}</span>` : ''}
        </div>
        <p class="jd-big">${w ? (w.state === 'expired' ? 'Expired' : w.left > 60 ? `${Math.round(w.left / 30)} months left` : `${w.left} days left`) : 'Not started'}</p>
        <p class="jd-note">${w ? `From the job on ${esc(longDay(w.last))}. ${business.warrantyMonths}-month cover on the restoration.` : 'Starts when their first job is finished.'}</p>
      </section>

      <section class="jd-block"><h2 class="jd-h2">Contact</h2>
        <ul class="jd-rows">${rows.map(([icon, main, sub]) => `
          <li><span class="jd-rows__icon">${icon}</span><span class="jd-rows__text"><b>${esc(main)}</b><span>${esc(sub)}</span></span></li>`).join('')}
        </ul>
      </section>

      <section class="jd-block"><h2 class="jd-h2">Jobs</h2>
        ${client.jobs.length ? `<ol class="cl-jobs">${[...client.jobs].sort((a, b) => b.start - a.start).map((j) => {
          const [label, tone] = j.status === 'completed' && !j.paidAt ? ['Unpaid', 'warning'] : STATUS[j.status] ?? [j.status, 'muted'];
          const v = client.vehicles.find((x) => x.id === j.vehicleId) ?? client.vehicles[0];
          return `<li class="cl-job">
            <a class="cl-job__main" href="${jobHref(j)}">
              <span class="cl-job__text"><b>${esc(shortDay(j.start))}</b><span>${esc([vehicleText(v), j.service === 'headfog' ? 'Headlights + Fog Lights' : 'Headlights'].filter(Boolean).join(' · '))}</span></span>
              <span class="cl-job__end"><span class="chip chip--${tone}">${label}</span><b>${money(j.priceCents)}</b></span>
            </a>
            ${j.status === 'completed' && j.shareToken ? `<a class="cl-job__link" href="r/${esc(j.shareToken)}" target="_blank" rel="noopener">${ICONS.link} Results page</a>` : ''}
          </li>`;
        }).join('')}</ol>` : empty('No jobs yet.')}
      </section>

      <section class="jd-block"><h2 class="jd-h2">Notes</h2>
        <form class="form" data-notes>
          <label class="field">
            <span class="field__label">Only the team sees these</span>
            <textarea class="field__input field__textarea" name="notes" rows="4" placeholder="Gate code, dog in the yard, prefers mornings…">${esc(client.notes)}</textarea>
          </label>
          <p class="error-box form__error" role="alert" hidden></p>
          <button class="btn btn--primary" type="submit">Save notes</button>
        </form>
      </section>

      ${archiveBlock(client, owner)}
    </div>`;
}

export const clientPage = {
  head: () => null,
  async mount(outer, data, ctx) {
    const el = document.createElement('div');
    outer.append(el);
    el.innerHTML = '<section class="section"><p class="jd-muted">Opening…</p></section>';
    let client;
    let business;
    try {
      const [clients, b] = await Promise.all([getClients(data), getBusiness(data)]);
      client = clients.find((c) => c.id === ctx.route.itemId);
      business = b;
    } catch (error) {
      el.innerHTML = `<section class="section"><p class="error-box">${esc(error.message || 'Couldn’t load the client.')}</p></section>`;
      return;
    }
    if (!client) {
      el.innerHTML = `<section class="section"><p class="empty-state">That client isn’t there any more.</p><a class="btn" href="#clients/customers">Back to Customers</a></section>`;
      return;
    }
    const owner = canArchiveClients(data);
    el.innerHTML = detailView(client, business, owner);
    watchEdits(el);

    // The owner: archive, restore, delete for good.
    el.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-client]');
      if (!btn || !owner) return;
      const what = btn.dataset.client;
      const errorBox = el.querySelector('[data-archive-error]');
      const fail = (message) => {
        errorBox.textContent = message;
        errorBox.hidden = false;
      };
      const name = client.name || 'this client';
      if (what === 'archive' || what === 'restore') {
        const archiving = what === 'archive';
        const yes = await ask(archiving
          ? { title: `Archive ${name}?`, text: 'They’re hidden from your client lists. Their jobs stay, and you can restore them any time.', yes: 'Archive', no: 'Keep them', tone: 'plain' }
          : { title: `Restore ${name}?`, text: 'They’re back in your client lists.', yes: 'Restore', no: 'Go back', tone: 'plain' });
        if (!yes) return;
        btn.disabled = true;
        try {
          client = await archiveClient(data, client, archiving);
          location.hash = `#clients/${archiving ? 'archived' : 'customers'}/${encodeURIComponent(client.id)}`;
        } catch (error) {
          btn.disabled = false;
          fail(error.message || 'Couldn’t save. Try again.');
        }
      } else if (what === 'delete') {
        const jobs = client.jobs.length;
        const cars = client.vehicles.length;
        const parts = [jobs && `${jobs} job${jobs === 1 ? '' : 's'}`, cars && `${cars} car${cars === 1 ? '' : 's'}`].filter(Boolean);
        const yes = await ask({
          title: `Delete ${name} for good?`,
          text: `${parts.length ? `Their ${parts.join(' and ')}, with every photo, go too. ` : ''}This can’t be undone.`,
          yes: 'Delete for good',
          no: 'Keep them',
        });
        if (!yes) return;
        btn.disabled = true;
        btn.textContent = 'Deleting…';
        try {
          await deleteClient(data, client);
          if (Array.isArray(data.jobs)) data.jobs = data.jobs.filter((j) => j.customerId !== client.id);
          location.hash = '#clients/archived';
        } catch (error) {
          btn.disabled = false;
          btn.textContent = 'Delete for good';
          fail(error.message || 'Couldn’t delete. Try again.');
        }
      }
    });
    el.querySelector('[data-notes]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const done = busy(form);
      try {
        client = await saveClient(data, client, { notes: form.notes.value.trim() });
        markSaved(form);
        ctx.toast('Notes saved.');
      } catch (error) {
        showError(form, error.message || 'Couldn’t save the notes.');
      } finally {
        done();
      }
    });
  },
};
