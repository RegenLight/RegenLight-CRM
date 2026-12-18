/**
 * "Get your quote" on the gallery page (portal.regenlights.com/g and /g/card, the business
 * card's QR code): the CRM's own booking form (app/vendor/booking-form.js, built from the
 * website's RegenQuoteForm.tsx), in the same pop-up sheet as the CRM's "+", in the website's
 * words. It saves a website request, with the "new request" email, like the website.
 *
 * The one difference: the request is tagged where it came from ("From the gallery" or "From the
 * business card"). The form saves through create_booking; on this page that call goes to
 * gallery_booking, which runs the very same create_booking and then adds the tag
 * (supabase/migrations/20261218010000_gallery_order_quote.sql).
 */
import { config } from '../config.js';
import { holdSheetHeight } from './sheet-hold.js';

const WEBSITE_BOOKING = 'https://regenlights.com/#booking_scroll';
const base = config.crmUrl.replace(/\/+$/, '');

// Line icons drawn like the website's: 2px lines, rounded ends and corners.
const svg = (path, size = 20, box = '0 0 24 24') =>
  `<svg viewBox="${box}" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ARROW = svg('M6 18L18 6M18 18V6H6');
const MSG = svg('M3 5h18v13H8l-5 4z');
const dial = (phone) => String(phone ?? '').replace(/[^\d+]/g, '').replace(/^(\d{10})$/, '+1$1');
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Sends the form's booking to gallery_booking, with where it came from. */
function tagBookings(from) {
  if (!base || window.fetch.galleryTagged) return;
  const plain = window.fetch.bind(window);
  const tagged = (input, init) => {
    const url = typeof input === 'string' ? input : input?.url;
    if (/\/rest\/v1\/rpc\/create_booking$/.test(url ?? '') && init?.method === 'POST' && typeof init.body === 'string') {
      try {
        const body = JSON.parse(init.body);
        body.p_booking = { ...body.p_booking, from };
        return plain(`${base}/rest/v1/rpc/gallery_booking`, { ...init, body: JSON.stringify(body) });
      } catch { /* not JSON: send as it was */ }
    }
    return plain(input, init);
  };
  tagged.galleryTagged = true;
  window.fetch = tagged;
}

/**
 * Puts the "Your car could be next" card in `el`, and the booking sheet on the page.
 * business: public_gallery's business; from: 'gallery' | 'card'; sample: /g/sample-card.
 */
export function mountQuote(el, { business = {}, from = 'gallery', sample = false }) {
  const tel = dial(business.phone);
  const terms = /^https:\/\//.test(business.terms_url ?? '') ? business.terms_url : '';
  const canBook = sample || business.booking !== false;

  el.innerHTML = `
    <div class="r-card g-next">
      <div class="g-next__text">
        <h2 class="g-next__title">Your car could be <span class="r-accent">next</span></h2>
        <p class="g-next__sub">We come to you, right in your driveway.</p>
      </div>
      <div class="g-ctas">
        <a class="r-cta" href="${canBook ? '#quote' : WEBSITE_BOOKING}" ${canBook ? 'data-q-open' : 'target="_blank" rel="noopener"'}><span>Get your quote</span><i>${ARROW}</i></a>
        ${tel ? `<a class="r-cta r-cta--ghost" href="sms:${esc(tel)}"><span>Text us</span><i>${MSG}</i></a>` : ''}
      </div>
    </div>`;

  // The same sheet as the CRM's "+" (index.html #booking-sheet)
  const sheet = document.createElement('dialog');
  sheet.className = 'sheet';
  sheet.setAttribute('aria-labelledby', 'quote-sheet-title');
  sheet.innerHTML = `
    <div class="sheet__bar">
      <h2 class="sheet__title" id="quote-sheet-title">Get your quote</h2>
      <button class="sheet__close" type="button" data-sheet-close aria-label="Close">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
    </div>
    <div class="sheet__body" data-quote-root><p class="sheet__status">Loading the booking form…</p></div>`;
  document.body.append(sheet);
  const root = sheet.querySelector('[data-quote-root]');
  const hold = holdSheetHeight(sheet);

  let form = null;
  let load = null;
  let booked = false;
  if (!sample) tagBookings(from);

  function loadForm() {
    load ??= import('/vendor/booking-form.js')
      .then(({ mountBookingForm }) => {
        root.textContent = '';
        form = mountBookingForm(root, {
          audience: 'client',
          // /g/sample-card: no backend, so nothing is saved
          crmUrl: sample ? '' : config.crmUrl,
          crmKey: sample ? '' : config.crmKey,
          crmMode: config.crmMode,
          timezone: business.timezone || config.timezone,
          googleApiKey: business.google_key || config.googleApiKey,
          termsUrl: terms,
          onBooked: (result) => {
            if (result?.ok) booked = true;
          },
        });
      })
      .catch(() => {
        load = null;
        root.innerHTML = '<p class="sheet__status r-error" role="alert">Couldn’t load the booking form. Check your connection and try again.</p>';
      });
    return load;
  }

  function open() {
    if (!canBook) {
      window.open(WEBSITE_BOOKING, '_blank', 'noopener');
      return;
    }
    if (!sheet.open) {
      sheet.showModal();
      hold.opened();
    }
    loadForm();
  }

  sheet.addEventListener('click', (event) => {
    if (event.target.closest('[data-sheet-close]')) sheet.close();
  });
  // After a booking, the next "Get your quote" starts a fresh form; otherwise a half-filled one is kept.
  sheet.addEventListener('close', () => {
    if (!booked) return;
    booked = false;
    form?.reset();
  });

  return { open };
}
