// Alerts the team gets without anyone pressing a button:
//
//   POST { kind: 'materials' }   from the database, when a supply drops to its reorder point.
//                                Every supply that's low and hasn't been emailed about yet goes
//                                in one email (a job that uses up three things sends one).
//   POST { kind: 'coverage' }    from a schedule every 30 minutes: jobs starting in the next
//                                24 hours with nobody on them, once per job.
//   POST { kind: 'timeoff', id } from the database, when someone asks for time off: the days,
//                                and their jobs that need covering. Once per request.
//   POST { kind: 'timeoff_decided', id }
//                                when a request is approved or declined: tells the employee.
//   → { ok: true, sent } | { ok: true, nothing: true } | { error: ... }
//
// Calling it by hand can't send anything new: it only ever emails about what's really low or
// uncovered and not emailed yet, and marks it so it's sent once.
// Goes to the business email in Settings plus every active owner, admin and manager.
// Sends through Gmail (GMAIL_USER + GMAIL_APP_PASSWORD) or Resend: see ../_shared/mail.ts.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mailReady, NOT_SET_UP, sendMail } from '../_shared/mail.ts';
import { materialsLow, needsCoverage, timeOffDecided, timeOffRequest } from '../_shared/templates.ts';

Deno.serve(async (req) => {
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  let kind = '';
  let id = '';
  try {
    const body = await req.json();
    kind = String(body?.kind ?? '');
    id = String(body?.id ?? '');
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  if (!['materials', 'coverage', 'timeoff', 'timeoff_decided'].includes(kind)) return reply(400, { error: 'bad_request' });
  if (kind.startsWith('timeoff') && !/^[0-9a-f-]{36}$/.test(id)) return reply(400, { error: 'bad_request' });
  if (!mailReady()) return reply(503, { error: 'not_configured', message: NOT_SET_UP });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [{ data: settings }, { data: managers }] = await Promise.all([
    admin.from('business_settings').select('timezone, business_name, business_email, business_phone, website').eq('id', true).maybeSingle(),
    admin.from('staff_members').select('user_id').eq('active', true).in('role', ['owner', 'admin', 'manager']),
  ]);
  const business = {
    name: settings?.business_name || 'Regen Light',
    phone: settings?.business_phone,
    email: settings?.business_email,
    website: settings?.website,
  };
  const tz = settings?.timezone || 'America/Los_Angeles';

  const recipients = async () => {
    const emails = new Set<string>();
    if (settings?.business_email) emails.add(String(settings.business_email).trim().toLowerCase());
    for (const m of managers ?? []) {
      const { data } = await admin.auth.admin.getUserById(m.user_id);
      if (data?.user?.email) emails.add(data.user.email.toLowerCase());
    }
    return [...emails];
  };

  const KINDS: Record<string, string> = { sick: 'Sick', vacation: 'Vacation', personal: 'Personal', other: 'Other' };
  const dayText = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const daysText = (from: string, to: string) => (from === to ? dayText(from) : `${dayText(from)} – ${dayText(to)}`);
  const dayCount = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5) + 1;
  const staffName = async (uid: string | null) => {
    if (!uid) return null;
    const { data } = await admin.from('staff_members').select('name, first_name').eq('user_id', uid).maybeSingle();
    return data;
  };

  if (kind === 'timeoff') {
    // Claim it: only a pending request nobody has been told about, once.
    const { data: claimed } = await admin
      .from('staff_time_off')
      .update({ notified_at: new Date().toISOString() })
      .eq('id', id)
      .eq('status', 'pending')
      .is('notified_at', null)
      .select('id, user_id, starts_on, ends_on, kind, note');
    const off = claimed?.[0];
    if (!off) return reply(200, { ok: true, nothing: true });
    const who = await staffName(off.user_id);
    // Their jobs on those days (business time zone), which need covering if it's approved.
    const { data: jobs } = await admin
      .from('appointments')
      .select('id, starts_at, contact_name, vehicle:vehicles(year, make, model)')
      .eq('assigned_to', off.user_id)
      .in('status', ['scheduled', 'confirmed', 'in_progress'])
      .gte('starts_at', new Date(Date.parse(`${off.starts_on}T00:00:00Z`) - 864e5).toISOString())
      .lt('starts_at', new Date(Date.parse(`${off.ends_on}T00:00:00Z`) + 2 * 864e5).toISOString())
      .order('starts_at');
    const localDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz });
    const list = ((jobs ?? []) as { id: string; starts_at: string; contact_name: string; vehicle: { year: number | null; make: string | null; model: string | null } | null }[])
      .filter((j) => localDay(j.starts_at) >= off.starts_on && localDay(j.starts_at) <= off.ends_on)
      .map((j) => {
        const d = new Date(j.starts_at);
        return {
          id: j.id,
          when: `${d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}`,
          clientName: j.contact_name,
          car: [j.vehicle?.year, j.vehicle?.make, j.vehicle?.model].filter(Boolean).join(' '),
        };
      });
    const to = (await recipients()).filter(Boolean);
    if (!to.length) return reply(200, { ok: true, sent: 0 });
    const email = timeOffRequest({
      business,
      name: who?.name || 'Someone on the team',
      kind: KINDS[off.kind] ?? 'Time off',
      days: daysText(off.starts_on, off.ends_on),
      count: dayCount(off.starts_on, off.ends_on),
      note: off.note,
      jobs: list,
    });
    const sent = await sendMail({
      fromName: `${business.name} Alerts`,
      resendFrom: Deno.env.get('ALERT_FROM') || `${business.name} Alerts <alerts@regenlights.com>`,
      to,
      ...email,
    });
    if (!sent.ok) {
      await admin.from('staff_time_off').update({ notified_at: null }).eq('id', off.id);
      return reply(502, { error: 'email_failed', message: sent.message });
    }
    return reply(200, { ok: true, sent: to.length, jobs: list.length });
  }

  if (kind === 'timeoff_decided') {
    // Claim it: a decided request whose employee hasn't been told, once.
    const { data: claimed } = await admin
      .from('staff_time_off')
      .update({ decision_notified_at: new Date().toISOString() })
      .eq('id', id)
      .in('status', ['approved', 'declined'])
      .not('decided_at', 'is', null)
      .is('decision_notified_at', null)
      .select('id, user_id, starts_on, ends_on, status, decided_by');
    const off = claimed?.[0];
    if (!off) return reply(200, { ok: true, nothing: true });
    const [who, by, account] = await Promise.all([staffName(off.user_id), staffName(off.decided_by), admin.auth.admin.getUserById(off.user_id)]);
    const address = account.data?.user?.email;
    if (!address) return reply(200, { ok: true, sent: 0 });
    const email = timeOffDecided({
      business,
      firstName: who?.first_name || String(who?.name ?? '').split(' ')[0] || 'there',
      approved: off.status === 'approved',
      days: daysText(off.starts_on, off.ends_on),
      decidedBy: by?.first_name || by?.name || 'the owner',
    });
    const sent = await sendMail({
      fromName: `${business.name} Alerts`,
      resendFrom: Deno.env.get('ALERT_FROM') || `${business.name} Alerts <alerts@regenlights.com>`,
      to: [address],
      ...email,
    });
    if (!sent.ok) {
      await admin.from('staff_time_off').update({ decision_notified_at: null }).eq('id', off.id);
      return reply(502, { error: 'email_failed', message: sent.message });
    }
    return reply(200, { ok: true, sent: 1 });
  }

  if (kind === 'materials') {
    // Claim every low supply nobody has been told about (only one call can claim each).
    const { data: low } = await admin.rpc('claim_low_materials');
    const items = (low ?? []) as { id: string; name: string; unit: string | null; on_hand: number; reorder_at: number }[];
    if (!items.length) return reply(200, { ok: true, nothing: true });
    const to = await recipients();
    if (!to.length) return reply(200, { ok: true, sent: 0 });
    // Where each one is bought (Settings → Inventory), for a "Reorder" button.
    const { data: links } = await admin.from('materials').select('id, buy_url').in('id', items.map((m) => m.id));
    const buy = new Map<string, string>(((links ?? []) as { id: string; buy_url: string | null }[]).map((l) => [l.id, l.buy_url ?? '']));
    const reorder = (id: string) => {
      const url = buy.get(id) ?? '';
      return /^https?:\/\/\S+$/i.test(url) ? url : undefined;
    };
    const email = materialsLow({
      business,
      items: items
        .map((m) => ({ name: m.name, onHand: Number(m.on_hand), reorderAt: Number(m.reorder_at), unit: m.unit ?? '', buyUrl: reorder(m.id) }))
        .sort((a, b) => a.onHand - a.reorderAt - (b.onHand - b.reorderAt)),
    });
    const sent = await sendMail({
      fromName: `${business.name} Alerts`,
      resendFrom: Deno.env.get('ALERT_FROM') || `${business.name} Alerts <alerts@regenlights.com>`,
      to,
      ...email,
    });
    if (!sent.ok) {
      await admin.from('materials').update({ low_alerted_at: null }).in('id', items.map((m) => m.id));
      return reply(502, { error: 'email_failed', message: sent.message });
    }
    return reply(200, { ok: true, sent: to.length, items: items.length });
  }

  // coverage
  const { data: jobs } = await admin.rpc('claim_uncovered_jobs');
  const list = (jobs ?? []) as {
    id: string;
    starts_at: string;
    status: string;
    contact_name: string;
    service_address: string | null;
    year: number | null;
    make: string | null;
    model: string | null;
  }[];
  if (!list.length) return reply(200, { ok: true, nothing: true });
  const to = await recipients();
  if (!to.length) return reply(200, { ok: true, sent: 0 });
  const when = (iso: string) => {
    const d = new Date(iso);
    const day = d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' });
    const time = d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    return `${day} · ${time}`;
  };
  // "123 Main St, San Ramon, CA 94582" → "San Ramon"
  const area = (address: string | null) => {
    const parts = String(address ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    const state = parts.findIndex((x) => /^[A-Z]{2}(\s+\d{5}(-\d{4})?)?$/.test(x));
    return state > 1 ? parts[state - 1] : (parts[1] ?? '').replace(/\s+[A-Z]{2}(\s+\d{5})?$/, '');
  };
  const email = needsCoverage({
    business,
    jobs: list
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map((j) => ({
        id: j.id,
        when: when(j.starts_at),
        day: new Date(j.starts_at).toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' }),
        time: new Date(j.starts_at).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }),
        clientName: j.contact_name,
        car: [j.year, j.make, j.model].filter(Boolean).join(' '),
        area: area(j.service_address),
        confirmed: j.status === 'confirmed',
      })),
  });
  const sent = await sendMail({
    fromName: `${business.name} Alerts`,
    resendFrom: Deno.env.get('ALERT_FROM') || `${business.name} Alerts <alerts@regenlights.com>`,
    to,
    ...email,
  });
  if (!sent.ok) {
    await admin.from('appointments').update({ coverage_alerted_at: null }).in('id', list.map((j) => j.id));
    return reply(502, { error: 'email_failed', message: sent.message });
  }
  return reply(200, { ok: true, sent: to.length, jobs: list.length });
});
