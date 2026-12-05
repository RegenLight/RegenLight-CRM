# Regen Light CRM: web app (first screen)

The **Today** tab of the staff CRM, built from the Figma file "Sovereign Detail",
frame `iPhone 13 & 14 - 2` (node `3113:103`).

Plain HTML, CSS and JavaScript modules: no build step and no dependencies, so it does not
commit us to a stack yet (see `BRIEF.md`, "Target stack — NOT DECIDED"). The one exception is
the booking form behind the "+" button, which is the website's React form, prebuilt into
`vendor/booking-form.js` (see `../booking/README.md`).

## Run it

ES modules need a web server (opening `index.html` from disk won't work):

```bash
python3 -m http.server 8000 --directory app
```

Then open http://localhost:8000.

## Layout

| Path | What |
|---|---|
| `index.html` | App shell, tab bar (bottom on phones and tablets, left side bar on desktop), "+" button and booking sheet |
| `scripts/nav.js` | The tabs and their sections: the one list the nav and the router read |
| `config.js` | Backend URL and public key (empty = sample mode) |
| `vendor/booking-form.js` | The website's booking form, built from `../booking/` (don't edit) |
| `styles/tokens.css` | Design tokens (`--pl-*` custom properties, per spec 11) |
| `styles/fonts.css` | Self-hosted Anton, Barlow Condensed, Clash Display |
| `styles/app.css` | Components and layout |
| `scripts/app.js` | Hash router (`#today`, `#jobs-1002`, …) and Today view rendering |
| `scripts/data/sample-today.js` | Sample data matching the design; swap for the API later |
| `assets/` | Logo, hero photo, icons and fonts exported from Figma |

## What works

- Today tab matches the Figma frame exactly at 390px wide (iPhone 13/14).
- Fluid on every screen: type, spacing, icons and buttons scale in a straight line from the
  Figma sizes at 390px to large-screen sizes at 1200px (headline 40 -> 64px, small text
  12 -> 17px, buttons 48 -> 64px), using `clamp()` tokens in `styles/tokens.css`. Below 390px
  they keep shrinking to a 280px pane without dropping under a legible minimum.
- Components also cap text to their own width (container query units), so squeezed cards
  shrink their text instead of colliding: stat values scale down while their labels wrap;
  later-today times, names and prices shrink with the row.
- Truncation: the next-up vehicle line, later-today vehicle lines and service tags stay on
  one line with "…"; the materials list stops at two lines.
- Backgrounds (hero photo, top bar, lime stat bar, tab bar) run edge to edge; content
  (logo/profile, stats, cards, buttons) stays in a centered 700px column.
- Bottom nav: compact, icon stacked over label at every size, not scaled up (Figma sizes:
  40px icon box, 6px gap, 14px label; 10px top/bottom padding on phones, 12px from 640px).
  Tabs never get narrower than 72px; below that (under ~384px wide) the row swipes sideways
  by finger, trackpad or mouse drag, sized so half a tab peeks at the edge, with a fade on
  whichever side has more tabs.
- Desktop (1024px and wider): the nav becomes a 248px side bar on the left with the logo at
  the top and the tabs stacked (icon beside label). Pinned to its bottom: a lime "New
  appointment" button (opens the booking form), then your profile and the notification bell.
  The page header and the floating "+" are hidden on desktop since the side bar has them all,
  and the content column centers in the space to the right of the side bar.
- Sections: on desktop, Jobs, Clients, Money and Settings have a drop-down (arrow on the right
  of the tab) listing their sections. One opens at a time; the tab you're on opens by itself
  and the section you're on is marked with a lime line. Links are `#tab/section`
  (e.g. `#jobs/quotes`), so they also work on phones when linked to.
- **Adding tabs or sections:** everything comes from the one list in `scripts/nav.js`. Add a
  section there and it shows up in the side bar with a working "not designed yet" page. When
  its screen is built, add it to `VIEWS` in `scripts/app.js` under `"tab/section"`.
- Nav border: 1px lime hairline on the top of the bottom tab bar (phones, tablets) and on the
  right of the side bar (desktop).
- The hero (photo + lime stat bar) fills 85% of the visible screen height on every device
  (above the bottom tab bar on phones and tablets), so the next section always peeks in.
- Hero text follows the website's hero (same fonts, sizes and gaps): lime date eyebrow, the
  Anton greeting (40px phones → 72px desktop), a sage paragraph 12px below it, then two
  buttons 40–52px below that.
- The greeting counts the next 7 days ("6 Jobs this week", or "No jobs this week yet"); the
  paragraph breaks it down: where today stands ("3 jobs today from 9 AM in San Ramon, wrapping
  up around 6 PM", "On the clock with Maya…", "Today's jobs are done", "Nothing on today. Next
  up Monday at 10 AM in Danville") then the days after ("Then 1 on Monday and 2 on Wednesday").
- Buttons: "Open schedule" (Jobs → Upcoming) and, when today has stops left, "Start route"
  (Google Maps directions through them in order); otherwise "New appointment". Phones use
  short labels (Schedule / Route / Book).
- The address opens Google Maps directions; job rows, Open Job, the materials alert and the
  to-do cards link to their tabs.
- The bottom tab bar switches tabs. Jobs, Clients, Money and Settings are placeholders
  until they are designed.
- "+" (fixed just above the nav, on the right edge of the content column) opens
  **New appointment**: the website's 5-step booking form in a sheet, styled to match the
  website form exactly (same fonts, sizes, borders and buttons), for booking customers who
  call or text. It loads on first tap. Closing it keeps a half-filled form; after a booking,
  the next "+" starts fresh and a toast confirms the time. **Clear form** (under the main
  button, CRM only) empties it on a second tap. With `config.js` empty it offers
  the default start times (9 AM to 4 PM, Monday to Saturday) and saves nothing.
- Call Out Sick asks for confirmation in an in-page dialog; it, notifications and profile are
  demo stubs (no backend yet).

## Notes

- The hero photo is the Figma export re-encoded as WebP at 1440px (95 KB) and 2560px
  (183 KB, for large screens) with a JPEG fallback, instead of the original 5.3 MB PNG.
- Font licenses: Anton and Barlow Condensed are under the SIL Open Font License; Clash Display
  is under the Fontshare (ITF) Free Font License.
