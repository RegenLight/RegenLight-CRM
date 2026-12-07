/**
 * Settings → Team & workers: who's on the team, inviting someone, roles, access.
 *
 * Inviting: the owner or an admin enters a name, email and role. The team-invite function
 * (supabase/functions/team-invite) creates the account and Supabase emails them a link. The
 * link opens the portal on "Set your password"; once saved, they're in.
 */
import { rpc, invoke, photoUrl } from '../data/api.js';
import { getSchedules, saveHours, addTimeOff, removeTimeOff } from '../data/records.js';
import { esc, field, panel, formError, saveButton, button, showError, busy, watchEdits, markSaved, avatar, ROLE_LABELS, ROLE_HELP, ask } from './ui.js';

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');

/* ---------- working hours and time off (what Open Job's "Who's going" reads) ---------- */

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIMES = Array.from({ length: 31 }, (_, i) => {
  const mins = 6 * 60 + i * 30; // 6:00 AM to 9:00 PM
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
});
const timeText = (t) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
};
const KINDS = { sick: 'Sick', vacation: 'Vacation', personal: 'Personal', other: 'Other' };
const KIND_TONE = { sick: 'red', vacation: 'sage', personal: 'sage', other: 'muted' };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayText = (s) => new Date(`${s}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

function canSchedule(me, member) {
  return member.active && (['owner', 'admin', 'manager'].includes(me.role) || member.user_id === me.id);
}

function draftFrom(rows) {
  const days = {};
  DAYS.forEach((_, d) => {
    const r = rows.find((x) => x.weekday === d);
    days[d] = r
      ? { on: true, starts: r.starts.slice(0, 5), ends: r.ends.slice(0, 5) }
      : { on: rows.length ? false : d !== 0, starts: '09:00', ends: '18:00' };
  });
  return { custom: rows.length > 0, days };
}

const timeSelect = (value, attrs) => `<select class="field__input field__select" ${attrs}>${TIMES.map((t) => `<option value="${t}"${t === value ? ' selected' : ''}>${timeText(t)}</option>`).join('')}</select>`;

function schedBlock(m, st) {
  const draft = st.drafts.get(m.user_id);
  const off = st.timeOff.filter((t) => t.user_id === m.user_id);
  const kind = st.kinds.get(m.user_id) ?? 'vacation';
  const today = ymd(new Date());
  const first = m.first_name || m.name;
  return `
      <div class="sched" data-sched-for="${esc(m.user_id)}">
        <div class="sched__h"><span>Works</span></div>
        <div class="jc-two" role="group" aria-label="${esc(first)} works">
          <button type="button" data-sched="mode" data-v="0" aria-pressed="${!draft.custom}">Business hours</button>
          <button type="button" data-sched="mode" data-v="1" aria-pressed="${draft.custom}">Set days & hours</button>
        </div>
        ${draft.custom ? `<div class="sched__days">${DAYS.map((name, d) => {
          const day = draft.days[d];
          return `
          <div class="sched__day">
            <button type="button" data-sched="day" data-d="${d}" aria-pressed="${day.on}">${name}</button>
            ${day.on ? `<div class="sched__times">${timeSelect(day.starts, `data-sched-time="starts" data-d="${d}" aria-label="${name} start"`)}<span>to</span>${timeSelect(day.ends, `data-sched-time="ends" data-d="${d}" aria-label="${name} end"`)}</div>` : '<span class="sched__off">Day off</span>'}
          </div>`;
        }).join('')}</div>` : '<p class="sched__off">Can take any job the business is open for (Settings → Scheduling & hours).</p>'}
        ${button('Save hours', { action: 'save-hours', tone: 'primary', extra: ' data-sched="save-hours"' })}

        <div class="sched__h"><span>Time off</span><span>${off.length ? `${off.length} coming up` : ''}</span></div>
        ${off.length ? `<ul class="sched__list">${off.map((t) => `
          <li class="sched__item">
            <span class="tp-tag tp-tag--${KIND_TONE[t.kind] ?? 'muted'}">${esc(KINDS[t.kind] ?? t.kind)}</span>
            <span><b>${esc(t.starts_on === t.ends_on ? dayText(t.starts_on) : `${dayText(t.starts_on)} – ${dayText(t.ends_on)}`)}</b>${t.note ? `<span>${esc(t.note)}</span>` : ''}</span>
            <button class="jd-icon-btn" type="button" data-sched="del-off" data-id="${esc(t.id)}" aria-label="Remove this time off">×</button>
          </li>`).join('')}</ul>` : '<p class="sched__off">Nothing booked off.</p>'}
        <div class="sched__form">
          <div class="jd-chips" role="group" aria-label="Kind of time off">${Object.entries(KINDS).map(([k, label]) => `<button type="button" data-sched="kind" data-k="${k}" aria-pressed="${kind === k}">${label}</button>`).join('')}</div>
          <label class="field"><span class="field__label">From</span><input class="field__input" type="date" min="${today}" value="${today}" data-off="from"></label>
          <label class="field"><span class="field__label">To</span><input class="field__input" type="date" min="${today}" value="${today}" data-off="to"></label>
          <label class="field field--wide"><span class="field__label">Note (optional)</span><input class="field__input" maxlength="100" data-off="note" placeholder="e.g. Doctor’s appointment"></label>
          <div class="sched__go">${button(`Book ${first} off`, { action: 'add-off', tone: 'primary', extra: ' data-sched="add-off"' })}</div>
        </div>
        <p class="error-box sched__error" role="alert" hidden></p>
      </div>`;
}

function canManage(me, member) {
  if (!me.isAdmin || member.user_id === me.id || member.role === 'owner') return false;
  return me.role === 'owner' || member.role !== 'admin';
}

function memberCard(m, me, st) {
  const pending = !m.last_sign_in_at;
  const status = !m.active
    ? '<span class="chip chip--muted">Access off</span>'
    : pending
      ? `<span class="chip chip--warning">Invite sent${m.invited_at ? ` ${esc(day(m.invited_at))}` : ''}</span>`
      : '';
  const roles = me.role === 'owner' ? ['admin', 'manager', 'worker'] : ['manager', 'worker'];
  const manage = canManage(me, m)
    ? `
      <div class="member__manage">
        <label class="field member__role">
          <span class="field__label">Role</span>
          <select class="field__input field__select" data-role-for="${esc(m.user_id)}">
            ${roles.map((r) => `<option value="${r}"${r === m.role ? ' selected' : ''}>${ROLE_LABELS[r]}</option>`).join('')}
          </select>
        </label>
        <div class="member__buttons">
          ${pending && m.active ? button('Resend invite', { action: 'resend', extra: ` data-user="${esc(m.user_id)}"` }) : ''}
          ${m.active
            ? button('Turn off access', { action: 'deactivate', tone: 'danger', extra: ` data-user="${esc(m.user_id)}"` })
            : button('Turn access back on', { action: 'reactivate', extra: ` data-user="${esc(m.user_id)}"` })}
        </div>
        <p class="error-box member__error" role="alert" hidden></p>
      </div>`
    : '';
  return `
    <li class="member${m.active ? '' : ' is-off'}" data-member="${esc(m.user_id)}">
      <div class="member__top">
        ${avatar({ name: m.name, calendarColor: m.calendar_color, avatarUrl: null })}
        <div class="member__text">
          <p class="member__name">${esc(m.name)}${m.user_id === me.id ? ' <span class="member__you">(you)</span>' : ''}</p>
          <p class="member__meta truncate">${esc(m.email ?? '')}${m.phone ? ` · ${esc(m.phone)}` : ''}</p>
          <p class="member__chips"><span class="chip chip--accent">${esc(ROLE_LABELS[m.role] ?? m.role)}</span>${status}</p>
        </div>
      </div>
      ${manage}
      ${st && canSchedule(me, m) ? `
      <button class="jd-ghost sched__toggle" type="button" data-sched="open" aria-expanded="${st.open.has(m.user_id)}">${esc(st.open.has(m.user_id) ? 'Hide hours & time off' : 'Hours & time off')}</button>
      ${st.open.has(m.user_id) ? schedBlock(m, st) : ''}` : ''}
    </li>`;
}

export const teamPage = {
  head: () => ({ eyebrow: 'Settings', title: 'Team & workers' }),

  async mount(outer, data, ctx) {
    const me = data.user;
    // A fresh box each time, so listeners from an earlier draw don't stack up.
    outer.replaceChildren();
    const root = outer.appendChild(document.createElement('div'));
    root.innerHTML = '<div class="section"><p class="empty-state">Loading the team…</p></div>';
    let team;
    const st = { drafts: new Map(), timeOff: [], kinds: new Map(), open: new Set() };
    try {
      team = await rpc('team_list');
      try {
        const sched = await getSchedules(data);
        st.timeOff = sched.timeOff;
        team.forEach((m) => st.drafts.set(m.user_id, draftFrom(sched.hours.filter((h) => h.user_id === m.user_id))));
      } catch {
        // Hours and time off not set up yet: the rest of the page still works.
        team.forEach((m) => st.drafts.set(m.user_id, draftFrom([])));
      }
    } catch (error) {
      root.innerHTML = `<div class="section"><p class="error-box" role="alert">${esc(error.message)}</p></div>`;
      return;
    }
    const active = team.filter((m) => m.active);
    const pending = active.filter((m) => !m.last_sign_in_at).length;
    const roleOptions = (me.role === 'owner' ? ['worker', 'manager', 'admin'] : ['worker', 'manager']).map((r) => [r, ROLE_LABELS[r]]);

    root.innerHTML = `
      <div class="section"><p class="page-head__summary">${active.length} on the team${pending ? ` · ${pending} haven’t accepted yet` : ''}</p></div>
      ${me.isAdmin ? panel('Invite someone', `
        <form class="form" data-form="invite" novalidate>
          <div class="form-grid">
            ${field({ name: 'first_name', label: 'First name', required: true, maxlength: 60, autocomplete: 'off' })}
            ${field({ name: 'last_name', label: 'Last name', maxlength: 60 })}
            ${field({ name: 'email', label: 'Email', type: 'email', inputmode: 'email', maxlength: 254, required: true })}
            ${field({ name: 'phone', label: 'Phone (optional)', type: 'tel', inputmode: 'tel', maxlength: 30 })}
            ${field({ name: 'role', label: 'Role', type: 'select', options: roleOptions, value: 'worker', wide: true })}
          </div>
          <p class="field__hint" data-role-help>${esc(ROLE_HELP.worker)}</p>
          ${formError()}
          <div class="form__actions">${saveButton('Send invite')}</div>
        </form>`, {
        hint: 'They get an email with a link to set their own password. Once they’ve set it they’re on the team and can sign in. You never see or send their password.',
      }) : ''}
      <section class="section">
        <h2 class="panel__title">Everyone</h2>
        <ul class="member-list">${team.map((m) => memberCard(m, me, st)).join('')}</ul>
      </section>
      ${panel('Roles', `<dl class="role-list">${Object.entries(ROLE_HELP).map(([r, text]) => `<div><dt>${ROLE_LABELS[r]}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>`)}`;

    watchEdits(root);

    // Photos load after the list shows.
    team.forEach(async (m) => {
      const url = await photoUrl(m.avatar_path);
      const slot = url && root.querySelector(`[data-member="${CSS.escape(m.user_id)}"] .avatar`);
      if (slot) slot.innerHTML = `<img class="avatar__img" src="${esc(url)}" alt="">`;
    });

    const invite = root.querySelector('[data-form="invite"]');
    invite?.role.addEventListener('change', () => {
      invite.querySelector('[data-role-help]').textContent = ROLE_HELP[invite.role.value];
    });
    invite?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const first = invite.first_name.value.trim();
      const email = invite.email.value.trim().toLowerCase();
      if (!first) return showError(invite, 'Enter their first name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showError(invite, 'Enter a valid email address.');
      showError(invite, '');
      const done = busy(invite, 'Sending…');
      try {
        await invoke('team-invite', {
          email,
          first_name: first,
          last_name: invite.last_name.value.trim(),
          phone: invite.phone.value.trim(),
          role: invite.role.value,
        });
        markSaved(invite);
        ctx.toast(`Invite sent to ${email}.`);
        teamPage.mount(outer, data, ctx);
      } catch (error) {
        done();
        showError(invite, error.message);
      }
    });

    const memberError = (el, message) => {
      const box = el.closest('.member').querySelector('.member__error');
      box.textContent = message ?? '';
      box.hidden = !message;
    };

    // Redraw one person's card (hours and time off live inside it).
    const redraw = (uid) => {
      const m = team.find((t) => t.user_id === uid);
      const li = root.querySelector(`[data-member="${CSS.escape(uid)}"]`);
      if (!m || !li) return;
      const tmp = document.createElement('div');
      tmp.innerHTML = memberCard(m, me, st);
      const fresh = tmp.firstElementChild;
      const img = li.querySelector('.avatar__img');
      if (img) fresh.querySelector('.avatar').innerHTML = img.outerHTML;
      li.replaceWith(fresh);
    };
    const schedError = (uid, message) => {
      const box = root.querySelector(`[data-sched-for="${CSS.escape(uid)}"] .sched__error`);
      if (!box) return;
      box.textContent = message ?? '';
      box.hidden = !message;
    };

    root.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-sched]');
      if (!btn) return;
      const uid = btn.closest('[data-member]').dataset.member;
      const m = team.find((t) => t.user_id === uid);
      const draft = st.drafts.get(uid);
      const what = btn.dataset.sched;
      if (what === 'open') {
        if (st.open.has(uid)) st.open.delete(uid);
        else st.open.add(uid);
        redraw(uid);
      } else if (what === 'mode') {
        draft.custom = btn.dataset.v === '1';
        redraw(uid);
      } else if (what === 'day') {
        const d = draft.days[btn.dataset.d];
        d.on = !d.on;
        redraw(uid);
      } else if (what === 'kind') {
        st.kinds.set(uid, btn.dataset.k);
        redraw(uid);
      } else if (what === 'save-hours') {
        const rows = draft.custom
          ? Object.entries(draft.days).filter(([, d]) => d.on).map(([w, d]) => ({ weekday: Number(w), starts: d.starts, ends: d.ends }))
          : [];
        if (draft.custom && !rows.length) return schedError(uid, 'Pick at least one day, or choose Business hours.');
        if (rows.some((r) => r.ends <= r.starts)) return schedError(uid, 'Each day has to end after it starts.');
        schedError(uid, '');
        btn.disabled = true;
        try {
          await saveHours(data, uid, rows);
          ctx.toast(`${m.first_name || m.name}’s hours are saved.`);
        } catch (error) {
          schedError(uid, error.message);
        }
        btn.disabled = false;
      } else if (what === 'add-off') {
        const box = btn.closest('.sched');
        const from = box.querySelector('[data-off="from"]').value;
        const to = box.querySelector('[data-off="to"]').value || from;
        const note = box.querySelector('[data-off="note"]').value.trim();
        if (!from) return schedError(uid, 'Pick the first day off.');
        if (to < from) return schedError(uid, 'The last day can’t be before the first.');
        schedError(uid, '');
        btn.disabled = true;
        try {
          const saved = await addTimeOff(data, { user_id: uid, starts_on: from, ends_on: to, kind: st.kinds.get(uid) ?? 'vacation', note: note || null });
          st.timeOff = [...st.timeOff, saved].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
          redraw(uid);
          ctx.toast(`${m.first_name || m.name} is off ${from === to ? dayText(from) : `${dayText(from)} – ${dayText(to)}`}. They show as unavailable for jobs then.`);
        } catch (error) {
          btn.disabled = false;
          schedError(uid, error.message);
        }
      } else if (what === 'del-off') {
        btn.disabled = true;
        try {
          await removeTimeOff(data, btn.dataset.id);
          st.timeOff = st.timeOff.filter((t) => t.id !== btn.dataset.id);
          redraw(uid);
        } catch (error) {
          btn.disabled = false;
          schedError(uid, error.message);
        }
      }
    });

    root.addEventListener('change', async (event) => {
      const time = event.target.closest('[data-sched-time]');
      if (time) {
        const uid = time.closest('[data-member]').dataset.member;
        st.drafts.get(uid).days[time.dataset.d][time.dataset.schedTime] = time.value;
        return;
      }
      const select = event.target.closest('[data-role-for]');
      if (!select) return;
      const m = team.find((t) => t.user_id === select.dataset.roleFor);
      memberError(select, '');
      select.disabled = true;
      try {
        await rpc('set_team_member', { p_user: m.user_id, p_role: select.value });
        ctx.toast(`${m.first_name ?? m.name} is now ${/^[aeiou]/i.test(select.value) ? 'an' : 'a'} ${ROLE_LABELS[select.value].toLowerCase()}.`);
        m.role = select.value;
      } catch (error) {
        select.value = m.role;
        memberError(select, error.message);
      }
      select.disabled = false;
    });

    root.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-action][data-user]');
      if (!btn) return;
      const m = team.find((t) => t.user_id === btn.dataset.user);
      const action = btn.dataset.action;
      if (action === 'deactivate' && !(await ask({ title: `Turn off ${m.name}’s access?`, text: 'They lose access to the CRM right away. You can turn it back on later.', yes: 'Turn off', no: 'Keep access' }))) return;
      memberError(btn, '');
      btn.disabled = true;
      try {
        if (action === 'resend') {
          await invoke('team-invite', { resend: true, user_id: m.user_id });
          ctx.toast(`Sent the link again to ${m.email}.`);
        } else {
          await rpc('set_team_member', { p_user: m.user_id, p_active: action === 'reactivate' });
          ctx.toast(action === 'reactivate' ? `${m.name} has access again.` : `${m.name}’s access is off.`);
        }
        teamPage.mount(outer, data, ctx);
      } catch (error) {
        btn.disabled = false;
        memberError(btn, error.message);
      }
    });
  },
};
