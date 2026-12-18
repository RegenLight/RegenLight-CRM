import * as React from "react"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

/**
 * Regen Auto — Quote Form (v4)
 *
 * Paste this whole file into a Framer code file (Assets → Code → New File).
 * Every font, text case, gap, border, color, label and price is editable in the right-hand panel.
 *
 * v4: five steps. Step 4 is scheduling: the customer picks a day and the time the appointment
 * starts. Once the CRM is connected, only times someone can take are shown (its open hours,
 * days off, each person's working hours and time off, and existing bookings); until then, start
 * times come from the
 * panel's Scheduling hours (9 AM to the last start at 4 PM, Monday to Saturday, by default).
 * Step 5 is contact details, now with a required preferred contact method (Text, Call or Email).
 * Connect it to the CRM in the panel under "CRM Connection": paste a Supabase project URL and
 * its publishable (anon) key, or the address of any server that speaks the same two requests
 * (e.g. https://portal.regenlight.com/api; see booking/README.md). The Regen Light CRM opens this
 * same file from its "+" button, so bookings from calls and texts land in the same place.
 * Older panel text keeps working: "Step 4 Title" etc. still style the contact step (now step 5),
 * and the schedule step has its own "Schedule Text" group.
 *
 * v3: the wording matches the website — your price is set by the vehicle you drive
 * ($149 cars & SUVs, $269 trucks, luxury & performance, +$30 fog lights), never by
 * lens condition. Older wording that said otherwise ("Condition sets … final price",
 * "Quotes are firm and based on … lens condition", "firm quote", "Starting/Estimated total",
 * "Compact to mid-size") is swapped for the new wording even where it was typed into the
 * right-hand panel (see RETIRED_TEXT). Anything new you type there is used as typed.
 * Submissions can go to a Google Apps Script web app (Google Sheet + Gmail) — paste its
 * /exec URL into Submit URL.
 *
 * @framerSupportedLayoutWidth any-prefer-fixed
 * @framerSupportedLayoutHeight any-prefer-fixed
 * @framerIntrinsicWidth 560
 * @framerIntrinsicHeight 760
 */

// ─────────────────────────────────────────────────────────────
// Pricing tier logic: which vehicles get the higher price
// ─────────────────────────────────────────────────────────────
const PREMIUM_MAKES = [
    "porsche",
    "ferrari",
    "lamborghini",
    "mclaren",
    "maserati",
    "bentley",
    "rolls royce",
    "aston martin",
    "lotus",
    "bugatti",
    "pagani",
    "koenigsegg",
    "rivian",
    "land rover",
    "ram",
    "hummer",
    "maybach",
]
const MODEL_RULES: Record<string, RegExp> = {
    chevrolet:
        /corvette|camaro|silverado|tahoe|suburban|avalanche|express|kodiak/,
    ford: /f ?150|f ?250|f ?350|f ?450|super ?duty|raptor|expedition|excursion|shelby|gt ?500|gt ?350|lightning|tremor|^gt$|ford gt/,
    gmc: /sierra|yukon|hummer|savana/,
    dodge: /\bram\b|viper|hellcat|srt|demon|trx/,
    toyota: /tundra|sequoia|land ?cruiser|supra/,
    nissan: /titan|armada|gt ?r\b|nismo/,
    cadillac: /escalade|blackwing|ct[45] ?v\b|\bv series/,
    lincoln: /navigator|mark lt/,
    lexus: /\blx\b|\blx ?\d|\blc\b|\blc ?\d|lfa|\b(is|rc|gs) ?f\b/,
    mercedes:
        /amg|\bg ?\d{2,3}\b|g ?class|g ?wagon|gwagon|\bs ?\d{3}\b|s ?class|maybach|\bsl\b|\bsl ?\d|\bgt\b|eqs|\bcls\b|\bgls\b|gls ?\d/,
    bmw: /\bm\d|\bx[3-7] ?m\b|\bxm\b|i8|\b7 ?series|\b7\d\d|\b8 ?series|\b8\d\d|\bx7\b|alpina/,
    audi: /\br8\b|\brs ?\d|\brs ?q|e ?tron ?gt/,
    jeep: /wagoneer|gladiator|trackhawk|srt/,
    infiniti: /qx ?80/,
    acura: /nsx/,
    tesla: /cybertruck|plaid/,
}
const ANY_MODEL =
    /\bamg\b|\bsrt\b|hellcat|\btrx\b|raptor|shelby|nismo|\b(2500|3500|4500)\b|\bhd\b|heavy duty|dually/

const norm = (s: string) =>
    String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
const clean = (s: string) =>
    String(s || "")
        .trim()
        .replace(/\s+/g, " ")
function normMake(m: string) {
    const n = norm(m)
    if (n === "chevy") return "chevrolet"
    if (n === "vw") return "volkswagen"
    if (/^(mercedes|mercedes benz|benz|mb)$/.test(n)) return "mercedes"
    if (n === "range rover") return "land rover"
    if (/^(rolls|rolls royce)$/.test(n)) return "rolls royce"
    return n
}
export function vehicleTier(
    make: string,
    model: string
): "standard" | "premium" {
    const mk = normMake(make)
    const md = norm(model)
    if (PREMIUM_MAKES.includes(mk)) return "premium"
    if (ANY_MODEL.test(md)) return "premium"
    const rule = MODEL_RULES[mk]
    if (rule && rule.test(md)) return "premium"
    return "standard"
}

// ─────────────────────────────────────────────────────────────
// Wording that contradicted the website. If a panel field still holds it,
// the new default is used instead. Matching is on the old meaning only,
// so text you write yourself is never replaced.
// ─────────────────────────────────────────────────────────────
const RETIRED_TEXT: Record<string, RegExp> = {
    step3Subtitle: /condition sets .*price/i,
    step4Subtitle: /quote will be sent|text you to confirm and schedule/i,
    doneMessage:
        /firm quote|offer the next available appointment times|confirm a time on \{when\}/i,
    totalLabel: /^(starting|estimated) total$/i,
    submitLabel: /^request my quote$/i,
    standardTierLabel: /^(compact to mid-?size|cars (&|and) small suvs)$/i,
    premiumTierLabel: /^truck ?\/ ?luxury ?\/ ?performance$/i,
    agreementText: /I understand this service isn't free/i,
}
// Schedule wording from the version that also offered "Request a day"
const RETIRED_SCHEDULE_TEXT: Record<string, RegExp> = {
    subtitle: /request a day/i,
    noSlots: /request a day/i,
    loadError: /request a day/i,
}
const RETIRED_DONE_SUMMARY: Record<string, RegExp> = {
    label: /estimated total/i,
}
function withoutRetired<T extends Record<string, any>>(
    defaults: T,
    given: any,
    retired: Record<string, RegExp>
): T {
    const out: any = { ...defaults, ...(given || {}) }
    for (const k of Object.keys(retired)) {
        const v = out[k]
        if (typeof v === "string" && retired[k].test(clean(v)))
            out[k] = (defaults as any)[k]
    }
    return out
}

// ─────────────────────────────────────────────────────────────
// Input helpers
// ─────────────────────────────────────────────────────────────
/** Capitalizes the first letter of every word while typing ("john o'neil" → "John O'Neil"). */
const capWords = (v: string) =>
    v.replace(/(^|[\s\-'])([a-z])/g, (_m, a, b) => a + b.toUpperCase())
const phoneDigits = (v: string) => {
    let d = String(v || "").replace(/\D/g, "")
    if (d.length === 11 && d[0] === "1") d = d.slice(1)
    return d.slice(0, 10)
}
/** Formats as (760) 333-7716 while typing; handles autofilled "+1 760…" too. */
const formatPhone = (v: string) => {
    const d = phoneDigits(v)
    if (d.length === 0) return ""
    if (d.length < 4) return `(${d}`
    if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
}

/** A Google Apps Script web app can't answer the browser's CORS check, so it gets its own way of sending. */
const isAppsScript = (url: string) =>
    /^https:\/\/script\.google(usercontent)?\.com\//.test(String(url || ""))

/** Phone photos are 3–8 MB; shrink to 1600px JPEG (~300 KB) before sending to Apps Script. */
async function shrinkPhoto(
    file: File
): Promise<{ data: string; type: string; name: string } | null> {
    try {
        const img = await createImageBitmap(file)
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
        const canvas = document.createElement("canvas")
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext("2d")
        if (!ctx) return null
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82)
        return {
            data: dataUrl.split(",")[1] || "",
            type: "image/jpeg",
            name: file.name,
        }
    } catch (e) {
        // e.g. HEIC on a browser that can't read it: send the request without the photo
        return null
    }
}
/** Same 1600px JPEG, as a file body (for uploading straight to Supabase Storage). */
async function shrinkPhotoBlob(file: File): Promise<Blob | null> {
    const p = await shrinkPhoto(file)
    if (!p) return null
    try {
        const bin = atob(p.data)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        return new Blob([bytes], { type: "image/jpeg" })
    } catch (e) {
        return null
    }
}

// ─────────────────────────────────────────────────────────────
// CRM connection
// One URL decides where open times come from and where bookings go:
//  • https://<project>.supabase.co  → Supabase (database functions get_availability / create_booking)
//  • any other https URL            → your own server: GET {url}/availability, POST {url}/bookings
//  • empty                          → not connected (start times from the panel's hours)
// The key is a PUBLIC key (Supabase "publishable"/anon key). Never paste a secret/service key here.
// ─────────────────────────────────────────────────────────────
type Conn = { kind: "none" | "supabase" | "http"; base: string; key: string }
function resolveConnection(crm: any): Conn {
    const raw = String(crm?.url || "").trim()
    const key = String(crm?.key || "").trim()
    if (!raw) return { kind: "none", base: "", key }
    let u: URL
    try {
        u = new URL(raw)
    } catch (e) {
        return { kind: "none", base: "", key }
    }
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname)
    if (u.protocol !== "https:" && !(local && u.protocol === "http:"))
        return { kind: "none", base: "", key }
    const path = u.pathname.replace(/\/+$/, "")
    const looksSupabase =
        /\.supabase\.(co|in)$/.test(u.hostname) ||
        /\/rest\/v1$/.test(path) ||
        /^sb_publishable_/.test(key)
    const mode = crm?.mode || "auto"
    const kind =
        mode === "supabase" || (mode === "auto" && looksSupabase)
            ? "supabase"
            : "http"
    const base =
        u.origin + (kind === "supabase" ? path.replace(/\/rest\/v1$/, "") : path)
    return { kind, base, key }
}
function crmHeaders(conn: Conn, authToken?: string) {
    const h: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
    }
    if (conn.kind === "supabase") {
        if (conn.key) h.apikey = conn.key
        // Legacy anon keys are JWTs and go in Authorization too; new sb_publishable_ keys don't.
        const bearer = authToken || (/^eyJ/.test(conn.key) ? conn.key : "")
        if (bearer) h.Authorization = `Bearer ${bearer}`
    } else {
        const bearer = authToken || conn.key
        if (bearer) h.Authorization = `Bearer ${bearer}`
    }
    return h
}
async function fetchJson(url: string, init: RequestInit, ms = 15000) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null
    try {
        const res = await fetch(url, { ...init, signal: ctrl?.signal })
        let body: any = null
        try {
            body = await res.json()
        } catch (e) {}
        return { status: res.status, ok: res.ok, body }
    } finally {
        if (timer) clearTimeout(timer)
    }
}

// ─────────────────────────────────────────────────────────────
// Scheduling: dates and times are shown in the business's time zone, wherever the visitor is.
// ─────────────────────────────────────────────────────────────
type PartId = "morning" | "afternoon"
type SlotT = { start: string; end?: string }
type DayT = {
    date: string // YYYY-MM-DD in the business time zone
    status: "open" | "full" | "closed"
    slots: SlotT[]
}
type AvailT = {
    key: string
    state: "idle" | "loading" | "ready" | "error" | "offline"
    days: DayT[]
    at: number
}

function safeTz(tz: string) {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: tz })
        return tz
    } catch (e) {
        return "America/Los_Angeles"
    }
}
const pad2 = (n: number) => String(n).padStart(2, "0")
const ymd = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(d)}`
const tzFormatters: Record<string, Intl.DateTimeFormat> = {}
function partsInTz(ms: number, tz: string) {
    const f = (tzFormatters[tz] ||= new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    }))
    const o: any = {}
    for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value
    return {
        y: +o.year,
        m: +o.month,
        d: +o.day,
        h: +o.hour % 24,
        mi: +o.minute,
        s: +o.second,
    }
}
function tzOffsetMs(ms: number, tz: string) {
    const t = Math.floor(ms / 1000) * 1000
    const p = partsInTz(t, tz)
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - t
}
/** "2026-12-08" + 540 minutes in America/Los_Angeles → the UTC instant (ms). */
function zonedToUtc(date: string, minutes: number, tz: string) {
    const [y, m, d] = date.split("-").map(Number)
    const guess = Date.UTC(y, m - 1, d, 0, minutes)
    const off = tzOffsetMs(guess, tz)
    let t = guess - off
    const off2 = tzOffsetMs(t, tz)
    if (off2 !== off) t = guess - off2
    return t
}
function todayInTz(tz: string) {
    const p = partsInTz(Date.now(), tz)
    return ymd(p.y, p.m, p.d)
}
function addDays(date: string, n: number) {
    const [y, m, d] = date.split("-").map(Number)
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
function weekdayOf(date: string) {
    const [y, m, d] = date.split("-").map(Number)
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}
function dateParts(date: string) {
    const [y, m, d] = date.split("-").map(Number)
    const at = new Date(Date.UTC(y, m - 1, d, 12))
    const f = (o: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(at)
    return {
        weekday: f({ weekday: "short" }),
        day: String(d),
        month: f({ month: "short" }),
        monthYear: f({ month: "long", year: "numeric" }),
        long: f({ weekday: "short", month: "short", day: "numeric" }),
    }
}
function timeLabel(iso: string, tz: string) {
    return new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(iso))
}
function minutesOfDay(iso: string, tz: string) {
    const p = partsInTz(new Date(iso).getTime(), tz)
    return p.h * 60 + p.mi
}

/**
 * Start times from the panel's hours (Scheduling group). Used until a backend is connected,
 * and as a fallback if live openings can't be loaded. Only open/closed is known here: the
 * backend is what knows about other bookings and who's working.
 */
type HoursT = {
    days: boolean[] // Sunday … Saturday
    first: number // first start, minutes after midnight
    last: number // last start
    interval: number
    noticeMinutes: number
}
// Job lengths, for the end time shown with a slot (the backend has the real settings)
const JOB_MINUTES = { standard: 90, premium: 120, fog: 30 }
const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]
function hoursFrom(sc: any): HoursT {
    const od = sc.openDays || {}
    const num = (v: any, d: number) => (isFinite(Number(v)) ? Number(v) : d)
    const first = num(sc.firstStart, 540)
    return {
        days: WEEKDAY_KEYS.map((k) => od[k] !== undefined ? !!od[k] : k !== "sun"),
        first,
        last: Math.max(first, num(sc.lastStart, 960)),
        interval: Math.max(15, num(sc.interval, 60)),
        noticeMinutes: Math.max(0, num(sc.noticeHours, 2)) * 60,
    }
}
function partOf(min: number): PartId {
    return min < 720 ? "morning" : "afternoon"
}
function hoursDays(
    from: string,
    count: number,
    premium: boolean,
    fog: boolean,
    tz: string,
    H: HoursT
): DayT[] {
    const dur =
        (premium ? JOB_MINUTES.premium : JOB_MINUTES.standard) + (fog ? JOB_MINUTES.fog : 0)
    const earliest = Date.now() + H.noticeMinutes * 60000
    const out: DayT[] = []
    for (let i = 0; i < count; i++) {
        const date = addDays(from, i)
        const day: DayT = { date, status: "closed", slots: [] }
        if (H.days[weekdayOf(date)]) {
            for (let m = H.first; m <= H.last; m += H.interval) {
                const start = zonedToUtc(date, m, tz)
                if (start < earliest) continue
                day.slots.push({
                    start: new Date(start).toISOString(),
                    end: new Date(start + dur * 60000).toISOString(),
                })
            }
            if (day.slots.length) day.status = "open"
        }
        out.push(day)
    }
    return out
}
/** Fills every date in the range, whatever the server sent back. */
function normalizeDays(body: any, from: string, count: number): DayT[] {
    const list: any[] = Array.isArray(body?.days) ? body.days : []
    const byDate: Record<string, any> = {}
    for (const d of list) if (d && typeof d.date === "string") byDate[d.date] = d
    const out: DayT[] = []
    for (let i = 0; i < count; i++) {
        const date = addDays(from, i)
        const d = byDate[date]
        const slots: SlotT[] = Array.isArray(d?.slots)
            ? d.slots
                  .filter((x: any) => x && typeof x.start === "string" && !isNaN(Date.parse(x.start)))
                  .map((x: any) => ({ start: x.start, end: x.end }))
            : []
        const status = ["open", "full", "closed"].includes(d?.status)
            ? d.status
            : slots.length
              ? "open"
              : "closed"
        out.push({ date, status: slots.length ? status : status === "open" ? "full" : status, slots })
    }
    return out
}
async function fetchAvailability(
    conn: Conn,
    from: string,
    count: number,
    tier: string,
    fog: boolean,
    authToken?: string
): Promise<DayT[]> {
    const to = addDays(from, count - 1)
    const res =
        conn.kind === "supabase"
            ? await fetchJson(`${conn.base}/rest/v1/rpc/get_availability`, {
                  method: "POST",
                  headers: crmHeaders(conn, authToken),
                  body: JSON.stringify({
                      p_from: from,
                      p_to: to,
                      p_tier: tier,
                      p_fog: fog,
                  }),
              })
            : await fetchJson(
                  `${conn.base}/availability?` +
                      new URLSearchParams({
                          from,
                          to,
                          tier,
                          fog: fog ? "1" : "0",
                      }).toString(),
                  { method: "GET", headers: crmHeaders(conn, authToken) }
              )
    if (!res.ok || !res.body) throw new Error(`availability ${res.status}`)
    return normalizeDays(res.body, from, count)
}
/**
 * Every error message: text and a 1px border in the error color, on a 12% tint of it, so it
 * stands out (same as the CRM's error boxes).
 */
/** The agreement's words, with each policy name linked to its page (when there is one)
 *  and the client's total in bold. */
function linkPolicies(
    text: string,
    links: [string, string | undefined][],
    color: string,
    bold?: string
) {
    let parts: React.ReactNode[] = [text]
    if (bold && text.includes(bold)) {
        const [before, ...rest] = text.split(bold)
        parts = [before, <b key="total">{bold}</b>, rest.join(bold)]
    }
    links.forEach(([words, url], i) => {
        if (!url) return
        parts = parts.flatMap((part) => {
            if (typeof part !== "string" || !part.includes(words)) return [part]
            const [before, ...rest] = part.split(words)
            return [
                before,
                <a
                    key={`l${i}`}
                    href={url}
                    target="_blank"
                    rel="noopener"
                    style={{ color, textDecoration: "underline", textUnderlineOffset: 2 }}
                >
                    {words}
                </a>,
                rest.join(words),
            ]
        })
    })
    return parts
}
function errorBox(color: string): React.CSSProperties {
    return {
        color,
        border: `1px solid ${color}`,
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
        padding: "10px 12px",
    }
}

type BookingResult = {
    ok: boolean
    id?: string
    status?: "scheduled" | "requested" | "confirmed"
    startsAt?: string
    /** slot_taken, rate_limited, tech_unavailable, failed… */
    error?: string
    demo?: boolean
    when?: string
}
async function sendToCrm(
    conn: Conn,
    booking: any,
    photo: File | null,
    authToken?: string
): Promise<BookingResult> {
    if (conn.kind === "supabase") {
        const res = await fetchJson(`${conn.base}/rest/v1/rpc/create_booking`, {
            method: "POST",
            headers: crmHeaders(conn, authToken),
            body: JSON.stringify({ p_booking: booking }),
        })
        const b = res.body || {}
        if (!res.ok) return { ok: false, error: "failed" }
        if (!b.ok) return { ok: false, error: b.error || "failed" }
        if (photo && b.id && b.photoToken) {
            // The photo is a nice-to-have: the booking stands even if this part fails.
            try {
                const blob = await shrinkPhotoBlob(photo)
                if (blob) {
                    const path = `${b.id}/${b.photoToken}.jpg`
                    const h = crmHeaders(conn, authToken)
                    const up = await fetch(
                        `${conn.base}/storage/v1/object/booking-photos/${path}`,
                        {
                            method: "POST",
                            headers: {
                                ...(h.apikey ? { apikey: h.apikey } : {}),
                                ...(h.Authorization ? { Authorization: h.Authorization } : {}),
                                "Content-Type": "image/jpeg",
                                "x-upsert": "false",
                            },
                            body: blob,
                        }
                    )
                    if (up.ok)
                        await fetchJson(`${conn.base}/rest/v1/rpc/attach_booking_photo`, {
                            method: "POST",
                            headers: h,
                            body: JSON.stringify({
                                p_id: b.id,
                                p_token: b.photoToken,
                                p_path: path,
                            }),
                        })
                }
            } catch (e) {}
        }
        return { ok: true, id: b.id, status: b.status, startsAt: b.startsAt }
    }
    const shrunk = photo ? await shrinkPhoto(photo) : null
    const res = await fetchJson(`${conn.base}/bookings`, {
        method: "POST",
        headers: crmHeaders(conn, authToken),
        body: JSON.stringify({ ...booking, photo: shrunk }),
    })
    const b = res.body || {}
    if (res.status === 409 || b.error === "slot_taken")
        return { ok: false, error: "slot_taken" }
    if (res.status === 429 || b.error === "rate_limited")
        return { ok: false, error: "rate_limited" }
    if (!res.ok || b.ok === false) return { ok: false, error: "failed" }
    return { ok: true, id: b.id, status: b.status, startsAt: b.startsAt }
}
type AreaCheck = { ok: boolean; cities?: string[]; phone?: string }
/** Is the address inside a service area? null if the check couldn't run (the booking decides). */
async function checkArea(conn: Conn, address: string): Promise<AreaCheck | null> {
    if (conn.kind !== "supabase") return null
    try {
        const res = await fetchJson(
            `${conn.base}/rest/v1/rpc/service_area_check`,
            { method: "POST", headers: crmHeaders(conn), body: JSON.stringify({ p_address: address }) },
            8000
        )
        return res.ok && res.body && typeof res.body.ok === "boolean" ? res.body : null
    } catch (e) {
        return null
    }
}
/** "San Ramon, Danville and Alamo" */
function listWords(xs: string[]) {
    return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`
}
function phoneText(digits: string) {
    const d = String(digits || "").replace(/\D/g, "").slice(-10)
    return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : ""
}
function newRequestId() {
    const c: any = typeof crypto !== "undefined" ? crypto : null
    if (c?.randomUUID) return c.randomUUID()
    const b = new Uint8Array(16)
    if (c?.getRandomValues) c.getRandomValues(b)
    else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
    b[6] = (b[6] & 0x0f) | 0x40
    b[8] = (b[8] & 0x3f) | 0x80
    const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// ─────────────────────────────────────────────────────────────
// Icons (24×24 stroke paths)
// ─────────────────────────────────────────────────────────────
const ICON = {
    check: "M20 6L9 17l-5-5",
    arrow: "M5 12h14M13 6l6 6-6 6",
    back: "M19 12H5M11 6l-6 6 6 6",
    plus: "M12 5v14M5 12h14",
    info: "M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z",
    headlight:
        "M3 12c0-3.3 2.7-6 6-6h3v12H9c-3.3 0-6-2.7-6-6zM15 8h6M15 12h6M15 16h6",
    haze: "M4 12h16M4 8h10M4 16h12",
    cloud: "M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 7 18z",
    warn: "M12 3L2 20h20zM12 10v4M12 17v.5",
    pin: "M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
    upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
    calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
    left: "M15 6l-6 6 6 6",
    right: "M9 6l6 6-6 6",
}
function Icon({
    d,
    size = 20,
    color,
    width = 1.9,
}: {
    d: string
    size?: number
    color: string
    width?: number
}) {
    return (
        <svg
            aria-hidden="true"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke={color}
            strokeWidth={width}
            strokeLinecap="square"
            strokeLinejoin="miter"
            style={{
                flex: `0 0 ${size}px`,
                display: "block",
                overflow: "visible",
            }}
        >
            <path d={d} />
        </svg>
    )
}

// ─────────────────────────────────────────────────────────────
// Google Places (New) autocomplete loader
// ─────────────────────────────────────────────────────────────
let placesPromise: Promise<any> | null = null
function loadPlaces(apiKey: string): Promise<any> {
    if (typeof window === "undefined") return Promise.reject()
    const w = window as any
    if (w.google?.maps?.importLibrary)
        return w.google.maps.importLibrary("places")
    if (placesPromise) return placesPromise
    placesPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script")
        s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async&libraries=places`
        s.async = true
        s.onload = () => {
            const g = (window as any).google
            if (g?.maps?.importLibrary)
                g.maps.importLibrary("places").then(resolve, reject)
            else reject(new Error("Google Maps failed to load"))
        }
        s.onerror = reject
        document.head.appendChild(s)
    })
    return placesPromise
}

// Progress is kept in memory only: it survives moving between pages on the site,
// and is wiped by a refresh, a closed tab or a new visit. Nothing is written to the browser.
let memoryDraft: any = null
const OLD_STORAGE_KEY = "regen-quote-draft-v1"
/** Picking an option, a day, a time or a contact method fades in instead of snapping. */
const SELECT_FADE =
    "background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.25s ease, color 0.2s ease"
/** Saved with each booking next to the agreement's words. Change it when the Terms change. */
const AGREEMENT_VERSION = "2026-12-08"
const BLANK = {
    step: 1,
    year: "",
    make: "",
    model: "",
    service: "",
    condition: "",
    name: "",
    phone: "",
    email: "",
    address: "",
    contactMethod: "", // "text" | "call" | "email"
    date: "", // YYYY-MM-DD in the business time zone
    slot: "", // ISO start of the picked time
    tried1: false,
    tried4: false, // schedule step
    tried5: false, // contact step
    agree: false, // the booking agreement box on the last step
}

// ─────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────
export default function RegenQuoteForm(props: any) {
    const {
        colors,
        borderColors,
        sizes,
        pricing,
        text,
        labels,
        textCase,
        behavior,
        stepNumberFont,
        stepLabelFont,
        backFont,
        titleFont,
        subtitleFont,
        labelFont,
        inputFont,
        optionTitleFont,
        optionHintFont,
        priceFont,
        badgeFont,
        totalLabelFont,
        buttonFont,
        noteFont,
        agreementFont,
        suggestionFont,
        suggestionHintFont,
        addressDropdown,
        mobile,
        vehicleBar,
        doneSummary,
        placeholderStyle,
        backButton,
        bottomBackFont,
        donePriceFont,
        doneButton,
        doneButtonFont,
        vehicleNameFont,
        vehicleCaptionFont,
        canvasStep,
        previewVehicle,
        previewDropdown,
        submitUrl,
        termsUrl,
        cancellationUrl,
        googleApiKey,
        onSubmit,
        crm,
        scheduling,
        scheduleText,
        dayFont,
        slotFont,
        scheduleLabelFont,
        source,
        authToken,
        onReview,
        clearLabel,
        clearConfirmLabel,
    } = props
    const conn = React.useMemo(
        () => resolveConnection(crmSettings(crm)),
        [crm?.url, crm?.key, crm?.mode]
    )
    const sc = { ...DEFAULT_SCHEDULING, ...(scheduling || {}) }
    const tz = safeTz(sc.timezone)
    const st = withoutRetired(DEFAULT_SCHEDULE_TEXT, scheduleText, RETIRED_SCHEDULE_TEXT)
    const c = { ...DEFAULT_COLORS, ...(colors || {}), ...(borderColors || {}) }
    const r = { ...DEFAULT_MOBILE, ...(mobile || {}) }
    // Measure the form's own width so it adapts wherever it's placed (any breakpoint, any container)
    const rootRef = React.useRef<HTMLDivElement | null>(null)
    const [width, setWidth] = React.useState(0)
    React.useEffect(() => {
        const el = rootRef.current
        if (!el || typeof ResizeObserver === "undefined") return
        const ro = new ResizeObserver((entries) => {
            const w = Math.round(entries[0].contentRect.width)
            setWidth((prev) => (prev === w ? prev : w))
        })
        ro.observe(el)
        return () => ro.disconnect()
    }, [])
    const compact = width > 0 && width < r.breakpoint
    const z0 = { ...DEFAULT_SIZES, ...(sizes || {}) }
    const z = compact
        ? {
              ...z0,
              padding: r.padding,
              stepBox: r.stepBox,
              iconBox: r.iconBox,
              optionHeight: r.optionHeight,
              optionPaddingX: r.optionPadding,
              inputHeight: r.inputHeight,
              sectionGap: Math.min(z0.sectionGap, r.sectionGap),
          }
        : z0
    const side = (v: number) =>
        typeof v === "number" && v >= 0 ? v : r.padding
    const cardPadding = compact
        ? `${side(r.paddingTop)}px ${side(r.paddingRight)}px ${side(r.paddingBottom)}px ${side(r.paddingLeft)}px`
        : z.padding
    const sH = compact ? r.headingScale : 1
    const sT = compact ? r.textScale : 1
    const sP = compact ? r.priceScale : 1
    const p = { ...DEFAULT_PRICING, ...(pricing || {}) }
    const t = withoutRetired(DEFAULT_TEXT, text, RETIRED_TEXT)
    const L = { ...DEFAULT_LABELS, ...(labels || {}) }
    const tc = { ...DEFAULT_CASE, ...(textCase || {}) }
    const b = { ...DEFAULT_BEHAVIOR, ...(behavior || {}) }
    const dd = { ...DEFAULT_DROPDOWN, ...(addressDropdown || {}) }
    const vb = { ...DEFAULT_VEHICLE_BAR, ...(vehicleBar || {}) }
    const ds = withoutRetired(
        DEFAULT_DONE_SUMMARY,
        doneSummary,
        RETIRED_DONE_SUMMARY
    )
    const ph = { ...DEFAULT_PLACEHOLDER, ...(placeholderStyle || {}) }
    const bb = { ...DEFAULT_BACK_BUTTON, ...(backButton || {}) }
    const db = { ...DEFAULT_DONE_BUTTON, ...(doneButton || {}) }
    const backAtBottom = bb.position === "bottom"
    // Step 1 has nothing to go back to, so the bottom Back button isn't rendered there at all
    const showBottomBackFor = (st: number) => backAtBottom && st > 1
    const onCanvas =
        typeof RenderTarget !== "undefined" &&
        RenderTarget.current() === RenderTarget.canvas

    const rawId = React.useId ? React.useId() : "rq"
    const scope = "rq" + String(rawId).replace(/[^a-zA-Z0-9]/g, "")
    // The service address field keeps the browser's own saved-address list out of the way,
    // so only the Google suggestions show. A fresh name each visit gives the browser no
    // past entries to offer ("search" in it also keeps Safari's contact AutoFill off).
    const addrFieldName = React.useMemo(
        () => "search-place-" + Math.random().toString(36).slice(2, 10),
        []
    )
    // Chrome and Edge ignore autocomplete="off" (and unknown values) on address fields and
    // cover the Google list with their saved addresses. On a plain text field they leave
    // "new-password" alone, so that's what they get. Safari and Firefox keep "off": Safari
    // would offer a strong password for "new-password".
    const addrAutofill = React.useMemo(() => {
        if (typeof navigator === "undefined") return "off"
        const ua = navigator.userAgent || ""
        const apple = /iPhone|iPad|iPod/.test(ua)
        return /Chrome\/|Chromium\/|Edg\//.test(ua) && !apple ? "new-password" : "off"
    }, [])

    const [s, setS] = React.useState<any>(BLANK)
    const stepRefs = React.useRef<Record<number, HTMLDivElement | null>>({})
    const formRef = React.useRef<HTMLFormElement | null>(null)
    const trapRef = React.useRef<HTMLInputElement | null>(null)
    const [fileName, setFileName] = React.useState("")
    const fileRef = React.useRef<File | null>(null)
    const [done, setDone] = React.useState(false)
    const [sending, setSending] = React.useState(false)
    const [sendError, setSendError] = React.useState("")
    const set = (patch: any) => setS((prev: any) => ({ ...prev, ...patch }))

    // ── remember progress while the site is open (cleared on refresh) ──
    React.useEffect(() => {
        // Remove anything older versions of this form saved in the browser
        try {
            window.localStorage.removeItem(OLD_STORAGE_KEY)
        } catch (e) {}
        if (!b.rememberProgress || onCanvas || !memoryDraft) return
        // A remembered time may have been booked since: keep the day, pick the time again.
        setS({
            ...BLANK,
            ...memoryDraft,
            slot: "",
            step: Math.min(memoryDraft.step || 1, 4),
            agree: false,
            tried1: false,
            tried4: false,
            tried5: false,
        })
    }, [b.rememberProgress])
    React.useEffect(() => {
        if (!b.rememberProgress || done || onCanvas) return
        memoryDraft = s
    }, [s, done, b.rememberProgress])

    // ── validation ──
    const yr = parseInt(s.year, 10)
    const maxYear = new Date().getFullYear() + 1
    const v = {
        year:
            /^\d{4}$/.test(String(s.year).trim()) &&
            yr >= 1950 &&
            yr <= maxYear,
        make: clean(s.make).length >= 2,
        model: clean(s.model).length >= 1,
        name: clean(s.name).split(" ").length >= 2,
        phone: phoneDigits(s.phone).length === 10,
        email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s.email).trim()),
        address: clean(s.address).length >= 6,
        contactMethod: ["text", "call", "email"].includes(s.contactMethod),
        agree: !!s.agree,
    }
    const step1ok = v.year && v.make && v.model
    const step5ok =
        v.name && v.phone && v.email && v.address && v.contactMethod && v.agree

    // ── pricing ──
    const pv = clean(previewVehicle ?? "2012 Toyota Prius").split(" ")
    const pvHasYear = /^\d{4}$/.test(pv[0] || "")
    const usePreview = onCanvas && !s.make && !s.model
    const vYear = usePreview ? (pvHasYear ? pv[0] : "") : s.year
    const vMake = usePreview ? pv[pvHasYear ? 1 : 0] || "" : s.make
    const vModel = usePreview ? pv.slice(pvHasYear ? 2 : 1).join(" ") : s.model
    const tier = vehicleTier(vMake, vModel)
    const base = tier === "premium" ? p.premiumPrice : p.standardPrice
    const total = base + (s.service === "headfog" ? p.fogPrice : 0)
    // The booking agreement, with the client's own total in it.
    const agreementWords = String(t.agreementText || DEFAULT_TEXT.agreementText).replace(
        /\{total\}/g,
        `$${total}`
    )
    const vehicleLabel = [clean(vYear), clean(vMake), clean(vModel)]
        .filter(Boolean)
        .join(" ")
    const doneWhenRef = React.useRef("")
    const contactVerbRef = React.useRef("")
    const fillTokens = (str: string) =>
        String(str || "")
            .replace(/\{total\}/g, `$${total}`)
            .replace(/\{base\}/g, `$${base}`)
            .replace(/\{vehicle\}/g, vehicleLabel || "vehicle")
            .replace(/\{when\}/g, doneWhenRef.current || "your chosen time")
            .replace(/\{contact\}/g, contactVerbRef.current || "contact")
    const tierLabel =
        tier === "premium" ? t.premiumTierLabel : t.standardTierLabel

    const services = [
        {
            id: "head",
            label: L.service1Title,
            hint: L.service1Hint,
            price: `$${base}`,
            icon: ICON.headlight,
            plus: false,
        },
        {
            id: "headfog",
            label: L.service2Title,
            hint: L.service2Hint
                .replace("{base}", `$${base}`)
                .replace("{fog}", `$${p.fogPrice}`),
            price: `$${base + p.fogPrice}`,
            icon: ICON.headlight,
            plus: true,
        },
    ]
    const conditions = [
        {
            id: "hazy",
            label: L.condition1Title,
            hint: L.condition1Hint,
            icon: ICON.haze,
        },
        {
            id: "cloudy",
            label: L.condition2Title,
            hint: L.condition2Hint,
            icon: ICON.cloud,
        },
        {
            id: "severe",
            label: L.condition3Title,
            hint: L.condition3Hint,
            icon: ICON.warn,
        },
    ]
    const titles = [
        t.step1Title,
        t.step2Title,
        t.step3Title,
        st.title,
        t.step4Title,
    ]
    const subtitles = [
        t.step1Subtitle,
        t.step2Subtitle,
        t.step3Subtitle,
        st.subtitle,
        t.step4Subtitle,
    ]
    const STEPS = 5
    const pickedStep = String(canvasStep ?? b.canvasStep ?? "1")
    const previewStep = onCanvas ? Number(pickedStep) || 0 : 0
    const step = previewStep ? Math.min(previewStep, STEPS) : s.step
    const showDone = onCanvas ? pickedStep === "done" : done

    // ── fit the screen: the card is never taller than the window (minus the site header) ──
    const fitScreen = b.fitScreen ?? DEFAULT_BEHAVIOR.fitScreen
    const maxH = Math.max(360, Number(b.maxHeight ?? DEFAULT_BEHAVIOR.maxHeight) || DEFAULT_BEHAVIOR.maxHeight)
    const screenGap = Math.max(0, Number(b.scrollOffset ?? DEFAULT_BEHAVIOR.scrollOffset) || 0) + 24
    const capFor = (vh: string) =>
        `max(${Math.min(440, maxH)}px, min(${maxH}px, calc(${vh} - ${screenGap}px)))`
    // --rq-max-h lets a page that holds the form (the CRM's sheet) set the height itself.
    const fitCss = !fitScreen
        ? ""
        : onCanvas
          ? `.${scope} { max-height: var(--rq-max-h, ${maxH}px); }`
          : `.${scope} { max-height: var(--rq-max-h, ${capFor("100vh")}); }
             @supports (height: 100svh) { .${scope} { max-height: var(--rq-max-h, ${capFor("100svh")}); } }`
    const bodyRef = React.useRef<HTMLDivElement | null>(null)
    // The step on screen; its content scrolls when it's taller than the card.
    const stepNow = React.useRef(step)
    stepNow.current = step
    const activeLayer = () => stepRefs.current[stepNow.current] || null
    // A soft fade at the bottom while there's more of the step below.
    const checkBodyMore = () => {
        const box = bodyRef.current
        if (!box) return
        for (const el of Array.from(box.children) as HTMLElement[]) {
            const more = el === activeLayer() && el.scrollHeight - el.scrollTop - el.clientHeight > 4
            if ((el.dataset.more === "true") !== more) el.dataset.more = more ? "true" : "false"
        }
    }
    // Each step starts at its top.
    React.useEffect(() => {
        const el = activeLayer()
        if (el) el.scrollTop = 0
        checkBodyMore()
    }, [step, showDone])
    React.useEffect(() => {
        const el = bodyRef.current
        if (!el || typeof ResizeObserver === "undefined") return
        const ro = new ResizeObserver(() => checkBodyMore())
        ro.observe(el)
        for (const layerEl of Array.from(el.children)) {
            ro.observe(layerEl)
            for (const part of Array.from(layerEl.children)) ro.observe(part)
        }
        return () => ro.disconnect()
    }, [])

    // ── scheduling (step 4) ──
    // Live times need a connected backend. Until then, start times come from the panel's hours.
    const daysAhead = Math.max(3, Math.min(60, Math.round(Number(sc.daysAhead) || 21)))
    const fog = s.service === "headfog"
    const hours = hoursFrom(sc)
    const hoursKey = `${hours.days.join("")}|${hours.first}|${hours.last}|${hours.interval}|${hours.noticeMinutes}`
    const liveTimes = conn.kind !== "none"
    const availKey = `${conn.kind}|${conn.base}|${tier}|${fog ? 1 : 0}|${daysAhead}|${tz}`
    const [availState, setAvail] = React.useState<AvailT>({
        key: "",
        state: "idle",
        days: [],
        at: 0,
    })
    const [availNonce, setAvailNonce] = React.useState(0)
    const availReq = React.useRef("")
    const today = todayInTz(tz)
    const hourDays = React.useMemo(
        () => hoursDays(today, daysAhead, tier === "premium", fog, tz, hours),
        [today, daysAhead, tier, fog, tz, hoursKey]
    )
    const liveMode = liveTimes && !onCanvas
    React.useEffect(() => {
        if (!liveMode) return
        // Load once the visitor is close to the schedule step; refresh if it's 2+ minutes old.
        if (s.step < 3 && !previewStep) return
        const fresh =
            availState.key === availKey &&
            (availState.state === "loading" ||
                (availState.state === "ready" &&
                    Date.now() - availState.at < 120000))
        if (fresh) return
        const token = `${availKey}#${availNonce}#${Date.now()}`
        availReq.current = token
        setAvail((a) => ({ ...a, key: availKey, state: "loading" }))
        fetchAvailability(conn, today, daysAhead, tier, fog, authToken)
            .then((list) => {
                if (availReq.current === token)
                    setAvail({
                        key: availKey,
                        state: "ready",
                        days: list,
                        at: Date.now(),
                    })
            })
            .catch(() => {
                if (availReq.current === token)
                    setAvail((a) => ({
                        key: availKey,
                        state: "error",
                        days: a.key === availKey ? a.days : [],
                        at: Date.now(),
                    }))
            })
    }, [availKey, s.step === 4, s.step >= 3, availNonce, liveMode])

    // While a refresh runs, the last good list stays on screen.
    const haveLive =
        liveMode && availState.key === availKey && availState.days.length > 0
    // Not connected (or live openings failed to load): times come from the panel's hours.
    const schedState: AvailT["state"] = !liveMode
        ? "offline"
        : haveLive
          ? "ready"
          : availState.key === availKey && availState.state === "error"
            ? "error"
            : "loading"
    const days: DayT[] = haveLive
        ? availState.days
        : schedState === "loading"
          ? []
          : hourDays
    const dayUsable = (d: DayT) => d.status === "open"
    const firstUsable = days.find(dayUsable)
    const selDay =
        days.find((d) => d.date === s.date && dayUsable(d)) || firstUsable
    const daySlots = selDay ? selDay.slots : []
    // On the canvas, show something picked so the selected style can be designed.
    const pickedSlot = s.slot || (onCanvas ? daySlots[0]?.start || "" : "")
    const slotOk = !!pickedSlot && daySlots.some((x) => x.start === pickedSlot)
    const step4ok = slotOk
    const partLabel = (w: PartId) => (w === "morning" ? st.morning : st.afternoon)
    const whenText = !selDay
        ? ""
        : slotOk
          ? `${dateParts(selDay.date).long} ${st.atWord} ${timeLabel(pickedSlot, tz)}`
          : dateParts(selDay.date).long
    const [scheduleNotice, setScheduleNotice] = React.useState("")

    const canNext =
        step === 1 ||
        step === STEPS ||
        (step === 2 && !!s.service) ||
        (step === 3 && !!s.condition) ||
        (step === 4 && step4ok)

    // ── address autocomplete (Google Places) ──
    const [suggState, setSugg] = React.useState<any[]>([])
    const [addrOpen, setAddrOpen] = React.useState(false)
    const [active, setActive] = React.useState(-1)
    const tokenRef = React.useRef<any>(null)
    const placesRef = React.useRef<any>(null)
    const debounceRef = React.useRef<any>(null)
    const previewSugg = [
        {
            full: "123 Strawberry Lane, San Ramon, CA, USA",
            main: "123 Strawberry Lane",
            sub: "San Ramon, CA, USA",
        },
        {
            full: "123 Strawberry Ct, Danville, CA, USA",
            main: "123 Strawberry Ct",
            sub: "Danville, CA, USA",
        },
        {
            full: "123 Strawberry Hill Rd, Pleasanton, CA, USA",
            main: "123 Strawberry Hill Rd",
            sub: "Pleasanton, CA, USA",
        },
    ]
    const ddLayout =
        compact && dd.mobileLayout !== "same" ? dd.mobileLayout : dd.layout
    const ddStacked = ddLayout === "stacked"
    const dropdownPreview = onCanvas && !!(previewDropdown ?? b.previewDropdown)
    const sugg = dropdownPreview ? previewSugg : suggState
    const showSugg = dropdownPreview || (addrOpen && sugg.length > 0)
    // Address suggestions open under the field: bring them into the form's scroll view.
    React.useEffect(() => {
        if (!showSugg || onCanvas) return
        const box = activeLayer()
        const list = box?.querySelector('[role="listbox"]') as HTMLElement | null
        if (!list || !box) return
        const over = list.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom
        if (over > 0) box.scrollBy({ top: over + 8, behavior: "smooth" })
    }, [showSugg, sugg.length])
    React.useEffect(
        () => () => {
            if (debounceRef.current) clearTimeout(debounceRef.current)
        },
        []
    )

    React.useEffect(() => {
        if (!googleApiKey) return
        loadPlaces(googleApiKey)
            .then((lib) => {
                placesRef.current = lib
            })
            .catch(() => {})
    }, [googleApiKey])

    function queryAddress(q: string) {
        if (debounceRef.current) clearTimeout(debounceRef.current)
        if (!googleApiKey || clean(q).length < 3) {
            setSugg([])
            return
        }
        debounceRef.current = setTimeout(async () => {
            try {
                const lib =
                    placesRef.current || (await loadPlaces(googleApiKey))
                placesRef.current = lib
                if (!tokenRef.current)
                    tokenRef.current = new lib.AutocompleteSessionToken()
                const { suggestions } =
                    await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions(
                        {
                            input: q,
                            sessionToken: tokenRef.current,
                            includedRegionCodes: ["us"],
                            locationBias: {
                                center: { lat: b.biasLat, lng: b.biasLng },
                                radius: 40000,
                            },
                        }
                    )
                const list = (suggestions || [])
                    .map((x: any) => x.placePrediction)
                    .filter(Boolean)
                    .slice(0, Math.max(1, Number(dd.maxResults) || 4))
                    .map((pp: any) => ({
                        full: pp.text?.toString?.() || "",
                        main:
                            pp.mainText?.toString?.() ||
                            pp.text?.toString?.() ||
                            "",
                        sub: pp.secondaryText?.toString?.() || "",
                    }))
                setSugg(list)
                setActive(-1)
            } catch (e) {
                setSugg([])
            }
        }, 220)
    }
    function pickAddress(full: string) {
        set({ address: full })
        setSugg([])
        setAddrOpen(false)
        tokenRef.current = null
    }
    function onAddrKey(e: React.KeyboardEvent) {
        if (!addrOpen || !sugg.length) return
        if (e.key === "Enter" && active < 0) {
            // Enter with the list open picks the top suggestion
            e.preventDefault()
            pickAddress(sugg[0].full)
            return
        }
        if (e.key === "ArrowDown") {
            e.preventDefault()
            setActive((a) => Math.min(sugg.length - 1, a + 1))
        } else if (e.key === "ArrowUp") {
            e.preventDefault()
            setActive((a) => Math.max(0, a - 1))
        } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault()
            pickAddress(sugg[active].full)
        } else if (e.key === "Escape") {
            setAddrOpen(false)
        }
    }

    // ── navigation + submit ──
    const busyRef = React.useRef(false)
    function focusFirstInvalid() {
        requestAnimationFrame(() => {
            const layer = stepRefs.current[step]
            const el = layer?.querySelector(
                '[aria-invalid="true"]'
            ) as HTMLElement | null
            el?.focus()
        })
    }
    const lastStepChange = React.useRef(0)
    React.useEffect(() => {
        lastStepChange.current = Date.now()
    }, [s.step])
    async function next() {
        if (busyRef.current || sending || showDone || previewStep) return
        // Ignore a double-tap: one tap = one step
        if (Date.now() - lastStepChange.current < 350) return
        if (step === 1) {
            if (!step1ok) {
                set({ tried1: true })
                focusFirstInvalid()
                return
            }
            setS((prev: any) => ({ ...prev, step: 2, tried1: false }))
            return
        }
        if (step === 2 || step === 3) {
            if (canNext)
                setS((prev: any) => ({
                    ...prev,
                    step: Math.min(STEPS, prev.step + 1),
                }))
            return
        }
        if (step === 4) {
            if (!step4ok) {
                set({ tried4: true })
                return
            }
            setScheduleNotice("")
            // Remember exactly what was shown as picked (the first open day may have been implied)
            setS((prev: any) => ({
                ...prev,
                date: selDay ? selDay.date : prev.date,
                slot: pickedSlot,
                step: STEPS,
                tried4: false,
            }))
            return
        }
        if (!step5ok || !step4ok) {
            if (!step4ok) {
                setS((prev: any) => ({ ...prev, step: 4, tried4: true }))
                return
            }
            set({ tried5: true })
            focusFirstInvalid()
            return
        }
        // The CRM picks who's going before it saves (a slide bar books it as confirmed).
        if (onReview) {
            const picked = daySlots.find((x: any) => x.start === s.slot)
            const dur = picked
                ? Math.round((Date.parse(picked.end) - Date.parse(picked.start)) / 60000)
                : 0
            onReview(
                {
                    slotStart: s.slot,
                    minutes:
                        dur > 0
                            ? dur
                            : (tier === "premium" ? JOB_MINUTES.premium : JOB_MINUTES.standard) +
                              (fog ? JOB_MINUTES.fog : 0),
                    when: whenText,
                    name: clean(s.name),
                    email: clean(s.email),
                    vehicle: vehicleLabel,
                },
                (extra: Record<string, unknown>) => submit(extra)
            )
            return
        }
        busyRef.current = true
        try {
            await submit()
        } finally {
            busyRef.current = false
        }
    }
    function back() {
        if (sending || previewStep) return
        setAddrOpen(false)
        setSendError("")
        setS((prev: any) => ({
            ...prev,
            step: Math.max(1, prev.step - 1),
            tried1: false,
            tried4: false,
            tried5: false,
        }))
    }
    /** Enter / Return jumps to the next field in the step, and continues from the last one. */
    function onFormKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
        if (e.key !== "Enter" || e.defaultPrevented) return
        const target = e.target as HTMLInputElement
        if (target.tagName !== "INPUT" || target.type === "file") return
        e.preventDefault()
        const layer = stepRefs.current[step]
        if (!layer) return
        const inputs = Array.from(
            layer.querySelectorAll("input:not([type=file])")
        ) as HTMLInputElement[]
        const i = inputs.indexOf(target)
        if (i >= 0 && i < inputs.length - 1) inputs[i + 1].focus()
        else {
            target.blur()
            next()
        }
    }
    // When the step changes, drop focus from fields that just got hidden (also closes the phone keyboard)
    React.useEffect(() => {
        if (typeof document === "undefined") return
        const a = document.activeElement as HTMLElement | null
        if (!a || !formRef.current?.contains(a)) return
        const layer = stepRefs.current[step]
        if (layer && !layer.contains(a)) a.blur()
    }, [step])
    const [result, setResult] = React.useState<BookingResult | null>(null)
    const requestIdRef = React.useRef("")
    // A new step (or the done screen) starts at the top of the form. If its top is above the
    // screen, or under a fixed site header, scroll back up to it. Checked again once the phone
    // keyboard has closed, because closing it can cut a smooth scroll short.
    const stepScrollReady = React.useRef(false)
    const scrollToFormTop = (smooth: boolean) => {
        const el = rootRef.current
        if (!el || typeof window === "undefined") return
        let box: HTMLElement | null = el.parentElement
        while (box && box !== document.body && box !== document.documentElement) {
            const oy = getComputedStyle(box).overflowY
            if (/(auto|scroll|overlay)/.test(oy) && box.scrollHeight > box.clientHeight + 1)
                break
            box = box.parentElement
        }
        const inBox = !!box && box !== document.body && box !== document.documentElement
        const top = el.getBoundingClientRect().top
        if (inBox) {
            const b0 = box!.getBoundingClientRect().top
            const pad = parseFloat(getComputedStyle(box!).paddingTop) || 0
            const delta = top - (b0 + pad)
            if (delta < -1)
                box!.scrollTo({
                    top: Math.max(0, box!.scrollTop + delta),
                    behavior: smooth ? "smooth" : "auto",
                })
            return
        }
        const offset = Math.max(0, Number(b.scrollOffset) || 0)
        if (top < offset - 1)
            window.scrollTo({
                top: Math.max(0, window.scrollY + top - offset),
                behavior: smooth ? "smooth" : "auto",
            })
    }
    React.useEffect(() => {
        if (!stepScrollReady.current) {
            stepScrollReady.current = true
            return
        }
        if (onCanvas || typeof window === "undefined") return
        const raf = window.requestAnimationFrame(() => scrollToFormTop(true))
        const again = window.setTimeout(() => scrollToFormTop(true), 450)
        return () => {
            window.cancelAnimationFrame(raf)
            window.clearTimeout(again)
        }
    }, [s.step, done])
    function finishSend(res: BookingResult) {
        setResult(res)
        if (onSubmit) onSubmit(res)
        memoryDraft = null
        requestIdRef.current = ""
        setDone(true)
    }
    /** Sends the booking. Resolves to the result (the CRM's review step waits on it). */
    async function submit(extra?: Record<string, unknown>): Promise<BookingResult> {
        setSending(true)
        setSendError("")
        setScheduleNotice("")
        // One id per booking attempt: if a retry repeats a request that already landed,
        // the CRM returns the first booking instead of making a second one.
        if (!requestIdRef.current) requestIdRef.current = newRequestId()
        const serviceLabel =
            s.service === "headfog" ? L.service2Title : L.service1Title
        const conditionLabel = (
            conditions.find((x) => x.id === s.condition) || { label: "" }
        ).label
        const contactLabel =
            (
                {
                    text: L.contactText,
                    call: L.contactCall,
                    email: L.contactEmail,
                } as any
            )[s.contactMethod] || ""
        const booking = {
            requestId: requestIdRef.current,
            source: source === "crm" ? "crm" : "website",
            vehicle: {
                year: clean(s.year),
                make: clean(s.make),
                model: clean(s.model),
                label: vehicleLabel,
                tier,
                tierLabel,
            },
            service: s.service,
            serviceLabel,
            condition: s.condition,
            conditionLabel,
            priceCents: Math.round(total * 100),
            schedule: {
                slotStart: s.slot,
                date: selDay ? selDay.date : s.date,
                timezone: tz,
                label: whenText,
            },
            contact: {
                name: clean(s.name),
                phone: formatPhone(s.phone),
                email: clean(s.email),
                address: clean(s.address),
                preferred: s.contactMethod,
            },
            // What the client agreed to on the last step, word for word, with their total.
            agreement: {
                accepted: true,
                text: agreementWords,
                version: AGREEMENT_VERSION,
                totalCents: Math.round(total * 100),
            },
            ...(extra || {}),
        }
        // Flat copy for Google Sheets / Formspree / Zapier: one column per field.
        const payload: Record<string, string> = {
            year: clean(s.year),
            make: clean(s.make),
            model: clean(s.model),
            vehicle: vehicleLabel,
            tier: tierLabel,
            service: serviceLabel,
            condition: conditionLabel,
            price: `$${total}`,
            agreement: agreementWords,
            name: clean(s.name),
            phone: formatPhone(s.phone),
            email: clean(s.email),
            address: clean(s.address),
            preferredContact: contactLabel,
            appointment: whenText,
            appointmentStatus: conn.kind === "none" ? "To confirm" : "Booked",
            slotStart: s.slot,
            appointmentDate: selDay ? selDay.date : s.date,
            requestId: requestIdRef.current,
            source: booking.source,
            _subject: `New booking: ${vehicleLabel} ($${total}), ${whenText}`,
        }
        // No backend: the customer's chosen time is sent on, to be confirmed by hand.
        const fallbackStatus = "requested"
        try {
            // A bot filled the hidden field: act as if it went through, send nothing.
            if (trapRef.current && trapRef.current.value) {
                const r: BookingResult = { ok: true, status: fallbackStatus, demo: true }
                finishSend(r)
                return r
            }
            // Nowhere to send it: only fine on the Framer canvas. On the site, say it failed
            // instead of showing "You're booked" for a booking nobody will see.
            if (conn.kind === "none" && !submitUrl && !onCanvas)
                throw new Error("not_connected")
            let res: BookingResult = {
                ok: true,
                status: fallbackStatus,
                demo: conn.kind === "none",
            }
            // Customers outside the service area can't book online: they text for a quote.
            // (The team books anyone from the CRM.)
            const outside = (area: AreaCheck | null) => {
                const cities = area?.cities?.length ? listWords(area.cities) : "our area"
                const phone = phoneText(area?.phone || "") || "us"
                setSendError(
                    t.outOfAreaMessage.replace(/\{cities\}/g, cities).replace(/\{phone\}/g, phone)
                )
                return { ok: false, error: "out_of_area" } as BookingResult
            }
            if (conn.kind === "supabase" && !authToken) {
                const area = await checkArea(conn, clean(s.address))
                if (area && !area.ok) return outside(area)
            }
            if (conn.kind !== "none") {
                res = await sendToCrm(conn, booking, fileRef.current, authToken)
                if (!res.ok) {
                    if (res.error === "slot_taken") {
                        // Someone else just took it: back to step 4 with fresh times.
                        requestIdRef.current = ""
                        setScheduleNotice(st.slotTaken)
                        setS((prev: any) => ({ ...prev, slot: "", step: 4 }))
                        setAvail((a) => ({ ...a, at: 0, state: "idle" }))
                        setAvailNonce((n) => n + 1)
                        return res
                    }
                    if (res.error === "out_of_area")
                        return outside(await checkArea(conn, clean(s.address)))
                    if (extra) {
                        // The review step says what went wrong; the form stays as it was.
                        return res
                    }
                    throw new Error(res.error || "failed")
                }
            }
            if (submitUrl) {
                try {
                    await sendToSubmitUrl(payload)
                } catch (e) {
                    // With a CRM connected the booking is already saved; the copy is a bonus.
                    if (conn.kind === "none") throw e
                }
            }
            const out = { ...res, when: whenText }
            finishSend(out)
            return out
        } catch (e) {
            setSendError(t.sendErrorMessage)
            return { ok: false, error: "failed" }
        } finally {
            setSending(false)
        }
    }
    async function sendToSubmitUrl(payload: Record<string, string>) {
        if (isAppsScript(submitUrl)) {
            const photo = fileRef.current
                ? await shrinkPhoto(fileRef.current)
                : null
            // text/plain + no-cors: the browser sends it without a CORS check.
            // Google's reply can't be read, so only a network failure counts as an error.
            await fetch(submitUrl, {
                method: "POST",
                mode: "no-cors",
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({ ...payload, photo }),
            })
            return
        }
        const fd = new FormData()
        Object.keys(payload).forEach((k) => fd.append(k, payload[k]))
        if (fileRef.current)
            fd.append("photo", fileRef.current, fileRef.current.name)
        const res = await fetch(submitUrl, {
            method: "POST",
            body: fd,
            headers: { Accept: "application/json" },
        })
        if (!res.ok) throw new Error(String(res.status))
    }
    function restart() {
        setSugg([])
        setAddrOpen(false)
        setS(BLANK)
        setResult(null)
        setScheduleNotice("")
        requestIdRef.current = ""
        setAvail((a) => ({ ...a, at: 0, state: "idle" }))
        setFileName("")
        fileRef.current = null
        setDone(false)
        setSendError("")
        const fileInput = formRef.current?.querySelector(
            'input[type="file"]'
        ) as HTMLInputElement | null
        if (fileInput) fileInput.value = ""
    }

    // Optional "Clear form" under the main button (the CRM sets clearLabel; the website doesn't).
    // Two taps: the first asks, the second clears, so a stray tap can't wipe a half-filled form.
    const [clearArmed, setClearArmed] = React.useState(false)
    React.useEffect(() => {
        if (!clearArmed) return
        const t = setTimeout(() => setClearArmed(false), 4000)
        return () => clearTimeout(t)
    }, [clearArmed])
    const pristine =
        !fileName &&
        Object.keys(BLANK).every(
            (k) => JSON.stringify(s[k]) === JSON.stringify((BLANK as any)[k])
        )
    function clearForm() {
        if (pristine) return
        if (!clearArmed) {
            setClearArmed(true)
            return
        }
        setClearArmed(false)
        restart()
        if (typeof window !== "undefined")
            window.requestAnimationFrame(() => scrollToFormTop(true))
    }

    // ── style helpers ──
    const font = (
        f: any,
        fallback: React.CSSProperties,
        scale = 1,
        min = 0
    ): React.CSSProperties => {
        const out: any = { ...fallback, ...(f || {}) }
        if (scale !== 1 || min) {
            const px = parseFloat(String(out.fontSize))
            if (!isNaN(px))
                out.fontSize = `${Math.max(min, Math.round(px * scale * 10) / 10)}px`
        }
        return out
    }
    const tt = (k: keyof typeof DEFAULT_CASE) => (tc[k] || "none") as any
    const inputBorderFor = (ok: boolean, tried: boolean) =>
        !ok && tried ? c.error : c.inputBorder
    // The steps sit side by side in a flex row and each one after the first slides back over
    // the first (negative margin), so they share one spot and the row is as tall as the tallest
    // step. A flex row (not a grid) so every browser, Safari included, sizes them to the card's
    // height when the card has a fixed height: Continue then always stays inside the card.
    const layer = (show: boolean, gap: number, first = false): React.CSSProperties => ({
        flex: "0 0 auto",
        // Only the first step counts toward the card's natural width; the others take its width.
        width: first ? "calc(100% + 6px)" : 0,
        minWidth: "calc(100% + 6px)",
        boxSizing: "border-box",
        visibility: show ? "inherit" : "hidden",
        display: "flex",
        flexDirection: "column",
        gap,
        // Each step scrolls on its own when the card is capped to the screen. The 3px padding
        // keeps focus rings from being cut off, without moving anything.
        minHeight: 0,
        overflowY: show ? "auto" : "hidden",
        overflowX: "hidden",
        padding: 3,
        margin: -3,
        marginLeft: first ? -3 : "calc(-100% - 3px)",
    })

    const fLabel = font(
        labelFont,
        {
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: "0.01em",
            lineHeight: "1.2em",
        },
        sT
    )
    const fInput = font(
        inputFont,
        {
            fontSize: 16,
            fontWeight: 500,
            lineHeight: "1.2em",
        },
        sT,
        16
    )
    const fOptTitle = font(
        optionTitleFont,
        {
            fontSize: 16,
            fontWeight: 700,
            lineHeight: "1.25em",
        },
        sT
    )
    const fOptHint = font(
        optionHintFont,
        {
            fontSize: 13,
            fontWeight: 400,
            lineHeight: "1.4em",
        },
        sT
    )
    // The booking agreement box: its own font, and its own size on phones if set.
    const fAgree = font(
        agreementFont,
        { fontSize: 12, fontWeight: 500, lineHeight: "1.45em" },
        compact && r.agreementSize > 0 ? 1 : sT
    )
    if (compact && r.agreementSize > 0) fAgree.fontSize = `${r.agreementSize}px`
    const agreeBox = compact ? 20 : 22
    const fNote = font(
        noteFont,
        {
            fontSize: 12,
            fontWeight: 500,
            lineHeight: "1.5em",
        },
        sT
    )
    const fBadge = font(
        badgeFont,
        {
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.1em",
            lineHeight: "1.2em",
        },
        sT
    )
    const fPrice = font(
        priceFont,
        {
            fontSize: 32,
            fontWeight: 700,
            lineHeight: "1em",
        },
        sP
    )
    const fBack = font(
        backFont,
        {
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: "0.12em",
            lineHeight: "1em",
        },
        sT
    )

    // Day numbers and times: always capitals (Anton on the site and in the CRM).
    const fDay = {
        ...font(dayFont, { fontSize: 22, fontWeight: 700, lineHeight: "1em" }, sT),
        textTransform: "uppercase" as const,
    }
    const fSlot = {
        ...font(slotFont, { fontSize: 15, fontWeight: 700, lineHeight: "1em" }, sT),
        textTransform: "uppercase" as const,
    }
    const fSched = font(
        scheduleLabelFont,
        {
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: "0.12em",
            lineHeight: "1.2em",
        },
        sT
    )

    // Placeholder: size 0 = same as the Inputs font; shrinks on small screens like other text
    const phSize = ph.fontSize > 0 ? Math.round(ph.fontSize * sT * 10) / 10 : 0
    const placeholderCss = [
        `color: ${c.placeholder}`,
        `opacity: ${ph.opacity}`,
        phSize ? `font-size: ${phSize}px` : "",
        ph.fontWeight !== "same" ? `font-weight: ${ph.fontWeight}` : "",
        ph.letterSpacing !== 0 ? `letter-spacing: ${ph.letterSpacing}em` : "",
        ph.italic ? "font-style: italic" : "",
    ]
        .filter(Boolean)
        .join("; ")

    const inputStyle = (
        borderColor: string,
        extra?: React.CSSProperties
    ): React.CSSProperties => ({
        ...fInput,
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        height: z.inputHeight,
        padding: `0 ${z.inputPaddingX}px`,
        borderRadius: z.radius,
        border: `${z.inputBorderWidth}px solid ${borderColor}`,
        background: c.inputBg,
        color: c.text,
        outline: "none",
        boxShadow: "none",
        WebkitAppearance: "none",
        appearance: "none",
        margin: 0,
        ...extra,
    })
    const labelStyle: React.CSSProperties = {
        ...fLabel,
        textTransform: tt("fieldLabels"),
        color: c.labelText,
        display: "flex",
        flexDirection: "column",
        gap: z.labelGap,
        minWidth: 0,
    }
    const field = (label: string, child: React.ReactNode, required = true) => (
        <label style={labelStyle}>
            <span>
                {label}
                {b.labelColon ? ":" : ""}
                {required && b.showAsterisk ? (
                    <span style={{ color: c.asterisk }}> *</span>
                ) : null}
            </span>
            {child}
        </label>
    )

    const stepHeader = (n: number, layerGap: number) => (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                gap: z.headerGap,
                marginBottom: z.sectionGap - layerGap,
            }}
        >
            <h3
                style={{
                    ...font(
                        titleFont,
                        { fontSize: 34, fontWeight: 700, lineHeight: "1.05em" },
                        sH
                    ),
                    margin: 0,
                    textTransform: tt("title"),
                    color: c.heading,
                }}
            >
                {titles[n - 1]}
            </h3>
            {subtitles[n - 1] ? (
                <p
                    style={{
                        ...font(
                            subtitleFont,
                            {
                                fontSize: 14,
                                fontWeight: 400,
                                lineHeight: "1.5em",
                            },
                            sT
                        ),
                        margin: 0,
                        textTransform: tt("subtitle"),
                        color: c.muted,
                    }}
                >
                    {subtitles[n - 1]}
                </p>
            ) : null}
        </div>
    )

    // ── Vehicle bar (step 2) ──
    const vbLayout =
        compact && vb.mobileLayout !== "same" ? vb.mobileLayout : vb.layout
    const vbRow = vbLayout === "spread"
    const vbCenter = vbLayout === "centered"
    const vbRadius = vb.radius < 0 ? z.radius : vb.radius
    const fVName = font(
        vehicleNameFont,
        {
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: "0.04em",
            lineHeight: "1.2em",
        },
        sT
    )
    const fVCaption = font(
        vehicleCaptionFont,
        {
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: "0.12em",
            lineHeight: "1.2em",
        },
        sT
    )
    const vehicleBarEl = (
        <div
            style={{
                display: "flex",
                flexDirection: vbRow ? "row" : "column",
                flexWrap: vbRow ? "wrap" : "nowrap",
                alignItems: vbRow
                    ? "center"
                    : vbCenter
                      ? "center"
                      : "flex-start",
                justifyContent: vbRow ? "space-between" : "flex-start",
                textAlign: vbCenter ? "center" : "left",
                gap: vb.gap,
                padding: `${compact ? vb.mobilePaddingY : vb.paddingY}px ${compact ? vb.mobilePaddingX : vb.paddingX}px`,
                background: vb.background,
                border:
                    vb.borderWidth > 0
                        ? `${vb.borderWidth}px solid ${vb.border}`
                        : "none",
                borderRadius: vbRadius,
                marginTop: vb.marginTop,
                marginBottom: vb.marginBottom,
                minWidth: 0,
            }}
        >
            <div
                style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: vbCenter ? "center" : "flex-start",
                    gap: vb.captionGap,
                    minWidth: 0,
                    order: vbLayout === "badge-first" ? 2 : 1,
                }}
            >
                {vb.showCaption && vb.captionText ? (
                    <span
                        style={{
                            ...fVCaption,
                            textTransform: tt("vehicleCaption"),
                            color: vb.captionColor,
                        }}
                    >
                        {vb.captionText}
                    </span>
                ) : null}
                {vb.showName ? (
                    <span
                        style={{
                            ...fVName,
                            textTransform: tt("vehicleChip"),
                            color: vb.nameColor,
                            overflowWrap: "anywhere",
                        }}
                    >
                        {vehicleLabel || vb.emptyText}
                    </span>
                ) : null}
            </div>
            {vb.showBadge || vb.showEdit ? (
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: vb.gap,
                        order: vbLayout === "badge-first" ? 1 : 2,
                    }}
                >
                    {vb.showBadge ? (
                        <span
                            style={{
                                ...fBadge,
                                textTransform: tt("tierBadge"),
                                color: vb.badgeText,
                                background: vb.badgeFill,
                                border:
                                    vb.badgeBorderWidth > 0
                                        ? `${vb.badgeBorderWidth}px solid ${vb.badgeBorder}`
                                        : "none",
                                padding: `${vb.badgePaddingY}px ${vb.badgePaddingX}px`,
                                borderRadius: vb.badgeRadius,
                                overflowWrap: "anywhere",
                            }}
                        >
                            {tierLabel}
                        </span>
                    ) : null}
                    {vb.showEdit ? (
                        <button
                            type="button"
                            onClick={() => {
                                if (previewStep) return
                                setS((prev: any) => ({
                                    ...prev,
                                    step: 1,
                                    tried1: false,
                                    tried4: false,
                                    tried5: false,
                                }))
                            }}
                            style={{
                                ...fVCaption,
                                textTransform: tt("vehicleCaption"),
                                color: vb.editColor,
                                background: "none",
                                border: 0,
                                padding: "4px 0",
                                margin: 0,
                                cursor: "pointer",
                                textDecoration: vb.editUnderline
                                    ? "underline"
                                    : "none",
                                textUnderlineOffset: 3,
                            }}
                        >
                            {vb.editText}
                        </button>
                    ) : null}
                </div>
            ) : null}
        </div>
    )

    const option = (
        o: any,
        selected: boolean,
        onPick: () => void,
        showPrice = false
    ) => (
        <button
            key={o.id}
            type="button"
            onClick={onPick}
            aria-pressed={selected}
            style={{
                width: "100%",
                minHeight: z.optionHeight,
                padding: `12px ${z.optionPaddingX}px`,
                boxSizing: "border-box",
                margin: 0,
                borderRadius: z.radius,
                border: `${z.optionBorderWidth}px solid ${selected ? c.optionSelectedBorder : c.optionBorder}`,
                background: selected ? c.selectedBg : c.optionBg,
                boxShadow: selected ? `0 0 22px ${c.glow}` : "none",
                transition: SELECT_FADE,
                color: c.text,
                textAlign: "left",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: compact ? 12 : 16,
                font: "inherit",
            }}
        >
            <span
                style={{
                    position: "relative",
                    width: z.iconBox,
                    height: z.iconBox,
                    flex: `0 0 ${z.iconBox}px`,
                    boxSizing: "border-box",
                    borderRadius: z.radius,
                    background: selected ? c.accent : "transparent",
                    border: selected ? "none" : `1px solid ${c.iconBoxBorder}`,
                    transition: SELECT_FADE,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                }}
            >
                <Icon
                    d={o.icon}
                    size={Math.round(z.iconBox * 0.48)}
                    color={selected ? c.onAccent : c.accent}
                />
                {o.plus ? (
                    <span
                        style={{
                            position: "absolute",
                            top: -7,
                            right: -7,
                            width: 18,
                            height: 18,
                            boxSizing: "border-box",
                            borderRadius: Math.min(z.radius, 4),
                            background: selected ? c.onAccent : c.accent,
                            border: `1px solid ${selected ? c.accent : c.optionBg}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        <Icon
                            d={ICON.plus}
                            size={12}
                            color={selected ? c.accent : c.onAccent}
                            width={3}
                        />
                    </span>
                ) : null}
            </span>
            <span
                style={{
                    flex: "1 1 auto",
                    minWidth: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                }}
            >
                <span
                    style={{
                        ...fOptTitle,
                        textTransform: tt("optionTitles"),
                        color: c.text,
                    }}
                >
                    {o.label}
                </span>
                <span
                    style={{
                        ...fOptHint,
                        textTransform: tt("optionHints"),
                        color: selected ? c.textSoft : c.muted,
                    }}
                >
                    {o.hint}
                </span>
            </span>
            {showPrice ? (
                <span
                    style={{
                        ...fPrice,
                        alignSelf: "center",
                        flex: "0 0 auto",
                        color: selected ? c.accent : c.text,
                    }}
                >
                    {o.price}
                </span>
            ) : null}
        </button>
    )

    // The price shows once the customer has picked their package (step 2), then stays out of
    // the way until the booking is sent (the "You're booked" screen shows it again).
    const showTotal = step === 2 && !!s.service
    const totalText = step === 2 && !s.service ? `$${base}` : `$${total}`
    const buttonLabel = sending
        ? "Sending…"
        : step === STEPS && !onReview
          ? conn.kind !== "none"
              ? st.bookLabel
              : t.submitLabel
          : t.continueLabel
    const buttonEnabled = canNext && !sending
    const buttonText = sending
        ? "Sending…"
        : canNext
          ? buttonLabel
          : step === 4
            ? st.selectTimeLabel
            : t.selectOptionLabel

    // ── schedule step pieces ──
    // (doneWhenRef / contactVerbRef are filled below, before the JSX reads them)
    const stripRef = React.useRef<HTMLDivElement | null>(null)
    React.useEffect(() => {
        // Keep the chosen day in view inside the date strip (without scrolling the page)
        const strip = stripRef.current
        if (step !== 4 || !strip || !selDay) return
        const tile = strip.querySelector(
            `[data-date="${selDay.date}"]`
        ) as HTMLElement | null
        if (!tile) return
        const left = tile.offsetLeft - strip.offsetLeft
        if (
            left < strip.scrollLeft ||
            left + tile.offsetWidth > strip.scrollLeft + strip.clientWidth
        )
            strip.scrollLeft = Math.max(0, left - 8)
    }, [step, selDay?.date, days.length])
    const scrollStrip = (dir: number) => {
        const strip = stripRef.current
        if (!strip) return
        strip.scrollBy({
            left: dir * Math.max(120, strip.clientWidth * 0.8),
            behavior: "smooth",
        })
    }
    const tileW = compact ? 58 : 66
    const statusText = (d: DayT) =>
        d.status === "closed"
            ? st.closedWord
            : d.status === "full"
              ? st.fullWord
              : `${d.slots.length} ${st.openWord}`
    const slotGroups = (["morning", "afternoon"] as const).map((id) => ({
        id,
        slots: daySlots.filter((x) => partOf(minutesOfDay(x.start, tz)) === id),
    }))
    const schedNote =
        scheduleNotice ||
        (schedState === "error" ? st.loadError : "") ||
        (s.tried4 && !step4ok ? st.selectTimeLabel : "")
    const squareBtn: React.CSSProperties = {
        width: 32,
        height: 32,
        flex: "0 0 32px",
        boxSizing: "border-box",
        borderRadius: z.radius,
        border: `1px solid ${c.iconBoxBorder}`,
        background: "transparent",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        padding: 0,
        margin: 0,
    }
    const pickBtn = (
        selected: boolean,
        enabled: boolean,
        extra?: React.CSSProperties
    ): React.CSSProperties => ({
        boxSizing: "border-box",
        margin: 0,
        borderRadius: z.radius,
        border: `${z.optionBorderWidth}px solid ${selected ? c.optionSelectedBorder : c.optionBorder}`,
        background: selected ? c.accent : c.optionBg,
        color: selected ? c.onAccent : enabled ? c.text : c.disabledText,
        opacity: enabled ? 1 : 0.5,
        cursor: enabled ? "pointer" : "not-allowed",
        boxShadow: selected ? `0 0 18px ${c.glow}` : "none",
        transition: SELECT_FADE,
        font: "inherit",
        ...extra,
    })
    const contactMethods = [
        { id: "text", label: L.contactText },
        { id: "call", label: L.contactCall },
        { id: "email", label: L.contactEmail },
    ]
    const contactBad = s.tried5 && !v.contactMethod
    const doneBooked = result
        ? result.status === "scheduled"
        : showDone && onCanvas
    const contactVerb =
        ({ text: "text", call: "call", email: "email" } as any)[
            s.contactMethod
        ] || "contact"
    const doneWhen =
        whenText || (onCanvas ? `${dateParts(today).long} ${st.atWord} 9:00 AM` : "")
    doneWhenRef.current = doneWhen
    contactVerbRef.current = contactVerb

    return (
        <div
            ref={rootRef}
            className={`${scope} rq-form`}
            style={{
                width: "100%",
                // Fills a fixed height set on the canvas: the steps stay at the top, the price
                // and buttons at the bottom, and the step's own content scrolls in between.
                // With Fit height, it's as tall as the tallest step.
                height: "100%",
                boxSizing: "border-box",
                position: "relative",
                display: "flex",
                flexDirection: "column",
                background: c.background,
                border: `${z.cardBorderWidth}px solid ${c.cardBorder}`,
                borderRadius: z.radius,
                padding: cardPadding,
                color: c.text,
                fontFamily: (fInput as any).fontFamily,
                ...props.style,
            }}
        >
            <style>{`
                .${scope} input:focus, .${scope} input:focus-visible { outline: none !important; box-shadow: none !important; border-color: ${c.focusBorder} !important; }
                .${scope} input::placeholder { ${placeholderCss}; }
                .${scope} input::-webkit-input-placeholder { ${placeholderCss}; }
                .${scope} button { -webkit-tap-highlight-color: transparent; }
                .${scope} button:focus { outline: none; }
                .${scope} button:focus-visible { outline: 1px solid ${c.focusBorder}; outline-offset: 2px; }
                .${scope} label:focus-within { outline: none; }
                .${scope} .rq-sug:hover, .${scope} .rq-sug[data-active="true"] { background: ${dd.hoverBg} !important; }
                .${scope} .rq-drop:focus-within { border-color: ${c.focusBorder} !important; }
                .${scope} .rq-strip::-webkit-scrollbar { display: none; }
                .${scope} button:disabled { pointer-events: none; }
                ${fitCss}
                .${scope} .rq-body > * { scrollbar-width: thin; scrollbar-color: ${c.divider} transparent; }
                .${scope} .rq-body > * > * { flex-shrink: 0; }
                .${scope} .rq-body > *::-webkit-scrollbar { width: 6px; }
                .${scope} .rq-body > *::-webkit-scrollbar-thumb { background: ${c.divider}; border-radius: 3px; }
                .${scope} .rq-body > [data-more="true"] { -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent); }
            `}</style>

            {/* A real <form> lets browsers autofill name, phone, email and address. */}
            <form
                ref={formRef}
                autoComplete="on"
                noValidate
                onKeyDown={onFormKeyDown}
                onSubmit={(e) => {
                    e.preventDefault()
                    next()
                }}
                style={{
                    // The form and the Done screen share one spot (Done slides back over the
                    // form), so the card keeps its height when it switches.
                    display: "flex",
                    alignItems: "stretch",
                    flex: "1 1 auto",
                    minWidth: 0,
                    minHeight: 0,
                    margin: 0,
                }}
            >
                {/* Spam trap: bots reading the page fill it; people never see it. It isn't displayed,
                    so browser autofill (which only fills fields a person could reach) can't fill it
                    and turn a real booking into a silent "spam" one. */}
                <input
                    ref={trapRef}
                    type="text"
                    name="leave_blank_7f3k"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    defaultValue=""
                    style={{ display: "none" }}
                />
                <div
                    style={{
                        flex: "0 0 auto",
                        width: "100%",
                        visibility: showDone ? "hidden" : "inherit",
                        display: "flex",
                        flexDirection: "column",
                        gap: z.sectionGap,
                        minWidth: 0,
                        minHeight: 0,
                    }}
                    aria-hidden={showDone}
                >
                    {/* Stepper */}
                    <div style={{ display: "flex", alignItems: "center", flex: "none" }}>
                        {[1, 2, 3, 4, 5].map((n) => {
                            const isActive = n === step,
                                isDone = n < step,
                                last = n === STEPS
                            return (
                                <div
                                    key={n}
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        flex: last ? "0 0 auto" : "1 1 auto",
                                    }}
                                >
                                    <div
                                        aria-current={
                                            isActive ? "step" : undefined
                                        }
                                        style={{
                                            ...font(
                                                stepNumberFont,
                                                {
                                                    fontSize: 14,
                                                    fontWeight: 700,
                                                    lineHeight: "1em",
                                                },
                                                sT
                                            ),
                                            width: z.stepBox,
                                            height: z.stepBox,
                                            flex: `0 0 ${z.stepBox}px`,
                                            boxSizing: "border-box",
                                            borderRadius: z.radius,
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            background: isActive
                                                ? c.accent
                                                : isDone
                                                  ? "transparent"
                                                  : c.inputBg,
                                            border: isActive
                                                ? "none"
                                                : `1px solid ${isDone ? c.accent : c.stepBoxBorder}`,
                                            color: isActive
                                                ? c.onAccent
                                                : isDone
                                                  ? c.accent
                                                  : c.muted,
                                            boxShadow: isActive
                                                ? `0 0 18px ${c.glow}`
                                                : "none",
                                        }}
                                    >
                                        {isDone ? (
                                            <Icon
                                                d={ICON.check}
                                                size={16}
                                                color={c.accent}
                                                width={2.6}
                                            />
                                        ) : (
                                            n
                                        )}
                                    </div>
                                    {!last && (
                                        <div
                                            style={{
                                                flex: "1 1 auto",
                                                height: z.stepLineThickness,
                                                margin: `0 ${z.stepLineGap}px`,
                                                background:
                                                    n < step
                                                        ? c.stepLineActive
                                                        : c.stepLine,
                                            }}
                                        />
                                    )}
                                </div>
                            )
                        })}
                    </div>

                    {/* Header */}
                    <div
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: z.headerGap,
                            flex: "none",
                        }}
                    >
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 12,
                                minHeight: 24,
                            }}
                        >
                            <span
                                style={{
                                    ...font(
                                        stepLabelFont,
                                        {
                                            fontSize: 13,
                                            fontWeight: 600,
                                            letterSpacing: "0.2em",
                                            lineHeight: "1em",
                                        },
                                        sT
                                    ),
                                    textTransform: tt("stepLabel"),
                                    color: c.stepLabel,
                                }}
                            >
                                {t.stepWord} {step} {t.ofWord} {STEPS}
                            </span>
                            <button
                                type="button"
                                onClick={back}
                                tabIndex={step > 1 && !backAtBottom ? 0 : -1}
                                aria-hidden={backAtBottom}
                                style={{
                                    ...fBack,
                                    textTransform: tt("backButton"),
                                    visibility:
                                        step > 1 && !backAtBottom
                                            ? "inherit"
                                            : "hidden",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                    background: "none",
                                    border: 0,
                                    padding: "4px 0",
                                    margin: 0,
                                    color: c.backText,
                                    cursor: "pointer",
                                }}
                            >
                                <Icon
                                    d={ICON.back}
                                    size={Math.round(
                                        parseFloat(
                                            String((fBack as any).fontSize)
                                        ) || 13
                                    )}
                                    color={c.backText}
                                    width={2.4}
                                />
                                <span style={{ display: "block" }}>
                                    {t.backLabel}
                                </span>
                            </button>
                        </div>
                    </div>

                    {/* Body: all steps share one spot, so the card is always as tall as the tallest step.
                        When the card is capped to the screen, only this part scrolls: the steps,
                        title, price and Continue stay in view. At its end, the page scrolls on. */}
                    <div
                        ref={bodyRef}
                        className="rq-body"
                        onScrollCapture={checkBodyMore}
                        style={{
                            display: "flex",
                            alignItems: "stretch",
                            minWidth: 0,
                            flex: "1 1 auto",
                            minHeight: 0,
                            marginTop: z.headerGap - z.sectionGap,
                        }}
                    >
                        {/* STEP 1 */}
                        <div
                            ref={(el) => {
                                stepRefs.current[1] = el
                            }}
                            style={layer(step === 1, z.fieldGap, true)}
                            aria-hidden={step !== 1}
                        >
                            {stepHeader(1, z.fieldGap)}
                            {field(
                                L.year,
                                <input
                                    type="text"
                                    name="vehicle-year"
                                    enterKeyHint="next"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    maxLength={4}
                                    autoComplete="off"
                                    placeholder={L.yearPlaceholder}
                                    value={s.year}
                                    onChange={(e) =>
                                        set({
                                            year: e.target.value
                                                .replace(/\D/g, "")
                                                .slice(0, 4),
                                        })
                                    }
                                    aria-invalid={s.tried1 && !v.year}
                                    style={inputStyle(
                                        inputBorderFor(v.year, s.tried1)
                                    )}
                                />
                            )}
                            {field(
                                L.make,
                                <input
                                    type="text"
                                    name="vehicle-make"
                                    enterKeyHint="next"
                                    autoComplete="off"
                                    autoCapitalize="words"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    placeholder={L.makePlaceholder}
                                    value={s.make}
                                    onChange={(e) =>
                                        set({ make: capWords(e.target.value) })
                                    }
                                    aria-invalid={s.tried1 && !v.make}
                                    style={inputStyle(
                                        inputBorderFor(v.make, s.tried1)
                                    )}
                                />
                            )}
                            {field(
                                L.model,
                                <input
                                    type="text"
                                    name="vehicle-model"
                                    enterKeyHint="go"
                                    autoComplete="off"
                                    autoCapitalize="words"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    placeholder={L.modelPlaceholder}
                                    value={s.model}
                                    onChange={(e) =>
                                        set({ model: capWords(e.target.value) })
                                    }
                                    aria-invalid={s.tried1 && !v.model}
                                    style={inputStyle(
                                        inputBorderFor(v.model, s.tried1)
                                    )}
                                />
                            )}
                            <p
                                role="alert"
                                style={{
                                    ...fNote,
                                    margin: 0,
                                    textTransform: tt("notes"),
                                    ...errorBox(c.error),
                                    display:
                                        s.tried1 && !step1ok ? "block" : "none",
                                }}
                            >
                                {t.step1Error}
                            </p>
                            <div
                                style={{
                                    display: "flex",
                                    gap: 14,
                                    alignItems: "flex-start",
                                    padding: 16,
                                    background: c.inputBg,
                                    border: `1px solid ${c.infoBorder}`,
                                    borderRadius: z.radius,
                                }}
                            >
                                <span
                                    style={{
                                        width: 40,
                                        height: 40,
                                        flex: "0 0 40px",
                                        boxSizing: "border-box",
                                        borderRadius: z.radius,
                                        border: `1px solid ${c.iconBoxBorder}`,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Icon
                                        d={ICON.info}
                                        size={20}
                                        color={c.accent}
                                        width={1.8}
                                    />
                                </span>
                                <p
                                    style={{
                                        ...fOptHint,
                                        margin: 0,
                                        textTransform: tt("optionHints"),
                                        color: c.textSoft,
                                    }}
                                >
                                    {t.step1Note}
                                </p>
                            </div>
                        </div>

                        {/* STEP 2 */}
                        <div
                            ref={(el) => {
                                stepRefs.current[2] = el
                            }}
                            style={layer(step === 2, z.optionGap)}
                            aria-hidden={step !== 2}
                        >
                            {stepHeader(2, z.optionGap)}
                            {vehicleBarEl}
                            {services.map((o) =>
                                option(
                                    o,
                                    s.service === o.id,
                                    () => set({ service: o.id }),
                                    true
                                )
                            )}
                        </div>

                        {/* STEP 3 */}
                        <div
                            ref={(el) => {
                                stepRefs.current[3] = el
                            }}
                            style={layer(step === 3, z.optionGap)}
                            aria-hidden={step !== 3}
                        >
                            {stepHeader(3, z.optionGap)}
                            {conditions.map((o) =>
                                option(o, s.condition === o.id, () =>
                                    set({ condition: o.id })
                                )
                            )}
                        </div>

                        {/* STEP 4: schedule */}
                        <div
                            ref={(el) => {
                                stepRefs.current[4] = el
                            }}
                            style={layer(step === 4, z.optionGap)}
                            aria-hidden={step !== 4}
                        >
                            {stepHeader(4, z.optionGap)}
                            {/* Date strip */}
                            <div
                                style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 10,
                                    minWidth: 0,
                                }}
                            >
                                <div
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: 12,
                                    }}
                                >
                                    <span
                                        style={{
                                            ...fSched,
                                            textTransform: tt("scheduleLabels"),
                                            color: c.labelText,
                                        }}
                                    >
                                        {days.length
                                            ? dateParts((selDay || days[0]).date)
                                                  .monthYear
                                            : st.loading}
                                    </span>
                                    <span style={{ display: "flex", gap: 6 }}>
                                        <button
                                            type="button"
                                            aria-label={st.earlierLabel}
                                            onClick={() => scrollStrip(-1)}
                                            style={squareBtn}
                                        >
                                            <Icon
                                                d={ICON.left}
                                                size={16}
                                                color={c.accent}
                                                width={2.2}
                                            />
                                        </button>
                                        <button
                                            type="button"
                                            aria-label={st.laterLabel}
                                            onClick={() => scrollStrip(1)}
                                            style={squareBtn}
                                        >
                                            <Icon
                                                d={ICON.right}
                                                size={16}
                                                color={c.accent}
                                                width={2.2}
                                            />
                                        </button>
                                    </span>
                                </div>
                                <div
                                    ref={stripRef}
                                    className="rq-strip"
                                    style={{
                                        display: "flex",
                                        gap: 8,
                                        overflowX: "auto",
                                        overscrollBehaviorX: "contain",
                                        scrollSnapType: "x proximity",
                                        scrollbarWidth: "none",
                                        WebkitOverflowScrolling: "touch",
                                        minWidth: 0,
                                    }}
                                >
                                    {days.length
                                        ? days.map((d) => {
                                              const usable = dayUsable(d)
                                              const sel =
                                                  !!selDay &&
                                                  selDay.date === d.date
                                              const dp = dateParts(d.date)
                                              return (
                                                  <button
                                                      key={d.date}
                                                      type="button"
                                                      data-date={d.date}
                                                      disabled={!usable}
                                                      aria-pressed={sel}
                                                      aria-label={`${dp.long}: ${statusText(d)}`}
                                                      onClick={() =>
                                                          set({
                                                              date: d.date,
                                                              slot: "",
                                                              tried4: false,
                                                          })
                                                      }
                                                      style={pickBtn(sel, usable, {
                                                          flex: `0 0 ${tileW}px`,
                                                          width: tileW,
                                                          minHeight: compact ? 78 : 86,
                                                          padding: "10px 2px",
                                                          display: "flex",
                                                          flexDirection: "column",
                                                          alignItems: "center",
                                                          justifyContent: "center",
                                                          gap: 6,
                                                          scrollSnapAlign: "start",
                                                      })}
                                                  >
                                                      <span
                                                          style={{
                                                              ...fSched,
                                                              textTransform:
                                                                  tt("scheduleLabels"),
                                                              opacity: sel ? 1 : 0.8,
                                                          }}
                                                      >
                                                          {dp.weekday}
                                                      </span>
                                                      <span style={fDay}>
                                                          {dp.day}
                                                      </span>
                                                      <span
                                                          style={{
                                                              ...fSched,
                                                              fontSize: `${Math.max(9, Math.round(parseFloat(String((fSched as any).fontSize)) * 0.9))}px`,
                                                              letterSpacing: "0.04em",
                                                              textTransform:
                                                                  tt("scheduleLabels"),
                                                              whiteSpace: "nowrap",
                                                              color: sel
                                                                  ? c.onAccent
                                                                  : d.status === "open"
                                                                    ? c.accent
                                                                    : c.disabledText,
                                                          }}
                                                      >
                                                          {statusText(d)}
                                                      </span>
                                                  </button>
                                              )
                                          })
                                        : Array.from({ length: 7 }, (_, i) => (
                                              <div
                                                  key={i}
                                                  aria-hidden="true"
                                                  style={{
                                                      flex: `0 0 ${tileW}px`,
                                                      height: compact ? 78 : 86,
                                                      boxSizing: "border-box",
                                                      borderRadius: z.radius,
                                                      border: `${z.optionBorderWidth}px solid ${c.optionBorder}`,
                                                      background: c.optionBg,
                                                      opacity: 0.6,
                                                  }}
                                              />
                                          ))}
                                </div>
                            </div>

                            {/* Start times for the chosen day */}
                            <div
                                    style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 12,
                                        minWidth: 0,
                                    }}
                                >
                                    {!daySlots.length ? (
                                        <p
                                            style={{
                                                ...fOptHint,
                                                margin: 0,
                                                color: c.muted,
                                            }}
                                        >
                                            {schedState === "loading"
                                                ? st.loading
                                                : st.noSlots}
                                        </p>
                                    ) : (
                                        slotGroups.map((g) =>
                                            g.slots.length ? (
                                                <div
                                                    key={g.id}
                                                    style={{
                                                        display: "flex",
                                                        flexDirection: "column",
                                                        gap: 8,
                                                    }}
                                                >
                                                    <span
                                                        style={{
                                                            ...fSched,
                                                            textTransform:
                                                                tt("scheduleLabels"),
                                                            color: c.muted,
                                                        }}
                                                    >
                                                        {partLabel(g.id)}
                                                    </span>
                                                    <div
                                                        style={{
                                                            display: "grid",
                                                            gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 84 : 100}px, 1fr))`,
                                                            gap: 8,
                                                        }}
                                                    >
                                                        {g.slots.map((x) => {
                                                            const sel =
                                                                slotOk &&
                                                                pickedSlot === x.start
                                                            return (
                                                                <button
                                                                    key={x.start}
                                                                    type="button"
                                                                    aria-pressed={sel}
                                                                    onClick={() =>
                                                                        set({
                                                                            date: selDay
                                                                                ? selDay.date
                                                                                : s.date,
                                                                            slot: x.start,
                                                                            tried4: false,
                                                                        })
                                                                    }
                                                                    style={pickBtn(sel, true, {
                                                                        ...fSlot,
                                                                        height: Math.max(
                                                                            40,
                                                                            z.inputHeight - 4
                                                                        ),
                                                                        padding: "0 6px",
                                                                        whiteSpace: "nowrap",
                                                                    })}
                                                                >
                                                                    {timeLabel(x.start, tz)}
                                                                </button>
                                                            )
                                                        })}
                                                    </div>
                                                </div>
                                            ) : null
                                        )
                                    )}
                                </div>

                            {/* What's picked */}
                            {step4ok && whenText ? (
                                <div
                                    role="status"
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 12,
                                        padding: `${compact ? vb.mobilePaddingY : vb.paddingY}px ${compact ? vb.mobilePaddingX : vb.paddingX}px`,
                                        background: vb.background,
                                        border: `1px solid ${vb.border}`,
                                        borderRadius: vbRadius,
                                        minWidth: 0,
                                    }}
                                >
                                    <Icon
                                        d={ICON.calendar}
                                        size={18}
                                        color={c.accent}
                                    />
                                    <span
                                        style={{
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: 3,
                                            minWidth: 0,
                                        }}
                                    >
                                        <span
                                            style={{
                                                ...fVCaption,
                                                textTransform: tt("vehicleCaption"),
                                                color: c.muted,
                                            }}
                                        >
                                            {st.pickedTimeCaption}
                                        </span>
                                        <span
                                            style={{
                                                ...fVName,
                                                textTransform: tt("vehicleChip"),
                                                color: c.heading,
                                                overflowWrap: "anywhere",
                                            }}
                                        >
                                            {whenText}
                                        </span>
                                    </span>
                                </div>
                            ) : null}

                            <p
                                role="alert"
                                style={{
                                    ...fNote,
                                    margin: 0,
                                    textTransform: tt("notes"),
                                    ...errorBox(c.error),
                                    display: schedNote ? "flex" : "none",
                                    flexWrap: "wrap",
                                    alignItems: "center",
                                    gap: 10,
                                }}
                            >
                                <span>{schedNote}</span>
                                {schedState === "error" ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setScheduleNotice("")
                                            setAvailNonce((n) => n + 1)
                                        }}
                                        style={{
                                            ...fNote,
                                            background: "none",
                                            border: 0,
                                            padding: 0,
                                            margin: 0,
                                            color: c.accent,
                                            textDecoration: "underline",
                                            textUnderlineOffset: 3,
                                            cursor: "pointer",
                                        }}
                                    >
                                        {st.retryLabel}
                                    </button>
                                ) : null}
                            </p>
                        </div>

                        {/* STEP 5: contact */}
                        <div
                            ref={(el) => {
                                stepRefs.current[5] = el
                            }}
                            style={layer(step === 5, z.fieldGap)}
                            aria-hidden={step !== 5}
                        >
                            {stepHeader(5, z.fieldGap)}
                            <div
                                style={{
                                    display: "grid",
                                    gridTemplateColumns:
                                        compact && r.stackFields
                                            ? "minmax(0, 1fr)"
                                            : "repeat(2, minmax(0, 1fr))",
                                    gap: z.fieldGap,
                                }}
                            >
                                {field(
                                    L.name,
                                    <input
                                        type="text"
                                        name="name"
                                        enterKeyHint="next"
                                        autoComplete="name"
                                        autoCapitalize="words"
                                        autoCorrect="off"
                                        spellCheck={false}
                                        placeholder={L.namePlaceholder}
                                        value={s.name}
                                        onChange={(e) =>
                                            set({
                                                name: capWords(e.target.value),
                                            })
                                        }
                                        aria-invalid={s.tried5 && !v.name}
                                        style={inputStyle(
                                            inputBorderFor(v.name, s.tried5)
                                        )}
                                    />
                                )}
                                {field(
                                    L.phone,
                                    <input
                                        type="tel"
                                        name="tel"
                                        enterKeyHint="next"
                                        autoComplete="tel"
                                        inputMode="tel"
                                        placeholder={L.phonePlaceholder}
                                        value={s.phone}
                                        onChange={(e) => {
                                            const raw = e.target.value
                                            let d = phoneDigits(raw)
                                            // Backspacing over "(", ")", " " or "-" removes the digit before it
                                            if (
                                                raw.length < s.phone.length &&
                                                d === phoneDigits(s.phone)
                                            )
                                                d = d.slice(0, -1)
                                            set({ phone: formatPhone(d) })
                                        }}
                                        aria-invalid={s.tried5 && !v.phone}
                                        style={inputStyle(
                                            inputBorderFor(v.phone, s.tried5)
                                        )}
                                    />
                                )}
                            </div>
                            {field(
                                L.email,
                                <input
                                    type="email"
                                    name="email"
                                    enterKeyHint="next"
                                    autoComplete="email"
                                    inputMode="email"
                                    autoCapitalize="none"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    placeholder={L.emailPlaceholder}
                                    value={s.email}
                                    onChange={(e) =>
                                        set({ email: e.target.value.trim() })
                                    }
                                    aria-invalid={s.tried5 && !v.email}
                                    style={inputStyle(
                                        inputBorderFor(v.email, s.tried5)
                                    )}
                                />
                            )}
                            <div style={labelStyle}>
                                <span id={`${scope}-contact`}>
                                    {L.contactMethod}
                                    {b.labelColon ? ":" : ""}
                                    {b.showAsterisk ? (
                                        <span style={{ color: c.asterisk }}>
                                            {" "}
                                            *
                                        </span>
                                    ) : null}
                                </span>
                                <div
                                    role="radiogroup"
                                    aria-labelledby={`${scope}-contact`}
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns:
                                            "repeat(3, minmax(0, 1fr))",
                                        gap: compact ? 8 : 10,
                                    }}
                                >
                                    {contactMethods.map((m, i) => {
                                        const sel = s.contactMethod === m.id
                                        return (
                                            <button
                                                key={m.id}
                                                type="button"
                                                role="radio"
                                                aria-checked={sel}
                                                aria-invalid={
                                                    contactBad && i === 0
                                                        ? true
                                                        : undefined
                                                }
                                                onClick={() =>
                                                    set({ contactMethod: m.id })
                                                }
                                                style={{
                                                    ...fInput,
                                                    textTransform: "none",
                                                    height: z.inputHeight,
                                                    minWidth: 0,
                                                    margin: 0,
                                                    padding: "0 8px",
                                                    boxSizing: "border-box",
                                                    borderRadius: z.radius,
                                                    border: `${z.inputBorderWidth}px solid ${sel ? c.optionSelectedBorder : contactBad ? c.error : c.inputBorder}`,
                                                    // Picked: solid accent with dark text
                                                    background: sel
                                                        ? c.accent
                                                        : c.inputBg,
                                                    boxShadow: sel
                                                        ? `0 0 18px ${c.glow}`
                                                        : "none",
                                                    transition: SELECT_FADE,
                                                    color: sel ? c.onAccent : c.text,
                                                    cursor: "pointer",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    whiteSpace: "nowrap",
                                                }}
                                            >
                                                <span
                                                    style={{
                                                        minWidth: 0,
                                                        overflow: "hidden",
                                                        textOverflow: "ellipsis",
                                                    }}
                                                >
                                                    {m.label}
                                                </span>
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                            <div style={{ position: "relative" }}>
                                {field(
                                    L.address,
                                    <span
                                        style={{
                                            position: "relative",
                                            display: "block",
                                        }}
                                    >
                                        <span
                                            style={{
                                                position: "absolute",
                                                left: z.inputPaddingX,
                                                top: "50%",
                                                transform: "translateY(-50%)",
                                                pointerEvents: "none",
                                                display: "flex",
                                            }}
                                        >
                                            <Icon
                                                d={ICON.pin}
                                                size={18}
                                                color={c.accent}
                                                width={2}
                                            />
                                        </span>
                                        <input
                                            type="text"
                                            id={addrFieldName}
                                            name={addrFieldName}
                                            autoComplete={addrAutofill}
                                            data-lpignore="true"
                                            data-1p-ignore="true"
                                            data-bwignore="true"
                                            data-form-type="other"
                                            autoCorrect="off"
                                            spellCheck={false}
                                            enterKeyHint="done"
                                            autoCapitalize="words"
                                            role="combobox"
                                            aria-autocomplete="list"
                                            aria-expanded={showSugg}
                                            placeholder={L.addressPlaceholder}
                                            value={s.address}
                                            onChange={(e) => {
                                                const val = capWords(
                                                    e.target.value
                                                )
                                                set({ address: val })
                                                setAddrOpen(true)
                                                queryAddress(val)
                                            }}
                                            onFocus={() => {
                                                setAddrOpen(true)
                                                if (!suggState.length)
                                                    queryAddress(s.address)
                                            }}
                                            onBlur={() =>
                                                setTimeout(
                                                    () => setAddrOpen(false),
                                                    150
                                                )
                                            }
                                            onKeyDown={onAddrKey}
                                            aria-invalid={
                                                s.tried5 && !v.address
                                            }
                                            style={inputStyle(
                                                inputBorderFor(
                                                    v.address,
                                                    s.tried5
                                                ),
                                                {
                                                    paddingLeft:
                                                        z.inputPaddingX + 28,
                                                }
                                            )}
                                        />
                                    </span>
                                )}
                                {showSugg && (
                                    <div
                                        role="listbox"
                                        style={{
                                            marginTop: dd.gapAbove,
                                            background: dd.background,
                                            border: `${dd.borderWidth}px solid ${dd.border}`,
                                            borderRadius: z.radius,
                                            overflow: "visible",
                                        }}
                                    >
                                        {sugg.map((x, i) => (
                                            <button
                                                key={x.full + i}
                                                type="button"
                                                role="option"
                                                aria-selected={i === active}
                                                className="rq-sug"
                                                data-active={i === active}
                                                tabIndex={-1}
                                                onMouseDown={(e) => {
                                                    e.preventDefault()
                                                    pickAddress(x.full)
                                                }}
                                                onClick={() =>
                                                    pickAddress(x.full)
                                                }
                                                style={{
                                                    width: "100%",
                                                    minHeight: dd.itemHeight,
                                                    padding: `8px ${z.inputPaddingX}px`,
                                                    boxSizing: "border-box",
                                                    border: 0,
                                                    borderBottom:
                                                        i < sugg.length - 1 ||
                                                        dd.showPoweredBy
                                                            ? `1px solid ${dd.divider}`
                                                            : "none",
                                                    background: "transparent",
                                                    color: dd.mainText,
                                                    textAlign: "left",
                                                    cursor: "pointer",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: 12,
                                                    font: "inherit",
                                                    margin: 0,
                                                }}
                                            >
                                                {dd.showIcon ? (
                                                    <Icon
                                                        d={ICON.pin}
                                                        size={16}
                                                        color={dd.icon}
                                                        width={2}
                                                    />
                                                ) : null}
                                                <span
                                                    style={{
                                                        display: "flex",
                                                        flexDirection: ddStacked
                                                            ? "column"
                                                            : "row",
                                                        flexWrap: ddStacked
                                                            ? "nowrap"
                                                            : "wrap",
                                                        alignItems: ddStacked
                                                            ? "flex-start"
                                                            : "baseline",
                                                        gap: ddStacked
                                                            ? dd.lineGap
                                                            : `${dd.lineGap}px ${dd.sideGap}px`,
                                                        minWidth: 0,
                                                    }}
                                                >
                                                    <span
                                                        style={{
                                                            ...font(
                                                                suggestionFont,
                                                                {
                                                                    fontSize: 14,
                                                                    fontWeight: 600,
                                                                    lineHeight:
                                                                        "1.3em",
                                                                },
                                                                sT
                                                            ),
                                                            color: dd.mainText,
                                                            overflowWrap:
                                                                "anywhere",
                                                        }}
                                                    >
                                                        {x.main}
                                                    </span>
                                                    {x.sub ? (
                                                        <span
                                                            style={{
                                                                ...font(
                                                                    suggestionHintFont,
                                                                    {
                                                                        fontSize: 12,
                                                                        fontWeight: 400,
                                                                        lineHeight:
                                                                            "1.3em",
                                                                    },
                                                                    sT
                                                                ),
                                                                color: dd.subText,
                                                                overflowWrap:
                                                                    "anywhere",
                                                            }}
                                                        >
                                                            {x.sub}
                                                        </span>
                                                    ) : null}
                                                </span>
                                            </button>
                                        ))}
                                        {dd.showPoweredBy ? (
                                            <div
                                                style={{
                                                    ...fNote,
                                                    fontSize: 10,
                                                    padding: `6px ${z.inputPaddingX}px`,
                                                    color: dd.subText,
                                                    textAlign: "right",
                                                }}
                                            >
                                                powered by Google
                                            </div>
                                        ) : null}
                                    </div>
                                )}
                            </div>
                            <label
                                className="rq-drop"
                                style={{
                                    position: "relative",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 14,
                                    minHeight: z.inputHeight + 12,
                                    padding: `10px ${z.inputPaddingX}px`,
                                    boxSizing: "border-box",
                                    border: `${z.inputBorderWidth}px solid ${fileName ? c.accent : c.inputBorder}`,
                                    borderRadius: z.radius,
                                    background: c.inputBg,
                                    cursor: "pointer",
                                }}
                            >
                                <input
                                    type="file"
                                    accept="image/*"
                                    aria-label={L.uploadTitle}
                                    onChange={(e) => {
                                        const f =
                                            e.target.files && e.target.files[0]
                                        fileRef.current = f || null
                                        setFileName(f ? f.name : "")
                                    }}
                                    style={{
                                        position: "absolute",
                                        inset: 0,
                                        width: "100%",
                                        height: "100%",
                                        opacity: 0,
                                        cursor: "pointer",
                                    }}
                                />
                                <span
                                    style={{
                                        width: 42,
                                        height: 42,
                                        flex: "0 0 42px",
                                        boxSizing: "border-box",
                                        borderRadius: z.radius,
                                        background: fileName
                                            ? c.accent
                                            : "transparent",
                                        border: fileName
                                            ? "none"
                                            : `1px solid ${c.iconBoxBorder}`,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Icon
                                        d={fileName ? ICON.check : ICON.upload}
                                        size={20}
                                        color={fileName ? c.onAccent : c.accent}
                                        width={2}
                                    />
                                </span>
                                <span
                                    style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 2,
                                        minWidth: 0,
                                    }}
                                >
                                    <span
                                        style={{
                                            ...fOptTitle,
                                            fontSize: 14,
                                            textTransform: tt("optionTitles"),
                                            color: c.heading,
                                            overflowWrap: "anywhere",
                                        }}
                                    >
                                        {fileName || L.uploadTitle}
                                    </span>
                                    <span
                                        style={{
                                            ...fOptHint,
                                            fontSize: 12,
                                            textTransform: tt("optionHints"),
                                            color: c.muted,
                                        }}
                                    >
                                        {fileName
                                            ? L.uploadReplace
                                            : L.uploadHint}
                                    </span>
                                </span>
                            </label>
                            {/* Booking agreement: required. Its words (with the total) are saved with the booking. */}
                            <label
                                style={{
                                    position: "relative",
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: compact ? 10 : 12,
                                    cursor: "pointer",
                                }}
                            >
                                <input
                                    type="checkbox"
                                    checked={!!s.agree}
                                    onChange={(e) => set({ agree: e.target.checked })}
                                    aria-invalid={s.tried5 && !v.agree}
                                    style={{
                                        position: "absolute",
                                        left: 0,
                                        top: 0,
                                        width: agreeBox,
                                        height: agreeBox,
                                        margin: 0,
                                        opacity: 0,
                                        cursor: "pointer",
                                    }}
                                />
                                <span
                                    aria-hidden="true"
                                    style={{
                                        width: agreeBox,
                                        height: agreeBox,
                                        flex: `0 0 ${agreeBox}px`,
                                        boxSizing: "border-box",
                                        borderRadius: Math.min(z.radius, 6),
                                        border: s.agree
                                            ? `1px solid ${c.accent}`
                                            : `1px solid ${inputBorderFor(v.agree, s.tried5)}`,
                                        background: s.agree ? c.accent : c.inputBg,
                                        transition: SELECT_FADE,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        pointerEvents: "none",
                                    }}
                                >
                                    {s.agree ? (
                                        <Icon d={ICON.check} size={agreeBox - 6} color={c.onAccent} width={2.4} />
                                    ) : null}
                                </span>
                                <span
                                    style={{
                                        ...fAgree,
                                        textTransform: tt("notes"),
                                        color: s.tried5 && !v.agree ? c.error : c.text,
                                        paddingTop: 1,
                                    }}
                                >
                                    {linkPolicies(agreementWords, [
                                        ["Terms of Service", termsUrl],
                                        ["Reschedule & Cancellation Policy", cancellationUrl],
                                    ], c.accent, `$${total}`)}
                                </span>
                            </label>
                            <p
                                role="alert"
                                style={{
                                    ...fNote,
                                    margin: 0,
                                    textTransform: tt("notes"),
                                    ...errorBox(c.error),
                                    display:
                                        (s.tried5 && !step5ok) || sendError
                                            ? "block"
                                            : "none",
                                }}
                            >
                                {sendError || t.step4Error}
                            </p>
                        </div>
                    </div>

                    {/* Footer */}
                    <div
                        style={{
                            display: "flex",
                            flex: "none",
                            flexDirection: "column",
                        }}
                    >
                        {/* The price and its line fold away when there's no price to show */}
                        <div
                            style={{
                                display: "grid",
                                gridTemplateRows: showTotal ? "1fr" : "0fr",
                                opacity: showTotal ? 1 : 0,
                                transition: "grid-template-rows 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease",
                            }}
                            aria-hidden={!showTotal}
                        >
                            <div style={{ minHeight: 0, overflow: "hidden" }}>
                                <div
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: 12,
                                        paddingTop: z.footerPaddingTop,
                                        paddingBottom: z.footerGap,
                                        borderTop: `1px solid ${c.divider}`,
                                    }}
                                >
                                    <span
                                        style={{
                                            ...font(
                                                totalLabelFont,
                                                {
                                                    fontSize: 11,
                                                    fontWeight: 600,
                                                    letterSpacing: "0.12em",
                                                    lineHeight: "1.3em",
                                                },
                                                sT
                                            ),
                                            textTransform: tt("totalLabel"),
                                            color: c.muted,
                                        }}
                                    >
                                        {t.totalLabel}
                                    </span>
                                    <span style={{ ...fPrice, color: c.accent }}>
                                        {totalText}
                                    </span>
                                </div>
                            </div>
                        </div>
                        <div
                            style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: bb.gap,
                            }}
                        >
                            <button
                                type="submit"
                                disabled={!buttonEnabled}
                                style={{
                                    ...font(
                                        buttonFont,
                                        {
                                            fontSize: 15,
                                            fontWeight: 700,
                                            letterSpacing: "0.12em",
                                            lineHeight: "1em",
                                        },
                                        sT
                                    ),
                                    textTransform: tt("button"),
                                    height: z.buttonHeight,
                                    width: "100%",
                                    margin: 0,
                                    borderRadius: z.radius,
                                    border: buttonEnabled
                                        ? "none"
                                        : `1px solid ${c.optionBorder}`,
                                    background: buttonEnabled
                                        ? c.accent
                                        : c.optionBg,
                                    color: buttonEnabled
                                        ? c.onAccent
                                        : c.disabledText,
                                    cursor: buttonEnabled
                                        ? "pointer"
                                        : "not-allowed",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    gap: 10,
                                    boxShadow: buttonEnabled
                                        ? `0 10px 28px ${c.glow}`
                                        : "none",
                                }}
                            >
                                <span style={{ display: "block" }}>
                                    {buttonText}
                                </span>
                            </button>
                            {showBottomBackFor(step) ? (
                                <button
                                    type="button"
                                    onClick={back}
                                    tabIndex={step > 1 ? 0 : -1}
                                    aria-hidden={step <= 1}
                                    style={{
                                        ...font(
                                            bottomBackFont,
                                            {
                                                fontSize: 14,
                                                fontWeight: 600,
                                                letterSpacing: "0.1em",
                                                lineHeight: "1em",
                                            },
                                            sT
                                        ),
                                        textTransform: tt("bottomBack"),
                                        visibility:
                                            step > 1 ? "inherit" : "hidden",
                                        height: bb.height,
                                        width: "100%",
                                        margin: 0,
                                        padding: "0 16px",
                                        boxSizing: "border-box",
                                        borderRadius:
                                            bb.radius < 0
                                                ? z.radius
                                                : bb.radius,
                                        border:
                                            bb.borderWidth > 0
                                                ? `${bb.borderWidth}px solid ${bb.border}`
                                                : "none",
                                        background: bb.fill,
                                        color: bb.text,
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: 10,
                                    }}
                                >
                                    {bb.showArrow ? (
                                        <Icon
                                            d={ICON.back}
                                            size={bb.arrowSize}
                                            color={bb.text}
                                            width={2.4}
                                        />
                                    ) : null}
                                    <span style={{ display: "block" }}>
                                        {bb.label}
                                    </span>
                                </button>
                            ) : null}
                            {clearLabel ? (
                                <button
                                    type="button"
                                    onClick={clearForm}
                                    aria-disabled={pristine}
                                    style={{
                                        ...fOptHint,
                                        textTransform: "none",
                                        height: 40,
                                        width: "100%",
                                        margin: 0,
                                        padding: "0 16px",
                                        boxSizing: "border-box",
                                        background: "none",
                                        border: 0,
                                        color: clearArmed ? c.accent : c.muted,
                                        opacity: pristine ? 0.45 : 1,
                                        cursor: pristine ? "default" : "pointer",
                                        textDecoration: clearArmed ? "none" : "underline",
                                        textUnderlineOffset: 4,
                                    }}
                                >
                                    {clearArmed
                                        ? clearConfirmLabel || "Tap again to clear everything"
                                        : clearLabel}
                                </button>
                            ) : null}
                        </div>
                    </div>
                </div>

                {/* DONE screen (same spot, same height) */}
                <div
                    style={{
                        flex: "0 0 auto",
                        width: 0,
                        minWidth: "100%",
                        marginLeft: "-100%",
                        visibility: showDone ? "inherit" : "hidden",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "safe center",
                        minHeight: 0,
                        overflowY: "auto",
                        textAlign: "center",
                        gap: 16,
                    }}
                    aria-hidden={!showDone}
                >
                    <div
                        style={{
                            width: 76,
                            height: 76,
                            borderRadius: z.radius,
                            background: c.accent,
                            boxShadow: `0 0 36px ${c.glow}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        <Icon
                            d={ICON.check}
                            size={36}
                            color={c.onAccent}
                            width={2.6}
                        />
                    </div>
                    <h3
                        style={{
                            ...font(
                                titleFont,
                                {
                                    fontSize: 34,
                                    fontWeight: 700,
                                    lineHeight: "1.05em",
                                },
                                sH
                            ),
                            margin: 0,
                            textTransform: tt("title"),
                            color: c.heading,
                        }}
                    >
                        {doneBooked ? st.doneBookedTitle : t.doneTitle}
                    </h3>
                    {doneWhen ? (
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 10,
                                padding: `${vb.paddingY}px ${vb.paddingX}px`,
                                background: vb.background,
                                border: `1px solid ${vb.border}`,
                                borderRadius: vbRadius,
                                maxWidth: "100%",
                                boxSizing: "border-box",
                            }}
                        >
                            <Icon
                                d={ICON.calendar}
                                size={18}
                                color={c.accent}
                            />
                            <span
                                style={{
                                    ...fVName,
                                    textTransform: tt("vehicleChip"),
                                    color: c.heading,
                                    overflowWrap: "anywhere",
                                }}
                            >
                                {doneWhen}
                            </span>
                        </div>
                    ) : null}
                    {ds.show ? (
                        <div
                            style={{
                                display: "flex",
                                flexDirection:
                                    ds.layout === "inline" ? "row" : "column",
                                flexWrap: "wrap",
                                alignItems:
                                    ds.layout === "inline"
                                        ? "baseline"
                                        : "center",
                                justifyContent: "center",
                                gap: ds.gap,
                                padding: ds.boxed
                                    ? `${ds.paddingY}px ${ds.paddingX}px`
                                    : 0,
                                border:
                                    ds.boxed && ds.borderWidth > 0
                                        ? `${ds.borderWidth}px solid ${ds.border}`
                                        : "none",
                                background: ds.boxed
                                    ? ds.background
                                    : "transparent",
                                borderRadius: z.radius,
                            }}
                        >
                            <span
                                style={{
                                    ...font(
                                        totalLabelFont,
                                        {
                                            fontSize: 11,
                                            fontWeight: 600,
                                            letterSpacing: "0.12em",
                                            lineHeight: "1.3em",
                                        },
                                        sT
                                    ),
                                    textTransform: tt("totalLabel"),
                                    color: ds.labelColor,
                                }}
                            >
                                {fillTokens(ds.label)}
                            </span>
                            <span
                                style={{
                                    ...font(
                                        donePriceFont,
                                        {
                                            fontSize: 64,
                                            fontWeight: 700,
                                            lineHeight: "1em",
                                        },
                                        sP
                                    ),
                                    color: ds.priceColor,
                                }}
                            >
                                {fillTokens(ds.priceText)}
                            </span>
                        </div>
                    ) : null}
                    <p
                        style={{
                            ...font(
                                subtitleFont,
                                {
                                    fontSize: 15,
                                    fontWeight: 400,
                                    lineHeight: "1.6em",
                                },
                                sT
                            ),
                            margin: 0,
                            maxWidth: 400,
                            color: c.textSoft,
                        }}
                    >
                        {fillTokens(
                            doneBooked ? st.doneBookedMessage : t.doneMessage
                        )}
                    </p>
                    <button
                        type="button"
                        onClick={restart}
                        tabIndex={showDone ? 0 : -1}
                        style={{
                            ...(db.matchMain
                                ? font(
                                      buttonFont,
                                      {
                                          fontSize: 15,
                                          fontWeight: 700,
                                          letterSpacing: "0.12em",
                                          lineHeight: "1em",
                                      },
                                      sT
                                  )
                                : font(
                                      doneButtonFont,
                                      {
                                          fontSize: 15,
                                          fontWeight: 700,
                                          letterSpacing: "0.12em",
                                          lineHeight: "1em",
                                      },
                                      sT
                                  )),
                            textTransform: tt(
                                db.matchMain ? "button" : "doneButton"
                            ),
                            height: db.matchMain ? z.buttonHeight : db.height,
                            width: db.width === "full" ? "100%" : "auto",
                            alignSelf:
                                db.width === "full" ? "stretch" : "center",
                            marginTop: db.spaceAbove,
                            padding: `0 ${db.paddingX}px`,
                            boxSizing: "border-box",
                            borderRadius:
                                db.matchMain || db.radius < 0
                                    ? z.radius
                                    : db.radius,
                            border: db.matchMain
                                ? "none"
                                : db.borderWidth > 0
                                  ? `${db.borderWidth}px solid ${db.border}`
                                  : "none",
                            background: db.matchMain ? c.accent : db.fill,
                            color: db.matchMain ? c.onAccent : db.text,
                            boxShadow:
                                db.matchMain || db.glow
                                    ? `0 10px 28px ${c.glow}`
                                    : "none",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 10,
                        }}
                    >
                        <span style={{ display: "block" }}>{db.label}</span>
                        {db.showArrow ? (
                            <Icon
                                d={ICON.arrow}
                                size={18}
                                color={db.matchMain ? c.onAccent : db.text}
                                width={2.4}
                            />
                        ) : null}
                    </button>
                </div>
            </form>
        </div>
    )
}

// ─────────────────────────────────────────────────────────────
// Defaults
// ─────────────────────────────────────────────────────────────
const DEFAULT_COLORS = {
    accent: "#D4FF3A",
    onAccent: "#0A0D06",
    glow: "rgba(212, 255, 58, 0.18)",
    asterisk: "#D4FF3A",
    background: "#0D110C",
    inputBg: "#070A07",
    optionBg: "#0A0E09",
    selectedBg: "#151B13",
    heading: "#FFFFFF",
    text: "#F3F5EE",
    textSoft: "#C9CFC2",
    muted: "#A3AB9C",
    labelText: "#C9CFC2",
    stepLabel: "#D4FF3A",
    backText: "#C9CFC2",
    placeholder: "#6E7668",
    disabledText: "#8A9384",
    error: "#D23235",
    // borders
    cardBorder: "#252D23",
    divider: "#1E251C",
    stepLine: "#252D23",
    stepLineActive: "#D4FF3A",
    stepBoxBorder: "#2C352A",
    inputBorder: "#2C352A",
    focusBorder: "#D4FF3A",
    optionBorder: "#252D23",
    optionSelectedBorder: "#D4FF3A",
    iconBoxBorder: "#343E31",
    infoBorder: "#1E251C",
    chipBorder: "#1E251C",
}
const DEFAULT_SIZES = {
    padding: 28,
    radius: 0,
    sectionGap: 20,
    headerGap: 6,
    fieldGap: 14,
    labelGap: 8,
    optionGap: 12,
    footerGap: 14,
    footerPaddingTop: 18,
    stepBox: 36,
    stepLineThickness: 2,
    stepLineGap: 10,
    inputHeight: 50,
    inputPaddingX: 14,
    optionHeight: 80,
    optionPaddingX: 18,
    buttonHeight: 58,
    iconBox: 46,
    cardBorderWidth: 1,
    inputBorderWidth: 1,
    optionBorderWidth: 1,
}
// Same prices as the website's pricing section: $149 · $269 · +$30 fog lights
const DEFAULT_PRICING = { standardPrice: 149, premiumPrice: 269, fogPrice: 30 }
const DEFAULT_TEXT = {
    stepWord: "Step",
    ofWord: "of",
    backLabel: "Back",
    step1Title: "Your vehicle",
    step1Subtitle: "Year, make and model. Required to price your headlights.",
    step2Title: "Service",
    step2Subtitle: "Your price is set by your vehicle.",
    step3Title: "Lens condition",
    step3Subtitle:
        "Helps us plan the time your lenses need. It doesn't change your price.",
    // "Step 4" keys keep styling the contact step (now step 5) so saved panel text still fits
    step4Title: "Contact details",
    step4Subtitle: "Where we'll meet you, and how you'd like us to reach you.",
    step1Note:
        "No measurements needed. Your price is set automatically from the vehicle you enter.",
    step1Error: "Enter a valid year, make and model to continue.",
    step4Error: "Complete the highlighted fields.",
    standardTierLabel: "Cars & SUVs",
    premiumTierLabel: "Trucks, luxury & performance",
    totalLabel: "Your price",
    continueLabel: "Continue",
    submitLabel: "Request appointment",
    selectOptionLabel: "Select an option",
    doneTitle: "Request received",
    doneMessage: "We'll {contact} you shortly to confirm your appointment on {when}.",
    sendErrorMessage:
        "Something went wrong sending your request. Please call or text (760) 333-7716.",
    outOfAreaMessage:
        "We only book online in {cities}. Outside that? Text us your city at {phone} and we'll send you a custom quote.",
    agreementText:
        "I agree to the Terms of Service and will pay {total} when the job is done. Unpaid balances may be sent to collections.",
}
const DEFAULT_LABELS = {
    year: "Year",
    yearPlaceholder: "2018",
    make: "Make",
    makePlaceholder: "Toyota",
    model: "Model",
    modelPlaceholder: "Camry",
    name: "Full name",
    namePlaceholder: "John Smith",
    phone: "Phone number",
    phonePlaceholder: "(925) 555-0123",
    email: "Email",
    emailPlaceholder: "you@email.com",
    address: "Service address",
    addressPlaceholder: "123 Strawberry Lane",
    contactMethod: "Preferred contact",
    contactText: "Text",
    contactCall: "Call",
    contactEmail: "Email",
    uploadTitle: "Upload a photo of your headlights",
    uploadHint: "Optional. Helps us plan the job.",
    uploadReplace: "Photo attached. Tap to replace.",
    service1Title: "Headlight Restoration",
    service1Hint: "Both headlights",
    service2Title: "Headlights + Fog Lights",
    service2Hint: "{base} headlights + {fog} fog lights",
    condition1Title: "Light Haze",
    condition1Hint: "Dull surface, minor clouding",
    condition2Title: "Cloudy or Yellowed",
    condition2Hint: "Visible oxidation, reduced light output at night",
    condition3Title: "Severe",
    condition3Hint: "Heavy yellowing, peeling or failed coating",
}
const CASES = ["none", "uppercase", "capitalize", "lowercase"]
const CASE_TITLES = ["As typed", "UPPERCASE", "Capitalize", "lowercase"]
const DEFAULT_CASE = {
    stepLabel: "uppercase",
    backButton: "uppercase",
    bottomBack: "uppercase",
    doneButton: "uppercase",
    title: "uppercase",
    subtitle: "none",
    fieldLabels: "none",
    optionTitles: "none",
    optionHints: "none",
    vehicleChip: "uppercase",
    vehicleCaption: "uppercase",
    tierBadge: "uppercase",
    totalLabel: "uppercase",
    button: "uppercase",
    notes: "none",
    scheduleLabels: "uppercase",
}
const DEFAULT_SCHEDULE_TEXT = {
    title: "Schedule",
    subtitle: "Pick the day and the time you'd like us to start.",
    openWord: "open",
    fullWord: "Full",
    closedWord: "Closed",
    morning: "Morning",
    afternoon: "Afternoon",
    atWord: "at",
    pickedTimeCaption: "Your appointment",
    selectTimeLabel: "Pick a time",
    bookLabel: "Book appointment",
    noSlots: "No open times this day. Please pick another day.",
    loading: "Loading open times…",
    loadError: "Couldn't check live openings. Pick a time and we'll confirm it with you.",
    retryLabel: "Try again",
    slotTaken: "That time was just booked by someone else. Please pick another.",
    earlierLabel: "Earlier days",
    laterLabel: "Later days",
    doneBookedTitle: "You're booked",
    doneBookedMessage:
        "We'll {contact} you before your appointment to confirm the details.",
}
// Start times offered until a backend is connected (after that, its hours decide).
// Calls can come in 9 to 6, but the last appointment starts at 4 PM.
const DEFAULT_SCHEDULING = {
    timezone: "America/Los_Angeles",
    daysAhead: 21,
    openDays: {
        sun: false,
        mon: true,
        tue: true,
        wed: true,
        thu: true,
        fri: true,
        sat: true,
    },
    firstStart: 540,
    lastStart: 960,
    interval: 60,
    noticeHours: 2,
}
// Regen Light's CRM. Built in, so the form books into the CRM even when the panel fields are
// empty (Framer keeps the old empty values on a form that was already on the page).
// The key is the public (publishable) one: it can only read open times and make bookings.
const DEFAULT_CRM = {
    url: "https://wlnpjbceqkczpovbhmhz.supabase.co",
    key: "sb_publishable_VQmuQwMC18q0PijamBpvhg_xejOktOD",
    mode: "auto",
}
/** Panel values win only when filled in; an empty field means "use the built-in CRM". */
function crmSettings(crm: any) {
    const url = String(crm?.url || "").trim()
    const key = String(crm?.key || "").trim()
    if (!url) return { ...DEFAULT_CRM, key: key || DEFAULT_CRM.key }
    return {
        url,
        key: key || (url.replace(/\/+$/, "") === DEFAULT_CRM.url ? DEFAULT_CRM.key : ""),
        mode: crm?.mode || "auto",
    }
}
const DEFAULT_DONE_SUMMARY = {
    show: true,
    label: "Your price for the {vehicle}",
    priceText: "{total}",
    layout: "stacked",
    gap: 8,
    boxed: false,
    background: "#070A07",
    border: "#1E251C",
    borderWidth: 1,
    paddingX: 20,
    paddingY: 14,
    labelColor: "#A3AB9C",
    priceColor: "#D4FF3A",
}
const DEFAULT_DONE_BUTTON = {
    label: "Submit another vehicle",
    matchMain: true,
    width: "full",
    spaceAbove: 8,
    paddingX: 24,
    showArrow: false,
    height: 58,
    fill: "#D4FF3A",
    text: "#0A0D06",
    border: "#D4FF3A",
    borderWidth: 0,
    radius: -1,
    glow: true,
}
const DEFAULT_BACK_BUTTON = {
    position: "bottom",
    label: "Back",
    gap: 10,
    height: 52,
    fill: "rgba(0, 0, 0, 0)",
    text: "#F3F5EE",
    border: "#3A4537",
    borderWidth: 1,
    radius: -1,
    showArrow: true,
    arrowSize: 16,
}
const DEFAULT_PLACEHOLDER = {
    fontSize: 0,
    fontWeight: "same",
    letterSpacing: 0,
    italic: false,
    opacity: 1,
}
const DEFAULT_VEHICLE_BAR = {
    layout: "spread",
    mobileLayout: "same",
    background: "#070A07",
    border: "#1E251C",
    borderWidth: 1,
    radius: -1,
    paddingX: 14,
    paddingY: 12,
    mobilePaddingX: 12,
    mobilePaddingY: 10,
    gap: 10,
    captionGap: 4,
    marginTop: 0,
    marginBottom: 0,
    showCaption: false,
    captionText: "Pricing for",
    captionColor: "#A3AB9C",
    showName: true,
    emptyText: "Your vehicle",
    nameColor: "#FFFFFF",
    showBadge: true,
    badgeFill: "#D4FF3A",
    badgeText: "#0A0D06",
    badgeBorder: "#D4FF3A",
    badgeBorderWidth: 0,
    badgePaddingX: 9,
    badgePaddingY: 5,
    badgeRadius: 0,
    showEdit: false,
    editText: "Edit",
    editColor: "#D4FF3A",
    editUnderline: true,
}
const DEFAULT_MOBILE = {
    breakpoint: 480,
    agreementSize: 0, // px on phones; 0 = the Agreement font x Text Size
    headingScale: 0.82,
    textScale: 0.9,
    priceScale: 0.7,
    padding: 20,
    paddingTop: 28,
    paddingRight: -1,
    paddingBottom: -1,
    paddingLeft: -1,
    sectionGap: 18,
    stepBox: 32,
    iconBox: 38,
    optionHeight: 68,
    optionPadding: 14,
    inputHeight: 48,
    stackFields: true,
}
const DEFAULT_DROPDOWN = {
    showIcon: false,
    layout: "row",
    mobileLayout: "stacked",
    lineGap: 2,
    sideGap: 8,
    background: "#0D110C",
    border: "#D4FF3A",
    borderWidth: 1,
    divider: "#1E251C",
    hoverBg: "#151B13",
    mainText: "#F3F5EE",
    subText: "#A3AB9C",
    icon: "#D4FF3A",
    itemHeight: 52,
    gapAbove: 6,
    maxResults: 4,
    showPoweredBy: true,
}
const DEFAULT_BEHAVIOR = {
    canvasStep: "1",
    previewDropdown: false,
    labelColon: true,
    showAsterisk: true,
    rememberProgress: true,
    scrollOffset: 96,
    fitScreen: false,
    maxHeight: 760,
    biasLat: 37.7799,
    biasLng: -121.978,
}

// ─────────────────────────────────────────────────────────────
// Property controls (right-hand panel in Framer)
// ─────────────────────────────────────────────────────────────
const fontControl = (
    title: string,
    fontSize: number,
    variant = "Regular",
    extra: any = {}
) => ({
    type: ControlType.Font,
    title,
    controls: "extended",
    defaultFontType: "sans-serif",
    defaultValue: { fontSize, variant, lineHeight: "1.3em", ...extra },
})
const num = (title: string, defaultValue: number, min = 0, max = 200) => ({
    type: ControlType.Number,
    title,
    defaultValue,
    min,
    max,
    step: 1,
    unit: "px",
    displayStepper: true,
})
const col = (title: string, defaultValue: string) => ({
    type: ControlType.Color,
    title,
    defaultValue,
})
const str = (title: string, defaultValue: string, displayTextArea = false) => ({
    type: ControlType.String,
    title,
    defaultValue,
    displayTextArea,
})
const caseCtl = (title: string, key: keyof typeof DEFAULT_CASE) => ({
    type: ControlType.Enum,
    title,
    options: CASES,
    optionTitles: CASE_TITLES,
    defaultValue: DEFAULT_CASE[key],
})
const objOf = (
    defaults: Record<string, string>,
    titles: Record<string, string>,
    area: string[] = []
) =>
    Object.fromEntries(
        Object.keys(titles).map((k) => [
            k,
            str(titles[k], defaults[k], area.includes(k)),
        ])
    )

const START_TIMES = Array.from({ length: 29 }, (_, i) => 360 + i * 30) // 6:00 AM … 8:00 PM
function startTimeControl(title: string, def: number, description?: string) {
    return {
        type: ControlType.Enum,
        title,
        options: START_TIMES.map(String),
        optionTitles: START_TIMES.map((m) => {
            const h = Math.floor(m / 60), mm = m % 60
            return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
        }),
        defaultValue: String(def),
        ...(description ? { description } : {}),
    }
}

addPropertyControls(RegenQuoteForm, {
    // Canvas preview (only affects the Framer canvas; the live site always starts at step 1)
    canvasStep: {
        type: ControlType.Enum,
        title: "Show Step",
        options: ["1", "2", "3", "4", "5", "done"],
        optionTitles: [
            "1 Vehicle",
            "2 Service",
            "3 Condition",
            "4 Schedule",
            "5 Contact",
            "Done screen",
        ],
        defaultValue: "1",
        description:
            "Canvas only. Pick which step to see while you design. The live site always starts at step 1.",
    },
    previewVehicle: {
        type: ControlType.String,
        title: "Sample Vehicle",
        defaultValue: "2012 Toyota Prius",
        description:
            'Canvas only. Try "2021 Ford F-150" to see the higher tier.',
    },
    previewDropdown: {
        type: ControlType.Boolean,
        title: "Sample Addresses",
        defaultValue: false,
        description:
            "Canvas only. Shows the address dropdown on step 5 so you can style it.",
    },

    // Fonts
    stepLabelFont: fontControl("Step 1 of 5", 13, "SemiBold", {
        letterSpacing: "0.2em",
        lineHeight: "1em",
    }),
    backFont: fontControl("Back Button", 13, "SemiBold", {
        letterSpacing: "0.12em",
        lineHeight: "1em",
    }),
    titleFont: fontControl("Title", 34, "Bold", { lineHeight: "1.05em" }),
    subtitleFont: fontControl("Subtitle", 14, "Regular", {
        lineHeight: "1.5em",
    }),
    stepNumberFont: fontControl("Step Numbers", 14, "Bold", {
        lineHeight: "1em",
    }),
    labelFont: fontControl("Field Labels", 13, "SemiBold", {
        letterSpacing: "0.01em",
        lineHeight: "1.2em",
    }),
    inputFont: fontControl("Inputs", 16, "Medium", { lineHeight: "1.2em" }),
    optionTitleFont: fontControl("Option Title", 16, "Bold", {
        lineHeight: "1.25em",
    }),
    optionHintFont: fontControl("Option Hint", 13, "Regular", {
        lineHeight: "1.4em",
    }),
    priceFont: fontControl("Prices", 32, "Bold", { lineHeight: "1em" }),
    badgeFont: fontControl("Tier Badge", 11, "Bold", {
        letterSpacing: "0.1em",
        lineHeight: "1.2em",
    }),
    totalLabelFont: fontControl("Total Label", 11, "SemiBold", {
        letterSpacing: "0.12em",
    }),
    buttonFont: fontControl("Button", 15, "Bold", {
        letterSpacing: "0.12em",
        lineHeight: "1em",
    }),
    noteFont: fontControl("Notes & Errors", 12, "Medium", {
        lineHeight: "1.5em",
    }),
    agreementFont: fontControl("Agreement", 12, "Medium", {
        lineHeight: "1.45em",
    }),
    suggestionFont: fontControl("Address List", 14, "SemiBold", {
        lineHeight: "1.3em",
    }),
    suggestionHintFont: fontControl("Address List City", 12, "Regular", {
        lineHeight: "1.3em",
    }),
    dayFont: fontControl("Calendar Day", 22, "Bold", { lineHeight: "1em" }),
    slotFont: fontControl("Time Slots", 15, "Bold", { lineHeight: "1em" }),
    scheduleLabelFont: fontControl("Schedule Labels", 11, "SemiBold", {
        letterSpacing: "0.12em",
        lineHeight: "1.2em",
    }),

    mobile: {
        type: ControlType.Object,
        title: "Small Screens",
        description:
            "Kicks in when the form itself is narrower than the breakpoint (phones).",
        controls: {
            breakpoint: num("Below Width", DEFAULT_MOBILE.breakpoint, 280, 900),
            headingScale: {
                type: ControlType.Number,
                title: "Title Size ×",
                defaultValue: DEFAULT_MOBILE.headingScale,
                min: 0.5,
                max: 1,
                step: 0.01,
                displayStepper: true,
            },
            textScale: {
                type: ControlType.Number,
                title: "Text Size ×",
                defaultValue: DEFAULT_MOBILE.textScale,
                min: 0.5,
                max: 1,
                step: 0.01,
                displayStepper: true,
            },
            priceScale: {
                type: ControlType.Number,
                title: "Price Size ×",
                defaultValue: DEFAULT_MOBILE.priceScale,
                min: 0.4,
                max: 1,
                step: 0.01,
                displayStepper: true,
            },
            agreementSize: {
                type: ControlType.Number,
                title: "Agreement Size",
                defaultValue: DEFAULT_MOBILE.agreementSize,
                min: 0,
                max: 20,
                step: 0.5,
                unit: "px",
                displayStepper: true,
                description: "0 = Agreement font × Text Size",
            },
            padding: num("Padding", DEFAULT_MOBILE.padding, 0, 60),
            paddingTop: {
                type: ControlType.Number,
                title: "Padding Top",
                defaultValue: DEFAULT_MOBILE.paddingTop,
                min: -1,
                max: 80,
                step: 1,
                unit: "px",
                displayStepper: true,
                description: "-1 = use Padding",
            },
            paddingRight: {
                type: ControlType.Number,
                title: "Padding Right",
                defaultValue: DEFAULT_MOBILE.paddingRight,
                min: -1,
                max: 80,
                step: 1,
                unit: "px",
                displayStepper: true,
                description: "-1 = use Padding",
            },
            paddingBottom: {
                type: ControlType.Number,
                title: "Padding Bottom",
                defaultValue: DEFAULT_MOBILE.paddingBottom,
                min: -1,
                max: 80,
                step: 1,
                unit: "px",
                displayStepper: true,
                description: "-1 = use Padding",
            },
            paddingLeft: {
                type: ControlType.Number,
                title: "Padding Left",
                defaultValue: DEFAULT_MOBILE.paddingLeft,
                min: -1,
                max: 80,
                step: 1,
                unit: "px",
                displayStepper: true,
                description: "-1 = use Padding",
            },
            sectionGap: num("Section Gap", DEFAULT_MOBILE.sectionGap, 0, 60),
            stepBox: num("Step Box", DEFAULT_MOBILE.stepBox, 20, 60),
            iconBox: num("Icon Box", DEFAULT_MOBILE.iconBox, 24, 60),
            optionHeight: num(
                "Option Height",
                DEFAULT_MOBILE.optionHeight,
                40,
                120
            ),
            optionPadding: num(
                "Option Padding",
                DEFAULT_MOBILE.optionPadding,
                4,
                30
            ),
            inputHeight: num(
                "Input Height",
                DEFAULT_MOBILE.inputHeight,
                36,
                80
            ),
            stackFields: {
                type: ControlType.Boolean,
                title: "Stack Name/Phone",
                defaultValue: true,
            },
        },
    },
    doneSummary: {
        type: ControlType.Object,
        title: "Done Screen Total",
        description:
            "Use {total}, {base} or {vehicle} in any text. They also work in Text → Done Message.",
        controls: {
            show: {
                type: ControlType.Boolean,
                title: "Show",
                defaultValue: true,
            },
            label: str("Label", DEFAULT_DONE_SUMMARY.label),
            priceText: str("Price", DEFAULT_DONE_SUMMARY.priceText),
            layout: {
                type: ControlType.Enum,
                title: "Layout",
                options: ["stacked", "inline"],
                optionTitles: ["Label above price", "Label then price"],
                defaultValue: DEFAULT_DONE_SUMMARY.layout,
            },
            gap: num("Gap", DEFAULT_DONE_SUMMARY.gap, 0, 40),
            labelColor: col("Label Color", DEFAULT_DONE_SUMMARY.labelColor),
            priceColor: col("Price Color", DEFAULT_DONE_SUMMARY.priceColor),
            boxed: {
                type: ControlType.Boolean,
                title: "In a Box",
                defaultValue: false,
            },
            background: col("Box Fill", DEFAULT_DONE_SUMMARY.background),
            border: col("Box Border", DEFAULT_DONE_SUMMARY.border),
            borderWidth: num(
                "Box Border W",
                DEFAULT_DONE_SUMMARY.borderWidth,
                0,
                6
            ),
            paddingX: num("Box Pad X", DEFAULT_DONE_SUMMARY.paddingX, 0, 60),
            paddingY: num("Box Pad Y", DEFAULT_DONE_SUMMARY.paddingY, 0, 60),
        },
    },
    donePriceFont: fontControl("Done Screen Price", 64, "Bold", {
        lineHeight: "1em",
    }),
    doneButton: {
        type: ControlType.Object,
        title: "Done Screen Button",
        controls: {
            label: str("Text", DEFAULT_DONE_BUTTON.label),
            matchMain: {
                type: ControlType.Boolean,
                title: "Copy Main Button",
                defaultValue: true,
                description:
                    "On = same font, colors and height as the main button. Off = use the settings below.",
            },
            width: {
                type: ControlType.Enum,
                title: "Width",
                options: ["full", "auto"],
                optionTitles: ["Full width", "Fit text"],
                defaultValue: DEFAULT_DONE_BUTTON.width,
            },
            spaceAbove: num(
                "Space Above",
                DEFAULT_DONE_BUTTON.spaceAbove,
                -20,
                80
            ),
            paddingX: num("Side Padding", DEFAULT_DONE_BUTTON.paddingX, 0, 80),
            showArrow: {
                type: ControlType.Boolean,
                title: "Arrow",
                defaultValue: false,
            },
            height: num("Height", DEFAULT_DONE_BUTTON.height, 28, 120),
            fill: col("Fill", DEFAULT_DONE_BUTTON.fill),
            text: col("Text Color", DEFAULT_DONE_BUTTON.text),
            border: col("Border", DEFAULT_DONE_BUTTON.border),
            borderWidth: num(
                "Border Width",
                DEFAULT_DONE_BUTTON.borderWidth,
                0,
                6
            ),
            radius: {
                type: ControlType.Number,
                title: "Radius",
                defaultValue: DEFAULT_DONE_BUTTON.radius,
                min: -1,
                max: 40,
                step: 1,
                displayStepper: true,
                description: "-1 = same as the form",
            },
            glow: {
                type: ControlType.Boolean,
                title: "Glow",
                defaultValue: true,
            },
        },
    },
    doneButtonFont: fontControl("Done Screen Button", 15, "Bold", {
        letterSpacing: "0.12em",
        lineHeight: "1em",
    }),
    backButton: {
        type: ControlType.Object,
        title: "Back Button",
        description:
            'Set Position to "Under main button" on your phone breakpoint to clear the top-right corner.',
        controls: {
            position: {
                type: ControlType.Enum,
                title: "Position",
                options: ["top", "bottom"],
                optionTitles: ["Top right", "Under main button"],
                defaultValue: DEFAULT_BACK_BUTTON.position,
            },
            label: str("Text", DEFAULT_BACK_BUTTON.label),
            gap: num("Gap Between Buttons", DEFAULT_BACK_BUTTON.gap, 0, 40),
            height: num("Height", DEFAULT_BACK_BUTTON.height, 28, 100),
            fill: col("Fill", DEFAULT_BACK_BUTTON.fill),
            text: col("Text Color", DEFAULT_BACK_BUTTON.text),
            border: col("Border", DEFAULT_BACK_BUTTON.border),
            borderWidth: num(
                "Border Width",
                DEFAULT_BACK_BUTTON.borderWidth,
                0,
                6
            ),
            radius: {
                type: ControlType.Number,
                title: "Radius",
                defaultValue: DEFAULT_BACK_BUTTON.radius,
                min: -1,
                max: 40,
                step: 1,
                displayStepper: true,
                description: "-1 = same as the form",
            },
            showArrow: {
                type: ControlType.Boolean,
                title: "Arrow",
                defaultValue: true,
            },
            arrowSize: num("Arrow Size", DEFAULT_BACK_BUTTON.arrowSize, 8, 32),
        },
    },
    bottomBackFont: fontControl("Back Button (Bottom)", 14, "SemiBold", {
        letterSpacing: "0.1em",
        lineHeight: "1em",
    }),
    placeholderStyle: {
        type: ControlType.Object,
        title: "Placeholder Text",
        description:
            "Uses the Inputs font. Size 0 = same size as what people type.",
        controls: {
            fontSize: {
                type: ControlType.Number,
                title: "Size",
                defaultValue: 0,
                min: 0,
                max: 40,
                step: 1,
                unit: "px",
                displayStepper: true,
            },
            fontWeight: {
                type: ControlType.Enum,
                title: "Weight",
                options: ["same", "300", "400", "500", "600", "700"],
                optionTitles: [
                    "Same as input",
                    "Light",
                    "Regular",
                    "Medium",
                    "SemiBold",
                    "Bold",
                ],
                defaultValue: "same",
            },
            letterSpacing: {
                type: ControlType.Number,
                title: "Letter Spacing",
                defaultValue: 0,
                min: -0.1,
                max: 0.4,
                step: 0.01,
                unit: "em",
                displayStepper: true,
            },
            italic: {
                type: ControlType.Boolean,
                title: "Italic",
                defaultValue: false,
            },
            opacity: {
                type: ControlType.Number,
                title: "Opacity",
                defaultValue: 1,
                min: 0,
                max: 1,
                step: 0.05,
                displayStepper: true,
            },
        },
    },
    vehicleNameFont: fontControl("Vehicle Name", 15, "Bold", {
        letterSpacing: "0.04em",
        lineHeight: "1.2em",
    }),
    vehicleCaptionFont: fontControl("Vehicle Caption & Edit", 11, "SemiBold", {
        letterSpacing: "0.12em",
        lineHeight: "1.2em",
    }),
    vehicleBar: {
        type: ControlType.Object,
        title: "Vehicle Bar (Step 2)",
        controls: {
            layout: {
                type: ControlType.Enum,
                title: "Layout",
                options: ["spread", "stacked", "badge-first", "centered"],
                optionTitles: [
                    "Name ← → Badge",
                    "Name, badge below",
                    "Badge, name below",
                    "Centered stack",
                ],
                defaultValue: DEFAULT_VEHICLE_BAR.layout,
            },
            mobileLayout: {
                type: ControlType.Enum,
                title: "Small Screens",
                options: [
                    "same",
                    "spread",
                    "stacked",
                    "badge-first",
                    "centered",
                ],
                optionTitles: [
                    "Same as above",
                    "Name ← → Badge",
                    "Name, badge below",
                    "Badge, name below",
                    "Centered stack",
                ],
                defaultValue: DEFAULT_VEHICLE_BAR.mobileLayout,
            },
            background: col("Fill", DEFAULT_VEHICLE_BAR.background),
            border: col("Border", DEFAULT_VEHICLE_BAR.border),
            borderWidth: num(
                "Border Width",
                DEFAULT_VEHICLE_BAR.borderWidth,
                0,
                6
            ),
            radius: {
                type: ControlType.Number,
                title: "Radius",
                defaultValue: DEFAULT_VEHICLE_BAR.radius,
                min: -1,
                max: 40,
                step: 1,
                displayStepper: true,
                description: "-1 = same as the form",
            },
            paddingX: num("Padding X", DEFAULT_VEHICLE_BAR.paddingX, 0, 60),
            paddingY: num("Padding Y", DEFAULT_VEHICLE_BAR.paddingY, 0, 60),
            mobilePaddingX: num(
                "Phone Pad X",
                DEFAULT_VEHICLE_BAR.mobilePaddingX,
                0,
                60
            ),
            mobilePaddingY: num(
                "Phone Pad Y",
                DEFAULT_VEHICLE_BAR.mobilePaddingY,
                0,
                60
            ),
            gap: num("Gap", DEFAULT_VEHICLE_BAR.gap, 0, 40),
            captionGap: num(
                "Caption Gap",
                DEFAULT_VEHICLE_BAR.captionGap,
                0,
                30
            ),
            marginTop: num(
                "Space Above",
                DEFAULT_VEHICLE_BAR.marginTop,
                -40,
                60
            ),
            marginBottom: num(
                "Space Below",
                DEFAULT_VEHICLE_BAR.marginBottom,
                -40,
                60
            ),
            showCaption: {
                type: ControlType.Boolean,
                title: "Caption",
                defaultValue: false,
            },
            captionText: str("Caption Text", DEFAULT_VEHICLE_BAR.captionText),
            captionColor: col(
                "Caption Color",
                DEFAULT_VEHICLE_BAR.captionColor
            ),
            showName: {
                type: ControlType.Boolean,
                title: "Vehicle Name",
                defaultValue: true,
            },
            emptyText: str("If Empty", DEFAULT_VEHICLE_BAR.emptyText),
            nameColor: col("Name Color", DEFAULT_VEHICLE_BAR.nameColor),
            showBadge: {
                type: ControlType.Boolean,
                title: "Tier Badge",
                defaultValue: true,
            },
            badgeFill: col("Badge Fill", DEFAULT_VEHICLE_BAR.badgeFill),
            badgeText: col("Badge Text", DEFAULT_VEHICLE_BAR.badgeText),
            badgeBorder: col("Badge Border", DEFAULT_VEHICLE_BAR.badgeBorder),
            badgeBorderWidth: num(
                "Badge Border W",
                DEFAULT_VEHICLE_BAR.badgeBorderWidth,
                0,
                6
            ),
            badgePaddingX: num(
                "Badge Pad X",
                DEFAULT_VEHICLE_BAR.badgePaddingX,
                0,
                40
            ),
            badgePaddingY: num(
                "Badge Pad Y",
                DEFAULT_VEHICLE_BAR.badgePaddingY,
                0,
                30
            ),
            badgeRadius: num(
                "Badge Radius",
                DEFAULT_VEHICLE_BAR.badgeRadius,
                0,
                40
            ),
            showEdit: {
                type: ControlType.Boolean,
                title: "Edit Link",
                defaultValue: false,
            },
            editText: str("Edit Text", DEFAULT_VEHICLE_BAR.editText),
            editColor: col("Edit Color", DEFAULT_VEHICLE_BAR.editColor),
            editUnderline: {
                type: ControlType.Boolean,
                title: "Underline Edit",
                defaultValue: true,
            },
        },
    },
    addressDropdown: {
        type: ControlType.Object,
        title: "Address Dropdown",
        controls: {
            layout: {
                type: ControlType.Enum,
                title: "Street + City",
                options: ["row", "stacked"],
                optionTitles: ["Side by side", "Stacked"],
                defaultValue: DEFAULT_DROPDOWN.layout,
            },
            mobileLayout: {
                type: ControlType.Enum,
                title: "On Phones",
                options: ["same", "row", "stacked"],
                optionTitles: ["Same as above", "Side by side", "Stacked"],
                defaultValue: DEFAULT_DROPDOWN.mobileLayout,
            },
            lineGap: num("Line Gap", DEFAULT_DROPDOWN.lineGap, 0, 20),
            sideGap: num("Side Gap", DEFAULT_DROPDOWN.sideGap, 0, 30),
            showIcon: {
                type: ControlType.Boolean,
                title: "Pin Icon",
                defaultValue: false,
            },
            background: col("Fill", DEFAULT_DROPDOWN.background),
            border: col("Border", DEFAULT_DROPDOWN.border),
            borderWidth: num(
                "Border Width",
                DEFAULT_DROPDOWN.borderWidth,
                0,
                6
            ),
            divider: col("Dividers", DEFAULT_DROPDOWN.divider),
            hoverBg: col("Hover Fill", DEFAULT_DROPDOWN.hoverBg),
            mainText: col("Street Text", DEFAULT_DROPDOWN.mainText),
            subText: col("City Text", DEFAULT_DROPDOWN.subText),
            icon: col("Pin Icon", DEFAULT_DROPDOWN.icon),
            itemHeight: num("Row Height", DEFAULT_DROPDOWN.itemHeight, 32, 100),
            gapAbove: num("Gap Above", DEFAULT_DROPDOWN.gapAbove, 0, 40),
            maxResults: {
                type: ControlType.Number,
                title: "Max Results",
                defaultValue: DEFAULT_DROPDOWN.maxResults,
                min: 1,
                max: 5,
                step: 1,
                displayStepper: true,
            },
            showPoweredBy: {
                type: ControlType.Boolean,
                title: "Google Credit",
                defaultValue: true,
                description:
                    "Google requires this credit when suggestions aren't shown on a map.",
            },
        },
    },

    textCase: {
        type: ControlType.Object,
        title: "Text Case",
        controls: {
            stepLabel: caseCtl("Step 1 of 5", "stepLabel"),
            backButton: caseCtl("Back", "backButton"),
            bottomBack: caseCtl("Back (Bottom)", "bottomBack"),
            doneButton: caseCtl("Done Button", "doneButton"),
            title: caseCtl("Title", "title"),
            subtitle: caseCtl("Subtitle", "subtitle"),
            fieldLabels: caseCtl("Field Labels", "fieldLabels"),
            optionTitles: caseCtl("Option Titles", "optionTitles"),
            optionHints: caseCtl("Option Hints", "optionHints"),
            vehicleChip: caseCtl("Vehicle Name", "vehicleChip"),
            vehicleCaption: caseCtl("Vehicle Caption/Edit", "vehicleCaption"),
            tierBadge: caseCtl("Tier Badge", "tierBadge"),
            totalLabel: caseCtl("Total Label", "totalLabel"),
            button: caseCtl("Button", "button"),
            notes: caseCtl("Notes", "notes"),
            scheduleLabels: caseCtl("Schedule Labels", "scheduleLabels"),
        },
    },
    sizes: {
        type: ControlType.Object,
        title: "Sizes & Gaps",
        controls: {
            padding: num("Padding", DEFAULT_SIZES.padding),
            radius: num("Radius", DEFAULT_SIZES.radius, 0, 40),
            sectionGap: num("Section Gap", DEFAULT_SIZES.sectionGap),
            headerGap: num("Header Gap", DEFAULT_SIZES.headerGap),
            fieldGap: num("Field Gap", DEFAULT_SIZES.fieldGap),
            labelGap: num("Label → Input", DEFAULT_SIZES.labelGap),
            optionGap: num("Option Gap", DEFAULT_SIZES.optionGap),
            footerGap: num("Total → Button", DEFAULT_SIZES.footerGap),
            footerPaddingTop: num(
                "Footer Top Pad",
                DEFAULT_SIZES.footerPaddingTop
            ),
            stepBox: num("Step Box", DEFAULT_SIZES.stepBox, 20, 80),
            stepLineThickness: num(
                "Step Line",
                DEFAULT_SIZES.stepLineThickness,
                1,
                8
            ),
            stepLineGap: num("Step Line Gap", DEFAULT_SIZES.stepLineGap, 0, 40),
            inputHeight: num(
                "Input Height",
                DEFAULT_SIZES.inputHeight,
                32,
                100
            ),
            inputPaddingX: num(
                "Input Padding",
                DEFAULT_SIZES.inputPaddingX,
                4,
                40
            ),
            optionHeight: num(
                "Option Height",
                DEFAULT_SIZES.optionHeight,
                40,
                160
            ),
            optionPaddingX: num(
                "Option Padding",
                DEFAULT_SIZES.optionPaddingX,
                4,
                40
            ),
            buttonHeight: num(
                "Button Height",
                DEFAULT_SIZES.buttonHeight,
                32,
                120
            ),
            iconBox: num("Icon Box", DEFAULT_SIZES.iconBox, 24, 80),
            cardBorderWidth: num(
                "Card Border",
                DEFAULT_SIZES.cardBorderWidth,
                0,
                6
            ),
            inputBorderWidth: num(
                "Input Border",
                DEFAULT_SIZES.inputBorderWidth,
                0,
                6
            ),
            optionBorderWidth: num(
                "Option Border",
                DEFAULT_SIZES.optionBorderWidth,
                0,
                6
            ),
        },
    },
    colors: {
        type: ControlType.Object,
        title: "Colors",
        controls: {
            accent: col("Accent", DEFAULT_COLORS.accent),
            onAccent: col("Text on Accent", DEFAULT_COLORS.onAccent),
            glow: col("Glow", DEFAULT_COLORS.glow),
            asterisk: col("Asterisk", DEFAULT_COLORS.asterisk),
            background: col("Card Fill", DEFAULT_COLORS.background),
            inputBg: col("Input Fill", DEFAULT_COLORS.inputBg),
            optionBg: col("Option Fill", DEFAULT_COLORS.optionBg),
            selectedBg: col("Selected Fill", DEFAULT_COLORS.selectedBg),
            heading: col("Headings", DEFAULT_COLORS.heading),
            text: col("Text", DEFAULT_COLORS.text),
            textSoft: col("Soft Text", DEFAULT_COLORS.textSoft),
            muted: col("Muted Text", DEFAULT_COLORS.muted),
            labelText: col("Field Labels", DEFAULT_COLORS.labelText),
            stepLabel: col("Step 1 of 5", DEFAULT_COLORS.stepLabel),
            backText: col("Back Button", DEFAULT_COLORS.backText),
            placeholder: col("Placeholder", DEFAULT_COLORS.placeholder),
            disabledText: col("Disabled Text", DEFAULT_COLORS.disabledText),
            error: col("Error", DEFAULT_COLORS.error),
        },
    },
    borderColors: {
        type: ControlType.Object,
        title: "Border Colors",
        controls: {
            cardBorder: col("Card", DEFAULT_COLORS.cardBorder),
            divider: col("Footer Divider", DEFAULT_COLORS.divider),
            stepLine: col("Step Line", DEFAULT_COLORS.stepLine),
            stepLineActive: col(
                "Step Line Done",
                DEFAULT_COLORS.stepLineActive
            ),
            stepBoxBorder: col("Step Box", DEFAULT_COLORS.stepBoxBorder),
            inputBorder: col("Input", DEFAULT_COLORS.inputBorder),
            focusBorder: col("Input Focus", DEFAULT_COLORS.focusBorder),
            optionBorder: col("Option", DEFAULT_COLORS.optionBorder),
            optionSelectedBorder: col(
                "Option Selected",
                DEFAULT_COLORS.optionSelectedBorder
            ),
            iconBoxBorder: col("Icon Box", DEFAULT_COLORS.iconBoxBorder),
            infoBorder: col("Info Box", DEFAULT_COLORS.infoBorder),
            chipBorder: col("Vehicle Bar", DEFAULT_COLORS.chipBorder),
        },
    },
    pricing: {
        type: ControlType.Object,
        title: "Pricing",
        description:
            "Keep these the same as the website's pricing section ($149 · $269 · +$30).",
        controls: {
            standardPrice: {
                type: ControlType.Number,
                title: "Standard $",
                defaultValue: DEFAULT_PRICING.standardPrice,
                min: 0,
                max: 5000,
                step: 1,
                displayStepper: true,
            },
            premiumPrice: {
                type: ControlType.Number,
                title: "Truck/Luxury $",
                defaultValue: DEFAULT_PRICING.premiumPrice,
                min: 0,
                max: 5000,
                step: 1,
                displayStepper: true,
            },
            fogPrice: {
                type: ControlType.Number,
                title: "Fog Lights $",
                defaultValue: DEFAULT_PRICING.fogPrice,
                min: 0,
                max: 1000,
                step: 1,
                displayStepper: true,
            },
        },
    },
    labels: {
        type: ControlType.Object,
        title: "Fields & Options",
        controls: objOf(DEFAULT_LABELS, {
            year: "Year Label",
            yearPlaceholder: "Year Placeholder",
            make: "Make Label",
            makePlaceholder: "Make Placeholder",
            model: "Model Label",
            modelPlaceholder: "Model Placeholder",
            name: "Name Label",
            namePlaceholder: "Name Placeholder",
            phone: "Phone Label",
            phonePlaceholder: "Phone Placeholder",
            email: "Email Label",
            emailPlaceholder: "Email Placeholder",
            contactMethod: "Contact Method Label",
            contactText: "Contact: Text",
            contactCall: "Contact: Call",
            contactEmail: "Contact: Email",
            address: "Address Label",
            addressPlaceholder: "Address Placeholder",
            uploadTitle: "Upload Title",
            uploadHint: "Upload Hint",
            uploadReplace: "Upload Done",
            service1Title: "Service 1",
            service1Hint: "Service 1 Hint",
            service2Title: "Service 2",
            service2Hint: "Service 2 Hint",
            condition1Title: "Condition 1",
            condition1Hint: "Condition 1 Hint",
            condition2Title: "Condition 2",
            condition2Hint: "Condition 2 Hint",
            condition3Title: "Condition 3",
            condition3Hint: "Condition 3 Hint",
        }),
    },
    text: {
        type: ControlType.Object,
        title: "Text",
        controls: objOf(
            DEFAULT_TEXT,
            {
                stepWord: '"Step"',
                ofWord: '"of"',
                backLabel: "Back",
                step1Title: "Step 1 Title",
                step1Subtitle: "Step 1 Subtitle",
                step1Note: "Step 1 Note",
                step2Title: "Step 2 Title",
                step2Subtitle: "Step 2 Subtitle",
                step3Title: "Step 3 Title",
                step3Subtitle: "Step 3 Subtitle",
                step4Title: "Contact Title (Step 5)",
                step4Subtitle: "Contact Subtitle",
                step1Error: "Step 1 Error",
                step4Error: "Contact Error",
                standardTierLabel: "Standard Tier",
                premiumTierLabel: "Premium Tier",
                totalLabel: "Total Label",
                continueLabel: "Continue",
                submitLabel: "Submit (Not Connected)",
                selectOptionLabel: "Disabled Button",
                doneTitle: "Done Title (To Confirm)",
                doneMessage: "Done Message (To Confirm)",
                sendErrorMessage: "Send Error",
                outOfAreaMessage: "Outside Area",
                agreementText: "Agreement ({total})",
            },
            [
                "step1Subtitle",
                "step1Note",
                "step2Subtitle",
                "step3Subtitle",
                "step4Subtitle",
                "doneMessage",
                "sendErrorMessage",
                "outOfAreaMessage",
                "agreementText",
            ]
        ),
    },
    scheduleText: {
        type: ControlType.Object,
        title: "Schedule Text",
        description:
            "Step 4. In done messages, {when} is the picked day and time and {contact} is text / call / email.",
        controls: objOf(
            DEFAULT_SCHEDULE_TEXT,
            {
                title: "Step 4 Title",
                subtitle: "Step 4 Subtitle",
                openWord: '"open" (3 open)',
                fullWord: "Full",
                closedWord: "Closed",
                morning: "Morning",
                afternoon: "Afternoon",
                atWord: '"at"',
                pickedTimeCaption: "Picked Time Caption",
                selectTimeLabel: "Button: No Time",
                bookLabel: "Submit (Booked)",
                noSlots: "No Times",
                loading: "Loading",
                loadError: "Load Error",
                retryLabel: "Retry",
                slotTaken: "Time Taken",
                earlierLabel: "Earlier (screen readers)",
                laterLabel: "Later (screen readers)",
                doneBookedTitle: "Done Title (Booked)",
                doneBookedMessage: "Done Message (Booked)",
            },
            ["subtitle", "noSlots", "loadError", "slotTaken", "doneBookedMessage"]
        ),
    },
    scheduling: {
        type: ControlType.Object,
        title: "Scheduling",
        description:
            "Start times offered until the CRM is connected. Once it is, its open hours, days off, bookings and each person's working hours decide.",
        controls: {
            timezone: {
                type: ControlType.String,
                title: "Time Zone",
                defaultValue: DEFAULT_SCHEDULING.timezone,
                description: "Times show in this zone wherever the visitor is.",
            },
            daysAhead: {
                type: ControlType.Number,
                title: "Days Shown",
                defaultValue: DEFAULT_SCHEDULING.daysAhead,
                min: 3,
                max: 60,
                step: 1,
                displayStepper: true,
            },
            openDays: {
                type: ControlType.Object,
                title: "Open Days",
                controls: Object.fromEntries(
                    WEEKDAY_KEYS.map((k, i) => [
                        k,
                        {
                            type: ControlType.Boolean,
                            title: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][i],
                            defaultValue: (DEFAULT_SCHEDULING.openDays as any)[k],
                        },
                    ])
                ),
            },
            firstStart: startTimeControl("First Start", DEFAULT_SCHEDULING.firstStart),
            lastStart: startTimeControl(
                "Last Start",
                DEFAULT_SCHEDULING.lastStart,
                "The latest time an appointment can start."
            ),
            interval: {
                type: ControlType.Enum,
                title: "Every",
                options: ["30", "60", "90", "120"],
                optionTitles: ["30 min", "1 hour", "90 min", "2 hours"],
                defaultValue: String(DEFAULT_SCHEDULING.interval),
            },
            noticeHours: {
                type: ControlType.Number,
                title: "Notice",
                defaultValue: DEFAULT_SCHEDULING.noticeHours,
                min: 0,
                max: 72,
                step: 1,
                unit: " h",
                displayStepper: true,
                description: "No start times sooner than this.",
            },
        },
    },
    crm: {
        type: ControlType.Object,
        title: "CRM Connection",
        description:
            "Where open times come from and bookings go. Leave both empty to use Regen Light's CRM (built in). Supabase: paste the project URL and its publishable (anon) key. Your own server: paste its base URL (see booking/README.md). Never paste a secret or service-role key.",
        controls: {
            // Regen Light's CRM (Supabase project RegenCRM); the key is the public one.
            url: {
                type: ControlType.String,
                title: "URL",
                defaultValue: "https://wlnpjbceqkczpovbhmhz.supabase.co",
                placeholder: "https://xxxx.supabase.co",
            },
            key: {
                type: ControlType.String,
                title: "Public Key",
                defaultValue: "sb_publishable_VQmuQwMC18q0PijamBpvhg_xejOktOD",
                placeholder: "sb_publishable_… or eyJ…",
            },
            mode: {
                type: ControlType.Enum,
                title: "Type",
                options: ["auto", "supabase", "http"],
                optionTitles: ["Detect from URL", "Supabase", "Own server"],
                defaultValue: "auto",
            },
        },
    },
    behavior: {
        type: ControlType.Object,
        title: "Behavior",
        controls: {
            labelColon: {
                type: ControlType.Boolean,
                title: "Label Colon",
                defaultValue: true,
            },
            showAsterisk: {
                type: ControlType.Boolean,
                title: "Required *",
                defaultValue: true,
            },
            rememberProgress: {
                type: ControlType.Boolean,
                title: "Save Progress",
                defaultValue: true,
                description:
                    "Keeps answers while visitors move around the site. A refresh clears them.",
            },
            scrollOffset: {
                type: ControlType.Number,
                title: "Scroll Gap",
                defaultValue: DEFAULT_BEHAVIOR.scrollOffset,
                min: 0,
                max: 300,
                step: 4,
                unit: "px",
                displayStepper: true,
                description:
                    "Each Continue scrolls back to the top of the form, leaving this much room above it (the height of a fixed site header).",
            },
            fitScreen: {
                type: ControlType.Boolean,
                title: "Fit Screen",
                defaultValue: false,
                description:
                    "Also keeps the form within the window (minus Scroll Gap). Usually leave off and set the height on the canvas instead.",
            },
            maxHeight: {
                type: ControlType.Number,
                title: "Max Height",
                defaultValue: DEFAULT_BEHAVIOR.maxHeight,
                min: 440,
                max: 1400,
                step: 10,
                unit: "px",
                displayStepper: true,
                hidden: (p: any) => p.fitScreen === false,
            },
            biasLat: {
                type: ControlType.Number,
                title: "Area Lat",
                defaultValue: 37.7799,
                step: 0.0001,
                displayStepper: false,
            },
            biasLng: {
                type: ControlType.Number,
                title: "Area Lng",
                defaultValue: -121.978,
                step: 0.0001,
                displayStepper: false,
            },
        },
    },
    submitUrl: {
        type: ControlType.String,
        title: "Submit URL",
        defaultValue: "",
        placeholder: "https://script.google.com/macros/s/…/exec",
        description:
            "Optional extra copy of every request (Google Sheet + Gmail: the Apps Script web app's /exec URL; Formspree, Zapier and Make work too). Works alongside the CRM connection.",
    },
    termsUrl: {
        type: ControlType.Link,
        title: "Terms Link",
        description: "Your Terms of Service page. \"Terms of Service\" in the agreement box opens it.",
    },
    cancellationUrl: {
        type: ControlType.Link,
        title: "Cancel Policy Link",
        description: "Your Reschedule & Cancellation page, linked the same way.",
    },
    googleApiKey: {
        type: ControlType.String,
        title: "Google API Key",
        defaultValue: "",
        placeholder: "AIza…",
        description: "Enables real address suggestions (Places API New).",
    },
    onSubmit: { type: ControlType.EventHandler, title: "On Submit" },
})
