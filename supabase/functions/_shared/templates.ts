// Every automatic email's words and layout, kept apart from the functions that send them so
// they can be previewed (scripts/email-previews.mjs) without sending anything.
// Each returns { subject, text, html }.
import { details, link, list, page, para, type Row } from './email.ts';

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
    subject: `You're booked: ${d.day} at ${d.start}`,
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
      b.phone ? `Need to change anything? Call or text ${prettyPhone(b.phone)}, or just reply to this email.` : 'Need to change anything? Just reply to this email.',
      '',
      `Thanks for booking with ${b.name}!`,
    ]),
    html: page({
      preheader: `${d.tech} will see you ${d.day} at ${d.start}.`,
      eyebrow: 'Appointment confirmed',
      block: { tag: 'Your appointment', big: d.day, small: `${d.start} – ${d.end}` },
      tag: 'Confirmed',
      heading: `You're booked, ${name}`,
      lead: `${d.tech} will come to you for your ${d.service.toLowerCase()}. Here's everything in one place.`,
      sections: [
        details(rows),
        para(`We'll send a reminder before your appointment. ${change}`, { html: true }),
      ],
      footer: foot(b, `You're getting this because you booked with ${b.name}.`),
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
}): Email {
  const linkTo = `${PORTAL}#jobs/upcoming/${d.jobId}`;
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
    subject: `New booking request: ${d.clientName}, ${d.day} ${d.start}`,
    text: lines([
      'New booking request from the website.',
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
      eyebrow: 'New booking request',
      tag: 'From the website',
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
    subject: `EMERGENCY: ${d.tech} called off. ${d.clientName}, ${d.day} ${d.start} is not covered`,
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
    subject: one ? `Nobody's on ${one.clientName}'s job, ${one.when}` : `${n} jobs in the next day have nobody on them`,
    text: lines([
      n === 1 ? 'This job starts within a day and has no technician on it:' : `These ${n} jobs start within a day and have no technician on them:`,
      '',
      ...d.jobs.map((j) => `• ${j.when} · ${j.clientName}${j.car ? ` · ${j.car}` : ''}${j.confirmed ? '' : ' (request, not confirmed yet)'}\n  ${PORTAL}#jobs/upcoming/${j.id}`),
      '',
      'Pick who’s going in the CRM, or let the client know.',
    ]),
    html: page({
      preheader: one ? `${one.when} · ${one.clientName}. Pick who's going.` : `${n} jobs need a technician.`,
      eyebrow: 'Not covered',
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
    subject: one ? `Running low: ${one.name}${one.onHand <= 0 ? ' (out)' : ''}` : `Running low: ${n} supplies to reorder`,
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
    subject: `${d.inviter ? `${d.inviter} added you` : 'You’re invited'} to ${d.business.name}`,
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
      eyebrow: 'Team invite',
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
    subject: `Reset your ${d.business.name} password`,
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
      eyebrow: 'Password reset',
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

