// Renders tools/pwa/icon.svg to PNG icons in public/icons/ using Playwright's Chromium.
// Usage: node tools/pwa/render-icons.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');
const out = path.join(root, 'public/icons');
// [file, size, scale of the artwork inside the square (maskable needs a safe zone)]
const targets = [
  ['icon-192.png', 192, 1], ['icon-512.png', 512, 1],
  ['maskable-192.png', 192, 0.8], ['maskable-512.png', 512, 0.8],
  ['apple-touch-icon.png', 180, 1], ['favicon-32.png', 32, 1],
];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [file, size, scale] of targets) {
    await page.setViewportSize({ width: size, height: size });
    const inner = Math.round(size * scale), pad = (size - inner) / 2;
    await page.setContent(`<html><body style="margin:0;background:#12b886">
      <div style="position:absolute;left:${pad}px;top:${pad}px;width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
    await page.screenshot({ path: path.join(out, file), omitBackground: false });
    console.log(file);
  }
  fs.copyFileSync(path.join(__dirname, 'icon.svg'), path.join(out, 'icon.svg'));
  await browser.close();
})();
