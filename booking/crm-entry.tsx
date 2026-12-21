/**
 * The website's booking form, mounted inside the Regen Light CRM ("+" button → New appointment).
 * Same component file as Framer (RegenQuoteForm.tsx); only the theme and wording are set here,
 * so the two can never drift apart. Built into app/vendor/booking-form.js by `npm run build:booking`.
 */
import * as React from "react"
import { createRoot } from "react-dom/client"
import RegenQuoteForm from "./RegenQuoteForm.tsx"

export type BookingResult = {
    ok: boolean
    id?: string
    status?: "scheduled" | "requested" | "confirmed"
    startsAt?: string
    error?: string
    demo?: boolean
    /** The picked time or day, as shown to the customer ("Tue, Dec 8 at 9:00 AM"). */
    when?: string
}

export type MountOptions = {
    crmUrl?: string
    crmKey?: string
    crmMode?: "auto" | "supabase" | "http"
    /** Staff session token, once staff sign-in exists (marks bookings as made in the CRM). */
    authToken?: string
    timezone?: string
    googleApiKey?: string
    /** Optional extra copy of each booking (e.g. the Google Sheet Apps Script URL). */
    submitUrl?: string
    onBooked?: (result: BookingResult) => void
    /**
     * Called instead of saving at the last step, with the picked time and client. The CRM asks
     * who's going, then calls send({ assignedTo }) to save it as a confirmed appointment.
     */
    /**
     * "staff" (the CRM's "+"): worded for booking on a customer's behalf. "client" (the gallery
     * page, portal.regenlights.com/g): the same form, look and steps, in the website's own
     * words, saved as a website request.
     */
    audience?: "staff" | "client"
    /** Terms of Service page for the agreement's link (Settings → Policy pages). */
    termsUrl?: string
    onReview?: (
        info: { slotStart: string; minutes: number; when: string; name: string; email: string; vehicle: string },
        send: (extra: Record<string, unknown>) => Promise<BookingResult>
    ) => void
}

// Website palette (identical to the CRM tokens in app/styles/tokens.css). Every value below was
// measured from the live website form so the two look the same: Anton titles, Barlow Condensed
// Bold step labels, Clash Display everywhere else.
// Colors are the CRM's tokens (app/styles/tokens.css), so the form matches the sign-in box:
const INK = "#010902" // --pl-palette-ink, the page
const CARD = "#08170e" // --pl-color-bg-card
const FIELD = "#0b1e14" // --pl-color-bg-field
const LINE = "#34473b" // --pl-color-border-field
const CARD_BORDER = "rgba(208, 254, 56, 0.24)" // --pl-color-border-card
const LIME = "#d0fe38"
const CREAM = "#f8f7ef"
const SAGE = "#b5cab7"
const CRIMSON = "#d23235" // --pl-color-error

const display = (fontSize: number, extra: any = {}) => ({
    fontFamily: "'Anton', Impact, 'Arial Narrow', sans-serif",
    fontWeight: 400,
    fontSize: `${fontSize}px`,
    ...extra,
})
const body = (fontSize: number, fontWeight = 400, extra: any = {}) => ({
    fontFamily: "'Clash Display', 'Helvetica Neue', Arial, sans-serif",
    fontWeight,
    fontSize: `${fontSize}px`,
    letterSpacing: "0em",
    ...extra,
})
const label = (fontSize: number, extra: any = {}) => ({
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif",
    fontWeight: 700,
    fontSize: `${fontSize}px`,
    letterSpacing: "0em",
    ...extra,
})

const THEME = {
    colors: {
        accent: LIME,
        onAccent: INK,
        glow: "rgba(212, 255, 58, 0.18)",
        asterisk: LIME,
        background: CARD,
        inputBg: FIELD,
        optionBg: CARD, // options look like the card; picked ones go darker, as on the website
        selectedBg: "rgba(1, 10, 2, 0.52)",
        heading: CREAM,
        text: CREAM,
        textSoft: SAGE,
        muted: SAGE,
        labelText: "#c9cfc2",
        stepLabel: LIME,
        backText: SAGE,
        placeholder: "#859788",
        disabledText: SAGE,
        error: CRIMSON,
    },
    borderColors: {
        cardBorder: CARD_BORDER,
        divider: LIME,
        stepLine: "#2f453a",
        stepLineActive: LIME,
        stepBoxBorder: LINE,
        inputBorder: LINE,
        focusBorder: LIME,
        optionBorder: LIME,
        optionSelectedBorder: LIME,
        iconBoxBorder: LIME,
        infoBorder: LINE,
        chipBorder: LINE,
    },
    sizes: {
        padding: 28,
        cardBorderWidth: 1,
        sectionGap: 34,
        headerGap: 10,
        fieldGap: 16,
        footerPaddingTop: 16,
        footerGap: 26,
        stepBox: 52,
        stepLineThickness: 4,
        stepLineGap: 10,
        inputHeight: 52,
        inputPaddingX: 16,
        optionHeight: 92,
        optionPaddingX: 17,
        buttonHeight: 52,
        iconBox: 52,
    },
    vehicleBar: {
        background: FIELD,
        borderWidth: 0,
        paddingX: 12,
        paddingY: 14,
        nameColor: SAGE,
        badgeFill: LIME,
        badgeText: INK,
        badgePaddingX: 17,
        badgePaddingY: 8,
    },
    doneSummary: { labelColor: SAGE, priceColor: LIME },
    addressDropdown: {
        background: CARD,
        border: LIME,
        divider: LINE,
        hoverBg: FIELD,
        mainText: CREAM,
        subText: SAGE,
        icon: LIME,
    },
    titleFont: display(52, { lineHeight: "1.05em" }),
    subtitleFont: body(20, 400, { lineHeight: "1.2em" }),
    stepLabelFont: label(24, { lineHeight: "1em" }),
    backFont: label(21, { lineHeight: "1em" }),
    stepNumberFont: body(15, 700, { lineHeight: "1em" }),
    labelFont: body(17, 400, { lineHeight: "1.2em" }),
    inputFont: body(20, 400, { lineHeight: "1.2em" }),
    optionTitleFont: body(20, 400, { lineHeight: "1.25em" }),
    optionHintFont: body(16, 400, { lineHeight: "1.3em" }),
    priceFont: body(29, 700, { lineHeight: "1em" }),
    donePriceFont: body(64, 700, { lineHeight: "1em" }),
    badgeFont: body(14, 700, { lineHeight: "1.2em" }),
    totalLabelFont: label(24, { lineHeight: "1.2em" }),
    buttonFont: body(20, 400, { lineHeight: "1em" }),
    bottomBackFont: body(20, 400, { lineHeight: "1em" }),
    noteFont: body(16, 400, { lineHeight: "1.3em" }),
    suggestionFont: body(16, 400, { lineHeight: "1.3em" }),
    suggestionHintFont: body(14, 400, { lineHeight: "1.3em" }),
    vehicleNameFont: body(16, 700, { lineHeight: "1.2em" }),
    vehicleCaptionFont: label(16, { lineHeight: "1.2em" }),
    dayFont: display(22, { lineHeight: "1.15em" }),
    slotFont: display(18, { lineHeight: "1em" }),
    scheduleLabelFont: body(12, 400, { lineHeight: "1.2em" }),
    textCase: {
        fieldLabels: "none",
        button: "capitalize",
        doneButton: "capitalize",
        bottomBack: "capitalize",
    },
    doneButton: { label: "Book another", height: 52 },
}

// Same form, worded for staff booking on a customer's behalf
const STAFF_TEXT = {
    step4Subtitle: "Where we'll meet the customer, and how they'd like to hear from us.",
    submitLabel: "Save appointment",
    doneTitle: "Appointment saved",
    doneMessage: "Saved for {when}. Preferred contact: {contact}.",
    sendErrorMessage: "Couldn't save the booking. Check the connection and try again.",
    agreementText:
        "The client agrees to the Terms of Service and will pay {total} when the job is done. Unpaid balances may be sent to collections.",
}
const STAFF_SCHEDULE_TEXT = {
    subtitle: "Pick the day and the time the appointment starts.",
    bookLabel: "Book appointment",
    doneBookedTitle: "Booked",
    doneBookedMessage: "On the schedule. Preferred contact: {contact}.",
}

export function mountBookingForm(el: HTMLElement, opts: MountOptions = {}) {
    const root = createRoot(el)
    let generation = 0
    // Short laptop screens: a little less space between parts, so each step fits without scrolling.
    const short = typeof window !== "undefined" && window.innerWidth >= 740 && window.innerHeight < 880
    const sizes = short
        ? { ...THEME.sizes, padding: 24, sectionGap: 20, fieldGap: 10, labelGap: 6, inputHeight: 46, stepBox: 44, buttonHeight: 50, optionHeight: 80, footerGap: 16, footerPaddingTop: 14 }
        : THEME.sizes
    const client = opts.audience === "client"
    const render = () =>
        root.render(
            <RegenQuoteForm
                key={generation}
                {...THEME}
                sizes={sizes}
                text={client ? undefined : STAFF_TEXT}
                scheduleText={client ? undefined : STAFF_SCHEDULE_TEXT}
                termsUrl={opts.termsUrl || undefined}
                behavior={{ rememberProgress: false }}
                scheduling={{ timezone: opts.timezone || "America/Los_Angeles" }}
                crm={{
                    url: opts.crmUrl || "",
                    key: opts.crmKey || "",
                    mode: opts.crmMode || "auto",
                }}
                authToken={opts.authToken}
                googleApiKey={opts.googleApiKey || ""}
                submitUrl={opts.submitUrl || ""}
                source={client ? "website" : "crm"}
                // Staff only: a client never sees "Clear form"
                clearLabel={client ? undefined : "Clear form"}
                clearConfirmLabel="Tap again to clear everything"
                onSubmit={(r: BookingResult) => opts.onBooked && opts.onBooked(r)}
                onReview={opts.onReview}
                style={{ maxWidth: "100%" }}
            />
        )
    render()
    return {
        /** Starts a fresh, empty form. */
        reset() {
            generation++
            render()
        },
        unmount() {
            root.unmount()
        },
    }
}
