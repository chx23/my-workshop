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
  const fallback = bundled ? undefined : candidates.find((c) => existsSync(c));
  test.use({
    viewport,
    ...(fallback ? { launchOptions: { executablePath: fallback, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } : {}),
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
 * and requires a meaningful share of pixels to differ visibly from the wafer background
 * (#070816). A canvas showing only background and sparse stars stays well below the threshold.
 */
export async function expectCanvasPainted(page: Page, selector = '[data-testid$="stage"] canvas, .stage canvas', minShare = 0.05): Promise<number> {
  const canvas = page.locator(selector).first();
  await expect(canvas).toBeVisible();
  let share = 0;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    share = await canvas.evaluate((el) => {
      const c = el as HTMLCanvasElement;
      const probe = document.createElement('canvas');
      probe.width = 96;
      probe.height = 96;
      const ctx = probe.getContext('2d');
      if (!ctx) return 0;
      ctx.drawImage(c, 0, 0, probe.width, probe.height);
      const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
      let lit = 0;
      for (let i = 0; i < data.length; i += 4) {
        const diff = Math.max(Math.abs(data[i] - 7), Math.abs(data[i + 1] - 8), Math.abs(data[i + 2] - 22));
        if (diff > 10) lit += 1;
      }
      return lit / (probe.width * probe.height);
    });
    if (share >= minShare) break;
    await page.waitForTimeout(250);
  }
  expect(share, 'share of lit canvas pixels').toBeGreaterThanOrEqual(minShare);
  return share;
}

/** Starts the app with a given saved workspace (or none) and low graphics quality. */
export async function openApp(page: Page, hash = '#/', seed?: { key: string; value: unknown }): Promise<void> {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.clear();
    if (s) localStorage.setItem(s.key, JSON.stringify(s.value));
  }, seed ?? null);
  await page.goto(`/?quality=low${hash}`);
}

export const V2_KEY = 'cs-workshop:workspace:v2';
export const V1_KEY = 'cs-workshop:workspace:v1';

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
