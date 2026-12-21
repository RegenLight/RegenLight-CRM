/**
 * Tab icons (favicons): black on light browsers, lime on dark ones, set in
 * Settings → Business → Branding. Each page ships the defaults in its <head>
 * (link[data-icon]); this swaps in whatever was uploaded, so a change shows without a deploy.
 */
import { config } from '../config.js';

const CACHE = 'rl-tab-icons';

export const DEFAULT_ICONS = {
  favicon_light: '/assets/brand/favicon-light.png',
  favicon_dark: '/assets/brand/favicon-dark.png',
  touch_icon: '/assets/brand/apple-touch-icon.png',
};

const LINKS = { favicon_light: 'light', favicon_dark: 'dark', touch_icon: 'touch' };

/** Points the page's icon links at these files (blank = the default). */
export function applyIcons(icons = {}) {
  const picked = {};
  for (const [key, slot] of Object.entries(LINKS)) {
    const href = icons?.[key] || DEFAULT_ICONS[key];
    picked[key] = href;
    const link = document.querySelector(`link[data-icon="${slot}"]`);
    if (link && link.getAttribute('href') !== href) link.setAttribute('href', href);
  }
  try {
    localStorage.setItem(CACHE, JSON.stringify(picked));
  } catch {
    /* private mode: fine, the fetch below still runs */
  }
}

/** Reads the current icons (works signed out, for the client link) and applies them. */
export async function refreshIcons() {
  if (!config.crmUrl || !config.crmKey) return;
  try {
    const res = await fetch(`${config.crmUrl}/rest/v1/rpc/public_brand`, {
      method: 'POST',
      headers: { apikey: config.crmKey, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (res.ok) applyIcons(await res.json());
  } catch {
    /* offline: keep what's showing */
  }
}

// Last known icons first (no flash of the default), then check for a newer upload.
try {
  const cached = JSON.parse(localStorage.getItem(CACHE) || 'null');
  if (cached) applyIcons(cached);
} catch {
  /* nothing cached */
}
refreshIcons();
