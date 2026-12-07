# Booking form (website + CRM)

One form, two places:

- **Website (Framer):** `RegenQuoteForm.tsx` is the Framer code component. Paste the whole
  file into Framer (Assets → Code → New File, or replace your v3 file's contents).
- **CRM:** the "+" button above the bottom nav opens the same file, built into
  `app/vendor/booking-form.js` with the CRM's colors and fonts (`crm-entry.tsx`).

Both read open times from the same backend and save bookings to the same place, once you
paste its URL and public key into each (see "Connect" below).

## The five steps

1. **Vehicle**: year, make, model (sets the price, as before).
2. **Service**: headlights, or headlights + fog lights.
3. **Lens condition**.
4. **Schedule** (new): the customer picks a day, then the time the appointment starts.
   - The business is open 9 AM to 6 PM, Monday to Saturday, and every job has to finish by
     closing: a 2-hour job can start until 4 PM, a 4-hour job until 2 PM.
   - Once the backend is connected, a time is shown only when someone on the team can take
     the whole job: they work that day and those hours (Settings → Team & workers → Hours &
     time off; anyone not set works business hours), they aren't off, sick or on vacation,
     and they aren't on another job. Bookings nobody has been put on yet use up one free
     person each. A day nobody works shows as closed; a day everyone's booked shows as full.
5. **Contact details**: name, phone, email, address and photo, plus a required
   **preferred contact** (Text, Call or Email).

If someone else books a time while a customer is still filling in step 5, the customer is
sent back to step 4 with fresh times and a note.

### Your existing Framer settings carry over

Every v3 panel setting keeps working. The "Step 4 Title / Subtitle / Error" fields now style
the contact step (step 5), so text you typed there stays on the contact details. The new step
has its own **Schedule Text** group. Two old default sentences that no longer fit are swapped
automatically: "We'll text you to confirm and schedule." and "…offer the next available
appointment times."

New panel groups:

| Group | What it does |
|---|---|
| CRM Connection | URL + public key of the backend (below) |
| Scheduling | Time zone, days shown, and the start times offered until the backend is connected: open days, first start, last start, spacing, notice |
| Schedule Text | Every word on step 4 and the "You're booked" screen |
| Calendar Day / Time Slots / Schedule Labels | Fonts for step 4 |
| Show Step | Now has 4 Schedule and 5 Contact for designing on the canvas |

**Until a backend is connected**, the start times come from the **Scheduling** panel (9 AM
to 4 PM, Monday to Saturday, hourly, 2 hours' notice). The form can't see your other bookings
yet, so the button reads "Request appointment" and the customer is told you'll confirm their
time. Once connected, the button reads "Book appointment" and the time is booked for real.

**Submit URL** (your Google Sheet / Gmail Apps Script) still works, with or without the
backend. With both set, the booking is saved to the backend first and a copy goes to the
sheet, which now has new columns: `preferredContact`, `appointment` (e.g. "Tue, Dec 8 at
9:00 AM"), `appointmentDate`, `slotStart`, `appointmentStatus` ("To confirm" without the
backend, "Booked" with it), `requestId`, `source`. Add matching
columns to the sheet's header row if your script maps fields by name.

## Connect

### Option A: Supabase (recommended)

1. Create a Supabase project.
2. In **SQL Editor**, run `supabase/migrations/20261205000000_booking.sql` (or
   `supabase db push` with the Supabase CLI). It creates:
   - the settings, hours, blackout days, customers, vehicles and appointments tables;
   - the functions the form calls;
   - a private bucket for headlight photos.

   It changes no existing table.
3. Set your schedule in the **Table Editor**:
   - Easiest from the CRM: Settings → Scheduling & hours (open hours per day) and
     Settings → Team & workers (each person's days, hours and time off).
   - `business_hours`: one row per weekday you're open (0 = Sunday): `first_start` (opens)
     and `closes`. It starts as Monday to Saturday, 9:00 to 18:00. Jobs have to finish by
     closing; `last_start` follows `closes` by itself.
   - `business_settings`:
     - `slot_interval_minutes`: spacing between start times (60, so 9, 10 … 4);
     - `min_notice_minutes`: website lead time (120);
     - `standard_minutes`, `premium_minutes`, `fog_minutes`: job lengths (90 / 120 / +30);
     - prices in cents (14900 / 26900 / +3000);
     - `timezone`.
   - `blackout_dates`: days off.
4. **Project Settings → API Keys**: copy the project URL and the **publishable** key
   (`sb_publishable_…`, or the legacy `anon` key). Never use the secret / service-role key:
   it would give anyone full access.
5. Paste them into:
   - Framer: the form's **CRM Connection → URL** and **Public Key**;
   - the CRM: `app/config.js` (`crmUrl`, `crmKey`).

   Done for Regen Light: the RegenCRM project's URL and publishable key are the defaults in
   `RegenQuoteForm.tsx` and are set in `app/config.js`. In Framer, a form whose CRM Connection
   fields were never typed in picks them up; one with old values typed in needs them replaced.

The public key can only call `get_availability`, `create_booking` and
`attach_booking_photo`. It can't read or change any table, so customer details stay private.
Staff access goes through Supabase Auth: add a staff member by creating their user (Authentication → Users) and
inserting a row into `staff_members` with their user id.

What the database guarantees:

- **No double booking.** Bookings are decided one at a time (an advisory lock), so two people
  can't take the last free person for the same time, even at the same instant.
- **Overlaps are counted.** A 2-hour job at 10:00 also blocks 9:00 and 11:00 for whoever is on it.
- **A retried submit doesn't book twice.** Each attempt carries a `requestId`; a repeat
  returns the first booking.
- **Prices come from settings.** The price the customer saw is kept next to it
  (`quoted_price_cents`), so a mismatch between Framer's panel and the database is visible.
- **Website bookings are checked again on the server:**
  - every field is re-validated;
  - the minimum notice and the booking window apply;
  - there's a spam brake of 3 per phone number per 10 minutes and 60 per hour overall.
- **Existing customers are protected.** The website never overwrites a saved customer's
  details; each appointment keeps what was typed.

### Option B: your own server (e.g. `https://portal.regenlight.com/api`)

Paste its base URL instead (set **Type** to "Own server" if it isn't detected). It needs
two endpoints, with CORS allowing your website's origin. If you set a key, it's sent as
`Authorization: Bearer <key>`.

**`GET {base}/availability?from=YYYY-MM-DD&to=YYYY-MM-DD&tier=standard|premium&fog=0|1`**

Dates are in the business time zone; times are ISO 8601 (UTC is fine).

```json
{
  "timezone": "America/Los_Angeles",
  "days": [
    {
      "date": "2026-12-08",
      "status": "open",
      "slots": [{ "start": "2026-12-08T17:00:00Z", "end": "2026-12-08T18:30:00Z" }]
    },
    { "date": "2026-12-13", "status": "closed", "slots": [] }
  ]
}
```

`status` is `open`, `full` or `closed`. List only start times that are free; the form
shows exactly these.

**`POST {base}/bookings`** with a JSON body:

```json
{
  "requestId": "6bba7a53-f1a2-4995-96cd-8e266a93f0e7",
  "source": "website",
  "vehicle": { "year": "2021", "make": "Ford", "model": "F-150", "label": "2021 Ford F-150",
               "tier": "premium", "tierLabel": "Trucks, luxury & performance" },
  "service": "headfog", "serviceLabel": "Headlights + Fog Lights",
  "condition": "cloudy", "conditionLabel": "Cloudy or Yellowed",
  "priceCents": 29900,
  "schedule": { "slotStart": "2026-12-08T17:00:00Z", "date": "2026-12-08",
                "timezone": "America/Los_Angeles", "label": "Tue, Dec 8 at 9:00 AM" },
  "contact": { "name": "Maya Chen", "phone": "(925) 555-0123", "email": "maya@example.com",
               "address": "123 Strawberry Lane, San Ramon", "preferred": "text" },
  "photo": { "data": "<base64 JPEG, max 1600px>", "type": "image/jpeg", "name": "IMG_0042.jpg" }
}
```

`photo` is `null` when none was added.

The response is:

- **201/200:** `{ "ok": true, "id": "…", "status": "scheduled", "startsAt": "…" }`
- **409:** `{ "error": "slot_taken" }`. The customer goes back to step 4 with fresh times.
- **429:** `{ "error": "rate_limited" }`

Treat a repeated `requestId` as the same booking. Sending `source: "crm"` should only be
trusted from a signed-in staff session.

## Rebuild the CRM copy after editing the form

```bash
npm install
```

```bash
npm run build:booking
```

`npm run typecheck` type-checks both files. The CRM's `framer` import is satisfied by
`framer-shim.ts`.

## Not done yet

- **Staff sign-in.** Until it exists, bookings made from the CRM's "+" are saved like website
  bookings (source "website", normal notice rules). Once staff sign in, the CRM passes their
  session and bookings are marked "crm" and may be short-notice.
- **The Today tab still shows sample data.** Reading real appointments needs staff sign-in
  first, because only staff may read them.
- **Confirmation texts and emails.** Bookings are stored, but nothing messages the customer
  yet. The Apps Script copy can keep emailing you in the meantime.
