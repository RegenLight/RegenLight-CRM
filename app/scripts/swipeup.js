/**
 * The lime swipe-up from the original artifact: a full-screen lime panel with a slanted top
 * edge rises from the bottom, holds, then leaves upward (1.5s, cubic-bezier(.7, 0, .2, 1)).
 *
 *   swipeUp({ tag | logo, big, sub, covered })  with words: job complete, signing in, opening the app
 *   wipe(covered)                         no words, quicker: moving between pages
 *   intro({ big, sub, covered })          the client's pages (results, past projects): the
 *                                         logo and the words while they load
 *
 * covered() runs while the screen is fully covered, so the next screen is drawn underneath and
 * appears as the panel leaves. With reduced motion it's a short fade instead.
 */
import { esc } from './pages/ui.js';

const EASE = 'cubic-bezier(.7, 0, .2, 1)';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let running = false;
const root = document.documentElement;

async function play(html, covered, { rise, hold, leave, kind = '' }) {
  // One at a time: if one is already playing, just do the work.
  if (running) {
    await covered?.();
    return;
  }
  running = true;
  const el = document.createElement('div');
  el.className = `swipeup${html ? ' swipeup--words' : ''}${kind ? ` swipeup--${kind}` : ''}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = html;
  document.body.append(el);
  const still = reduced();
  const frames = still
    ? [[{ opacity: 0 }, { opacity: 1 }], [{ opacity: 1 }, { opacity: 0 }]]
    : [[{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], [{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }]];
  try {
    await el.animate(frames[0], { duration: still ? 160 : rise, easing: EASE, fill: 'forwards' }).finished;
    // iPhones don't draw fixed panels under Safari's floating toolbar: while the panel covers,
    // the page itself turns lime and hides what's drawn underneath, until the panel leaves.
    if (!still) root.classList.add('swipeup-cover');
    try {
      await covered?.();
    } catch (error) {
      console.error(error);
    }
    if (hold) await wait(hold);
    root.classList.remove('swipeup-cover');
    await el.animate(frames[1], { duration: still ? 200 : leave, easing: EASE, fill: 'forwards' }).finished;
  } finally {
    root.classList.remove('swipeup-cover');
    el.remove();
    running = false;
  }
}

/** The full swipe-up with words. logo shows the wordmark in place of a tag. big may hold <br>;
 * everything else is escaped. */
export function swipeUp({ tag = '', logo = false, big = '', sub = '', covered } = {}) {
  const html = `<span class="swipeup__group">
    ${logo ? '<span class="swipeup__logo"></span>' : tag ? `<span class="swipeup__tag">${esc(tag)}</span>` : ''}
    ${big ? `<span class="swipeup__big">${big}</span>` : ''}
    ${sub ? `<span class="swipeup__sub">${esc(sub)}</span>` : ''}
  </span>`;
  return play(html, covered, { rise: 525, hold: 555, leave: 420 });
}

/** The page transition: the same panel, no words, quick. */
export function wipe(covered) {
  return play('', covered, { rise: 320, hold: 40, leave: 360 });
}

/**
 * The client's pages: the same lime panel and motion, with the Regen Light logo and the words.
 * covered() loads the page; the panel leaves once it's drawn underneath.
 */
export function intro({ big = '', sub = '', covered } = {}) {
  const html = `<span class="swipeup__group">
    <span class="swipeup__logo"></span>
    <span class="swipeup__big">${big}</span>
    ${sub ? `<span class="swipeup__sub">${esc(sub)}</span>` : ''}
  </span>`;
  return play(html, covered, { rise: 525, hold: 450, leave: 420, kind: 'client' });
}

export const isWiping = () => running;
