#!/usr/bin/env node
// Dev-only frame-rate probe: node scripts/fps-probe.mjs <baseUrl> [quality=high] [route ...]
// Headless Chrome on the real GPU (ANGLE/Metal on macOS), vsync and the frame-rate limit off,
// 1440×900 at DPR 2. Prints one line per route: average fps, worst frame (ms), canvas size.
// Numbers are relative (headless compositing differs from a visible window) — compare runs
// made with this same script, not against a visible browser.
import { chromium } from '@playwright/test';

const [, , base = 'http://127.0.0.1:4317', quality = 'high', ...rest] = process.argv;
const FLAGSHIPS = ['w/bits/D01', 'w/bits/D02', 'w/bits/D03', 'w/bits/D05', 'w/logic/L04', 'w/logic/L10', 'w/logic/L13', 'w/cpu/V02', 'w/cpu/R04', 'w/cpu/R07', 'w/compiler/C01', 'w/os/O03', 'w/os/O07', 'w/algo/A02', 'w/algo/A04', 'w/ai/I01', 'w/ai/N04', 'w/ai/N08', 'w/theory/T01'];
const routes = rest.length ? rest : ['', 'w/cpu', ...FLAGSHIPS];
const settle = Number(process.env.SETTLE ?? 4500);
const window_ = Number(process.env.MEASURE ?? 4000);

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--enable-gpu-rasterization'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

// demo unlock + every intro seen, so each route lands in play
await page.goto(`${base}/?quality=${quality}#/`);
await page.evaluate(() => {
  const key = 'cs-workshop:workspace:v2';
  const ws = JSON.parse(localStorage.getItem(key) ?? 'null') ?? { version: 2, updatedAt: new Date().toISOString(), quality: 'auto', activeLessons: {}, completions: {}, drafts: {}, introsSeen: {} };
  ws.unlockMode = 'demo';
  localStorage.setItem(key, JSON.stringify({ ...ws, introsSeen: {} }));
  localStorage.setItem('cs-workshop:prefs:v1', JSON.stringify({ guide: { welcome: true, home: true, world: true, level: true }, opening: true }));
});
const gpu = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
});
console.log(`gpu: ${gpu}  quality=${quality}  1440x900@2x`);

for (const r of routes) {
  const id = r.split('/')[2];
  if (id) {
    await page.evaluate((lesson) => {
      const key = 'cs-workshop:workspace:v2';
      const ws = JSON.parse(localStorage.getItem(key));
      ws.introsSeen[lesson] = true;
      ws.unlockMode = 'demo';
      localStorage.setItem(key, JSON.stringify(ws));
    }, id);
  }
  await page.goto(`${base}/?quality=${quality}#/${r}`);
  await page.waitForTimeout(settle);
  await page.locator('[data-testid=skip-intro-btn]').click({ timeout: 300 }).catch(() => undefined);
  const res = await page.evaluate(
    (ms) =>
      new Promise((done) => {
        let n = 0;
        let worst = 0;
        let last = performance.now();
        const t0 = last;
        const f = (t) => {
          n += 1;
          worst = Math.max(worst, t - last);
          last = t;
          if (t - t0 < ms) requestAnimationFrame(f);
          else {
            const c = document.querySelector('.stage canvas');
            done({ fps: +((n * 1000) / (t - t0)).toFixed(1), worst: +worst.toFixed(1), canvas: c ? `${c.width}x${c.height}` : '-' });
          }
        };
        requestAnimationFrame(f);
      }),
    window_,
  );
  console.log(`${(r || 'map').padEnd(16)} ${String(res.fps).padStart(6)} fps  worst ${String(res.worst).padStart(6)} ms  ${res.canvas}`);
}
console.log('errors:', JSON.stringify(errors.slice(0, 8)));
await browser.close();
