/**
 * Staff sign-in, with Supabase Auth (email and password), renewed before it runs out.
 *
 * "Remember me" ticked: the session is kept on this device (localStorage) for REMEMBER_DAYS
 * from sign-in, through closing the browser. Not ticked: it lasts until the browser (or the
 * home-screen app) is closed (sessionStorage).
 *
 * Accounts: an owner or admin invites someone from Settings → Team & workers. Supabase emails
 * them a link back to the portal, where they set their own password (takeRedirect below, then
 * the "Set your password" screen). "Forgot password?" on the sign-in screen sends the same kind
 * of link. An account only sees CRM data while it's on the team (staff_members, active).
 */
import { config } from '../../config.js';

export const REMEMBER_DAYS = 30;

const KEY = 'pl.session';
const base = () => config.crmUrl.replace(/\/+$/, '');

function parse(store) {
  try {
    return JSON.parse(store.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
}

function read() {
  const remembered = parse(localStorage);
  if (remembered) {
    if (remembered.remember_until > Date.now()) return remembered;
    clearSession(); // the 30 days are up: sign in again
    return null;
  }
  return parse(sessionStorage);
}

/** Saves a new or renewed session; a renewal keeps the original "remember me" choice. */
function save(body, remember_until = null) {
  const session = {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    expires_at: body.expires_at ?? Math.floor(Date.now() / 1000) + (body.expires_in ?? 3600),
    user: { id: body.user?.id, email: body.user?.email },
    remember_until,
  };
  clearSession();
  (remember_until ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(session));
  return session;
}
export const currentUser = () => read()?.user ?? null;

/** Keeps the current session on this device for REMEMBER_DAYS (after setting a password). */
export function rememberSession() {
  const session = read();
  if (!session) return;
  const until = Date.now() + REMEMBER_DAYS * 24 * 60 * 60 * 1000;
  clearSession();
  localStorage.setItem(KEY, JSON.stringify({ ...session, remember_until: until }));
}

async function authPost(path, body, token, method = 'POST') {
  const res = await fetch(`${base()}/auth/v1/${path}`, {
    method,
    headers: {
      apikey: config.crmKey,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

let refreshing = null;

/** A usable access token, renewed first if it runs out within a minute; null if signed out. */
export async function accessToken() {
  const session = read();
  if (!session?.access_token) return null;
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  refreshing ??= authPost('token?grant_type=refresh_token', { refresh_token: session.refresh_token })
    .then(({ ok, status, data }) => {
      if (ok) return save(data, session.remember_until).access_token;
      // A refused refresh token means signed out; a network failure keeps the session to retry.
      if (status === 400 || status === 401) clearSession();
      return null;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Returns null when signed in, or a message to show. */
export async function signIn(email, password, remember = false) {
  try {
    const { ok, status, data } = await authPost('token?grant_type=password', { email, password });
    if (ok) {
      save(data, remember ? Date.now() + REMEMBER_DAYS * 24 * 60 * 60 * 1000 : null);
      return null;
    }
    if (status === 400 || status === 401) {
      return data.error_code === 'email_not_confirmed'
        ? 'That email hasn’t been confirmed yet.'
        : 'That email and password don’t match.';
    }
    if (status === 429) return 'Too many tries. Wait a minute and try again.';
    return 'Couldn’t sign in right now. Try again in a moment.';
  } catch {
    return 'Couldn’t reach the CRM. Check your connection and try again.';
  }
}

export async function signOut() {
  const token = read()?.access_token;
  clearSession();
  sessionStorage.removeItem(SET_PASSWORD);
  if (token) await authPost('logout', {}, token).catch(() => {});
}

/* ---------- links from emails: invites, password resets, email changes ---------- */

const SET_PASSWORD = 'pl.setPassword';
/** 'invite' or 'recovery' while the person still has to choose a password. */
export const passwordNeeded = () => sessionStorage.getItem(SET_PASSWORD);

/**
 * Supabase sends people back to the portal with the result in the address:
 *   #access_token=…&refresh_token=…&type=invite|recovery|signup|magiclink|email_change
 *   #error=…&error_code=otp_expired&error_description=…
 *   #message=…  (e.g. the first of two email-change confirmations)
 * Signs them in, and clears the address. Returns { message, error } to show, or null.
 */
export async function takeRedirect() {
  const hash = location.hash.replace(/^#/, '');
  if (!/(^|&)(access_token|error|error_code|message)=/.test(hash)) return null;
  const p = new URLSearchParams(hash);
  history.replaceState(null, '', `${location.pathname}${location.search}#today`);
  if (p.get('error') || p.get('error_code')) {
    return {
      error: p.get('error_code') === 'otp_expired'
        ? 'That link has expired or was already used. Ask for a new one.'
        : p.get('error_description') || 'That link didn’t work. Ask for a new one.',
    };
  }
  if (p.get('message')) return { message: p.get('message') };
  const token = p.get('access_token');
  try {
    const res = await fetch(`${base()}/auth/v1/user`, { headers: { apikey: config.crmKey, Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error();
    const user = await res.json();
    save({
      access_token: token,
      refresh_token: p.get('refresh_token'),
      expires_at: Number(p.get('expires_at')) || undefined,
      expires_in: Number(p.get('expires_in')) || 3600,
      user,
    });
  } catch {
    return { error: 'That link didn’t work. Ask for a new one.' };
  }
  const type = p.get('type');
  if (type === 'invite' || type === 'recovery') sessionStorage.setItem(SET_PASSWORD, type);
  if (type === 'email_change') return { message: 'Your email address is updated.' };
  return null;
}

export const MIN_PASSWORD = 8;

/** Sets the signed-in person's password. Returns null when done, or a message to show. */
export async function setPassword(password) {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  const token = await accessToken();
  if (!token) return 'This link has run out. Ask for a new one.';
  try {
    const { ok, status, data } = await authPost('user', { password }, token, 'PUT');
    if (ok) {
      sessionStorage.removeItem(SET_PASSWORD);
      return null;
    }
    if (data.error_code === 'same_password') return 'That’s your current password. Choose a new one.';
    if (data.error_code === 'weak_password') return data.msg || 'Choose a stronger password.';
    if (status === 429) return 'Too many tries. Wait a minute and try again.';
    return data.msg || 'Couldn’t save your password. Try again.';
  } catch {
    return 'Couldn’t reach the CRM. Check your connection and try again.';
  }
}

/** Checks a password without changing the session (before changing it). */
export async function passwordIsRight(email, password) {
  try {
    const { ok } = await authPost('token?grant_type=password', { email, password });
    return ok;
  } catch {
    return false;
  }
}

/** Starts an email change: Supabase sends a confirmation link. Returns null or a message. */
export async function changeEmail(email) {
  const token = await accessToken();
  if (!token) return 'You’ve been signed out. Sign in again.';
  try {
    const redirect = encodeURIComponent(`${location.origin}${location.pathname}`);
    const { ok, status, data } = await authPost(`user?redirect_to=${redirect}`, { email }, token, 'PUT');
    if (ok) return null;
    if (data.error_code === 'email_exists') return 'Another account already uses that email.';
    if (status === 429) return 'Too many emails sent. Try again in an hour.';
    return data.msg || 'Couldn’t change your email. Try again.';
  } catch {
    return 'Couldn’t reach the CRM. Check your connection and try again.';
  }
}

/** "Forgot password?": emails a link to set a new one. Returns null or a message. */
export async function sendPasswordReset(email) {
  try {
    // Regen Light's own branded email when the CRM's email is set up; Supabase's otherwise.
    const branded = await fetch(`${base()}/functions/v1/password-reset`, {
      method: 'POST',
      headers: { apikey: config.crmKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, redirect_to: `${location.origin}${location.pathname}` }),
    })
      .then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) }))
      .catch(() => null);
    if (branded?.data?.ok) return null;
    if (branded?.status === 429) return branded.data?.message || 'An email was just sent. Try again in a minute.';
    const redirect = encodeURIComponent(`${location.origin}${location.pathname}`);
    const { ok, status } = await authPost(`recover?redirect_to=${redirect}`, { email });
    if (ok) return null;
    if (status === 429) return 'Too many emails sent. Try again in an hour.';
    return 'Couldn’t send the email. Try again in a moment.';
  } catch {
    return 'Couldn’t reach the CRM. Check your connection and try again.';
  }
}
