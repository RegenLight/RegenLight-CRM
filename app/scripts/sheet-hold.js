/**
 * Phones: the booking sheet keeps its full height while the keyboard is up.
 *
 * The form fills the sheet (its steps at the top, Continue at the bottom). When a phone's
 * keyboard opens, the browser shrinks the space a full-screen dialog gets, and the form would
 * squash into the little room left above the keyboard. So the sheet's height is measured while
 * nothing is being typed and held there; with the keyboard up, the sheet scrolls instead, and
 * the field being typed in stays in view at its normal size.
 *
 * Used by the CRM's "+" sheet (app.js) and the gallery's "Get your quote" sheet (gallery-quote.js).
 * The CSS is in app.css and gallery.css ("[data-hold]").
 */

const PHONE = '(max-width: 739.98px)';
const TYPING = 'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"]), textarea, select, [contenteditable="true"]';

export function holdSheetHeight(sheet) {
  const phone = window.matchMedia(PHONE);
  const bar = sheet.querySelector('.sheet__bar');

  const typing = () => {
    const el = document.activeElement;
    return Boolean(el && sheet.contains(el) && el.matches(TYPING));
  };

  function release() {
    delete sheet.dataset.hold;
    sheet.style.removeProperty('--sheet-hold');
  }

  function measure() {
    if (!sheet.open || !phone.matches) {
      release();
      return;
    }
    // The keyboard is up (or opening): keep the height from before it.
    if (typing() && 'hold' in sheet.dataset) return;
    const height = sheet.clientHeight - (bar?.offsetHeight ?? 0);
    if (height <= 0) return;
    sheet.style.setProperty('--sheet-hold', `${height}px`);
    sheet.dataset.hold = '';
  }

  let frame = 0;
  const soon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  };

  window.addEventListener('resize', soon);
  window.visualViewport?.addEventListener('resize', soon);
  phone.addEventListener?.('change', soon);
  // Leaving a field (the keyboard closing): measure again once it's down.
  sheet.addEventListener('focusout', () => setTimeout(soon, 350));
  sheet.addEventListener('close', release);

  /** Call right after showModal(). */
  return { opened: measure };
}
