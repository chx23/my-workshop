import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { GUIDE_SEEN, PREFS_KEY, V2_KEY, attachErrorGuards, demoWorkspace, expectNoErrors, useLocalChrome } from './helpers.ts';

useLocalChrome();

/** A first visit: no device prefs at all, unless a test says which parts are already seen. */
async function firstVisit(page: Page, hash: string, opts: { prefs?: unknown; ws?: Record<string, unknown> } = {}) {
  await page.addInitScript(
    ({ prefsKey, prefs, wsKey, ws }) => {
      if (sessionStorage.getItem('e2e-seeded')) return;
      sessionStorage.setItem('e2e-seeded', '1');
      localStorage.clear();
      if (prefs) localStorage.setItem(prefsKey, JSON.stringify(prefs));
      localStorage.setItem(wsKey, JSON.stringify(ws));
    },
    { prefsKey: PREFS_KEY, prefs: opts.prefs ?? null, wsKey: V2_KEY, ws: demoWorkspace(opts.ws) },
  );
  await page.goto(`/?quality=low${hash}`);
}

const seenGuide = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').guide, PREFS_KEY);

async function audit(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
}

test.describe('first-run guide', () => {
  test('a first visit gets the welcome, then the home tour, all by keyboard, and never again', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await firstVisit(page, '#/');
    const welcome = page.getByTestId('guide-welcome');
    // it lets the opening finish first
    await expect(welcome).toBeVisible({ timeout: 20_000 });
    await expect(welcome).toContainText('欢迎来到像素之下');
    await expect(page.getByTestId('guide-next')).toBeFocused();
    expect(await audit(page)).toEqual([]);
    await page.keyboard.press('Enter');
    await expect(welcome).toContainText('旅程图怎么走');
    await page.keyboard.press('Enter');
    await expect(welcome).toContainText('进度怎么算');
    await page.keyboard.press('Enter');
    await expect(welcome).toBeHidden();

    const spot = page.getByTestId('guide-spotlight');
    const steps: string[] = [];
    await expect(spot).toBeVisible({ timeout: 10_000 });
    expect(await audit(page)).toEqual([]);
    for (let i = 0; i < 5; i++) {
      await expect(spot).toContainText(`${i + 1}/5`);
      await expect(page.getByTestId('guide-next')).toBeFocused();
      steps.push((await spot.getAttribute('data-step')) ?? '');
      await page.keyboard.press('Enter');
    }
    expect(steps).toEqual(['home-strip', 'home-start', 'home-keys', 'home-atlas', 'topbar-mode']);
    await expect(spot).toBeHidden();
    expect(await seenGuide(page)).toEqual({ welcome: true, home: true, world: false, level: false });

    await page.reload();
    await expect(page.getByTestId('hero-primary-cta')).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.locator('[data-testid^="guide-"]')).toHaveCount(0);
    await expectNoErrors(guards);
  });

  test('keys stay inside the guide: Tab cycles its buttons and the page does not react', async ({ page }) => {
    await firstVisit(page, '#/', { prefs: { guide: { welcome: true }, opening: true } });
    const spot = page.getByTestId('guide-spotlight');
    await expect(spot).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('guide-skip')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('guide-next')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(spot).toHaveAttribute('data-step', 'home-strip');
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('map-page')).toHaveAttribute('data-focus', 'console');
  });

  test('Esc skips the whole guide, on every page', async ({ page }) => {
    await firstVisit(page, '#/');
    await expect(page.getByTestId('guide-welcome')).toBeVisible({ timeout: 20_000 });
    // A stray click on the dimmed backdrop does not throw the guide away.
    await page.mouse.click(8, 400);
    await expect(page.getByTestId('guide-welcome')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('guide-welcome')).toBeHidden();
    expect(await seenGuide(page)).toEqual(GUIDE_SEEN.guide);
    await page.goto('/?quality=low#/w/bits');
    await expect(page.getByTestId('world-page')).toBeVisible();
    await page.waitForTimeout(2000);
    await expect(page.getByTestId('guide-spotlight')).toHaveCount(0);
  });

  test('the world tour lights the lesson list, then the start button', async ({ page }) => {
    await firstVisit(page, '#/w/bits', { prefs: { guide: { welcome: true, home: true } } });
    const spot = page.getByTestId('guide-spotlight');
    await expect(spot).toHaveAttribute('data-step', 'world-list', { timeout: 12_000 });
    await page.getByTestId('guide-next').click();
    await expect(spot).toHaveAttribute('data-step', 'world-start');
    await expect(spot).toContainText('2/2');
    await page.getByTestId('guide-next').click();
    await expect(spot).toBeHidden();
    expect((await seenGuide(page)).world).toBe(true);
  });

  test('a lesson tour walks stage, dock, tabs, demo and submit, and leaves the lesson playable', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await firstVisit(page, '#/w/bits/D01', { prefs: { guide: { welcome: true, home: true, world: true } } });
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-phase', 'play');
    const spot = page.getByTestId('guide-spotlight');
    await expect(spot).toBeVisible({ timeout: 10_000 });
    expect(await audit(page)).toEqual([]);
    const steps: string[] = [];
    for (let i = 0; i < 5; i++) {
      await expect(spot).toContainText(`${i + 1}/5`);
      steps.push((await spot.getAttribute('data-step')) ?? '');
      await page.getByTestId('guide-next').click();
    }
    expect(steps).toEqual(['level-stage', 'level-dock', 'level-tabs', 'level-demo', 'level-submit']);
    await expect(spot).toBeHidden();
    await expect(page.getByTestId('submit-grade-btn')).toBeEnabled();
    await expectNoErrors(guards);
  });

  test('a lesson tour holds back while the opening narration plays', async ({ page }) => {
    await firstVisit(page, '#/w/bits/D01', { prefs: GUIDE_SEEN });
    const level = page.getByTestId('level-page');
    await expect(level).toHaveAttribute('data-phase', 'play');
    await page.getByTestId('play-intro').click();
    await expect(level).toHaveAttribute('data-phase', 'intro');
    // Replay the guide mid-narration: the welcome may show, the lesson tour must wait.
    await page.getByTestId('settings-menu-btn').click();
    await page.getByTestId('replay-guide-btn').click();
    await expect(page.getByTestId('guide-welcome')).toBeVisible();
    for (let i = 0; i < 3; i++) await page.getByTestId('guide-next').click();
    await page.waitForTimeout(1500);
    await expect(page.getByTestId('guide-spotlight')).toHaveCount(0);
    await page.getByTestId('skip-intro-btn').click();
    await expect(level).toHaveAttribute('data-phase', 'play');
    await expect(page.getByTestId('guide-spotlight')).toHaveAttribute('data-step', 'level-stage', { timeout: 10_000 });
  });

  test('the settings menu replays the guide from the welcome', async ({ page }) => {
    await firstVisit(page, '#/', { prefs: GUIDE_SEEN });
    await expect(page.getByTestId('hero-primary-cta')).toBeVisible();
    await page.getByTestId('settings-menu-btn').click();
    await page.getByTestId('replay-guide-btn').click();
    await expect(page.getByTestId('guide-welcome')).toBeVisible();
    expect(await seenGuide(page)).toEqual({ welcome: false, home: false, world: false, level: false });
  });

  test('reduced motion: the card and the light do not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await firstVisit(page, '#/', { prefs: { guide: { welcome: true }, opening: true } });
    const spot = page.getByTestId('guide-spotlight');
    await expect(spot).toBeVisible({ timeout: 10_000 });
    expect(await spot.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    // The global reduced-motion rule clamps durations to a 1 ms tick; anything visible would be ≥ 100 ms.
    const hole = await page.locator('.guide-hole').evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
    expect(hole).toBeLessThanOrEqual(0.01);
  });
});
