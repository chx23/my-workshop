#!/usr/bin/env node
// Dev-only visual check: node scripts/visual-shots.mjs <baseUrl> <outDir> name=hashOrUrl[|js] ...
// Uses system Chrome via Playwright; prints console/page errors.
import { chromium } from '@playwright/test';
const [, , base, outDir, ...shots] = process.argv;
const width = Number(process.env.W ?? 1440);
const height = Number(process.env.H ?? 900);
const wait = Number(process.env.WAIT ?? 2500);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
for (const s of shots) {
  const i = s.indexOf('=');
  const name = s.slice(0, i);
  const [path, js] = s.slice(i + 1).split('|');
  await page.goto(base + path, { waitUntil: 'load' });
  await page.waitForTimeout(wait);
  if (js) {
    await page.evaluate(js);
    await page.waitForTimeout(wait);
  }
  await page.screenshot({ path: `${outDir}/${name}.png` });
  console.log('shot', name);
}
console.log('errors:', JSON.stringify(errors.slice(0, 12), null, 1));
await browser.close();
