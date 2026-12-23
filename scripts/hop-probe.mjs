// How long the slowest frame of every page change takes, on the production preview.
//   node scripts/hop-probe.mjs http://127.0.0.1:4317 <folder> [cold runs=3] [only=<text in the name>]
// Each cold run is a new browser profile that walks the whole route twice: "first" is the first visit to a
// page, "again" the second. A hop is timed from the click until two seconds after it has landed.
// The system keeps compiled shaders on disk between browser profiles. COLD=1 gives every run shaders
// it has never seen, which is what somebody opening the site for the first time gets.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const [, , base, folder, runs = '3', only = ''] = process.argv;
if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw Error('Run on loopback');
await mkdir(folder, { recursive: true });

const id = (t) => `[data-testid="${t}"]`;
const home = { back: true };
/** name, what to do, and the hash it must end on */
const ROUTE = [
  ['home>atlas', id('open-atlas'), '#/atlas'],
  ['atlas>world', id('world-link-bits'), '#/w/bits'],
  ['world>level', id('rail-lesson-D01'), '#/w/bits/D01'],
  ['act>act', id('act-D02'), '#/w/bits/D02'],
  ['act>act 2', id('act-D03'), '#/w/bits/D03'],
  ['level>level', { hash: '#/w/logic/L04' }, '#/w/logic/L04'],
  ['level>level 2', { hash: '#/w/cpu/R01' }, '#/w/cpu/R01'],
  ['back', home, '#/w/logic/L04'],
  ['level>home', '.topbar__brand', '#/'],
  ['home>app arm', { exhibit: 'arm' }, '#/app/arm'],
  ['app act', id('app-act-build'), '#/app/arm/build'],
  ['app>home', '.topbar__brand', '#/'],
  ['home>app sound', { exhibit: 'sound' }, '#/app/sound'],
  ['app>home 2', '.topbar__brand', '#/'],
  ['home>app lock', { exhibit: 'lock' }, '#/app/lock'],
  ['app>home 3', '.topbar__brand', '#/'],
].filter(([name]) => name.includes(only) || !only);

/** Times every animation frame from the next user action on; long ones keep the moment they happened. */
const arm = () => {
  const app = document.querySelector('.app');
  const m = (window.hop = { frames: [], landed: 0, start: 0 });
  const begin = () => {
    m.start = performance.now();
    let last = m.start, was = location.hash;
    const tick = () => {
      const now = performance.now();
      m.frames.push([Math.round(now - m.start), +(now - last).toFixed(1)]);
      last = now;
      if (!m.landed && location.hash !== was && app.getAttribute('data-transition') === 'idle' && document.querySelector('.stage canvas') && !document.querySelector('.level-loading')) m.landed = now - m.start;
      if (m.landed && now - m.start - m.landed > 2000) m.done = true;
      else if (now - m.start < 12000) requestAnimationFrame(tick);
      else m.done = true;
    };
    requestAnimationFrame(tick);
  };
  window.hopBegin = begin;
  document.addEventListener('click', begin, { once: true, capture: true });
};

const rows = [], errors = [];
for (let run = 0; run < Number(runs); run += 1) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    if (localStorage.getItem('hop')) return;
    localStorage.setItem('hop', '1');
    const seen = {};
    for (const l of ['D01', 'D02', 'D03', 'L04', 'R01']) seen[l] = true;
    localStorage.setItem('cs-workshop:workspace:v2', JSON.stringify({ version: 2, updatedAt: '2026-12-01T00:00:00.000Z', unlockMode: 'demo', quality: 'high', introsSeen: seen, activeLessons: {}, completions: {}, drafts: {} }));
    localStorage.setItem('cs-workshop:prefs:v1', JSON.stringify({ guide: { welcome: true, home: true, world: true, level: true }, opening: true }));
  });
  if (process.env.COLD)
    await page.addInitScript((k) => {
      const { prototype } = WebGL2RenderingContext, was = prototype.shaderSource;
      prototype.shaderSource = function (shader, text) {
        const own = this.getShaderParameter(shader, this.SHADER_TYPE) === this.VERTEX_SHADER ? `gl_Position.z += ${k}e-12;` : `if (gl_FragCoord.x < -${k}.) discard;`;
        const end = text.lastIndexOf('}');
        return was.call(this, shader, text.slice(0, end) + own + text.slice(end));
      };
    }, 1 + Math.floor(Math.random() * 9e6));
  await page.goto(base + '/?quality=high&measure#/');
  await page.waitForSelector('.stage canvas');
  await page.waitForTimeout(4500);
  for (const visit of ['first', 'again']) {
    for (const [name, act, want] of ROUTE) {
      if (act.exhibit) {
        await page.locator(id('exhibit-' + act.exhibit)).click();
        await page.waitForTimeout(1600);
      }
      await page.evaluate(arm);
      if (act.back) await page.evaluate(() => (window.hopBegin(), history.back()));
      else if (act.hash) await page.evaluate((h) => (window.hopBegin(), (location.hash = h)), act.hash);
      else if (act.exhibit) await page.locator(id('app-link-' + act.exhibit)).click({ timeout: 8000 });
      else await page.locator(act).first().click({ timeout: 8000 });
      await page.waitForFunction(() => window.hop.done, null, { timeout: 15000 });
      const r = await page.evaluate(() => ({ ...window.hop, hash: location.hash, res: document.querySelector('.stage canvas')?.dataset.resources }));
      if (!r.hash.startsWith(want)) errors.push(`${name}: ended on ${r.hash}`);
      const flight = r.frames.filter(([t]) => t <= r.landed), after = r.frames.filter(([t]) => t > r.landed);
      const max = (v) => Math.max(0, ...v.map((f) => f[1]));
      rows.push({ run, visit, name, landed: Math.round(r.landed), flight: max(flight), after: max(after), long: r.frames.filter((f) => f[1] > 34), res: r.res && JSON.parse(r.res) });
      await page.waitForTimeout(200);
    }
  }
  await browser.close();
}
const mid = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const table = {};
for (const visit of ['first', 'again'])
  for (const [name] of ROUTE) {
    const r = rows.filter((x) => x.visit === visit && x.name === name);
    table[`${visit} ${name}`] = { landed: mid(r.map((x) => x.landed)), 'flight mid': mid(r.map((x) => x.flight)), 'flight max': Math.max(...r.map((x) => x.flight)), 'after mid': mid(r.map((x) => x.after)), 'after max': Math.max(...r.map((x) => x.after)), 'long frames': mid(r.map((x) => x.long.length)) };
  }
console.table(table);
console.log('errors', errors.length ? errors.slice(0, 6) : 'none');
await writeFile(folder + '/hops.json', JSON.stringify({ rows, table, errors }, null, 1));
