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

The stylesheet links in `index.html` and `r/index.html` end in `?v=…`: change that when the CSS changes, so phones that kept an old copy fetch the new one (CSS, JS and HTML are also served with `Cache-Control: no-cache`, see `vercel.json`).

| `scripts/app.js` | Hash router (`#today`, `#jobs-1002`, …) and Today view rendering |
| `scripts/data/store.js` | The one data source: reads the CRM (Supabase) or the sample, and works out every count and total the screens show |
| `scripts/data/sample-today.js` | Sample jobs and materials dated from today, in the same shape as the real rows (used while `crmUrl` is empty) |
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
- The hero (photo + lime stat bar) is 85% of the window height on desktop. Phones and
  tablets use no screen-height units at all: the hero is a set height that scales with the
  screen's width (480px on a phone, 640px on a tablet), so nothing moves as the browser's
  bars slide in and out.
- A refresh always opens at the top of the page (the top bar, or the centered sign-in box).
- Hero text follows the website's hero (same fonts and sizes): lime date eyebrow, then the
  Anton greeting (40px phones → 72px desktop) counting the next 7 days ("6 Jobs this week",
  or "No jobs this week"), then a "New appointment" button: the same height as Open Job, only
  as wide as its words, opening the same booking form as "+".
- The address opens Google Maps directions; job rows, Open Job, the materials alert and the
  to-do cards link to their tabs.
- The bottom tab bar switches tabs.
- Money (`scripts/pages/money.js`), styled after the original mockup's Money tab:
  **Overview** (net profit this month or last, profit per car from price to fees to materials,
  revenue by week, real job times, where bookings come from), **Payments** (collected by method,
  who still owes) and **Materials** (cost per car, stock alerts, every item's cost). Numbers come
  from the jobs: paid amounts and methods, tips, materials logged on checklists and the job timer.
  Card fees aren't stored, so they're estimated at 2.9% + 30¢ and labelled as an estimate.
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

## Where the numbers come from

Every screen reads the same list of jobs from `scripts/data/store.js`, so the Today tab, the
Jobs tab and the To-Do counts always agree. "This week" means today plus the next 6 days.
Cancelled jobs and no-shows count for nothing.

| On screen | Worked out as |
|---|---|
| N jobs this week | Jobs from today through 6 days ahead |
| Booked Today | Total price of today's jobs |
| New Requests | Website bookings not confirmed yet (status `scheduled`) that haven't happened |
| This Week | Total price of this week's jobs |
| To-Do: To Close | Jobs whose time is over but are still open |
| To-Do: Unpaid | Done jobs with no payment recorded (`paid_at` empty) |
| Materials Low | Materials at or below their reorder point |

With `crmUrl` empty the app shows sample jobs, and says so. With it set (it is: the RegenCRM
Supabase project), it reads the `appointments` and `materials` tables (see
`supabase/migrations`), which only a signed-in staff member can read. Data is read again every
minute, whenever the app comes back on screen, and right after a booking is saved.

## Sign in

- Connected to Supabase, the portal opens on a sign-in screen (email and password, Supabase
  Auth); the tabs, side bar and "+" stay hidden until you're in. `scripts/data/auth.js` keeps
  the session in the browser and renews it before it runs out.
- Adding people: Settings → Team & workers → Invite someone (owner and admins). The
  `team-invite` function (`supabase/functions/team-invite`) makes their account and Supabase
  emails them a link. It opens the portal on "Welcome: choose a password"; once saved they're
  on the team and in. Nobody else ever sees their password. "Resend invite" sends it again;
  "Turn off access" locks them out straight away (they see "Access turned off").
- "Forgot password?" on the sign-in screen emails a link that opens "New password".
- For the email links to work, in the Supabase dashboard: Authentication → URL Configuration →
  Site URL `https://portal.regenlights.com`, and the same under Redirect URLs. Supabase's
  built-in email only reaches your own team's addresses and a few per hour: set up your own
  sender under Authentication → Emails → SMTP Settings before inviting employees.
- Turn off public sign-ups (Authentication → Sign In / Providers → "Allow new users to sign
  up"), so only accounts you add exist.

### Client results page and card payments

- Finishing a job (Open Job → swipe to complete) gives the client a private page,
  `portal.regenlights.com/r/<code>`: before/after slider, warranty, pay with a tip, their
  photos and a review button. `/r/sample` shows a made-up one. The review button uses
  Settings → Business → Review link; the warranty uses Settings → Services → Warranty.
- Paying by card uses Stripe's own card form (Payment Element), styled in the brand colors
  and fonts (`APPEARANCE` in `scripts/results.js`). Each payment is a real Stripe invoice
  with the service, fog lights and tip as lines (`supabase/functions/job-pay`). The job is
  marked paid as soon as the card goes through, and again by `supabase/functions/stripe-webhook`
  if the page was closed.
- To switch it on (Supabase dashboard → Edge Functions → Secrets), add
  `STRIPE_SECRET_KEY` (sk_…) and `STRIPE_PUBLISHABLE_KEY` (pk_…), both from the same Stripe
  mode (test or live). Never paste the secret key anywhere else.
- In Stripe → Developers → Webhooks, add the endpoint
  `https://wlnpjbceqkczpovbhmhz.supabase.co/functions/v1/stripe-webhook` with the event
  `invoice.paid`, then add its signing secret as `STRIPE_WEBHOOK_SECRET`.
- Apple Pay and Google Pay appear in the card form once `portal.regenlights.com` is added
  under Stripe → Settings → Payment method domains. Your logo and colors on Stripe's emailed
  receipts and invoices come from Stripe → Settings → Branding.
- Until the keys are added, "Pay online" tells the client card payment is coming soon and
  lists the other ways you take payment.
- "Remember me for 30 days" (lime box, black tick): ticked, you stay signed in on that device
  for 30 days from signing in; not ticked, until the browser or home-screen app is closed.
  The number of days is `REMEMBER_DAYS` in `scripts/data/auth.js`.
- Profile (`#profile`, the avatar or "View profile"): photo, name, phone, address, calendar
  color, sign-in email, password, sign out. Bookings made from the "+" while signed in are saved as staff
  bookings (marked "crm", short notice allowed).

## Team roles

Owner (one, everything), Admin (everything, including the team and settings; only the owner
makes admins), Manager and Worker (the CRM's jobs, clients and inventory; settings read-only).
Enforced in the database (`is_admin()`, row level security), not only hidden in the screens.

## Settings

`#app-settings` lists the sections; each one is in `scripts/pages/settings.js`. Most are fields
over the one `business_settings` row (columns, or keys in its `booking`, `payments`,
`communication` and `branding` JSON), described as a list so adding a field is one line.
Live now: Business, Services & pricing (what new bookings cost and how long they take),
Scheduling & hours (start times, crews, days off), Booking site (online booking on/off,
notice, how far ahead), Team & workers, Inventory. Saved for later: Service areas, Payments,
Communication, Branding (kept now, used once those features are connected).

A form with unsaved changes isn't redrawn by the minute-by-minute refresh.

## Card and field colors

Cards (the sign-in box, the booking form) are `--pl-color-bg-card` (#08170e) with a 24% lime
border; text boxes and options on them are `--pl-color-bg-field` (#0b1e14) with a
`--pl-color-border-field` (#34473b) border, lime when focused. The booking form uses the same
values (`booking/crm-entry.tsx`), so an error box looks identical in both.

## Error messages

Every error message, in the portal and in the booking form, is a box with crimson text
(`--pl-color-error`, #d23235), a 1px crimson border and a 12% crimson background
(`--pl-color-error-bg`). In the portal, give a new error message the `error-box` class.

