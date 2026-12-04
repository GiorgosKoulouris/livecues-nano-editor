// Draws the PNG icons from public/icons/favicon.svg: node scripts/make-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const icons = new URL('../public/icons/', import.meta.url);
const svg = readFileSync(new URL('favicon.svg', icons), 'utf8');
// A maskable icon is cropped by the platform: the chassis fills it to every edge, and the knob
// stays within the safe zone, a circle of 40% of the width.
const chamfered = 'M0 0H416L512 96V512H0Z';
if (!svg.includes(chamfered)) throw new Error('favicon.svg no longer draws the chamfered square');
const maskable = svg.replace(chamfered, 'M0 0H512V512H0Z');

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, drawing] of [
  ['favicon-32.png', 32, svg],
  ['apple-touch-icon.png', 180, svg],
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['icon-maskable-512.png', 512, maskable],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${drawing}`,
  );
  writeFileSync(new URL(file, icons), await page.screenshot({ omitBackground: true }));
}
await browser.close();
