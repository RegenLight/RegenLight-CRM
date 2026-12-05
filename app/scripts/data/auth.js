/**
 * Staff sign-in, with Supabase Auth (email and password), renewed before it runs out.
 *
 * "Remember me" ticked: the session is kept on this device (localStorage) for REMEMBER_DAYS
 * from sign-in, through closing the browser. Not ticked: it lasts until the browser (or the
 * home-screen app) is closed (sessionStorage).
 *
 * Accounts are made in the Supabase dashboard (Authentication → Users → Add user); an account
 * only sees CRM data once it's in the staff_members table (see supabase/migrations).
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

async function authPost(path, body, token) {
  const res = await fetch(`${base()}/auth/v1/${path}`, {
    method: 'POST',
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
  if (token) await authPost('logout', {}, token).catch(() => {});
}
