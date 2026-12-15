// Walk-through check for the talk: needs `npm run talk -- --no-open` running.
//   node talk/scripts/walk.mjs [--url http://localhost:5300/] [--size 1920x1080] [--out output/talk-walk]
//                              [--only 3] [--pace 1] [--no-checks]
// Presses "next" through every beat like the speaker would, screenshots each beat, asserts the
// game state at the demo beats, then checks going back, jumping and taking over.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const flag = (name) => process.argv.includes('--' + name);
const url = arg('url', 'http://localhost:5300/');
const [w, h] = arg('size', '1920x1080').split('x').map(Number);
const out = arg('out', 'output/talk-walk/' + w + 'x' + h);
const only = arg('only');
const pace = Number(arg('pace', '1'));
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
const problems = [];
const log = [];
page.on('pageerror', (e) => problems.push('page error: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !/GL Driver|GPU stall|texImage/.test(m.text())) problems.push('console: ' + m.text());
});

const talk = () => page.evaluate(() => ({ ...window.__talk, errors: [...window.__talk.errors] }));
const game = (fn) => page.evaluate(fn);
const gameText = (sel) => page.evaluate((s) => document.querySelector('.game iframe').contentDocument.querySelector(s)?.textContent?.trim() ?? '', sel);
const gameHash = () => page.evaluate(() => document.querySelector('.game iframe').contentWindow.location.hash);

async function settle(extra = 1400) {
  const start = Date.now();
  for (;;) {
    const t = await talk();
    if (t.status !== 'driving') break;
    if (Date.now() - start > 90000) throw Error('beat still driving after 90 s');
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(extra);
  return talk();
}

async function shot(name) {
  await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 82 });
}

/** Smallest visible text in the scene layer, in stage pixels (1920-wide). Labels must stay readable from the back row. */
const MIN_FONT = 22;
function smallText() {
  return page.evaluate((min) => {
    const stage = document.querySelector('.scene');
    if (!stage) return [];
    const k = stage.getBoundingClientRect().width / stage.offsetWidth || 1;
    const seen = new Map();
    const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim()) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      let op = 1;
      for (let e = el; e && e !== stage; e = e.parentElement) op *= +getComputedStyle(e).opacity;
      if (op < 0.5) continue;
      const scale = el.offsetWidth ? r.width / el.offsetWidth / k : 1;
      const px = parseFloat(getComputedStyle(el).fontSize) * scale;
      if (px < min - 0.5) seen.set(n.textContent.trim().slice(0, 24), Math.round(px));
    }
    return [...seen].map(([t, px]) => `${px}px "${t}"`);
  }, MIN_FONT);
}

function expect(ok, what) {
  log.push((ok ? 'ok   ' : 'FAIL ') + what);
  if (!ok) problems.push('check failed: ' + what);
}

const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.__talk && document.querySelector('.game iframe')?.contentDocument?.querySelector('.app'), null, { timeout: 60000 });
await page.evaluate((k) => window.__talk.pace(k), pace);
await settle(1500);
const { segments } = await talk();

// Forward through every beat.
let pos = { seg: 0, beat: 0 };
for (;;) {
  const t = await settle(pos.beat === 0 ? 1800 : 1400);
  pos = t.pos;
  const name = `${String(pos.seg + 1).padStart(2, '0')}-${segments[pos.seg].id}-${pos.beat}`;
  if (!only || String(pos.seg + 1) === only) await shot(name);
  if (t.status === 'error') problems.push('driver error at ' + name + ': ' + t.errors.at(-1));
  for (const s of await smallText()) problems.push(`${name} small text ${s}`);

  if (!flag('no-checks')) {
    const id = segments[pos.seg].id;
    if (id === 'pixel') {
      const hash = await gameHash();
      const want = ['#/play/maze', '#/play/maze', '#/play/pixel', '#/play/memory', '#/play/cpu', '#/play/source', '#/play/gates', '#/play/maze'][pos.beat];
      expect(hash === want, `${name} game at ${want} (is ${hash})`);
      if (pos.beat === 1) expect(/(^|\D)1\s*步/.test(await gameText('[data-testid=maze-position]')), `${name} moved one step`);
      if (pos.beat === 3) expect((await gameText('.formula')).includes('0xF92'), `${name} shows 0xF92`);
      if (pos.beat === 4) expect((await gameText('[data-testid=phase-state]')).startsWith('执行'), `${name} reached 执行`);
      if (pos.beat === 5) expect((await gameText('[data-testid=source-call]')).length > 4, `${name} shows the source line`);
      if (pos.beat === 6) expect((await gameText('[data-testid=gate-proof]')).includes('边界实验'), `${name} carry experiment`);
    }
    if (id === 'c01') {
      const label = await gameText('.autobar__label');
      if (pos.beat >= 1 && pos.beat <= 3) expect(label.startsWith('已暂停'), `${name} demo held (${label.slice(0, 30)})`);
      if (pos.beat === 4) expect(label.includes('演示完成'), `${name} demo finished`);
      if (pos.beat === 5) {
        const pass = await page.evaluate(() => {
          const d = document.querySelector('.game iframe')?.contentDocument;
          return !!(d?.querySelector('.grade--pass') || d?.querySelector('[data-testid=payoff]'));
        });
        expect(pass, `${name} graded as a pass`);
        expect((await page.textContent('.scene')).includes('全部通过'), `${name} pass caption only after the pass`);
      }
    }
  }
  const before = JSON.stringify(pos);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(120);
  if (!flag('no-checks') && segments[pos.seg].id === 'c01' && pos.beat === 4) {
    await page.waitForTimeout(400);
    expect(!(await page.textContent('.scene')).includes('全部通过'), '05-c01-5 no pass caption before grading');
  }
  if (JSON.stringify((await talk()).pos) === before) break;
}
log.push(`forward run: ${((Date.now() - t0) / 1000).toFixed(0)} s`);

if (!flag('no-checks')) {
  // Back one beat inside each demo, and jumps into the middle of them.
  for (const [seg, beat, check] of [
    [2, 6, async () => (await gameText('[data-testid=gate-proof]')).includes('边界实验')],
    [2, 3, async () => (await gameHash()) === '#/play/memory'],
    [4, 3, async () => (await gameText('.autobar__label')).startsWith('已暂停')],
    [4, 1, async () => (await gameText('.autobar__label')).startsWith('已暂停')],
    [2, 4, async () => (await gameText('[data-testid=phase-state]')).startsWith('执行')],
  ]) {
    await page.evaluate(([s, b]) => window.__talk.goto(s, b), [seg, beat]);
    await page.waitForTimeout(200);
    await settle(1200);
    expect(await check(), `jump to segment ${seg + 1} beat ${beat}`);
  }
  // Two quick steps into C01: the second press lands while the first is still opening the level.
  await page.evaluate(() => window.__talk.goto(3, 2));
  await settle(800);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(700);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(300);
  const quick = await settle(1200);
  expect(quick.status !== 'error' && !quick.takeover && (await gameText('.autobar__label')).startsWith('已暂停'), 'quick double step into C01 recovers');

  // Going back from the next beat restores the previous state.
  await page.evaluate(() => window.__talk.goto(2, 5));
  await settle(600);
  await page.keyboard.press('PageUp');
  await page.waitForTimeout(200);
  await settle(800);
  expect((await gameText('[data-testid=phase-state]')).startsWith('执行'), 'PageUp from source back to the CPU layer');

  // Take over, play by hand, hand back with PageDown.
  await page.keyboard.press('t');
  await page.waitForTimeout(400);
  expect((await talk()).takeover === true, 'T takes over the game');
  await page.mouse.click(w * 0.06, h * 0.5);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(300);
  const after = await settle(800);
  expect(!after.takeover && after.pos.beat === 5 && (await gameHash()) === '#/play/source', 'PageDown hands back and continues');
  await shot('zz-after-takeover');
}

await writeFile(`${out}/report.json`, JSON.stringify({ url, size: [w, h], log, problems }, null, 2));
console.log(log.join('\n'));
console.log(problems.length ? `\n${problems.length} problem(s):\n` + problems.join('\n') : '\nno problems');
await browser.close();
process.exit(problems.length ? 1 : 0);
