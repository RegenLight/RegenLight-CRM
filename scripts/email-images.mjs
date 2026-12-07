// Packs the email pictures (app/email/*.png) into supabase/functions/_shared/email-images.ts,
// so every email carries its logo and slant inside it (cid: images) instead of linking out.
//   node scripts/email-images.mjs      (run again after changing a picture)
import { readFileSync, writeFileSync } from 'node:fs';

const files = { 'rl-logo': 'logo.png', 'rl-slant-lime': 'slant-lime.png', 'rl-slant-red': 'slant-red.png', 'rl-slant-amber': 'slant-amber.png' };
const entries = Object.entries(files).map(
  ([cid, file]) => `  '${cid}': { file: '${file}', data: '${readFileSync(`app/email/${file}`).toString('base64')}' },`,
);
writeFileSync(
  'supabase/functions/_shared/email-images.ts',
  `// Made by scripts/email-images.mjs from app/email/. Don't edit by hand.\n` +
    `// The pictures every email carries inside it, by cid (base64 PNG).\n` +
    `export const IMAGES: Record<string, { file: string; data: string }> = {\n${entries.join('\n')}\n};\n`,
);
console.log(Object.keys(files).join(', '));
