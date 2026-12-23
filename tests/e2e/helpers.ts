import { existsSync } from 'node:fs';
import { chromium, expect, test, type Page } from '@playwright/test';

/** Prefer Playwright's Chromium; fall back to a locally installed Chrome. */
export function useLocalChrome(viewport = { width: 1440, height: 900 }): void {
  const bundled = existsSync(chromium.executablePath());
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter((p): p is string => Boolean(p));
  // Opt into the desktop GPU for production acceptance on Apple Silicon.
  const metal = process.platform === 'darwin' && process.env.WORKSHOP_METAL === '1';
  const fallback = bundled && !metal ? undefined : candidates.find((c) => existsSync(c));
  const args = metal ? ['--use-angle=metal', '--enable-gpu-rasterization'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  test.use({
    viewport,
    ...(fallback ? { launchOptions: { executablePath: fallback, args } } : {}),
  });
}

export function attachErrorGuards(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // GPU driver chatter from headless WebGL is not an app error.
    if (/GL Driver Message|GPU stall|WebGL: INVALID_OPERATION: texImage/i.test(text)) return;
    consoleErrors.push(text);
  });
  page.on('pageerror', (err) => pageErrors.push(`${err.name}: ${err.message}`));
  return { consoleErrors, pageErrors };
}

export async function expectNoErrors(guards: { consoleErrors: string[]; pageErrors: string[] }): Promise<void> {
  expect(guards.pageErrors, 'page errors').toEqual([]);
  expect(guards.consoleErrors, 'console errors').toEqual([]);
}

export async function expectZeroOuterScroll(page: Page): Promise<void> {
  const m = await page.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
  }));
  expect(m.sh, `outer vertical scroll ${m.sh} > ${m.h}`).toBeLessThanOrEqual(m.h + 2);
  expect(m.sw, `outer horizontal scroll ${m.sw} > ${m.w}`).toBeLessThanOrEqual(m.w + 2);
}

/**
 * The 3D stage really drew something: samples the WebGL canvas (preserveDrawingBuffer is on)
 * over the part of it the player can see (not under the task panel or the dock) and requires
 * 1. a rendered frame: >= 95% opaque pixels (an unrendered canvas is transparent), and
 * 2. content: a share of pixels that differ visibly from the wafer background (#070816).
 * Measured at quality=low, 1440x900, the sparsest scene (N05's embedding stars) covers 0.019 of
 * its visible stage and the median level about 0.1; background with fog and stars is near 0.
 */
export async function expectCanvasPainted(page: Page, selector = '[data-testid$="stage"] canvas, .stage canvas', minShare = 0.01): Promise<number> {
  const canvas = page.locator(selector).first();
  await expect(canvas).toBeVisible();
  let sample = { lit: 0, opaque: 0 };
  for (let attempt = 0; attempt < 20; attempt += 1) {
    sample = await canvas.evaluate((el) => {
      const c = el as HTMLCanvasElement;
      const box = c.getBoundingClientRect();
      let right = box.right;
      let bottom = box.bottom;
      for (const sel of ['.level-side', '.level-dock']) {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        if (!r || r.width === 0) continue;
        const overlapsY = r.top < box.bottom && r.bottom > box.top;
        const overlapsX = r.left < box.right && r.right > box.left;
        if (r.left > box.left + box.width / 2 && overlapsY) right = Math.min(right, r.left);
        else if (r.top > box.top + box.height / 2 && overlapsX) bottom = Math.min(bottom, r.top);
      }
      const sx = c.width / box.width;
      const sy = c.height / box.height;
      const probe = document.createElement('canvas');
      probe.width = 96;
      probe.height = 96;
      const ctx = probe.getContext('2d');
      if (!ctx) return { lit: 0, opaque: 0 };
      ctx.drawImage(c, 0, 0, (right - box.left) * sx, (bottom - box.top) * sy, 0, 0, probe.width, probe.height);
      const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
      let lit = 0;
      let opaque = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 250) continue;
        opaque += 1;
        const diff = Math.max(Math.abs(data[i] - 7), Math.abs(data[i + 1] - 8), Math.abs(data[i + 2] - 22));
        if (diff > 10) lit += 1;
      }
      const n = probe.width * probe.height;
      return { lit: lit / n, opaque: opaque / n };
    });
    if (sample.opaque >= 0.95 && sample.lit >= minShare) break;
    await page.waitForTimeout(250);
  }
  expect(sample.opaque, 'share of opaque canvas pixels (a frame was rendered)').toBeGreaterThanOrEqual(0.95);
  expect(sample.lit, 'share of lit pixels in the visible stage').toBeGreaterThanOrEqual(minShare);
  return sample.lit;
}

/** Starts the app with a given saved workspace (or none) and low graphics quality. */
/** Device prefs with the first-run guide already seen, so it never covers what a test drives. */
export const PREFS_KEY = 'cs-workshop:prefs:v1';
export const GUIDE_SEEN = { guide: { welcome: true, home: true, world: true, level: true }, opening: true };

/**
 * Lessons with an editor open with it folded away. Tests that work in the editor start as a player
 * who likes it open; the others pass `scene` and see what a newcomer sees.
 */
export async function openApp(page: Page, hash = '#/', seed?: { key: string; value: unknown }, view: 'editor' | 'scene' = 'editor'): Promise<void> {
  await page.addInitScript(
    ({ s, prefs }) => {
      if (sessionStorage.getItem('e2e-seeded')) return;
      sessionStorage.setItem('e2e-seeded', '1');
      localStorage.clear();
      localStorage.setItem(prefs.key, JSON.stringify(prefs.value));
      if (s) localStorage.setItem(s.key, JSON.stringify(s.value));
    },
    { s: seed ?? null, prefs: { key: PREFS_KEY, value: { ...GUIDE_SEEN, editor: view === 'editor' } } },
  );
  await page.goto(`/?quality=low${hash}`);
}

export const V2_KEY = 'cs-workshop:workspace:v2';
export const V1_KEY = 'cs-workshop:workspace:v1';

/** Who the save says finished a checkpoint: the player, a demonstration, or nobody yet. */
export const originOf = (page: Page, lessonId: string): Promise<string | undefined> =>
  page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key) ?? '{}').completions?.[id]?.origin, [V2_KEY, lessonId] as const);

export function demoWorkspace(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 2,
    updatedAt: '2026-12-01T00:00:00.000Z',
    unlockMode: 'demo',
    quality: 'low',
    introsSeen: {},
    activeLessons: {},
    completions: {},
    drafts: {},
    ...extra,
  };
}

export async function skipIntro(page: Page): Promise<void> {
  const skip = page.getByTestId('skip-intro-btn');
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-phase', 'play');
}

/** The part of the canvas a room is framed for: all of it below the top bar. The strip above only shows more of the room. */
export async function pictureBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const canvas = (await page.locator('.stage canvas').boundingBox())!;
  const top = Math.max(canvas.y, (await page.locator('main.page').boundingBox())!.y);
  return { x: canvas.x, y: top, width: canvas.width, height: canvas.y + canvas.height - top };
}

/** From the journey map into a world, through the quick directory. */
export async function enterWorld(page: Page, world: string): Promise<void> {
  await page.getByTestId('atlas-list').click();
  await page.getByTestId(`directory-world-${world}`).click();
  await page.getByTestId(`world-link-${world}`).click();
}
