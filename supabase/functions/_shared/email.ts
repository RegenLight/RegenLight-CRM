// The look of every automatic email: Regen Light's ink page, lime slant, Anton headlines,
// Barlow Condensed labels and Clash Display text, the same as the CRM and the website.
//
//   page({ ... })   the whole email (header, headline, the big tone block, sections, button, footer)
//   details(rows)   label / value rows on a card
//   para(text)      a paragraph
//
// Images live on the portal (app/email/), as PNG/JPG because most inboxes don't show SVG.
// The brand fonts load where the inbox allows web fonts (Apple Mail, iOS); elsewhere the
// fallbacks are picked to look as close as they can (Impact for Anton, Arial Narrow for Barlow).

const ASSETS = 'https://portal.regenlights.com/email/';
const FONTS = 'https://portal.regenlights.com/assets/fonts/';
const V = '?v=1';

export const C = {
  ink: '#010902',
  card: '#08170e',
  forest: '#0e241a',
  field: '#0b1e14',
  line: '#1f3428',
  lime: '#d0fe38',
  cream: '#f8f7ef',
  sage: '#b5cab7',
  dim: '#7f9483',
  red: '#d23235',
  amber: '#e28923',
};

const DISPLAY = "'Anton', Impact, Haettenschweiler, 'Arial Narrow Bold', 'Franklin Gothic Bold', sans-serif";
const LABEL = "'Barlow Condensed', 'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif";
const BODY = "'Clash Display', 'Helvetica Neue', Helvetica, Arial, sans-serif";

export type Tone = 'lime' | 'red' | 'amber';
const TONE: Record<Tone, { bg: string; text: string; soft: string; slant: string }> = {
  lime: { bg: C.lime, text: C.ink, soft: 'rgba(1,9,2,.72)', slant: 'slant-lime.png' },
  red: { bg: C.red, text: C.cream, soft: 'rgba(248,247,239,.82)', slant: 'slant-red.png' },
  amber: { bg: C.amber, text: C.ink, soft: 'rgba(1,9,2,.72)', slant: 'slant-amber.png' },
};

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const label = (size = 13, color: string = C.sage, extra = '') =>
  `font-family:${LABEL};font-weight:700;font-size:${size}px;line-height:1.2;letter-spacing:.08em;text-transform:uppercase;color:${color};${extra}`;
const body = (size = 16, color: string = C.cream, extra = '') =>
  `font-family:${BODY};font-weight:400;font-size:${size}px;line-height:1.5;color:${color};${extra}`;
const display = (size: number, color: string = C.cream, extra = '') =>
  `font-family:${DISPLAY};font-weight:400;font-size:${size}px;line-height:1.02;letter-spacing:.005em;text-transform:uppercase;color:${color};${extra}`;

/** A small square chip, like the CRM's tags ("Confirmed", "Emergency"). */
export const chip = (text: string, tone: Tone = 'lime') =>
  `<span style="display:inline-block;padding:5px 9px;background:${TONE[tone].bg};${label(12, TONE[tone].text, 'letter-spacing:.1em')}">${esc(text)}</span>`;

/** A paragraph. Pass html=true when it already holds markup (links). */
export const para = (text: string, { html = false, color = C.sage, size = 15 } = {}) =>
  `<p style="margin:0 0 14px;${body(size, color)}">${html ? text : esc(text)}</p>`;

export const link = (text: string, href: string) =>
  `<a href="${esc(href)}" style="color:${C.lime};text-decoration:underline;text-underline-offset:3px">${esc(text)}</a>`;

export type Row = { label: string; value: string; href?: string; strong?: boolean; note?: string };

/** Label / value rows on a card: what the CRM shows on the job. */
export function details(rows: Row[], title = '') {
  const shown = rows.filter((r) => r.value);
  if (!shown.length) return '';
  return `
  ${title ? `<p style="margin:0 0 10px;${label(14, C.lime)}">${esc(title)}</p>` : ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:${C.card};border:1px solid rgba(208,254,56,.24)">
    ${shown
      .map(
        (r, i) => `
    <tr>
      <td class="rl-k" style="padding:14px 12px 14px 18px;${i ? `border-top:1px solid ${C.line};` : ''}vertical-align:top;width:34%;${label(13, C.sage)}">${esc(r.label)}</td>
      <td style="padding:13px 18px 13px 0;${i ? `border-top:1px solid ${C.line};` : ''}vertical-align:top;${r.strong ? display(26, C.lime, 'line-height:1.1') : body(16, C.cream, 'line-height:1.4')}">${
        r.href ? `<a href="${esc(r.href)}" style="color:${r.strong ? C.lime : C.cream};text-decoration:none">${esc(r.value)}</a>` : esc(r.value)
      }${r.note ? `<span style="display:block;margin-top:6px;${body(13, C.dim, 'text-transform:none;letter-spacing:0;line-height:1.4')}">${esc(r.note)}</span>` : ''}</td>
    </tr>`,
      )
      .join('')}
  </table>`;
}

/** A list of items with a status on the right (materials, jobs). */
export function list(items: { title: string; sub?: string; tag?: string; tone?: Tone; href?: string }[], title = '') {
  if (!items.length) return '';
  return `
  ${title ? `<p style="margin:0 0 10px;${label(14, C.lime)}">${esc(title)}</p>` : ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:${C.card};border:1px solid rgba(208,254,56,.24)">
    ${items
      .map(
        (it, i) => `
    <tr>
      <td style="padding:14px 12px 14px 18px;${i ? `border-top:1px solid ${C.line};` : ''}vertical-align:middle">
        <p style="margin:0;${body(16, C.cream, 'font-weight:700;line-height:1.3')}">${it.href ? `<a href="${esc(it.href)}" style="color:${C.cream};text-decoration:none">${esc(it.title)}</a>` : esc(it.title)}</p>
        ${it.sub ? `<p style="margin:3px 0 0;${body(14, C.sage, 'line-height:1.4')}">${esc(it.sub)}</p>` : ''}
      </td>
      <td align="right" style="padding:14px 18px 14px 0;${i ? `border-top:1px solid ${C.line};` : ''}vertical-align:middle;white-space:nowrap">${it.tag ? chip(it.tag, it.tone ?? 'lime') : ''}</td>
    </tr>`,
      )
      .join('')}
  </table>`;
}

/** A square lime button (a table, so Outlook draws it too). */
export function button(text: string, href: string, tone: Tone = 'lime') {
  const t = TONE[tone];
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="rl-btn" style="border-collapse:collapse">
    <tr><td bgcolor="${t.bg}" style="background:${t.bg}">
      <a href="${esc(href)}" style="display:block;padding:17px 26px;${label(17, t.text, 'letter-spacing:.06em;text-decoration:none;line-height:1')}">${esc(text)}&nbsp;&nbsp;&rarr;</a>
    </td></tr>
  </table>`;
}

export type Page = {
  /** Shown in the inbox list after the subject. */
  preheader: string;
  /** Top right of the header, e.g. "Appointment confirmed". */
  eyebrow: string;
  tone?: Tone;
  /** The car photo across the top (for the client's emails). */
  hero?: boolean;
  tag?: string;
  heading: string;
  lead?: string;
  /** The big coloured block under the slant: the main fact (a day and time, "Not covered"). */
  block?: { big: string; small?: string; tag?: string };
  /** Body html, in order. */
  sections: string[];
  cta?: { text: string; href: string };
  footer: { business: string; phone?: string; website?: string; reason: string };
};

export function page(o: Page) {
  const tone = TONE[o.tone ?? 'lime'];
  const site = o.footer.website ? String(o.footer.website).replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
  const siteHref = site ? (/^https?:/.test(o.footer.website!) ? o.footer.website! : `https://${site}`) : '';
  const phoneHref = o.footer.phone ? `tel:${String(o.footer.phone).replace(/[^\d+]/g, '')}` : '';
  const digits = String(o.footer.phone ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const phone = digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : String(o.footer.phone ?? '');

  const block = o.block
    ? `
    <tr><td style="padding:0;line-height:0;font-size:0">${
      o.hero ? '' : `<img src="${ASSETS}${tone.slant}${V}" width="600" height="40" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0">`
    }</td></tr>
    <tr><td bgcolor="${tone.bg}" class="rl-pad" style="background:${tone.bg};padding:${o.hero ? '6px' : '4px'} 36px 30px">
      ${o.block.tag ? `<p style="margin:0 0 10px;${label(13, tone.soft, 'letter-spacing:.12em')}">${esc(o.block.tag)}</p>` : ''}
      <p class="rl-big" style="margin:0;${display(46, tone.text)}">${esc(o.block.big)}</p>
      ${o.block.small ? `<p style="margin:10px 0 0;${label(18, tone.text, 'letter-spacing:.06em')}">${esc(o.block.small)}</p>` : ''}
    </td></tr>`
    : '';

  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${esc(o.heading)}</title>
<style>
  @font-face { font-family: 'Anton'; src: url('${FONTS}anton-400.woff2') format('woff2'); font-weight: 400; }
  @font-face { font-family: 'Barlow Condensed'; src: url('${FONTS}barlow-condensed-700.woff2') format('woff2'); font-weight: 700; }
  @font-face { font-family: 'Clash Display'; src: url('${FONTS}clash-display-400.woff2') format('woff2'); font-weight: 400; }
  @font-face { font-family: 'Clash Display'; src: url('${FONTS}clash-display-700.woff2') format('woff2'); font-weight: 700; }
  :root { color-scheme: dark; supported-color-schemes: dark; }
  body { margin: 0; padding: 0; background: ${C.ink}; -webkit-text-size-adjust: 100%; }
  a { color: ${C.lime}; }
  @media (max-width: 620px) {
    .rl-pad { padding-left: 22px !important; padding-right: 22px !important; }
    .rl-h1 { font-size: 40px !important; }
    .rl-big { font-size: 36px !important; }
    .rl-k { width: 38% !important; }
    .rl-btn { width: 100% !important; }
    .rl-btn a { text-align: center !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${C.ink}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(o.preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.ink}" style="background:${C.ink}">
<tr><td align="center" style="padding:28px 12px 40px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse">

    <tr><td style="padding:0 4px 22px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td valign="middle"><img src="${ASSETS}logo.png${V}" width="152" height="33" alt="${esc(o.footer.business)}" style="display:block;border:0;width:152px;height:auto"></td>
        <td valign="middle" align="right" style="${label(13, o.tone === 'red' ? '#ff6b6e' : o.tone === 'amber' ? C.amber : C.lime, 'letter-spacing:.12em')}">${esc(o.eyebrow)}</td>
      </tr></table>
    </td></tr>

    <tr><td bgcolor="${C.forest}" style="background:${C.forest};border:1px solid ${o.tone === 'red' ? 'rgba(210,50,53,.6)' : o.tone === 'amber' ? 'rgba(226,137,35,.5)' : 'rgba(208,254,56,.24)'}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">
        ${o.hero ? `<tr><td style="padding:0;line-height:0;font-size:0"><img src="${ASSETS}hero.jpg${V}" width="598" height="299" alt="" style="display:block;width:100%;max-width:598px;height:auto;border:0"></td></tr>` : ''}
        ${o.hero ? block : ''}
        <tr><td class="rl-pad" style="padding:${o.hero ? 34 : 36}px 36px ${o.block && !o.hero ? 30 : 8}px">
          ${o.tag ? `<p style="margin:0 0 16px">${chip(o.tag, o.tone ?? 'lime')}</p>` : ''}
          <h1 class="rl-h1" style="margin:0;${display(50, C.cream)}">${esc(o.heading)}</h1>
          ${o.lead ? `<p style="margin:14px 0 0;${body(18, C.sage, 'line-height:1.45')}">${esc(o.lead)}</p>` : ''}
        </td></tr>
        ${o.hero ? '' : block}
        <tr><td class="rl-pad" style="padding:30px 36px 6px">
          ${o.sections.filter(Boolean).map((s) => `<div style="margin:0 0 24px">${s}</div>`).join('')}
          ${o.cta ? `<div style="margin:4px 0 30px">${button(o.cta.text, o.cta.href)}</div>` : ''}
        </td></tr>
      </table>
    </td></tr>

    <tr><td style="padding:26px 4px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td valign="top" style="${label(15, C.cream, 'letter-spacing:.1em')}">${esc(o.footer.business)}</td>
        <td valign="top" align="right" style="${body(13, C.sage, 'line-height:1.6')}">
          ${o.footer.phone ? `<a href="${esc(phoneHref)}" style="color:${C.sage};text-decoration:none">${esc(phone)}</a>` : ''}
          ${o.footer.phone && site ? '<br>' : ''}
          ${site ? `<a href="${esc(siteHref)}" style="color:${C.sage};text-decoration:none">${esc(site)}</a>` : ''}
        </td>
      </tr></table>
      <div style="height:1px;background:rgba(181,202,183,.18);margin:16px 0 14px;line-height:1px;font-size:0">&nbsp;</div>
      <p style="margin:0;${body(12, C.dim, 'line-height:1.5')}">${esc(o.footer.reason)}</p>
    </td></tr>

  </table>
</td></tr>
</table>
</body>
</html>`;
}

/** Times and days in the business's time zone. */
export function clockIn(tz: string) {
  const time = (d: Date) => d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const day = (d: Date) => d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' });
  const longDay = (d: Date) => d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' });
  return { time, day, longDay };
}
