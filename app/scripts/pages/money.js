/**
 * Money: what the business earned, what it cost, and who still owes (styled after the original
 * clickable mockup's Money tab: lime eyebrows, a big Anton number, a ledger, sage bars).
 *
 *   Overview    net profit this month or last, profit per car (price -> fees -> materials),
 *               revenue by week, how long jobs really take, where bookings come from.
 *   Payments    what came in, by method, and the finished jobs still waiting on payment.
 *   Materials   what materials cost per car, what's running low, and every item's cost.
 *
 * Numbers come from the jobs themselves: the price, what was marked paid (and how), tips, the
 * materials logged on each job's checklist and the job timer. Card fees aren't stored, so they're
 * estimated at Stripe's 2.9% + 30¢ on card payments and labelled as an estimate.
 */
import { getMoneyJobs, getMaterials, getJobLabor } from '../data/records.js';
import { esc, money, shortDay, ICONS, checkbox } from './ui.js';

const DAY = 86400000;
const WEEKS = 8; // revenue by week
const GOAL_CENTS = 10000; // the original's "goal $100" line on profit per car
const OWNER_RATE_CENTS = 2500; // "count my time like a paid tech": $25/hr

const TIERS = { standard: 'Cars & SUVs', premium: 'Trucks & Lux' };
const METHODS = { card: 'Card', cash: 'Cash', check: 'Check', zelle: 'Zelle', venmo: 'Venmo', cashapp: 'Cash App', other: 'Other' };

const SECTIONS = [
  ['overview', 'Overview', 'Profit, revenue and how the work is going.'],
  ['payments', 'Payments', 'What came in, how it was paid, and who still owes.'],
  ['materials', 'Materials', 'What each car costs in supplies, and what to reorder.'],
];

/* ---------- the numbers ---------- */

const startOfMonth = (d, back = 0) => new Date(d.getFullYear(), d.getMonth() - back, 1);
const startOfWeek = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)); // Monday
const monthName = (d) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const shortDate = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const avg = (list) => (list.length ? list.reduce((a, n) => a + n, 0) / list.length : 0);
const hm = (seconds) => {
  const m = Math.round(seconds / 60);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
};

const paidTotal = (j) => j.paidCents ?? j.priceCents + (j.tipCents ?? 0); // what came in, tip included
const serviceCents = (j) => paidTotal(j) - (j.tipCents ?? 0);
const cardFee = (j) => (j.paidMethod === 'card' ? Math.round(paidTotal(j) * 0.029 + 30) : 0);
const isPaid = (j) => Boolean(j.paidAt);
const isUnpaid = (j) => j.status === 'completed' && !j.paidAt;
const finished = (j) => j.status === 'completed';
const between = (d, from, to) => d && d >= from && d < to;

/** Net profit for the jobs paid in [from, to). */
function period(jobs, from, to) {
  const paid = jobs.filter((j) => between(j.paidAt, from, to));
  const done = jobs.filter((j) => finished(j) && between(j.completedAt ?? j.start, from, to));
  const revenue = paid.reduce((t, j) => t + serviceCents(j), 0);
  const fees = paid.reduce((t, j) => t + cardFee(j), 0);
  const cards = paid.filter((j) => j.paidMethod === 'card').length;
  const logged = done.filter((j) => j.materialsCostCents != null);
  const materials = logged.reduce((t, j) => t + j.materialsCostCents, 0);
  const tips = paid.reduce((t, j) => t + (j.tipCents ?? 0), 0);
  const paidFor = done.filter((j) => j.laborCents != null);
  const labor = paidFor.reduce((t, j) => t + j.laborCents, 0);
  return { paid, revenue, fees, cards, materials, logged: logged.length, tips, labor, laborJobs: paidFor.length, net: revenue - fees - materials - labor };
}

/** Sum of service revenue for each of the last WEEKS weeks (by the day it was paid). */
function weeks(jobs, now) {
  const first = new Date(startOfWeek(now).getTime() - (WEEKS - 1) * 7 * DAY);
  return Array.from({ length: WEEKS }, (_, i) => {
    const from = new Date(first.getTime() + i * 7 * DAY);
    const to = new Date(from.getTime() + 7 * DAY);
    return { from, cents: jobs.filter((j) => between(j.paidAt, from, to)).reduce((t, j) => t + serviceCents(j), 0) };
  });
}

/* ---------- drawing ---------- */

const seg = (items, current, attr) => `
  <div class="mn-seg" role="group" style="--n:${items.length}">
    ${items.map(([id, label]) => `<button type="button" ${attr}="${id}" aria-pressed="${id === current}">${esc(label)}</button>`).join('')}
  </div>`;

const row = (label, sub, cents, tone = '', fmt = money) => `
  <div class="mn-row">
    <span class="mn-row__text"><b>${esc(label)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>
    <span class="mn-row__amt${tone ? ` mn-row__amt--${tone}` : ''}">${tone === 'neg' ? `−${fmt(cents)}` : tone === 'pos' ? `+${fmt(cents)}` : fmt(cents)}</span>
  </div>`;

/** Estimates and averages read better in whole dollars: $2,581, not $2,580.64. */
const dollars = (cents) => `${cents < 0 ? '-' : ''}$${Math.abs(Math.round(cents / 100)).toLocaleString('en-US')}`;

const empty = (text) => `<p class="empty-state">${esc(text)}</p>`;

function profitCard(jobs, now, state) {
  const which = state.month === 'last' ? 1 : 0;
  const from = startOfMonth(now, which);
  const to = which ? startOfMonth(now) : new Date(now.getTime() + 1);
  const p = period(jobs, from, to);
  // This month so far is compared with last month up to the same day; last month with the whole month before.
  const prevFrom = startOfMonth(now, which + 1);
  const prevTo = which ? from : new Date(Math.min(from.getTime(), prevFrom.getTime() + (to - from)));
  const before = period(jobs, prevFrom, prevTo);
  const change = before.net > 0 ? Math.round(((p.net - before.net) / before.net) * 100) : null;
  const prevName = prevFrom.toLocaleDateString('en-US', { month: 'long' });
  return `
    <section class="mn-card mn-card--solid">
      <div class="mn-head">
        <p class="mn-eyebrow">${esc(monthName(from))} · net profit</p>
        ${seg([['this', 'This month'], ['last', 'Last month']], state.month, 'data-month')}
      </div>
      <p class="mn-big">${dollars(p.net)}</p>
      <p class="mn-sub">${plural(p.paid.length, 'job')} paid${which ? '' : ' so far'}${change != null ? ` · ${change >= 0 ? 'up' : 'down'} ${Math.abs(change)}% on ${which ? esc(prevName) : `this point in ${esc(prevName)}`}` : ''}</p>
      <div class="mn-ledger">
        ${row('Revenue', p.paid.length ? `${plural(p.paid.length, 'job')} · avg ${dollars(p.revenue / p.paid.length)}` : 'Nothing paid yet', p.revenue, '', dollars)}
        ${row('Card fees', p.cards ? `Estimated · 2.9% + 30¢ on ${plural(p.cards, 'card payment')}` : 'No card payments', p.fees, 'neg', dollars)}
        ${row('Materials', p.logged ? `Logged on ${plural(p.logged, 'job checklist')}` : 'None logged on job checklists yet', p.materials, 'neg', dollars)}
        ${p.laborJobs ? row('Labor', `Team pay on ${plural(p.laborJobs, 'job')}`, p.labor, 'neg', dollars) : ''}
        ${row('Tips', 'Kept separate from profit', p.tips, 'pos', dollars)}
      </div>
    </section>`;
}

function perCarCard(jobs, state) {
  const done = jobs.filter((j) => finished(j) && isPaid(j));
  const tiers = Object.keys(TIERS).filter((t) => done.some((j) => j.tier === t));
  if (!tiers.length) {
    return `<section class="mn-card mn-card--solid"><p class="mn-eyebrow">Profit per car</p>${empty('Once a few jobs are done and paid, this shows what each car leaves you.')}</section>`;
  }
  if (!tiers.includes(state.tier)) state.tier = tiers[0];
  const list = done.filter((j) => j.tier === state.tier);
  const withMats = list.filter((j) => j.materialsCostCents != null);
  // "Your time" is the jobs nobody's paid for (yours); jobs with team pay count under Labor.
  const timed = list.filter((j) => j.workSeconds > 0 && j.laborCents == null);
  const seconds = avg(timed.map((j) => j.workSeconds));
  const steps = [
    ['Price', Math.round(avg(list.map(serviceCents))), `Average paid · ${plural(list.length, 'job')}`],
    ['Card fee', -Math.round(avg(list.map(cardFee))), 'Estimated, averaged over every payment'],
    ['Materials', -Math.round(avg(withMats.map((j) => j.materialsCostCents))), withMats.length ? `From ${plural(withMats.length, 'job checklist')}` : 'None logged yet'],
  ];
  if (list.some((j) => j.laborCents != null)) steps.push(['Labor', -Math.round(avg(list.map((j) => j.laborCents ?? 0))), 'Team pay, averaged over every job']);
  if (state.countTime && seconds) steps.push([`Your time (${hm(seconds)})`, -Math.round((seconds / 3600) * OWNER_RATE_CENTS * (timed.length / list.length)), '$25/hr × the job timer, on the jobs you did']);
  const profit = steps.reduce((t, s) => t + s[1], 0);

  // Waterfall: price down to profit (as in the original), with the goal as a dashed line.
  const W = 360, H = 230, base = H - 46, top = 22;
  const maxV = Math.max(steps[0][1], GOAL_CENTS) * 1.12;
  const y = (v) => base - (v / maxV) * (base - top);
  const n = steps.length + 1, step = (W - 30) / n, bw = Math.min(46, step - 10);
  let run = 0;
  let bars = '';
  steps.forEach(([label, v], i) => {
    const x = 26 + i * step, from = run, to = run + v;
    run = to;
    const y1 = y(Math.max(from, to)), y2 = y(Math.min(from, to));
    const up = i === 0;
    bars += `<rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(1, y2 - y1)}" class="${up ? 'mn-bar' : 'mn-bar--cost'}"/>`;
    bars += `<text x="${x + bw / 2}" y="${up ? y1 - 6 : y2 + 14}" text-anchor="middle" class="mn-val">${up ? dollars(v) : `−${dollars(-v)}`}</text>`;
    bars += `<text x="${x + bw / 2}" y="${H - 26}" text-anchor="middle" class="mn-axis">${esc(label.split(' ')[0])}</text>`;
    bars += `<line x1="${x + bw}" x2="${x + step}" y1="${y(to)}" y2="${y(to)}" class="mn-link"/>`;
  });
  const px = 26 + steps.length * step;
  const py = y(Math.max(0, profit));
  bars += `<rect x="${px}" y="${py}" width="${bw}" height="${Math.max(1, base - py)}" class="mn-bar--hi"/>
    <text x="${px + bw / 2}" y="${py - 6}" text-anchor="middle" class="mn-val mn-val--hi">${dollars(profit)}</text>
    <text x="${px + bw / 2}" y="${H - 26}" text-anchor="middle" class="mn-axis mn-axis--hi">Profit</text>`;
  const goal = `<line x1="20" x2="${W}" y1="${y(GOAL_CENTS)}" y2="${y(GOAL_CENTS)}" class="mn-goal"/>`;
  return `
    <section class="mn-card mn-card--solid">
      <p class="mn-eyebrow">Profit per car</p>
      ${tiers.length > 1 ? seg(tiers.map((t) => [t, TIERS[t]]), state.tier, 'data-tier') : `<p class="mn-sub">${esc(TIERS[state.tier])}</p>`}
      <p class="mn-big${profit >= GOAL_CENTS ? ' mn-big--hi' : ''}">${dollars(profit)}</p>
      <p class="mn-sub">${profit >= GOAL_CENTS ? 'Above' : 'Below'} your $100 goal${state.countTime ? ' after paying for your time' : ' before counting your time'}</p>
      <svg class="mn-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="From price to profit per car: ${esc(steps.map((s) => `${s[0]} ${money(s[1])}`).join(', '))}, profit ${money(profit)}">
        <line x1="20" x2="${W}" y1="${base}" y2="${base}" class="mn-base"/>${goal}${bars}
      </svg>
      <p class="mn-legend"><i aria-hidden="true"></i>Goal $100 per car</p>
      ${seconds ? checkbox({ name: 'count-time', label: 'Count my time like a paid tech ($25/hr)', checked: state.countTime }) : ''}
      <div class="mn-ledger">
        ${steps.map(([label, v, sub]) => row(label, sub, Math.abs(v), v < 0 ? 'neg' : '', dollars)).join('')}
        <div class="mn-row mn-row--total"><span class="mn-row__text"><b>Profit</b></span><span class="mn-row__amt mn-row__amt--pos">${dollars(profit)}</span></div>
      </div>
    </section>`;
}

function unpaidCard(jobs) {
  const owed = jobs.filter(isUnpaid);
  if (!owed.length) return '';
  return `
    <a class="mn-card mn-card--warn mn-alert" href="#jobs/unpaid">
      <span class="mn-alert__icon">${ICONS.alert}</span>
      <span class="mn-alert__text"><b>${money(owed.reduce((t, j) => t + j.priceCents, 0))} not paid yet</b><span>${plural(owed.length, 'finished job')} waiting on payment</span></span>
      ${ICONS.chevron}
    </a>`;
}

function weeksChart(jobs, now) {
  const list = weeks(jobs, now);
  const best = Math.max(...list.map((w) => w.cents));
  if (!best) return `<section class="mn-block"><h2 class="mn-h3">Revenue by week</h2>${empty('No payments in the last 8 weeks yet.')}</section>`;
  const W = 360, H = 180, left = 40, gap = 6, bw = (W - left - gap * (WEEKS - 1)) / WEEKS;
  const step = best > 200000 ? 100000 : best > 80000 ? 50000 : 20000;
  const max = Math.ceil(best / step) * step;
  const y = (v) => H - 22 - (v / max) * (H - 46);
  const grid = Array.from({ length: max / step + 1 }, (_, i) => i * step)
    .map((v) => `<line x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="mn-grid"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end" class="mn-axis">${v ? `$${v >= 100000 ? `${v / 100000}k` : v / 100}` : '0'}</text>`)
    .join('');
  const bars = list.map((w, i) => {
    const x = left + i * (bw + gap);
    const hi = w.cents === best;
    return `<rect x="${x}" y="${y(w.cents)}" width="${bw}" height="${Math.max(0, H - 22 - y(w.cents))}" class="${hi ? 'mn-bar--hi' : 'mn-bar'}"/>
      ${w.cents ? `<text x="${x + bw / 2}" y="${y(w.cents) - 6}" text-anchor="middle" class="mn-val mn-val--s${hi ? ' mn-val--hi' : ''}">${dollars(w.cents)}</text>` : ''}
      <text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" class="mn-axis">${esc(shortDate(w.from).replace(' ', ' '))}</text>`;
  }).join('');
  const top = list.find((w) => w.cents === best);
  return `
    <section class="mn-block">
      <div class="mn-head"><h2 class="mn-h3">Revenue by week</h2><span class="mn-sub">Week of ${esc(shortDate(top.from))} was best</span></div>
      <svg class="mn-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue by week: ${esc(list.map((w) => `${shortDate(w.from)} ${money(w.cents)}`).join(', '))}">${grid}${bars}</svg>
    </section>`;
}

const barRow = (label, value, pct, hi = false) => `
  <div class="mn-hbar"><span>${esc(label)}</span><span class="mn-hbar__track"><i${hi ? ' class="is-hi"' : ''} style="width:${Math.max(2, Math.round(pct))}%"></i></span><span class="mn-hbar__val">${esc(value)}</span></div>`;

function jobTimes(jobs) {
  const timed = jobs.filter((j) => finished(j) && j.workSeconds > 0);
  const rows = Object.keys(TIERS).map((t) => {
    const list = timed.filter((j) => j.tier === t);
    return list.length ? { t, n: list.length, secs: avg(list.map((j) => j.workSeconds)), block: avg(list.map((j) => j.durationMinutes)) } : null;
  }).filter(Boolean);
  if (!rows.length) return `<section class="mn-block"><h2 class="mn-h3">How long jobs really take</h2>${empty('Start the timer on a job and the real times show up here.')}</section>`;
  const longest = Math.max(...rows.map((r) => r.secs));
  return `
    <section class="mn-block">
      <h2 class="mn-h3">How long jobs really take</h2>
      <div class="mn-hbars">${rows.map((r) => barRow(`${TIERS[r.t]} (${r.n})`, hm(r.secs), (r.secs / longest) * 100, r.secs === longest)).join('')}</div>
      <p class="mn-note">Calendar blocks: ${rows.map((r) => `${esc(TIERS[r.t])} ${hm(r.block * 60)}`).join(' · ')}. Change them in Settings → Services & pricing.</p>
    </section>`;
}

function sources(jobs) {
  const counted = jobs.filter((j) => j.status !== 'cancelled');
  if (!counted.length) return '';
  const web = counted.filter((j) => j.source === 'website').length;
  const crm = counted.length - web;
  const most = Math.max(web, crm);
  return `
    <section class="mn-block">
      <div class="mn-head"><h2 class="mn-h3">Where bookings come from</h2><span class="mn-sub">Last 8 weeks</span></div>
      <div class="mn-hbars">
        ${barRow('Booked online', String(web), (web / most) * 100, web === most)}
        ${barRow('Booked by you', String(crm), (crm / most) * 100, crm === most && crm !== web)}
      </div>
      <p class="mn-note">“Booked by you” is calls and texts you put in with the + button.</p>
    </section>`;
}

function overview(jobs, now, state) {
  const recent = jobs.filter((j) => j.start >= new Date(startOfWeek(now).getTime() - (WEEKS - 1) * 7 * DAY));
  return `
    ${profitCard(jobs, now, state)}
    ${unpaidCard(jobs)}
    ${perCarCard(recent, state)}
    ${weeksChart(jobs, now)}
    ${jobTimes(recent)}
    ${sources(recent)}`;
}

/* ---------- Payments ---------- */

const jobLink = (j) => (j.sample ? null : `#jobs/${j.paidAt ? 'paid' : 'unpaid'}/${encodeURIComponent(j.id)}`);

function payRow(j, owed = false) {
  const href = jobLink(j);
  const tag = href ? 'a' : 'div';
  const sub = owed
    ? [shortDay(j.completedAt ?? j.start), j.vehicle].filter(Boolean).join(' · ')
    : [shortDay(j.paidAt), METHODS[j.paidMethod] ?? 'Paid', j.tipCents ? `incl. ${money(j.tipCents)} tip` : ''].filter(Boolean).join(' · ');
  return `
    <li><${tag} class="cl-row"${href ? ` href="${href}"` : ''}>
      <span class="cl-row__avatar cl-row__avatar--icon" aria-hidden="true">${owed ? ICONS.alert : ICONS.money}</span>
      <span class="cl-row__text"><b>${esc(j.clientName || 'Client')}</b><span>${esc(sub)}</span></span>
      <span class="cl-row__end"><b class="mn-amt">${money(owed ? j.priceCents : paidTotal(j))}</b>${owed ? '<span class="chip chip--warning">Not paid</span>' : ''}</span>
    </${tag}></li>`;
}

function payments(jobs, now, state) {
  const which = state.month === 'last' ? 1 : 0;
  const from = startOfMonth(now, which);
  const to = which ? startOfMonth(now) : new Date(now.getTime() + 1);
  const paid = jobs.filter((j) => between(j.paidAt, from, to)).sort((a, b) => b.paidAt - a.paidAt);
  const owed = jobs.filter(isUnpaid).sort((a, b) => b.start - a.start);
  const total = paid.reduce((t, j) => t + paidTotal(j), 0);
  const tips = paid.reduce((t, j) => t + (j.tipCents ?? 0), 0);
  const byMethod = Object.entries(paid.reduce((m, j) => ({ ...m, [j.paidMethod ?? 'other']: [...(m[j.paidMethod ?? 'other'] ?? []), j] }), {}))
    .sort((a, b) => b[1].length - a[1].length);
  return `
    <section class="mn-card mn-card--solid">
      <div class="mn-head">
        <p class="mn-eyebrow">${esc(monthName(from))} · collected</p>
        ${seg([['this', 'This month'], ['last', 'Last month']], state.month, 'data-month')}
      </div>
      <p class="mn-big">${money(total)}</p>
      <p class="mn-sub">${plural(paid.length, 'payment')}${tips ? ` · ${money(tips)} in tips` : ''}</p>
      ${byMethod.length ? `<div class="mn-ledger">${byMethod.map(([m, list]) => row(METHODS[m] ?? 'Other', plural(list.length, 'payment'), list.reduce((t, j) => t + paidTotal(j), 0))).join('')}</div>` : ''}
    </section>
    ${owed.length ? `
      <section class="mn-block">
        <div class="mn-head"><h2 class="mn-h3">Waiting on payment</h2><span class="mn-sub">${money(owed.reduce((t, j) => t + j.priceCents, 0))}</span></div>
        <ol class="cl-list">${owed.map((j) => payRow(j, true)).join('')}</ol>
      </section>` : ''}
    <section class="mn-block">
      <h2 class="mn-h3">Paid</h2>
      ${paid.length ? `<ol class="cl-list">${paid.map((j) => payRow(j)).join('')}</ol>` : empty(which ? 'Nothing was paid last month.' : 'Nothing paid yet this month.')}
    </section>`;
}

/* ---------- Materials ---------- */

const avgCars = (m) => {
  const done = (m.cars_per_unit ?? []).filter((n) => n > 0);
  return done.length ? avg(done) : m.est_cars || 20;
};
const perOne = (m) => m.price_cents / Math.max(1, m.per_pack);
const titleCase = (s = '') => s.replace(/\b\w/g, (c) => c.toUpperCase());

function materials(jobs, items) {
  const logged = jobs.filter((j) => finished(j) && j.materialsCostCents != null);
  const perCar = Math.round(avg(logged.map((j) => j.materialsCostCents)));
  const low = items.filter((m) => Number(m.on_hand) <= Number(m.reorder_at));
  const itemRow = (m) => {
    const count = m.kind === 'count';
    const cost = count ? perOne(m) : perOne(m) / Math.max(1, avgCars(m));
    const isLow = Number(m.on_hand) <= Number(m.reorder_at);
    return `
      <div class="mn-item${isLow ? ' is-low' : ''}">
        <span class="mn-row__text"><b>${esc(titleCase(m.name))}</b><span>${count ? `${Number(m.on_hand)} on hand · ${money(m.price_cents)} for ${m.per_pack}` : `Lasts about ${Math.round(avgCars(m))} cars · ${Number(m.on_hand)} spare`}</span></span>
        <span class="mn-item__cost"><b>${money(Math.round(cost))}</b><span>/${esc(count ? m.unit || 'each' : 'car')}</span></span>
        ${isLow ? '<span class="chip chip--warning mn-item__chip">Low</span>' : ''}
      </div>`;
  };
  return `
    <section class="mn-card mn-card--solid">
      <p class="mn-eyebrow">Materials per car</p>
      <p class="mn-big">${logged.length ? money(perCar) : '—'}</p>
      <p class="mn-sub">${logged.length ? `Average of ${plural(logged.length, 'finished job')} in the last 8 weeks, from what was logged on each checklist` : 'Shows up once jobs are finished with their checklist filled in'}</p>
    </section>
    ${low.length ? `
      <section class="mn-card mn-card--warn">
        <div class="mn-head"><p class="mn-eyebrow mn-eyebrow--warn">Stock alerts · ${low.length} low</p><span class="mn-sub">You set the levels</span></div>
        <div class="mn-ledger">${low.map((m) => `<div class="mn-row"><span class="mn-row__text"><b>${esc(titleCase(m.name))}</b><span>${Number(m.on_hand)} left · alert at ${Number(m.reorder_at)}</span></span><span class="chip chip--warning">Reorder</span></div>`).join('')}</div>
      </section>` : `
      <section class="mn-card"><div class="mn-head"><p class="mn-eyebrow">Stock alerts</p><span class="chip chip--accent">All stocked</span></div></section>`}
    <section class="mn-block">
      <h2 class="mn-h3">Every item</h2>
      ${items.length ? `<div class="mn-items">${items.map(itemRow).join('')}</div>` : empty('No materials yet. Add them in Settings → Inventory.')}
      <a class="cta cta--primary" href="#app-settings/inventory"><span class="cta__label">Edit materials</span><span class="cta__icon">${ICONS.edit}</span></a>
    </section>`;
}

/* ---------- pages ---------- */

function moneyPage(id) {
  const [, title, summary] = SECTIONS.find((s) => s[0] === id);
  return {
    head: () => ({ eyebrow: 'Money', title, summary }),
    async mount(outer, data) {
      const el = document.createElement('div');
      el.className = 'section mn';
      outer.append(el);
      const nav = `<nav class="mn-seg mn-seg--nav" style="--n:${SECTIONS.length}" aria-label="Money">${SECTIONS.map(([s, label]) => `<a href="#money/${s}"${s === id ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>`;
      el.innerHTML = `${nav}<p class="jd-muted">Loading…</p>`;
      const now = new Date();
      const since = new Date(Math.min(startOfMonth(now, 2).getTime(), startOfWeek(now).getTime() - WEEKS * 7 * DAY));
      let jobs;
      let items = [];
      try {
        [jobs, items] = await Promise.all([getMoneyJobs(data, since, now), id === 'materials' ? getMaterials(data) : []]);
        // What the team is paid for each job (from Settings → Team → Pay & forms).
        const labor = await getJobLabor(data, jobs.filter(finished)).catch(() => new Map());
        jobs.forEach((j) => { if (labor.has(j.id)) j.laborCents = labor.get(j.id); });
      } catch (error) {
        el.innerHTML = `${nav}<p class="error-box">${esc(error.message || 'Couldn’t load the numbers.')}</p>`;
        return;
      }
      const state = { month: 'this', tier: 'standard', countTime: false };
      const draw = () => {
        const body = id === 'payments' ? payments(jobs, now, state) : id === 'materials' ? materials(jobs, items) : overview(jobs, now, state);
        el.innerHTML = `${nav}${data.mode === 'sample' ? '<p class="mn-sample">Sample numbers</p>' : ''}${body}`;
      };
      draw();
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-month],[data-tier]');
        if (!b) return;
        if (b.dataset.month) state.month = b.dataset.month;
        if (b.dataset.tier) state.tier = b.dataset.tier;
        draw();
      });
      el.addEventListener('change', (e) => {
        if (e.target.name !== 'count-time') return;
        state.countTime = e.target.checked;
        draw();
      });
    },
  };
}

export const MONEY_PAGES = {
  money: moneyPage('overview'),
  ...Object.fromEntries(SECTIONS.map(([id]) => [`money/${id}`, moneyPage(id)])),
};
