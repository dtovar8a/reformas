// Genera los iconos PNG de la aplicación instalable a partir de public/icon.svg y
// public/icon-maskable.svg, con el Edge (o Chrome) del equipo. Uso: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const jobs = [
  ['icon.svg', 'icons/icon-192.png', 192],
  ['icon.svg', 'icons/icon-512.png', 512],
  ['icon-maskable.svg', 'icons/icon-maskable-512.png', 512],
  ['icon-maskable.svg', 'icons/apple-touch-icon.png', 180],
];
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge', headless: true });
try {
  const page = await browser.newPage();
  for (const [src, out, size] of jobs) {
    const svg = readFileSync(join(pub, src), 'utf8');
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${size}" height="${size}" style="display:block"></body></html>`);
    await page.locator('img').evaluate((img) => img.decode());
    writeFileSync(join(pub, out), await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }));
    console.log(`${out} (${size} × ${size})`);
  }
} finally {
  await browser.close();
}
