// The look of every automatic email, built like the "new booking request" one: logo and a
// coloured label up top, a chip, the Anton headline, then a slant into a big coloured block
// with the main fact (a day, a count), the details on a card, and one button.
//
//   tone   lime   good news and everyday emails (confirmed, new request, invite, password)
//          red    something is wrong with a job (a technician called off, a job with nobody on it)
//          amber  supplies running low
//
//   page({ ... })   the whole email
//   details(rows)   label / value rows on a card
//   list(items)     rows with a chip on the right and an optional button (materials, jobs)
//   para(text)      a paragraph
//
// The logo and the slant are sent inside the email (cid: images, see mail.ts), so they show
// even where an inbox holds back pictures from the web. The brand fonts load where the inbox
// allows web fonts (Apple Mail, iPhone Mail); Gmail never does, so each has a close fallback.
// No letter spacing anywhere: the brand sets every font at 0.
//
// Gmail's phone apps recolour emails in dark mode: dark backgrounds turn light and light text
// turns dark. Two things undo that, and only inside Gmail (the `u + .body` rules):
//   fill(colour)   every background is also drawn as a one-colour gradient image, which
//                  Gmail leaves alone; borders are 1px fills for the same reason
//   keep(html)     wraps text in two blend layers that flip Gmail's change back. Modes:
//                  'light' body copy, 'head' headings and labels (shown pure white in Gmail,
//                  and added on rather than screened so they come out white, not grey),
//                  'dark' dark text on lime or amber, 'bright' white text on red (a dodge,
//                  so it comes out white rather than pink)
// Gmail's flip isn't exact, so dark text on lime or amber also darkens what's behind it a
// little. Each coloured shape (the block, a chip, a button) is therefore wrapped whole, with
// its padding inside the layers, so the whole shape shifts together instead of showing a
// darker box behind each line. Gmail gets the slant drawn as gradients under the same layers,
// so it shifts with the block; every other inbox keeps the slant picture.
// Coloured text (lime, accents) shows in cream in Gmail, since the flip can't bring a colour back.

const FONTS = 'https://portal.regenlights.com/assets/fonts/';

export const C = {
  ink: '#010902',
  card: '#08170e',
  forest: '#0e241a',
  line: '#1f3428',
  lime: '#d0fe38',
  cream: '#f8f7ef',
  sage: '#b5cab7',
  dim: '#7f9483',
  red: '#d23235',
  amber: '#e28923',
};

const DISPLAY = "'Anton', Impact, 'HelveticaNeue-CondensedBlack', 'Arial Narrow Bold', sans-serif-condensed, sans-serif";
const LABEL = "'Barlow Condensed', 'HelveticaNeue-CondensedBold', 'Arial Narrow', 'Roboto Condensed', sans-serif-condensed, Arial, sans-serif";
const BODY = "'Clash Display', 'Avenir Next', Avenir, 'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif";

export type Tone = 'lime' | 'red' | 'amber';
/** mode: the text on this colour is dark (lime, amber); the red block has white text. */
type Mode = 'light' | 'head' | 'dark' | 'bright';
type Look = { bg: string; text: string; soft: string; slant: string; accent: string; border: string; mode: 'dark' | 'bright' };
const TONE: Record<Tone, Look> = {
  lime: { bg: C.lime, text: C.ink, soft: '#3f5312', slant: 'rl-slant-lime', accent: C.lime, border: '#33440f', mode: 'dark' },
  red: { bg: C.red, text: C.cream, soft: C.cream, slant: 'rl-slant-red', accent: '#ff6b6e', border: '#74201e', mode: 'bright' },
  amber: { bg: C.amber, text: C.ink, soft: '#442f0c', slant: 'rl-slant-amber', accent: C.amber, border: '#724913', mode: 'dark' },
};

/** A background Gmail's dark mode can't recolour: the colour plus the same colour as an image. */
const fill = (c: string) => `background-color:${c};background-image:linear-gradient(${c},${c})`;

/**
 * Text that keeps its colour in Gmail's dark mode. dark = dark text on a light colour.
 * style / cls go on the inner layer: put a coloured shape's padding there so the layers
 * cover all of it. div = block content (lines of their own) rather than text in a line.
 */
const LAYERS: Record<Mode, [string, string]> = {
  light: ['rl-gs', 'rl-gd'],
  head: ['rl-gp', 'rl-gd'],
  dark: ['rl-gm', 'rl-gw'],
  bright: ['rl-gc', 'rl-gd'],
};
const keep = (html: string, mode: Mode = 'light', { style = '', cls = '', div = false } = {}) => {
  const tag = div ? 'div' : 'span';
  const [outer, inner] = LAYERS[mode];
  return `<${tag} class="${outer}" style="display:block"><${tag} class="${inner}${cls ? ` ${cls}` : ''}" style="display:block;${style}">${html}</${tag}></${tag}>`;
};

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const label = (size: number, color: string, extra = '') =>
  `font-family:${LABEL};font-weight:700;font-size:${size}px;line-height:1.15;letter-spacing:0;text-transform:uppercase;color:${color};${extra}`;
const body = (size: number, color: string, extra = '') =>
  `font-family:${BODY};font-weight:400;font-size:${size}px;line-height:1.5;letter-spacing:0;color:${color};${extra}`;
const display = (size: number, color: string, extra = '') =>
  `font-family:${DISPLAY};font-weight:400;font-size:${size}px;line-height:1;letter-spacing:0;text-transform:uppercase;color:${color};${extra}`;

/** A small square chip, like the CRM's tags. 'quiet' is an outline for a softer note. */
export const chip = (text: string, tone: Tone | 'quiet' = 'lime') =>
  tone === 'quiet'
    ? `<span style="display:inline-block;padding:5px 8px 4px;border:1px solid ${C.dim};${label(14, C.sage)}">${keep(esc(text))}</span>`
    : `<span style="display:inline-block;${fill(TONE[tone].bg)};${label(14, TONE[tone].text)}">${keep(esc(text), TONE[tone].mode, { style: 'padding:6px 9px 5px' })}</span>`;

/** A paragraph. Pass html=true when it already holds markup (links). */
export const para = (text: string, { html = false, color = C.sage, size = 15 } = {}) =>
  `<p style="margin:0;${body(size, color)}">${keep(html ? text : esc(text))}</p>`;

export const link = (text: string, href: string) =>
  `<a class="rl-acc" href="${esc(href)}" style="color:${C.lime};text-decoration:underline">${esc(text)}</a>`;

export type Row = { label: string; value: string; href?: string; strong?: boolean; note?: string };

/** Rows on a dark card with a 1px outline and 1px lines between them (fills, not borders). */
const card = (rows: string[], cols = 2) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.line}" style="border-collapse:collapse;${fill(C.line)}"><tr><td style="padding:1px">` +
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.card}" style="border-collapse:collapse;${fill(C.card)}">` +
  rows.join(`<tr><td colspan="${cols}" height="1" bgcolor="${C.line}" style="height:1px;padding:0;line-height:1px;font-size:0;${fill(C.line)}">&nbsp;</td></tr>`) +
  `</table></td></tr></table>`;

/** Label / value rows on a card: what the CRM shows on the job. */
export function details(rows: Row[]) {
  const shown = rows.filter((r) => r.value);
  if (!shown.length) return '';
  return card(
    shown.map(
      (r) => `
    <tr>
      <td class="rl-k" width="32%" style="width:32%;padding:15px 12px 14px 18px;vertical-align:top;${display(16, C.cream, 'line-height:20px')}">${keep(esc(r.label), 'head')}</td>
      <td${r.strong ? ' class="rl-acc"' : ''} style="padding:14px 18px 14px 0;vertical-align:top;${r.strong ? display(28, C.lime, 'line-height:1') : body(16, C.cream, 'line-height:22px')}">${keep(
        (r.href
          ? `<a${r.strong ? ' class="rl-acc"' : ''} href="${esc(r.href)}" style="color:${r.strong ? C.lime : C.cream};text-decoration:none">${esc(r.value)}</a>`
          : esc(r.value)) +
          (r.note ? `<span style="display:block;margin-top:6px;${body(13, C.dim, 'line-height:18px;text-transform:none')}">${esc(r.note)}</span>` : ''),
        'head',
      )}</td>
    </tr>`,
    ),
  );
}

export type Item = {
  title: string;
  sub?: string;
  tag?: string;
  tagTone?: Tone | 'quiet';
  href?: string;
  /** A small button under the row, e.g. "Reorder" to where the product is bought. */
  action?: { text: string; href: string; tone?: Tone };
};

/** Rows with a chip on the right (materials, jobs). */
export function list(items: Item[]) {
  if (!items.length) return '';
  return card(
    items.map(
      (it) => `
    <tr>
      <td style="padding:16px 12px 16px 18px;vertical-align:top">
        <p style="margin:0;${display(20, C.cream, 'line-height:24px')}">${keep(it.href ? `<a href="${esc(it.href)}" style="color:${C.cream};text-decoration:none">${esc(it.title)}</a>` : esc(it.title), 'head')}</p>
        ${it.sub ? `<p style="margin:4px 0 0;${body(14, C.sage, 'line-height:20px')}">${keep(esc(it.sub))}</p>` : ''}
        ${it.action ? `<div style="margin-top:12px">${button(it.action.text, it.action.href, it.action.tone ?? 'lime', true)}</div>` : ''}
      </td>
      <td align="right" style="padding:16px 18px 16px 0;vertical-align:top;white-space:nowrap">${it.tag ? chip(it.tag, it.tagTone ?? 'lime') : ''}</td>
    </tr>`,
    ),
  );
}

/** A square button (a table, so Outlook draws it too). small = the one inside a list row. */
export function button(text: string, href: string, tone: Tone = 'lime', small = false) {
  const t = TONE[tone];
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"${small ? '' : ' class="rl-btn"'} style="border-collapse:collapse">
    <tr><td bgcolor="${t.bg}" style="${fill(t.bg)}">
      <a href="${esc(href)}" style="display:block;${label(small ? 15 : 19, t.text, 'line-height:1;text-decoration:none')}">${keep(`${esc(text)}&nbsp;&nbsp;&rarr;`, t.mode, { style: `padding:${small ? '9px 14px 8px' : '17px 24px 16px'}` })}</a>
    </td></tr>
  </table>`;
}

/**
 * Gmail's slant: the same shape as the picture (down from a third of the way at the left to
 * the bottom at 42%, then up to the top right corner), drawn as gradients so it sits under the
 * same blend layers as the block and shifts with it. Hidden everywhere but Gmail.
 */
function slant(t: Look) {
  const f = C.forest;
  const piece = (h: number, cls: string) =>
    t.mode === 'dark'
      ? keep('&nbsp;', 'dark', { style: `height:${h}px;font-size:0;line-height:0`, cls, div: true })
      : `<div class="${cls}" style="height:${h}px;font-size:0;line-height:0">&nbsp;</div>`;
  return `<tr class="rl-gx" style="display:none;mso-hide:all"><td style="padding:0;line-height:0;font-size:0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>
            <td width="42%" valign="top" style="width:42%;padding:0;${fill(f)}"><div class="rl-s1" style="height:14px;font-size:0;line-height:0">&nbsp;</div><div style="background-color:${f};background-image:linear-gradient(to top right, ${t.bg} 50%, ${f} 50%)">${piece(26, 'rl-s2')}</div></td>
            <td valign="top" style="padding:0;background-color:${f};background-image:linear-gradient(to top left, ${t.bg} 50%, ${f} 50%)">${piece(40, 'rl-s3')}</td>
          </tr></table>
        </td></tr>`;
}

export type Page = {
  /** Shown in the inbox list after the subject. */
  preheader: string;
  /** Top right of the header, e.g. "Appointment confirmed". */
  eyebrow: string;
  tone?: Tone;
  tag?: string;
  heading: string;
  lead?: string;
  /** The big coloured block under the slant: the main fact (a day and time, "3 items"). */
  block?: { big: string; small?: string; tag?: string; /** small as typed (an email address), not in capitals */ plain?: boolean };
  /** Body html, in order. */
  sections: string[];
  cta?: { text: string; href: string };
  footer: { business: string; phone?: string; website?: string; reason: string; /** marketing: an unsubscribe link after the reason */ unsubscribe?: string };
};

export function page(o: Page) {
  const tone = o.tone ?? 'lime';
  const t = TONE[tone];
  const site = o.footer.website ? String(o.footer.website).replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
  const siteHref = site ? (/^https?:/.test(o.footer.website!) ? o.footer.website! : `https://${site}`) : '';
  const phoneHref = o.footer.phone ? `tel:${String(o.footer.phone).replace(/[^\d+]/g, '')}` : '';
  const digits = String(o.footer.phone ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const phone = digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : String(o.footer.phone ?? '');
  const sections = o.sections.filter(Boolean);

  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${esc(o.heading)}</title>
<link href="https://fonts.googleapis.com/css2?family=Anton&amp;family=Barlow+Condensed:wght@700&amp;display=swap" rel="stylesheet">
<link href="https://api.fontshare.com/v2/css?f[]=clash-display@400,700&amp;display=swap" rel="stylesheet">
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
    .rl-h1 { font-size: 42px !important; }
    .rl-big { font-size: 38px !important; }
    .rl-k { width: 36% !important; }
    .rl-btn { width: 100% !important; }
    .rl-btn a { text-align: center !important; }
  }
  u + .body .rl-gs { background: #000; mix-blend-mode: screen; }
  u + .body .rl-gd { background: #000; mix-blend-mode: difference; }
  u + .body .rl-gm { background: #000; mix-blend-mode: multiply; }
  u + .body .rl-gw { background: #fff; mix-blend-mode: difference; }
  u + .body .rl-gp { background: #000; mix-blend-mode: screen; mix-blend-mode: plus-lighter; }
  u + .body .rl-gc { background: #000; mix-blend-mode: color-dodge; }
  u + .body .rl-gp .rl-gd, u + .body .rl-gp a, u + .body .rl-gc .rl-gd, u + .body .rl-gc a { color: #fff !important; }
  u + .body .rl-acc { color: ${C.cream} !important; }
  u + .body .rl-ng { display: none !important; }
  u + .body .rl-gx { display: table-row !important; }
  @media (max-width: 620px) {
    .rl-s1 { height: 8px !important; }
    .rl-s2 { height: 15px !important; }
    .rl-s3 { height: 23px !important; }
  }
</style>
</head>
<body class="body" style="margin:0;padding:0;${fill(C.ink)}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(o.preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.ink}" style="${fill(C.ink)}">
<tr><td align="center" style="padding:24px 12px 40px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse">

    <tr><td style="padding:0 2px 20px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td valign="middle"><img src="cid:rl-logo" width="150" height="33" alt="${esc(o.footer.business)}" style="display:block;border:0;width:150px;height:auto;${label(18, C.cream)}"></td>
        <td class="rl-acc" valign="middle" align="right" style="${label(15, t.accent)}">${keep(esc(o.eyebrow), 'head')}</td>
      </tr></table>
    </td></tr>

    <tr><td bgcolor="${t.border}" style="padding:1px;${fill(t.border)}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.forest}" style="border-collapse:collapse;${fill(C.forest)}">

        <tr><td class="rl-pad" bgcolor="${C.forest}" style="${fill(C.forest)};padding:32px 32px 28px">
          ${o.tag ? `<p style="margin:0 0 16px;line-height:1">${chip(o.tag, tone)}</p>` : ''}
          <h1 class="rl-h1" style="margin:0;${display(52, C.cream)}">${keep(esc(o.heading), 'head')}</h1>
          ${o.lead ? `<p style="margin:14px 0 0;${body(17, C.sage)}">${keep(esc(o.lead))}</p>` : ''}
        </td></tr>

        ${o.block ? `<tr class="rl-ng"><td style="padding:0;line-height:0;font-size:0"><img src="cid:${t.slant}" width="598" height="40" alt="" style="display:block;width:100%;max-width:598px;height:auto;border:0"></td></tr>
        ${slant(t)}
        <tr><td bgcolor="${t.bg}" style="${fill(t.bg)};padding:0">${keep(
          (o.block.tag ? `<div style="margin:0 0 4px;${label(15, t.soft, 'line-height:1')}">${esc(o.block.tag)}</div>` : '') +
            `<div class="rl-big" style="margin:0;${display(48, t.text)}">${esc(o.block.big).replace(/ (\S{1,3})$/, '&nbsp;$1')}</div>` +
            (o.block.small ? `<div style="margin:4px 0 0;${o.block.plain ? body(17, t.text, 'font-weight:700;line-height:1.2') : label(19, t.text, 'line-height:1')}">${o.block.plain && /@/.test(o.block.small) ? `<a href="mailto:${esc(o.block.small)}" style="color:${t.text};text-decoration:none">${esc(o.block.small)}</a>` : esc(o.block.small)}</div>` : ''),
          t.mode,
          { style: 'padding:24px 32px 24px', cls: 'rl-pad', div: true },
        )}</td></tr>` : ''}

        ${sections.length || o.cta ? `<tr><td class="rl-pad" style="padding:28px 32px 32px">
          ${sections.map((s, i) => `<div style="margin:${i ? '20px' : '0'} 0 0">${s}</div>`).join('')}
          ${o.cta ? `<div style="margin:${sections.length ? '24px' : '0'} 0 0">${button(o.cta.text, o.cta.href, tone)}</div>` : ''}
        </td></tr>` : ''}
      </table>
    </td></tr>

    <tr><td style="padding:24px 2px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td valign="top" style="${label(16, C.cream)}">${keep(esc(o.footer.business), 'head')}</td>
        <td valign="top" align="right" style="${body(13, C.sage, 'line-height:20px')}">${keep(
          (o.footer.phone ? `<a href="${esc(phoneHref)}" style="color:${C.sage};text-decoration:none">${esc(phone)}</a>` : '') +
            (o.footer.phone && site ? '<br>' : '') +
            (site ? `<a href="${esc(siteHref)}" style="color:${C.sage};text-decoration:none">${esc(site)}</a>` : ''),
        )}</td>
      </tr></table>
      <div style="height:1px;${fill(C.line)};margin:16px 0 14px;line-height:1px;font-size:0">&nbsp;</div>
      <p style="margin:0;${body(12, C.dim, 'line-height:18px')}">${keep(esc(o.footer.reason) + (o.footer.unsubscribe ? ` <a href="${esc(o.footer.unsubscribe)}" style="color:${C.sage};text-decoration:underline">Unsubscribe</a>` : ''))}</p>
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
