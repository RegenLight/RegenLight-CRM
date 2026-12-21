// Every automatic email's words and layout, kept apart from the functions that send them so
// they can be previewed (scripts/email-previews.mjs) without sending anything.
// Each returns { subject, text, html }.
import { details, esc, link, list, page, para, type Row } from './email.ts';

export const PORTAL = 'https://portal.regenlights.com/';

export type Business = { name: string; phone?: string | null; email?: string | null; website?: string | null };
export type Email = { subject: string; text: string; html: string };

const foot = (b: Business, reason: string) => ({
  business: b.name || 'Regen Light',
  phone: b.phone || undefined,
  website: b.website || undefined,
  reason,
});
const lines = (all: (string | false | null | undefined)[]) =>
  all
    .filter((l) => l !== false && l != null)
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n');
const maps = (address: string) => `https://maps.google.com/?q=${encodeURIComponent(address)}`;
const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
const prettyPhone = (p: string) => {
  const d = String(p ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(p ?? '');
};
const first = (name: string) => String(name ?? '').trim().split(/\s+/)[0] || '';

/* ───────────── To the client: past projects, before the appointment ───────────── */

export function galleryPreview(d: {
  business: Business;
  clientName: string;
  car: string; // "Honda Pilot"
  when: string; // "today at 2 PM" · "tomorrow at 2 PM" · "on Tue, Dec 16 at 2 PM"
  day: string; // "Today" · "Tuesday, Dec 16"
  time: string; // "2:00 PM"
  tech: string; // "Jahari"
  link: string;
  /** The client's unsubscribe page. Promotional, so it carries one. */
  unsubscribeUrl?: string;
}): Email {
  const name = first(d.clientName) || 'there';
  const b = d.business;
  const car = d.car || 'car';
  const change = b.phone
    ? `Need to change anything? Call or text ${link(prettyPhone(b.phone), tel(b.phone))}, or just reply to this email.`
    : 'Need to change anything? Just reply to this email.';
  return {
    subject: `${name}, see what's next for your ${car}`.toUpperCase(),
    text: lines([
      `Hey ${name}, we're excited to work on your ${car} ${d.when}!`,
      '',
      'Here are some past projects to get you excited about your results:',
      d.link,
      '',
      `See you ${d.when}.`,
      `– ${d.tech}, ${b.name}`,
      '',
      b.phone ? `Need to change anything? Call or text ${prettyPhone(b.phone)}, or just reply to this email.` : 'Need to change anything? Just reply to this email.',
      d.unsubscribeUrl && '',
      d.unsubscribeUrl && `Unsubscribe: ${d.unsubscribeUrl}`,
    ]),
    html: page({
      preheader: `Real cars we've restored, before and after. See you ${d.when}.`,
      eyebrow: 'Past projects',
      block: { tag: 'Your appointment', big: d.day, small: d.time },
      heading: `Hey ${name}, your ${car} is next`,
      lead: `We're excited to work on your ${car}! Here are some past projects to get you excited about your results.`,
      sections: [
        para(`Tap below to see real cars we've restored, before and after. Then ${esc(d.tech)} will see you ${esc(d.when)}.`, { html: true }),
        para(change, { html: true }),
      ],
      cta: { text: 'View past projects', href: d.link },
      footer: {
        ...foot(b, `You're getting this because you have an appointment with ${b.name || 'Regen Light'}.`),
        unsubscribe: d.unsubscribeUrl,
      },
    }),
  };
}

/* ───────────── To the client: "You're booked" ───────────── */

export function bookingConfirmed(d: {
  business: Business;
  clientName: string;
  day: string; // "Tuesday, Dec 8"
  start: string; // "9:00 AM"
  end: string;
  tech: string;
  service: string;
  car: string;
  address: string;
  total: string;
  warrantyMonths: number;
  /** What the client agreed to when booking, word for word, and when ("Dec 8, 2026, 10:14 AM"). */
  agreement?: { text: string; at: string } | null;
}): Email {
  const name = first(d.clientName) || 'there';
  const b = d.business;
  const change = b.phone
    ? `Need to change anything? Call or text ${link(prettyPhone(b.phone), tel(b.phone))}, or just reply to this email.`
    : 'Need to change anything? Just reply to this email.';
  const rows: Row[] = [
    { label: 'Technician', value: d.tech },
    { label: 'Service', value: d.service },
    { label: 'Vehicle', value: d.car },
    { label: 'Where', value: d.address, href: d.address ? maps(d.address) : undefined },
    { label: 'Total', value: d.total, strong: true, note: d.warrantyMonths ? `Includes a ${d.warrantyMonths}-month warranty` : '' },
  ];
  return {
    subject: `APPOINTMENT CONFIRMED: ${d.day} at ${d.start}`.toUpperCase(),
    text: lines([
      `Hi ${name}, you're booked!`,
      '',
      `When: ${d.day}, ${d.start} to ${d.end}`,
      `Technician: ${d.tech}`,
      `Service: ${d.service}`,
      d.car && `Vehicle: ${d.car}`,
      d.address && `Where: ${d.address}`,
      `Total: ${d.total}`,
      d.warrantyMonths ? `Includes a ${d.warrantyMonths}-month warranty.` : '',
      '',
      `${d.tech} will come to you. We'll send a reminder before your appointment.`,
      d.agreement ? '' : false,
      d.agreement ? `Your booking agreement (accepted ${d.agreement.at}):` : false,
      d.agreement ? `"${d.agreement.text}"` : false,
      d.agreement ? '' : false,
      b.phone ? `Need to change anything? Call or text ${prettyPhone(b.phone)}, or just reply to this email.` : 'Need to change anything? Just reply to this email.',
      '',
      `Thanks for booking with ${b.name}!`,
    ]),
    html: page({
      preheader: `${d.tech} will see you ${d.day} at ${d.start}.`,
      eyebrow: 'Appointment',
      block: { tag: 'Your appointment', big: d.day, small: `${d.start} – ${d.end}` },
      tag: 'Confirmed',
      heading: `You're booked, ${name}`,
      lead: `${d.tech} will come to you for your ${d.service}. Here's everything in one place.`,
      sections: [
        details(rows),
        para(`We'll send a reminder before your appointment. ${change}`, { html: true }),
        ...(d.agreement
          ? [para(`Your booking agreement, accepted ${d.agreement.at}: “${d.agreement.text}”`)]
          : []),
      ],
      footer: foot(b, `You're getting this because you booked with ${b.name}.`),
    }),
  };
}

/* ───────────── To the client: their request went through ───────────── */

export function requestSent(d: {
  business: Business;
  clientName: string;
  day: string; // "Tuesday, Dec 8"
  start: string; // "9:00 AM"
  end: string;
  service: string;
  car: string;
  address: string;
  price: string;
}): Email {
  const name = first(d.clientName) || 'there';
  const b = d.business;
  const who = b.name || 'Regen Light';
  const change = b.phone
    ? `Questions? Call or text ${link(prettyPhone(b.phone), tel(b.phone))}, or just reply to this email.`
    : 'Questions? Just reply to this email.';
  const rows: Row[] = [
    { label: 'Service', value: d.service },
    { label: 'Vehicle', value: d.car },
    { label: 'Where', value: d.address, href: d.address ? maps(d.address) : undefined },
    { label: 'Price', value: d.price, strong: true },
  ];
  const confirmLine = `Once it's confirmed, you'll get a new email telling you your appointment for ${d.day} at ${d.start} is confirmed.`;
  const elseLine = `If we're booked or closed that day, we'll let you know. We'll reach out up to 3 times to find you another day that works, and then you'll get your confirmation.`;
  return {
    subject: `APPOINTMENT REQUEST SENT: ${d.day} at ${d.start}`.toUpperCase(),
    text: lines([
      `Hi ${name}, your request was just sent!`,
      '',
      `${who} is looking it over now.`,
      '',
      `You asked for: ${d.day}, ${d.start} to ${d.end}`,
      d.service && `Service: ${d.service}`,
      d.car && `Vehicle: ${d.car}`,
      d.address && `Where: ${d.address}`,
      d.price && `Price: ${d.price}`,
      '',
      confirmLine,
      '',
      elseLine,
      '',
      b.phone ? `Questions? Call or text ${prettyPhone(b.phone)}, or just reply to this email.` : 'Questions? Just reply to this email.',
      '',
      `Thanks for choosing ${who}!`,
    ]),
    html: page({
      preheader: `${who} is looking it over. You'll get a confirmation email next.`,
      eyebrow: 'Request',
      tag: 'In review',
      heading: `${name}, request sent`,
      lead: `${who} is looking it over now. Nothing else to do on your end.`,
      block: { tag: 'You asked for', big: d.day, small: `${d.start} – ${d.end}` },
      sections: [
        details(rows),
        para(confirmLine),
        para(elseLine),
        para(change, { html: true }),
      ],
      footer: foot(b, `You're getting this because you asked to book with ${who}.`),
    }),
  };
}

/* ───────────── To the team: a new website booking ───────────── */

export function newRequest(d: {
  business: Business;
  jobId: string;
  clientName: string;
  phone: string;
  email: string;
  prefers: string;
  day: string; // "Tuesday, Dec 8"
  start: string;
  end: string;
  car: string;
  service: string;
  condition: string;
  address: string;
  price: string;
  /** 'gallery' (the quote form on the gallery page) or 'card' (the business card's QR code) */
  from?: string | null;
}): Email {
  const linkTo = `${PORTAL}#jobs/upcoming/${d.jobId}`;
  const where = d.from === 'card' ? 'the business card QR code' : d.from === 'gallery' ? 'the gallery page' : 'the website';
  const fromTag = d.from === 'card' ? 'From the business card' : d.from === 'gallery' ? 'From the gallery' : 'From the website';
  const rows: Row[] = [
    { label: 'Phone', value: d.phone ? prettyPhone(d.phone) : '', href: d.phone ? tel(d.phone) : undefined },
    { label: 'Email', value: d.email, href: d.email ? `mailto:${d.email}` : undefined },
    { label: 'Prefers', value: d.prefers },
    { label: 'Vehicle', value: d.car },
    { label: 'Service', value: `${d.service}${d.condition ? ` · ${d.condition}` : ''}` },
    { label: 'Where', value: d.address, href: d.address ? maps(d.address) : undefined },
    { label: 'Price', value: d.price, strong: true },
  ];
  return {
    subject: `APPOINTMENT REQUEST SENT: ${d.clientName} · ${d.day} at ${d.start}`.toUpperCase(),
    text: lines([
      `New booking request from ${where}.`,
      '',
      `When: ${d.day}, ${d.start} to ${d.end}`,
      `Client: ${d.clientName}`,
      d.phone && `Phone: ${prettyPhone(d.phone)}`,
      d.email && `Email: ${d.email}`,
      d.prefers && `Prefers: ${d.prefers}`,
      d.car && `Vehicle: ${d.car}`,
      `Service: ${d.service}${d.condition ? ` (${d.condition})` : ''}`,
      d.address && `Where: ${d.address}`,
      `Price: ${d.price}`,
      '',
      'Confirm it and pick who\'s going in the CRM:',
      linkTo,
    ]),
    html: page({
      preheader: `${d.day}, ${d.start}${d.car ? ` · ${d.car}` : ''} · ${d.price}`,
      eyebrow: 'Request',
      tag: fromTag,
      heading: d.clientName,
      lead: 'Just booked online. Confirm it and pick who’s going.',
      block: { tag: 'They picked', big: d.day, small: `${d.start} – ${d.end}` },
      sections: [details(rows)],
      cta: { text: 'Open in the CRM', href: linkTo },
      footer: foot(d.business, `Sent to the owner, admins and managers for every website booking. Reply to answer ${first(d.clientName) || 'the client'} directly.`),
    }),
  };
}

/* ───────────── To the team: a technician called off ───────────── */

export function calledOff(d: {
  business: Business;
  jobId: string;
  tech: string;
  reason: string;
  clientName: string;
  clientPhone: string;
  day: string;
  start: string;
  end: string;
  car: string;
  address: string;
}): Email {
  const linkTo = `${PORTAL}#jobs/upcoming/${d.jobId}`;
  const rows: Row[] = [
    { label: 'Reason', value: d.reason },
    { label: 'Client', value: d.clientName },
    { label: 'Phone', value: d.clientPhone ? prettyPhone(d.clientPhone) : '', href: d.clientPhone ? tel(d.clientPhone) : undefined },
    { label: 'Vehicle', value: d.car },
    { label: 'Where', value: d.address, href: d.address ? maps(d.address) : undefined },
  ];
  return {
    subject: `EMERGENCY: ${d.tech} called off · ${d.clientName}, ${d.day} at ${d.start}`.toUpperCase(),
    text: lines([
      'Emergency: technician called off. This appointment is no longer covered.',
      '',
      `Technician: ${d.tech}${d.reason ? ` (${d.reason})` : ''}`,
      `Client: ${d.clientName}${d.clientPhone ? `, ${prettyPhone(d.clientPhone)}` : ''}`,
      `When: ${d.day}, ${d.start} to ${d.end}`,
      d.car && `Vehicle: ${d.car}`,
      d.address && `Where: ${d.address}`,
      '',
      "The client hasn't been told anything. Reassign it or reschedule them:",
      linkTo,
    ]),
    html: page({
      preheader: `${d.clientName}'s appointment ${d.day} at ${d.start} has nobody on it.`,
      eyebrow: 'Emergency',
      tone: 'red',
      tag: 'Not covered',
      heading: `${d.tech} called off`,
      lead: `${first(d.clientName) || 'The client'}’s appointment has nobody on it, and they haven’t been told anything yet.`,
      block: { tag: 'Needs someone', big: d.day, small: `${d.start} – ${d.end}` },
      sections: [details(rows)],
      cta: { text: 'Reassign or reschedule', href: linkTo },
      footer: foot(d.business, 'Sent to the owner, admins and managers the moment a technician is marked out of a booked job.'),
    }),
  };
}

/* ───────────── To the team: jobs coming up with nobody on them ───────────── */

export function needsCoverage(d: {
  business: Business;
  /** when: "Tue, Dec 8 · 9:00 AM" for a row; day: "Tuesday, Dec 8" and time: "9:00 AM" for the block */
  jobs: { id: string; when: string; day: string; time: string; clientName: string; car: string; area: string; confirmed: boolean }[];
}): Email {
  const n = d.jobs.length;
  const one = n === 1 ? d.jobs[0] : null;
  return {
    subject: (one ? `NOBODY ON THIS JOB: ${one.clientName} · ${one.when}` : `NOBODY ON ${n} JOBS: in the next day`).toUpperCase(),
    text: lines([
      n === 1 ? 'This job starts within a day and has no technician on it:' : `These ${n} jobs start within a day and have no technician on them:`,
      '',
      ...d.jobs.map((j) => `• ${j.when} · ${j.clientName}${j.car ? ` · ${j.car}` : ''}${j.confirmed ? '' : ' (request, not confirmed yet)'}\n  ${PORTAL}#jobs/upcoming/${j.id}`),
      '',
      'Pick who’s going in the CRM, or let the client know.',
    ]),
    html: page({
      preheader: one ? `${one.when} · ${one.clientName}. Pick who's going.` : `${n} jobs need a technician.`,
      eyebrow: 'Coverage',
      tone: 'red',
      tag: 'No technician',
      heading: n === 1 ? 'Nobody’s on this job' : `Nobody’s on ${n} jobs`,
      lead: `${n === 1 ? 'It starts' : 'They start'} within the next day. Pick who’s going, or let the client know.`,
      block: { tag: 'Starting soon', big: one ? one.day : `${n} jobs`, small: one ? `${one.time} · ${one.clientName}` : 'No technician yet' },
      sections: [
        list(
          d.jobs.map((j) => ({
            title: j.when,
            sub: [j.clientName, j.car, j.area].filter(Boolean).join(' · '),
            tag: j.confirmed ? 'No tech' : 'Request',
            tagTone: j.confirmed ? 'red' : 'quiet',
            href: `${PORTAL}#jobs/upcoming/${j.id}`,
          })),
        ),
      ],
      cta: { text: one ? 'Open the job' : 'Open the schedule', href: one ? `${PORTAL}#jobs/upcoming/${one.id}` : `${PORTAL}#jobs/upcoming` },
      footer: foot(d.business, 'Sent to the owner, admins and managers once per job, the day before, when nobody is on it.'),
    }),
  };
}

/* ───────────── To the team: an employee asked for time off ───────────── */

export function timeOffRequest(d: {
  business: Business;
  name: string;
  kind: string;
  /** "Wed, Dec 24 – Fri, Dec 26" */
  days: string;
  count: number;
  note: string | null;
  /** Their jobs on those days, which someone else has to cover if it's approved */
  jobs: { id: string; when: string; clientName: string; car: string }[];
}): Email {
  const n = d.jobs.length;
  const link = `${PORTAL}#app-settings/team`;
  return {
    subject: `TIME OFF REQUEST: ${d.name} · ${d.days}`.toUpperCase(),
    text: lines([
      `${d.name} asked for ${d.kind.toLowerCase()} time off:`,
      `${d.days} (${d.count} day${d.count === 1 ? '' : 's'})`,
      d.note && `Note: ${d.note}`,
      '',
      n ? `${n === 1 ? 'This job needs' : `These ${n} jobs need`} someone else if you approve:` : 'They have no jobs on those days.',
      ...d.jobs.map((j) => `• ${j.when} · ${j.clientName}${j.car ? ` · ${j.car}` : ''}\n  ${PORTAL}#jobs/upcoming/${j.id}`),
      '',
      `Approve or decline it: ${link}`,
    ]),
    html: page({
      preheader: `${d.days}. ${n ? `${n} job${n === 1 ? '' : 's'} to cover.` : 'No jobs to cover.'}`,
      eyebrow: 'Time off',
      tone: 'amber',
      tag: 'Request',
      heading: `${first(d.name)} asked for time off`,
      lead: `${d.kind}${d.note ? `: ${d.note}` : ''}. Approve or decline it in the CRM.`,
      block: { tag: `${d.count} day${d.count === 1 ? '' : 's'}`, big: d.days, small: n ? `${n} job${n === 1 ? '' : 's'} to cover` : 'No jobs to cover' },
      sections: n
        ? [
            para(n === 1 ? 'If you approve, this job needs someone else:' : `If you approve, these ${n} jobs need someone else:`),
            list(d.jobs.map((j) => ({ title: j.when, sub: [j.clientName, j.car].filter(Boolean).join(' · '), tag: 'Cover', tagTone: 'amber', href: `${PORTAL}#jobs/upcoming/${j.id}` }))),
          ]
        : [],
      cta: { text: 'Approve or decline', href: link },
      footer: foot(d.business, 'Sent to the owner, admins and managers when someone on the team asks for time off.'),
    }),
  };
}

/* ───────────── To the employee: their time off was approved or declined ───────────── */

export function timeOffDecided(d: { business: Business; firstName: string; approved: boolean; days: string; decidedBy: string }): Email {
  return {
    subject: `TIME OFF ${d.approved ? 'approved' : 'declined'}: ${d.days}`.toUpperCase(),
    text: lines([
      `Hi ${d.firstName},`,
      '',
      d.approved ? `Your time off is approved: ${d.days}. You're off the schedule those days.` : `Your time off request for ${d.days} was declined. Talk to ${d.decidedBy} if you have questions.`,
      '',
      `${PORTAL}#app-settings/team`,
    ]),
    html: page({
      preheader: d.approved ? `You're off ${d.days}.` : `Your request for ${d.days} was declined.`,
      eyebrow: 'Time off',
      tone: d.approved ? 'lime' : 'red',
      tag: d.approved ? 'Approved' : 'Declined',
      heading: d.approved ? 'Your time off is approved' : 'Your time off was declined',
      lead: d.approved ? `You're off the schedule those days, ${d.firstName}.` : `Talk to ${d.decidedBy} if you have questions.`,
      block: { tag: d.approved ? 'Off' : 'Declined', big: d.days, small: `By ${d.decidedBy}` },
      sections: [],
      cta: { text: 'Open the CRM', href: `${PORTAL}#app-settings/team` },
      footer: foot(d.business, 'Sent when your time off request is approved or declined.'),
    }),
  };
}

/* ───────────── To the team: supplies running low ───────────── */

export function materialsLow(d: {
  business: Business;
  items: { name: string; onHand: number; reorderAt: number; unit: string; buyUrl?: string }[];
}): Email {
  const n = d.items.length;
  const amount = (x: number, unit: string) => `${Number(x.toFixed(2))}${unit ? ` ${unit}${x === 1 || /s$/.test(unit) ? '' : 's'}` : ''}`;
  const out = d.items.filter((i) => i.onHand <= 0).length;
  const one = n === 1 ? d.items[0] : null;
  return {
    subject: (one ? `RUNNING LOW: ${one.name}${one.onHand <= 0 ? ' (out)' : ''}` : `RUNNING LOW: ${n} supplies to reorder`).toUpperCase(),
    text: lines([
      n === 1 ? 'This hit its reorder point:' : `These ${n} hit their reorder point:`,
      '',
      ...d.items.map((i) => `• ${i.name}: ${i.onHand <= 0 ? 'out' : `${amount(i.onHand, i.unit)} left`} (reorder at ${amount(i.reorderAt, i.unit)})${i.buyUrl ? `\n  Reorder: ${i.buyUrl}` : ''}`),
      '',
      `Update the counts once you restock: ${PORTAL}#app-settings/inventory`,
    ]),
    html: page({
      preheader: d.items.map((i) => i.name).join(', '),
      eyebrow: 'Supplies',
      tone: 'amber',
      tag: out ? `${out} out` : 'Reorder',
      heading: n === 1 ? `${one!.name} is running low` : 'Running low',
      lead: n === 1 ? 'It hit its reorder point. Order more before the next jobs.' : `${n} supplies hit their reorder point. Order more before the next jobs.`,
      block: n === 1
        ? { tag: 'Left on hand', big: one!.onHand <= 0 ? 'Out' : amount(one!.onHand, one!.unit), small: `Reorder at ${amount(one!.reorderAt, one!.unit)}` }
        : { tag: 'To reorder', big: `${n} items`, small: out ? `${out} already out` : 'Before they run out' },
      sections: [
        list(
          d.items.map((i) => ({
            title: i.name,
            sub: `${i.onHand <= 0 ? 'None' : amount(i.onHand, i.unit)} left · reorder at ${amount(i.reorderAt, i.unit)}`,
            tag: i.onHand <= 0 ? 'Out' : 'Low',
            tagTone: i.onHand <= 0 ? 'red' : 'amber',
            action: i.buyUrl ? { text: 'Reorder', href: i.buyUrl, tone: 'amber' } : undefined,
          })),
        ),
      ],
      cta: { text: 'Update counts', href: `${PORTAL}#app-settings/inventory` },
      footer: foot(d.business, 'Sent to the owner, admins and managers when a supply drops to its reorder point. Change reorder points in Settings → Inventory.'),
    }),
  };
}

/* ───────────── Sign-in: team invite and password reset ───────────── */

export function teamInvite(d: { business: Business; firstName: string; inviter: string; role: string; link: string }): Email {
  const name = d.firstName || 'there';
  return {
    subject: `TEAM INVITE: ${d.inviter ? `${d.inviter} added you to` : 'join'} ${d.business.name}`.toUpperCase(),
    text: lines([
      `Hi ${name},`,
      '',
      `${d.inviter || 'The team'} added you to ${d.business.name}'s CRM${d.role ? ` as ${d.role}` : ''}. Set a password to get started:`,
      d.link,
      '',
      'The link works once. If it has expired, ask for a new one.',
    ]),
    html: page({
      preheader: `Set a password to get started with ${d.business.name}.`,
      eyebrow: 'Invite',
      block: { tag: 'You’re joining', big: d.business.name, small: d.role ? `As ${d.role}` : 'The team' },
      tag: 'You’re in',
      heading: `Welcome, ${name}`,
      lead: `${d.inviter || 'The team'} added you to ${d.business.name}’s CRM${d.role ? ` as ${d.role}` : ''}. Set a password to see your schedule and jobs.`,
      sections: [],
      cta: { text: 'Set my password', href: d.link },
      footer: foot(d.business, `The link works once. If it has expired, ask for a new one. Not expecting this? You can ignore it.`),
    }),
  };
}

export function passwordReset(d: { business: Business; firstName: string; email?: string; link: string }): Email {
  return {
    subject: `PASSWORD RESET: ${d.business.name}`.toUpperCase(),
    text: lines([
      `Hi ${d.firstName || 'there'},`,
      '',
      'Use this link to set a new password for the CRM:',
      d.link,
      '',
      "Didn't ask for this? You can ignore this email; your password stays the same.",
    ]),
    html: page({
      preheader: 'Set a new password for the CRM.',
      eyebrow: 'Password',
      tag: 'Your account',
      heading: 'Reset your password',
      block: { tag: 'Signing in as', big: d.firstName || 'You', small: d.email || `${d.business.name} CRM`, plain: !!d.email },
      lead: `${d.firstName ? `Hi ${d.firstName}. ` : ''}Tap below to set a new password for the ${d.business.name} CRM.`,
      sections: [],
      cta: { text: 'Set a new password', href: d.link },
      footer: foot(d.business, 'Didn’t ask for this? You can ignore this email; your password stays the same. The link works once.'),
    }),
  };
}


/* ───────────── To past clients: a message the owner wrote (Marketing tab) ───────────── */

/** {first_name} in the owner's words becomes each client's first name ("there" if unknown). */
export const personalize = (text: string, name: string) =>
  String(text ?? '').replace(/\{\s*first[_ ]?name\s*\}/gi, first(name) || 'there');

export function marketingEmail(d: {
  business: Business;
  clientName: string;
  subject: string;
  headline?: string | null;
  message: string;
  button?: { text: string; url: string } | null;
  unsubscribeUrl: string;
}): Email {
  const subject = personalize(d.subject, d.clientName).toUpperCase();
  const message = personalize(d.message, d.clientName).trim();
  const paragraphs = message.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const heading = personalize(d.headline || d.subject, d.clientName);
  return {
    subject,
    text: lines([
      ...paragraphs.flatMap((p) => [p, '']),
      d.button && `${d.button.text}: ${d.button.url}`,
      '',
      `${d.business.name || 'Regen Light'}`,
      `Unsubscribe: ${d.unsubscribeUrl}`,
    ]),
    html: page({
      preheader: paragraphs[0]?.slice(0, 120) ?? subject,
      eyebrow: '',
      heading,
      sections: paragraphs.map((p) => para(p.replace(/\n/g, ' '), { color: '#f8f7ef', size: 16 })),
      cta: d.button ? { text: d.button.text, href: d.button.url } : undefined,
      footer: {
        ...foot(d.business, `You’re getting this because ${d.business.name || 'we'} worked on your car.`),
        unsubscribe: d.unsubscribeUrl,
      },
    }),
  };
}
