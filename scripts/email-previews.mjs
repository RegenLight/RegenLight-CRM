// Writes every automatic email, filled with sample details, to docs/email-previews/*.html.
//   node scripts/email-previews.mjs
// Uses esbuild (already a dev dependency) to load the Deno templates in Node.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const out = await build({ entryPoints: ['supabase/functions/_shared/templates.ts'], bundle: true, format: 'esm', platform: 'node', write: false });
const t = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
// In a real email the pictures travel inside it (cid:rl-logo → app/email/logo.png); a preview shows them inline.
const withImages = (html) => html.replace(/cid:rl-([a-z-]+)/g, (m, name) => `data:image/png;base64,${readFileSync(`app/email/${name}.png`).toString('base64')}`);

const business = { name: 'Regen Light', phone: '9255550100', email: 'hello@regenlights.com', website: 'regenlights.com' };
const id = '4d6d2a03-91eb-4c01-9982-2e07a23b64b6';
const emails = {
  'client-gallery': t.galleryPreview({ business, clientName: 'Maya Chen', car: 'Toyota Camry', when: 'today at 2 PM', day: 'Today', time: '2:00 PM', tech: 'Jo', link: 'https://portal.regenlights.com/g/sample' }),
  'client-confirmation': t.bookingConfirmed({ business, clientName: 'Maya Chen', day: 'Tuesday, Dec 8', start: '9:00 AM', end: '11:00 AM', tech: 'Jo', service: 'Headlight Restoration', car: '2018 Toyota Camry', address: '123 Strawberry Lane, San Ramon, CA 94582', total: '$149.00', warrantyMonths: 24 }),
  'new-request': t.newRequest({ business, jobId: id, clientName: 'Maya Chen', phone: '9255550123', email: 'maya@example.com', prefers: 'Text', day: 'Tuesday, Dec 8', start: '9:00 AM', end: '11:00 AM', car: '2018 Toyota Camry', service: 'Headlight Restoration', condition: 'Cloudy or yellowed', address: '123 Strawberry Lane, San Ramon, CA 94582', price: '$149' }),
  'called-off': t.calledOff({ business, jobId: id, tech: 'Sam Rivera', reason: 'Sick', clientName: 'Maya Chen', clientPhone: '9255550123', day: 'Tuesday, Dec 8', start: '9:00 AM', end: '11:00 AM', car: '2018 Toyota Camry', address: '123 Strawberry Lane, San Ramon, CA 94582' }),
  'needs-coverage': t.needsCoverage({ business, jobs: [
    { id, when: 'Tue, Dec 8 · 9:00 AM', day: 'Tuesday, Dec 8', time: '9:00 AM', clientName: 'Maya Chen', car: '2018 Toyota Camry', area: 'San Ramon', confirmed: true },
    { id, when: 'Tue, Dec 8 · 1:00 PM', day: 'Tuesday, Dec 8', time: '1:00 PM', clientName: 'Luis Ortega', car: '2015 Ford F-150', area: 'Danville', confirmed: false },
  ] }),
  'materials-low': t.materialsLow({ business, items: [
    { name: 'UV Clear Coat', onHand: 1, reorderAt: 3, unit: 'bottle', buyUrl: 'https://example.com/uv-clear-coat' },
    { name: '800 grit discs', onHand: 0, reorderAt: 10, unit: 'disc', buyUrl: 'https://example.com/800-grit' },
    { name: 'Masking Tape', onHand: 2, reorderAt: 4, unit: 'roll' },
  ] }),
  'team-invite': t.teamInvite({ business, firstName: 'Sam', inviter: 'Jahari', role: 'a technician', link: 'https://portal.regenlights.com/' }),
  'password-reset': t.passwordReset({ business, firstName: 'Sam', email: 'sam@example.com', link: 'https://portal.regenlights.com/' }),
};
mkdirSync('docs/email-previews', { recursive: true });
for (const [name, e] of Object.entries(emails)) {
  writeFileSync(`docs/email-previews/${name}.html`, withImages(e.html));
  writeFileSync(`docs/email-previews/${name}.txt`, `Subject: ${e.subject}\n\n${e.text}\n`);
}
console.log(Object.keys(emails).join('\n'));
