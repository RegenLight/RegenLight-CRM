/**
 * Reading and saving CRM records for the settings, team and profile screens, as the
 * signed-in person (Supabase REST, functions and storage). Row level security decides what
 * each person may change; the screens only hide what they can't.
 */
import { config } from '../../config.js';
import { accessToken } from './auth.js';

const base = () => config.crmUrl.replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1).replace(/([^.!?])$/, '$1.');

/** Turns an error answer into words for the screen. */
function messageFor(status, body) {
  if (status === 401) return 'You’ve been signed out. Sign in again.';
  if (body && typeof body === 'object') {
    if (body.error && body.message) return body.message; // the team-invite function
    // Our own database messages (raise exception … errcode 22023 / 42501)
    if ((body.code === '22023' || body.code === '42501') && body.message) {
      return body.code === '42501' && /row-level security/i.test(body.message)
        ? 'Only the owner and admins can change this.'
        : sentence(body.message);
    }
    if (body.code === '23505') return 'That already exists.';
    if (body.code === '23514') return 'One of those values isn’t allowed.';
  }
  if (status === 403) return 'Only the owner and admins can change this.';
  if (status === 413) return 'That file is too big.';
  return 'Couldn’t save. Check your connection and try again.';
}

async function call(path, { method = 'GET', body, headers = {}, blob = false } = {}) {
  if (!config.crmUrl) throw new ApiError('The CRM database isn’t connected, so nothing is saved.', 0);
  const token = await accessToken();
  if (!token) throw new ApiError('You’ve been signed out. Sign in again.', 401);
  const isFile = body instanceof Blob;
  let res;
  try {
    res = await fetch(`${base()}${path}`, {
      method,
      headers: {
        apikey: config.crmKey,
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && !isFile ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Couldn’t reach the CRM. Check your connection and try again.', 0);
  }
  if (blob && res.ok) return res.blob();
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw new ApiError(messageFor(res.status, data), res.status);
  return data;
}

/** A table: rest('materials?select=*'), rest('materials?id=eq.1', { method: 'PATCH', body }) */
export const rest = (path, options = {}) =>
  call(`/rest/v1/${path}`, {
    ...options,
    headers: options.method && options.method !== 'GET' ? { Prefer: 'return=representation', ...options.headers } : options.headers,
  });

export const rpc = (name, args = {}) => call(`/rest/v1/rpc/${name}`, { method: 'POST', body: args });

export const invoke = (name, body) => call(`/functions/v1/${name}`, { method: 'POST', body });

/* ---------- files: team photos ("avatars") and job photos ("job-photos"), both private ---------- */

export const uploadFile = (bucket, path, file) =>
  call(`/storage/v1/object/${bucket}/${path}`, { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'x-upsert': 'true' } });

export const removeFiles = (bucket, paths) =>
  call(`/storage/v1/object/${bucket}`, { method: 'DELETE', body: { prefixes: paths } });

export const uploadPhoto = (path, file) => uploadFile('avatars', path, file);
export const removePhoto = (path) => removeFiles('avatars', [path]);

const files = new Map(); // "bucket/path" -> Promise<object URL | null>

/** A displayable URL for a private file (read with the sign-in, kept for the session). */
export function fileUrl(bucket, path) {
  if (!path || !config.crmUrl) return Promise.resolve(null);
  const key = `${bucket}/${path}`;
  if (!files.has(key)) {
    files.set(
      key,
      call(`/storage/v1/object/authenticated/${bucket}/${path}`, { blob: true })
        .then((file) => URL.createObjectURL(file))
        .catch(() => {
          files.delete(key);
          return null;
        }),
    );
  }
  return files.get(key);
}

/** A displayable URL for a team photo. */
export const photoUrl = (path) => fileUrl('avatars', path);

/** Squares and shrinks a photo to 512px JPEG before it's uploaded. */
export async function squarePhoto(file, size = 512) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bitmap) throw new ApiError('That file isn’t a photo this browser can read. Try a JPEG or PNG.', 0);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(size, side);
  canvas
    .getContext('2d')
    .drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new ApiError('Couldn’t read that photo.', 0))), 'image/jpeg', 0.86),
  );
}
