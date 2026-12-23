// Walk-through check for the talk: needs `npm run talk -- --no-open` running.
//   node talk/scripts/walk.mjs [--url http://localhost:5300/] [--size 1920x1080] [--out output/talk-walk]
//                              [--parts open,why,what,together,trace,how,learned,end,hands,bet,late,still,wait] [--jobs 3]
//                              [--reduced]   as on a Mac that asks for less motion
// Every segment is walked in a page of its own, the way the speaker does it: "next" through every beat, a picture of
// each, and the state of the running game asserted wherever the talk makes a claim about it. `hands` checks going
// back, jumping, taking over and the recordings; `bet` the lowest bet, and that looking back keeps its result (`late`: also while the arm is still at work);
// `still` less motion, chosen in the game's own settings.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:5300/');
const [w, h] = arg('size', '1920x1080').split('x').map(Number);
const out = arg('out', 'output/talk-walk/' + w + 'x' + h);
const parts = arg('parts', 'how,wait,bet,late,what,together,trace,hands,still,open,why,learned,end').split(',');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
const problems = [];
const log = [];
/** Smallest text in stage pixels (1920 wide) that the back row can read. */
const MIN_FONT = 26;

async function openTalk(name) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: process.argv.includes('--reduced') ? 'reduce' : 'no-preference' });
  page.on('pageerror', (e) => problems.push(`${name}: page error ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/GL Driver|GPU stall|texImage|rec\/index.json|404/.test(m.text())) problems.push(`${name}: console ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().endsWith('rec/index.json')) problems.push(`${name}: ${r.status()} ${r.url()}`);
  });
  page.on('request', (r) => {
    if (!r.url().startsWith(new URL(url).origin) && !/^(data|blob):/.test(r.url())) problems.push(`${name}: leaves this Mac ${r.url()}`);
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__talk && document.querySelector('.game iframe')?.contentDocument?.querySelector('.app'), null, { timeout: 60000 });
  const talk = () => page.evaluate(() => ({ ...window.__talk, errors: [...window.__talk.errors] }));
  const expect = (ok, what) => {
    log.push((ok ? 'ok   ' : 'FAIL ') + name + ': ' + what);
    if (!ok) problems.push(`${name}: ${what}`);
  };
  return {
    page,
    talk,
    expect,
    async settle(extra = 0) {
      await page.waitForTimeout(150);
      await page.waitForFunction(() => window.__talk.status !== 'driving', null, { timeout: 90000 });
      if (extra) await page.waitForTimeout(extra);
      return talk();
    },
    hash: () => page.evaluate(() => document.querySelector('.game iframe').contentWindow.location.hash),
    game: (sel) => page.evaluate((s) => document.querySelector('.game iframe').contentDocument.querySelector(s)?.textContent?.trim() ?? '', sel),
    small: () =>
      page.evaluate((min) => {
        const stage = document.querySelector('.scene');
        const k = document.querySelector('.stage').getBoundingClientRect().width / 1920;
        const bad = [];
        const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement;
          const r = el.getBoundingClientRect();
          if (!n.textContent.trim() || !r.width) continue;
          const px = parseFloat(getComputedStyle(el).fontSize);
          if (px < min) bad.push(`${px}px text "${n.textContent.trim().slice(0, 20)}"`);
          if (r.right > 1920 * k + 1 + (innerWidth - 1920 * k) / 2 || r.bottom > innerHeight + 1) bad.push(`runs off the stage "${n.textContent.trim().slice(0, 20)}"`);
        }
        return bad;
      }, MIN_FONT),
  };
}

/** How long the words of a beat take, when that is longer than the game. */
const READ = { 'how#1': 7600, 'how#2': 4600, 'how#3': 7600, 'how#4': 7600, 'how#5': 2500, 'how#6': 3800, 'how#7': 4200, 'how#8': 2600, 'how#9': 5200, 'how#10': 2600, 'what#4': 2200, 'what#5': 2200, 'what#6': 2200, 'what#7': 9000, 'why#1': 4200, 'learned#2': 5200, 'end#1': 3300 };
const CHECKS = {
  async open(b, t) {
    if (b === 1) t.expect((await t.page.textContent('.scene')).includes('课程项目汇报'), 'the name comes after the opening');
  },
  async what(b, t) {
    const want = b < 2 ? '#/atlas' : b < 8 ? '#/w/os/O03' : '#/app/disk';
    t.expect((await t.hash()) === want, `beat ${b} is at ${want}`);
    if (b === 1) t.expect(!/同一个字节/.test(await t.game('.stopboard__title')), 'the tram has left the first station: ' + (await t.game('.stopboard__title')));
    if (b === 7) {
      const says = await t.page.textContent('[data-testid=demo-says]');
      // with less motion asked for by the Mac, the game runs its demonstrations through at once
      if (process.argv.includes('--reduced')) t.expect(says.startsWith('演示完了'), `the demonstration is through: ${says}`);
      else t.expect(says.length > 8 && says === (await t.game('[data-testid=auto-solve-bar] .autobar__label')), `the subtitle is the game's own: ${says}`);
      t.expect(await t.page.evaluate(() => parseFloat(document.querySelector('.reel i').style.transform.slice(7)) > 0.1), 'and its bar moves on');
    }
  },
  async together(b, t) {
    if (b === 1) {
      for (const k of '19') await t.page.keyboard.press(k);
      t.expect((await t.page.textContent('[data-testid=guess]')) === '19', 'digits are a guess here, not a jump');
      await t.page.screenshot({ path: `${out}/together-1b.jpg`, type: 'jpeg', quality: 82 });
    }
    if (b === 2) {
      const said = (await t.page.textContent('[data-testid=score]')).match(/\d+/g);
      const real = (await t.game('[data-testid=arm-bet-steps-out]')).match(/\d+/g);
      t.expect(said.join() === real.join() && said[1] === '19', `the score is the game's own (${said})`);
    }
  },
  async trace(b, t) {
    const want = ['maze', 'maze', 'pixel', 'memory', 'cpu', 'source', 'gates'][b];
    t.expect((await t.hash()) === '#/play/' + want, `beat ${b} is at ${want}`);
    if (b === 1) t.expect(/(^|\D)1\s*步/.test(await t.game('[data-testid=maze-position]')), 'moved one step');
    if (b === 4) t.expect((await t.game('[data-testid=phase-state]')).startsWith('执行'), 'reached the writing beat');
    if (b === 6) t.expect((await t.game('[data-testid=gate-proof]')).includes('边界实验') && (await t.page.textContent('[data-testid=live]')) === '15 + 1 = 16', 'the sum in words is the sum in the adder');
    if (b >= 2) t.expect((await t.page.textContent('[data-testid=live]').catch(() => '')).length > 3, 'live reading: ' + (await t.page.textContent('[data-testid=live]').catch(() => 'none')));
  },
  async how(b, t) {
    if (b === 5) t.expect((await t.hash()) === '#/w/bits/D04', 'the keepsake reached the next chapter');
    if (b >= 6) t.expect((await t.hash()) === '#/', `beat ${b}: the new hall is live`);
  },
};

async function walk(id) {
  const t = await openTalk(id);
  const { segments } = await t.talk();
  const n = segments.findIndex((s) => s.id === id);
  await t.page.waitForTimeout(1500);
  await t.page.evaluate((s) => window.__talk.goto(s, 0), n);
  for (let b = 0; b < segments[n].beats; b++) {
    if (b) {
      if (id === 'together' && b === 2) t.page.waitForTimeout(9000).then(() => t.page.screenshot({ path: `${out}/together-2a.jpg`, type: 'jpeg', quality: 82 })).catch(() => 0);
      if (id === 'open') t.page.waitForTimeout(3600).then(() => t.page.screenshot({ path: `${out}/open-1a.jpg`, type: 'jpeg', quality: 82 })).catch(() => 0);
      await t.page.keyboard.press(b % 2 ? 'PageDown' : 'Space');
    }
    const begin = Date.now();
    const s = await t.settle();
    await t.page.waitForTimeout(Math.max(1500, (READ[`${id}#${b}`] ?? 0) - (Date.now() - begin)));
    if (s.pos.seg !== n || s.pos.beat !== b) t.expect(false, `expected beat ${b}, is at ${JSON.stringify(s.pos)}`);
    if (s.status === 'error') t.expect(false, 'driver: ' + s.errors.at(-1));
    await CHECKS[id]?.(b, t);
    await t.page.screenshot({ path: `${out}/${id}-${b}.jpg`, type: 'jpeg', quality: 82 });
    for (const bad of await t.small()) t.expect(false, `beat ${b} ${bad}`);
  }
  await t.page.close();
}

/** The speaker stands and talks: nothing on the stage may wander off by itself. */
async function wait() {
  const t = await openTalk('wait');
  const { segments } = await t.talk();
  for (const [id, beat] of [['open', 1], ['end', 0]]) {
    await t.page.evaluate(([s, b]) => window.__talk.goto(s, b), [segments.findIndex((s) => s.id === id), beat]);
    await t.settle();
    await t.page.waitForTimeout(22000);
    const shown = await t.page.evaluate(() => {
      const d = document.querySelector('.game iframe').contentDocument;
      return [...d.querySelectorAll('.app h1, .app h2, .placard')].filter((e) => !e.matches('.sr-only') && e.offsetWidth).map((e) => e.textContent);
    });
    t.expect(shown.length === 0, `${id}: the hall stands still for as long as it takes (${shown})`);
    await t.page.screenshot({ path: `${out}/wait-${id}.jpg`, type: 'jpeg', quality: 82 });
  }
  await t.page.close();
}

async function hands() {
  const t = await openTalk('hands');
  const at = (s, b) => t.page.evaluate(([x, y]) => window.__talk.goto(x, y), [s, b]);
  const { segments } = await t.talk();
  const n = (id) => segments.findIndex((s) => s.id === id);
  await at(n('trace'), 5);
  await t.settle(500);
  await t.page.keyboard.press('PageUp');
  await t.settle(300);
  t.expect((await t.game('[data-testid=phase-state]')).startsWith('执行'), 'one beat back restores the processor');
  await at(n('trace'), 2);
  await t.page.waitForTimeout(400);
  await t.page.keyboard.press('PageDown');
  await t.page.waitForTimeout(250);
  await t.page.keyboard.press('PageDown');
  t.expect((await t.settle(300)).errors.length === 0 && (await t.hash()) === '#/play/cpu', 'three quick presses still arrive');
  await t.page.keyboard.press('t');
  await t.page.waitForTimeout(700);
  t.expect((await t.talk()).takeover, 'T gives the game to the speaker');
  t.expect((await t.page.evaluate(() => getComputedStyle(document.querySelector('.game iframe').contentDocument.querySelector('.readout')).opacity)) === '1', 'the game shows its own panels again');
  t.expect(await t.page.evaluate(() => document.activeElement?.tagName === 'IFRAME'), 'the keys are in the game now');
  await t.page.keyboard.press('t');
  t.expect(!(await t.settle(300)).takeover && (await t.hash()) === '#/play/cpu', 'T, pressed inside the game, gives it back');
  await t.page.keyboard.press('t');
  await t.page.waitForTimeout(700);
  await t.page.keyboard.press('v');
  await t.page.waitForTimeout(500);
  t.expect(!(await t.talk()).takeover, 'V, pressed inside the game, reaches the talk');
  await t.page.keyboard.press('v');
  await t.settle(300);
  await t.page.keyboard.press('t');
  await t.page.waitForTimeout(700);
  await t.page.keyboard.press('Escape');
  await t.page.waitForTimeout(900);
  await t.page.keyboard.press('PageDown');
  const after = await t.settle(400);
  t.expect(!after.takeover && after.pos.beat === 5 && (await t.hash()) === '#/play/source', 'the next key hands back and goes on');
  await t.page.keyboard.press('6');
  t.expect((await t.settle()).pos.seg === n('how'), 'a digit jumps to that segment');
  const reels = await t.page.evaluate(() => fetch('/rec/index.json').then((r) => r.json()).catch(() => ({})));
  if (Object.keys(reels).length) {
    t.expect(segments.every((s) => reels[s.id]?.at.length === s.beats), 'every segment has its recording');
    await at(n('trace'), 1);
    await t.page.keyboard.press('v');
    await t.page.waitForTimeout(1500);
    const v = () => t.page.evaluate(() => document.querySelector('[data-testid=film]')?.currentTime ?? -1);
    t.expect((await v()) >= reels.trace.at[1], 'V plays the recording from this beat');
    await t.page.keyboard.press('PageDown');
    await t.page.waitForTimeout(700);
    t.expect((await v()) >= reels.trace.at[2] && (await t.talk()).pos.beat === 2, 'the same key goes on in the recording');
    await t.page.keyboard.press('v');
    await t.settle(300);
    t.expect(!(await t.talk()).film && (await t.hash()) === '#/play/pixel', 'V comes back to the live game at the same beat');
  } else log.push('skip hands: no recordings here, run npm run talk:record');
  await t.page.close();
}

/** Less motion, chosen in the game's own settings while the speaker had it in hand. */
async function still() {
  const t = await openTalk('still');
  await t.page.evaluate(() => window.__talk.goto(0, 1));
  await t.settle(300);
  await t.page.evaluate(async () => {
    const d = document.querySelector('.game iframe').contentDocument;
    for (const id of ['settings-menu-btn', 'motion-reduced', 'settings-menu-btn']) {
      d.querySelector(`[data-testid=${id}]`).click();
      await new Promise((r) => setTimeout(r, 300));
    }
  });
  await t.page.evaluate(() => window.__talk.goto(0, 0));
  await t.settle(300);
  await t.page.keyboard.press('PageDown');
  const s = await t.settle(900);
  t.expect(s.status !== 'error' && !s.errors.length, 'the opening goes on without its film ' + s.errors.join());
  t.expect((await t.page.textContent('.scene')).includes('课程项目汇报'), 'and the name is there');
  await t.page.close();
}

async function openArm(name) {
  const t = await openTalk(name);
  const { segments } = await t.talk();
  const n = segments.findIndex((s) => s.id === 'together');
  const at = (s, b) => t.page.evaluate(([x, y]) => window.__talk.goto(x, y), [s, b]);
  const score = () => t.page.textContent('[data-testid=score]', { timeout: 5000 }).then((x) => x.match(/\d+/g).join());
  return { t, n, at, score };
}

async function bet() {
  const { t, n, at, score } = await openArm('bet');
  await at(n, 1);
  await t.settle(300);
  await t.page.keyboard.press('1');
  await t.page.keyboard.press('PageDown');
  await t.settle(900);
  const first = await score();
  t.expect(first.endsWith(',1'), `a bet of one step is counted (${first})`);
  await t.page.keyboard.press('PageDown');
  await t.settle(300);
  await t.page.keyboard.press('PageUp');
  await t.settle(900);
  t.expect((await score()) === first, 'looking back shows the same result');
  await at(n + 1, 0);
  await t.settle(300);
  await at(n, 2);
  await t.settle(900);
  t.expect((await score()) === first, 'and so it does from another segment');
  await t.page.close();
}

async function late() {
  const { t, n, at, score } = await openArm('late');
  await at(n, 1);
  await t.settle(300);
  for (const k of '10') await t.page.keyboard.press(k);
  await t.page.keyboard.press('PageDown');
  await t.page.waitForTimeout(5000);
  await t.page.keyboard.press('PageDown');
  await t.page.waitForTimeout(1200);
  await t.page.keyboard.press('PageUp');
  await t.settle(900);
  const real = (await t.game('[data-testid=arm-bet-steps-out]')).match(/\d+/g).join();
  t.expect((await score()) === real && real.endsWith(',10'), `turning the page and back while it works keeps board and bet (${real})`);
  await at(n, 1);
  await t.settle(300);
  await t.page.keyboard.press('9');
  await t.page.keyboard.press('PageDown');
  await t.page.waitForTimeout(3000);
  await at(n + 1, 0);
  await t.settle(300);
  await at(n, 2);
  await t.settle(900);
  t.expect(/^\d+$/.test(await score()), 'a board that is gone takes its bet along');
  await t.page.close();
}

const queue = [...parts];
const EXTRA = { hands, wait, bet, late, still };
const begin = Date.now();
await Promise.all(
  Array.from({ length: Number(arg('jobs', '3')) }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) await (EXTRA[id] ?? (() => walk(id)))().catch((e) => problems.push(`${id}: ${e.message}`));
  }),
);
await writeFile(`${out}/report.json`, JSON.stringify({ url, size: [w, h], log, problems }, null, 2));
console.log(log.sort().join('\n'));
console.log(`${((Date.now() - begin) / 1000).toFixed(0)} s`);
console.log(problems.length ? `\n${problems.length} problem(s):\n` + problems.join('\n') : '\nno problems');
await browser.close();
process.exit(problems.length ? 1 : 0);
