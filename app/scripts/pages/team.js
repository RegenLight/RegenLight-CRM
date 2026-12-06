/**
 * Settings → Team & workers: who's on the team, inviting someone, roles, access.
 *
 * Inviting: the owner or an admin enters a name, email and role. The team-invite function
 * (supabase/functions/team-invite) creates the account and Supabase emails them a link. The
 * link opens the portal on "Set your password"; once saved, they're in.
 */
import { rpc, invoke, photoUrl } from '../data/api.js';
import { esc, field, panel, formError, saveButton, button, showError, busy, watchEdits, markSaved, avatar, ROLE_LABELS, ROLE_HELP } from './ui.js';

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');

function canManage(me, member) {
  if (!me.isAdmin || member.user_id === me.id || member.role === 'owner') return false;
  return me.role === 'owner' || member.role !== 'admin';
}

function memberCard(m, me) {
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
    try {
      team = await rpc('team_list');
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
        <ul class="member-list">${team.map((m) => memberCard(m, me)).join('')}</ul>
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

    root.addEventListener('change', async (event) => {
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
      if (action === 'deactivate' && !confirm(`Turn off ${m.name}’s access? They lose access to the CRM right away. You can turn it back on later.`)) return;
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
