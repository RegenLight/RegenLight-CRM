// Renders card.html: regen-light-card.pdf (2 pages, with bleed, for the printer) and
// front.png / back.png (300 DPI, with bleed) plus *-preview.png (trimmed, with a trim
// guide off) to look at. Run: node print/business-card/render.cjs
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const dir = __dirname;
  const url = 'file://' + path.join(dir, 'card.html');
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 360, height: 432 }, deviceScaleFactor: 300 / 96 });
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: path.join(dir, 'regen-light-card.pdf'), width: '3.75in', height: '2.25in', printBackground: true, pageRanges: '1-2' });
  const sides = await p.$$('.side');
  const names = ['front', 'back'];
  for (let i = 0; i < sides.length; i++) {
    const box = await sides[i].boundingBox();
    await p.screenshot({ path: path.join(dir, `${names[i]}.png`), clip: box });
    // Trimmed: what the cut card looks like (1/8 in = 12 CSS px off each side)
    await p.screenshot({ path: path.join(dir, `${names[i]}-preview.png`), clip: { x: box.x + 12, y: box.y + 12, width: box.width - 24, height: box.height - 24 } });
  }
  await b.close();
})();
