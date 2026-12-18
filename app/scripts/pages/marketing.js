/**
 * Marketing: write one message and email it to past clients (all of them, the ones due for a
 * reservice, or picked by hand), or text them one by one from your phone.
 *
 * Nothing goes out until the owner or an admin presses Send and confirms. Emails go through the
 * same mail setup as the rest of the CRM (supabase/functions/marketing), 25 at a time, each
 * with the client's first name and an unsubscribe link; unsubscribed clients are grayed out
 * and can't be picked.
 * Texts open the phone's messages app with the message filled in (there's no texting service).
 */
import { getMarketingClients, getMarketingSends, sendMarketing, logMarketingText } from '../data/records.js';
import { esc, field, button, ask, dialable, longDay } from './ui.js';

const BATCH = 25;
const AUDIENCES = [['past', 'Past clients'], ['reservice', 'Due for reservice'], ['picked', 'Pick clients']];
const YEARS = [1, 2, 3];

const first = (name) => String(name ?? '').trim().split(/\s+/)[0] || '';
const personalize = (text, name) => String(text ?? '').replace(/\{\s*first[_ ]?name\s*\}/gi, first(name) || 'there');

/** "2 yr 9 mo ago" */
function since(iso, now = new Date()) {
  const d = new Date(iso);
  const months = (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth() - (now.getDate() < d.getDate() ? 1 : 0);
  if (months < 1) return 'this month';
  const y = Math.floor(months / 12), m = months % 12;
  return `${y ? `${y} yr` : ''}${y && m ? ' ' : ''}${m ? `${m} mo` : ''} ago`;
}
const monthsSince = (iso, now = new Date()) => {
  const d = new Date(iso);
  return (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth() - (now.getDate() < d.getDate() ? 1 : 0);
};
const monthYear = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

const canEmail = (c) => Boolean(c.email) && !c.opted_out;

/** The Marketing tabs, like the Clients ones: Email & text · Gallery */
export const marketingTabs = (current) => `<div class="cl-filters job-stages" aria-label="Marketing">
  ${[['email', 'Email & text'], ['gallery', 'Gallery']]
    .map(([id, label]) => `<a class="cl-filter" href="#marketing/${id}"${id === current ? ' aria-current="page"' : ''}>${label}</a>`)
    .join('')}
</div>`;

export const marketingPage = {
  head: () => ({ eyebrow: 'Marketing', title: 'Marketing' }),

  async mount(outer, data, ctx) {
    outer.replaceChildren();
    const tabs = outer.appendChild(document.createElement('nav'));
    tabs.className = 'section section--tight';
    tabs.innerHTML = marketingTabs('email');
    const root = outer.appendChild(document.createElement('div'));
    if (!data.user.isAdmin) {
      root.innerHTML = '<div class="section"><p class="data-note">Only the owner and admins can send marketing.</p></div>';
      return;
    }
    root.innerHTML = '<div class="section"><p class="empty-state">Loading clients…</p></div>';
    let clients, sends;
    try {
      [clients, sends] = await Promise.all([getMarketingClients(data), getMarketingSends(data).catch(() => [])]);
    } catch (error) {
      root.innerHTML = `<div class="section"><p class="error-box" role="alert">${esc(error.message)}</p></div>`;
      return;
    }

    const st = {
      draft: { subject: '', headline: '', message: '', button_text: '', button_url: '' },
      audience: 'past',
      years: 2,
      search: '',
      picked: new Set(),
      sending: false,
    };

    // Who the current audience covers (before ticking anyone off).
    const pool = () => {
      const past = clients.filter((c) => c.jobs > 0 && c.last_service);
      if (st.audience === 'past') return past;
      if (st.audience === 'reservice') return past.filter((c) => monthsSince(c.last_service) >= st.years * 12);
      const q = st.search.trim().toLowerCase();
      return q ? clients.filter((c) => `${c.name} ${c.email ?? ''} ${c.car ?? ''} ${c.phone_digits ?? ''}`.toLowerCase().includes(q)) : clients;
    };
    const resetPicks = () => {
      st.picked = new Set(st.audience === 'picked' ? [] : pool().filter((c) => !c.opted_out).map((c) => c.id));
    };
    resetPicks();

    const smsBody = (c) => {
      const d = st.draft;
      const words = [personalize(d.message, c.name).trim(), d.button_url ? d.button_url.trim() : ''].filter(Boolean).join('\n\n');
      return encodeURIComponent(words);
    };

    const row = (c) => {
      const tel = dialable(c.phone_digits ?? '');
      const tags = [
        c.opted_out ? '<span class="tp-tag tp-tag--muted">Unsubscribed</span>' : !c.email ? '<span class="tp-tag tp-tag--muted">No email</span>' : '',
        c.last_emailed ? `<span class="tp-tag tp-tag--sage">Emailed ${esc(longDay(new Date(c.last_emailed)))}</span>` : '',
        c.last_texted ? `<span class="tp-tag tp-tag--sage">Texted ${esc(longDay(new Date(c.last_texted)))}</span>` : '',
      ].join('');
      return `
        <li class="mk-row${c.opted_out ? ' is-out' : st.picked.has(c.id) ? ' is-on' : ''}">
          <label class="mk-row__pick">
            <input type="checkbox" data-mk-pick="${esc(c.id)}"${c.opted_out ? ' disabled' : st.picked.has(c.id) ? ' checked' : ''} aria-label="${c.opted_out ? `${esc(c.name)} unsubscribed from emails` : `Include ${esc(c.name)}`}">
          </label>
          <span class="mk-row__text">
            <b>${esc(c.name)}</b>
            <span>${c.last_service ? `Last service ${esc(monthYear(c.last_service))} · ${esc(since(c.last_service))}` : 'No finished jobs yet'}${c.car ? ` · ${esc(c.car)}` : ''}</span>
            ${tags ? `<span class="mk-row__tags">${tags}</span>` : ''}
          </span>
          ${tel ? `<a class="jd-ghost mk-row__text-btn" href="sms:${tel}?&body=${smsBody(c)}" data-mk-text="${esc(c.id)}">Text</a>` : '<span></span>'}
        </li>`;
    };

    const counts = () => {
      const chosen = clients.filter((c) => st.picked.has(c.id));
      const emailable = chosen.filter(canEmail);
      return { chosen: chosen.length, emailable, noEmail: chosen.filter((c) => !c.email).length, out: pool().filter((c) => c.opted_out).length };
    };

    const drawList = () => {
      const list = pool();
      const n = counts();
      root.querySelector('[data-mk="filters"]').innerHTML = (`
        ${st.audience === 'reservice' ? `<div class="jd-chips" role="group" aria-label="Last service">${YEARS.map((y) => `<button type="button" data-mk-years="${y}" aria-pressed="${st.years === y}">${y}+ yr${y > 1 ? 's' : ''} ago</button>`).join('')}</div>` : ''}
        ${st.audience === 'picked' ? `<label class="field"><span class="field__label">Search</span><input class="field__input" type="search" value="${esc(st.search)}" data-mk-search placeholder="Name, car or email"></label>` : ''}`).trim();
      root.querySelector('[data-mk="list"]').innerHTML = list.length
        ? `<div class="mk-bar">
            <span>${n.chosen} picked${n.noEmail ? ` · ${n.noEmail} no email` : ''}${n.out ? ` · ${n.out} unsubscribed` : ''}</span>
            <span class="mk-bar__btns"><button type="button" class="mk-link" data-mk-all="1">All</button><button type="button" class="mk-link" data-mk-all="0">None</button></span>
          </div>
          <ul class="mk-list">${list.map(row).join('')}</ul>`
        : `<p class="empty-state">${st.audience === 'reservice' ? `Nobody’s last service was ${st.years}+ year${st.years > 1 ? 's' : ''} ago.` : st.audience === 'picked' ? 'No clients match.' : 'No finished jobs yet.'}</p>`;
      const send = root.querySelector('[data-mk="send"]');
      send.textContent = st.sending ? 'Sending…' : `Email ${n.emailable.length} client${n.emailable.length === 1 ? '' : 's'}`;
      send.disabled = st.sending || !n.emailable.length;
    };

    const drawSends = () => {
      root.querySelector('[data-mk="sends"]').innerHTML = sends.length
        ? `<ul class="sched__list">${sends.map((s) => `
            <li class="sched__item mk-sent">
              <span><b>${esc(s.subject)}</b><span>${esc(longDay(new Date(s.created_at)))} · ${s.emailed} emailed${s.failed ? ` · ${s.failed} didn’t go` : ''}</span></span>
            </li>`).join('')}</ul>`
        : '<p class="sched__off">Nothing sent yet.</p>';
    };

    root.innerHTML = `
      <section class="section">
        <div class="panel">
          <h2 class="panel__title">Message</h2>
          <div class="form-grid">
            ${field({ name: 'subject', label: 'Subject', maxlength: 150, wide: true })}
            ${field({ name: 'headline', label: 'Headline (optional)', maxlength: 80, wide: true })}
            ${field({ name: 'message', label: 'Message', type: 'textarea', rows: 7, maxlength: 5000, wide: true })}
            ${field({ name: 'button_text', label: 'Button (optional)', maxlength: 40, placeholder: 'Book now' })}
            ${field({ name: 'button_url', label: 'Button link', type: 'url', maxlength: 500, placeholder: 'https://' })}
          </div>
          <p class="field__hint">{first_name} becomes each client’s first name.</p>
          <div class="mk-actions">${button('Send me a test', { extra: ' data-mk="test"' })}</div>
          <p class="error-box" data-mk="draft-error" role="alert" hidden></p>
        </div>
      </section>
      <section class="section">
        <div class="panel">
          <h2 class="panel__title">Who gets it</h2>
          <div class="jc-two jc-two--3" role="group" aria-label="Who gets it">
            ${AUDIENCES.map(([id, label]) => `<button type="button" data-mk-audience="${id}" aria-pressed="${st.audience === id}">${label}</button>`).join('')}
          </div>
          <div class="mk-filters" data-mk="filters"></div>
          <div data-mk="list"></div>
          <p class="error-box" data-mk="send-error" role="alert" hidden></p>
          <div class="mk-send">${button('Email', { tone: 'primary', extra: ' data-mk="send"' })}</div>
        </div>
      </section>
      <section class="section">
        <h2 class="panel__title">Sent</h2>
        <div data-mk="sends"></div>
      </section>`;
    drawList();
    drawSends();

    const box = (name, message) => {
      const el = root.querySelector(`[data-mk="${name}"]`);
      el.textContent = message ?? '';
      el.hidden = !message;
      if (message) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const checkDraft = () => {
      const d = st.draft;
      if (!d.subject.trim()) return 'Add a subject.';
      if (!d.message.trim()) return 'Write the message.';
      if (d.button_url.trim() && !/^https?:\/\/\S+$/i.test(d.button_url.trim())) return 'The button link has to start with https://';
      if (d.button_text.trim() && !d.button_url.trim()) return 'Add the link for the button, or leave the button blank.';
      return '';
    };

    // Typing: keep the draft, and refresh the text links so they carry the latest words.
    root.addEventListener('input', (event) => {
      const el = event.target;
      if (el.matches('[data-mk-search]')) {
        st.search = el.value;
        const at = el.selectionStart;
        drawList();
        const again = root.querySelector('[data-mk-search]');
        again.focus();
        again.setSelectionRange(at, at);
        return;
      }
      if (el.name in st.draft) {
        st.draft[el.name] = el.value;
        box('draft-error', '');
        root.querySelectorAll('[data-mk-text]').forEach((a) => {
          const c = clients.find((x) => x.id === a.dataset.mkText);
          a.href = `sms:${dialable(c.phone_digits ?? '')}?&body=${smsBody(c)}`;
        });
      }
    });

    root.addEventListener('change', (event) => {
      const pick = event.target.closest('[data-mk-pick]');
      if (!pick) return;
      if (pick.checked) st.picked.add(pick.dataset.mkPick);
      else st.picked.delete(pick.dataset.mkPick);
      pick.closest('.mk-row').classList.toggle('is-on', pick.checked);
      const at = window.scrollY;
      drawList();
      window.scrollTo(0, at);
    });

    root.addEventListener('click', async (event) => {
      const t = event.target;
      const audience = t.closest('[data-mk-audience]');
      if (audience) {
        st.audience = audience.dataset.mkAudience;
        root.querySelectorAll('[data-mk-audience]').forEach((b) => b.setAttribute('aria-pressed', String(b === audience)));
        resetPicks();
        return drawList();
      }
      const years = t.closest('[data-mk-years]');
      if (years) {
        st.years = Number(years.dataset.mkYears);
        resetPicks();
        return drawList();
      }
      const all = t.closest('[data-mk-all]');
      if (all) {
        pool().forEach((c) => (all.dataset.mkAll === '1' && !c.opted_out ? st.picked.add(c.id) : st.picked.delete(c.id)));
        return drawList();
      }
      const text = t.closest('[data-mk-text]');
      if (text) {
        // The phone's messages app opens with the message; note it so the list shows "Texted".
        const problem = checkDraft();
        if (!st.draft.message.trim()) {
          event.preventDefault();
          return box('send-error', 'Write the message first.');
        }
        if (problem && problem !== 'Add a subject.') {
          event.preventDefault();
          return box('send-error', problem);
        }
        const c = clients.find((x) => x.id === text.dataset.mkText);
        c.last_texted = new Date().toISOString();
        logMarketingText(data, c.id).catch(() => {});
        return;
      }
      const which = t.closest('[data-mk]')?.dataset.mk;
      if (which === 'test') {
        const problem = checkDraft();
        if (problem) return box('draft-error', problem);
        box('draft-error', '');
        const b = t.closest('button');
        b.disabled = true;
        b.textContent = 'Sending…';
        try {
          const res = await sendMarketing(data, { action: 'test', draft: st.draft });
          b.textContent = `Sent to ${res.to}`;
          setTimeout(() => { b.textContent = 'Send me a test'; b.disabled = false; }, 4000);
        } catch (error) {
          b.textContent = 'Send me a test';
          b.disabled = false;
          box('draft-error', error.message);
        }
        return;
      }
      if (which === 'send') {
        const problem = checkDraft();
        if (problem) return box('draft-error', problem);
        box('draft-error', '');
        box('send-error', '');
        const people = counts().emailable;
        if (!people.length) return;
        const yes = await ask({
          title: `Email ${people.length} client${people.length === 1 ? '' : 's'}?`,
          text: `“${st.draft.subject.trim()}” goes out now. This can’t be undone.`,
          yes: 'Send',
          no: 'Go back',
          tone: 'plain',
        });
        if (!yes) return;
        st.sending = true;
        drawList();
        const sendBtn = root.querySelector('[data-mk="send"]');
        let sendId;
        let sent = 0, failed = 0;
        let problemText = '';
        try {
          for (let i = 0; i < people.length; i += BATCH) {
            sendBtn.textContent = `Sending ${Math.min(i + BATCH, people.length)} of ${people.length}…`;
            const res = await sendMarketing(data, {
              action: 'send',
              send_id: sendId,
              draft: { ...st.draft, audience: st.audience },
              customer_ids: people.slice(i, i + BATCH).map((c) => c.id),
            });
            sendId = res.send_id;
            sent += res.sent ?? 0;
            failed += res.failed ?? 0;
            problemText ||= res.message ?? '';
            const now = new Date().toISOString();
            people.slice(i, i + BATCH).forEach((c) => { c.last_emailed = now; });
          }
        } catch (error) {
          problemText = error.message;
        }
        st.sending = false;
        sends = await getMarketingSends(data).catch(() => sends);
        drawList();
        drawSends();
        if (problemText || failed) box('send-error', `${sent} sent${failed ? `, ${failed} didn’t go` : ''}. ${problemText}`.trim());
        else sendBtn.textContent = `Sent to ${sent}`;
      }
    });
  },
};
