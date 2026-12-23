// Pictures of eight rooms for the second segment, taken from the game the talk serves.
//   node talk/scripts/rooms.mjs [--url http://localhost:5300/]     (needs `npm run talk -- --no-open` running)
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const i = process.argv.indexOf('--url');
const url = i > 0 ? process.argv[i + 1] : 'http://localhost:5300/';
const ROOMS = { D01: 'bits', L04: 'logic', R07: 'cpu', C01: 'compiler', O03: 'os', A02: 'algo', N05: 'ai', T01: 'theory' };
const out = fileURLToPath(new URL('../public/room/', import.meta.url));
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] });
const shoot = async ([id, world]) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.addInitScript((lesson) => {
    const introsSeen = { [lesson]: true };
    localStorage.setItem('cs-workshop:workspace:v2', JSON.stringify({ version: 2, updatedAt: new Date(0).toISOString(), unlockMode: 'demo', quality: 'high', introsSeen, activeLessons: {}, completions: {}, drafts: {} }));
    localStorage.setItem('cs-workshop:prefs:v1', JSON.stringify({ guide: { welcome: true, home: true, world: true, level: true }, opening: true }));
  }, id);
  await page.goto(`${url}game/index.html?quality=high#/w/${world}/${id}`);
  await page.locator('.stage canvas').waitFor();
  await page.addStyleTag({ content: '.topbar,.level-hud,.level-tools,.level-side,.level-dock{opacity:0!important}' });
  await page.waitForTimeout(5000);
  await page.screenshot({ path: `${out}${id}.jpg`, type: 'jpeg', quality: 86, clip: { x: 200, y: 60, width: 1160, height: 773 } });
  await page.close();
};
const all = Object.entries(ROOMS);
for (let n = 0; n < all.length; n += 3) await Promise.all(all.slice(n, n + 3).map(shoot));
await browser.close();
