/**
 * Your profile (#profile): photo, name, phone, address, calendar color, sign-in email,
 * password, sign out. Everyone on the team has one; nobody changes their own role here.
 */
import { rpc, uploadPhoto, removePhoto, squarePhoto } from '../data/api.js';
import { changeEmail, passwordIsRight, setPassword, MIN_PASSWORD } from '../data/auth.js';
import { esc, field, panel, formError, saveButton, button, showError, busy, watchEdits, markSaved, avatar, ROLE_LABELS, ROLE_HELP, ask } from './ui.js';

export const COLORS = [
  ['#d0fe38', 'Lime'],
  ['#38c8fe', 'Sky'],
  ['#fe8a38', 'Orange'],
  ['#c084fc', 'Violet'],
  ['#fe3878', 'Pink'],
  ['#f8f7ef', 'Cream'],
];

export const profilePage = {
  head: (data) => ({ eyebrow: 'Profile', title: data.user.name || 'Your profile', summary: `${ROLE_LABELS[data.user.role] ?? 'Team'} · ${data.user.email ?? ''}` }),

  mount(root, data, ctx) {
    const u = data.user;
    root.innerHTML = `
      ${panel('Photo', `
        <div class="photo-row">
          ${avatar(u, 'xl')}
          <form class="photo-row__actions" data-form="photo">
            <input class="visually-hidden" type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" id="photo-input">
            <label class="btn btn--primary" for="photo-input">${u.avatarPath ? 'Change photo' : 'Add a photo'}</label>
            ${u.avatarPath ? button('Remove', { action: 'remove-photo', tone: 'quiet' }) : ''}
            ${formError()}
          </form>
        </div>`, { hint: 'Shows on your profile, the side bar and the team list.' })}

      ${panel('Your details', `
        <form class="form" data-form="details" novalidate>
          <div class="form-grid">
            ${field({ name: 'first_name', label: 'First name', value: u.firstName, autocomplete: 'given-name', required: true, maxlength: 60 })}
            ${field({ name: 'last_name', label: 'Last name', value: u.lastName, autocomplete: 'family-name', maxlength: 60 })}
            ${field({ name: 'phone', label: 'Phone', type: 'tel', value: u.phone, autocomplete: 'tel', inputmode: 'tel', maxlength: 30 })}
            ${field({ name: 'address', label: 'Home address', value: u.address, autocomplete: 'street-address', maxlength: 200, wide: true })}
          </div>
          <fieldset class="swatches">
            <legend class="field__label">Calendar color</legend>
            ${COLORS.map(([hex, name]) => `
              <label class="swatch" title="${esc(name)}">
                <input class="swatch__input" type="radio" name="calendar_color" value="${hex}"${hex === u.calendarColor ? ' checked' : ''}>
                <span class="swatch__chip" style="background:${hex}"></span>
                <span class="visually-hidden">${esc(name)}</span>
              </label>`).join('')}
          </fieldset>
          ${formError()}
          <div class="form__actions">${saveButton()}</div>
        </form>`)}

      ${panel('Sign-in email', `
        <form class="form" data-form="email" novalidate>
          <p class="panel__text">You sign in with <strong>${esc(u.email)}</strong>.</p>
          ${field({ name: 'email', label: 'New email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: 254 })}
          ${formError()}
          <p class="form__done" role="status" hidden></p>
          <div class="form__actions">${saveButton('Change email')}</div>
        </form>`, { hint: 'We’ll email a link to the new address. It changes once you open the link.' })}

      ${panel('Password', `
        <form class="form" data-form="password" novalidate>
          <input type="email" name="username" value="${esc(u.email)}" autocomplete="username" hidden>
          ${field({ name: 'current', label: 'Current password', type: 'password', autocomplete: 'current-password' })}
          <div class="form-grid">
            ${field({ name: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', hint: `At least ${MIN_PASSWORD} characters.` })}
            ${field({ name: 'confirm', label: 'New password again', type: 'password', autocomplete: 'new-password' })}
          </div>
          ${formError()}
          <div class="form__actions">${saveButton('Change password')}</div>
        </form>`)}

      ${panel('Your access', `
        <p class="panel__text"><span class="chip chip--accent">${esc(ROLE_LABELS[u.role] ?? u.role)}</span> ${esc(ROLE_HELP[u.role] ?? '')}</p>
        <div class="form__actions">${button('Sign out', { action: 'sign-out', tone: 'danger' })}</div>`,
        { hint: u.role === 'owner' ? '' : 'Roles are set by the owner or an admin in Team &amp; workers.' })}`;

    watchEdits(root);

    // Photo: squared and shrunk on this device, then saved to your own folder.
    const photoForm = root.querySelector('[data-form="photo"]');
    photoForm.photo.addEventListener('change', async () => {
      markSaved(photoForm); // picking a file isn't an unsaved edit
      const file = photoForm.photo.files[0];
      if (!file) return;
      showError(photoForm, '');
      const done = busy(photoForm);
      const label = photoForm.querySelector('label.btn');
      label.textContent = 'Uploading…';
      try {
        const square = await squarePhoto(file);
        const path = `${u.id}/photo-${Date.now()}.jpg`;
        await uploadPhoto(path, square);
        await rpc('update_my_profile', { p: { avatar_path: path } });
        if (u.avatarPath) removePhoto(u.avatarPath).catch(() => {});
        ctx.toast('Photo updated.');
        await ctx.refresh();
      } catch (error) {
        done();
        label.textContent = u.avatarPath ? 'Change photo' : 'Add a photo';
        showError(photoForm, error.message);
      }
      photoForm.photo.value = '';
    });
    root.addEventListener('click', async (event) => {
      if (!event.target.closest('[data-action="remove-photo"]')) return;
      if (!(await ask({ title: 'Remove your photo?', text: 'Your initials show instead.', yes: 'Remove', no: 'Keep it' }))) return;
      const done = busy(photoForm);
      try {
        await rpc('update_my_profile', { p: { avatar_path: '' } });
        removePhoto(u.avatarPath).catch(() => {});
        ctx.toast('Photo removed.');
        await ctx.refresh();
      } catch (error) {
        done();
        showError(photoForm, error.message);
      }
    });

    root.querySelector('[data-form="details"]').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const first = form.first_name.value.trim();
      if (!first) return showError(form, 'Enter your first name.');
      showError(form, '');
      const done = busy(form);
      try {
        await rpc('update_my_profile', {
          p: {
            first_name: first,
            last_name: form.last_name.value.trim(),
            phone: form.phone.value.trim(),
            address: form.address.value.trim(),
            calendar_color: form.calendar_color.value,
          },
        });
        markSaved(form);
        ctx.toast('Profile saved.');
        await ctx.refresh();
      } catch (error) {
        showError(form, error.message);
      }
      done();
    });

    root.querySelector('[data-form="email"]').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const email = form.email.value.trim().toLowerCase();
      const doneNote = form.querySelector('.form__done');
      doneNote.hidden = true;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showError(form, 'Enter a valid email address.');
      if (email === u.email?.toLowerCase()) return showError(form, 'That’s already your email.');
      showError(form, '');
      const done = busy(form, 'Sending…');
      const problem = await changeEmail(email);
      done();
      if (problem) return showError(form, problem);
      markSaved(form);
      form.email.value = '';
      doneNote.textContent = `Check ${email} for a confirmation link. If your current address gets one too, open both.`;
      doneNote.hidden = false;
    });

    root.querySelector('[data-form="password"]').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.current.value) return showError(form, 'Enter your current password.');
      if (form.password.value.length < MIN_PASSWORD) return showError(form, `Use at least ${MIN_PASSWORD} characters for the new password.`);
      if (form.password.value !== form.confirm.value) return showError(form, 'The new passwords don’t match.');
      showError(form, '');
      const done = busy(form);
      if (!(await passwordIsRight(u.email, form.current.value))) {
        done();
        return showError(form, 'Your current password isn’t right.');
      }
      const problem = await setPassword(form.password.value);
      done();
      if (problem) return showError(form, problem);
      form.reset();
      markSaved(form);
      ctx.toast('Password changed.');
    });
  },
};
