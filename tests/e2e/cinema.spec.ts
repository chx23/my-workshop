import { expect, test } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

test.describe('home cinema', () => {
  test('home is alive: the empty hall walks on by itself, and pointing at a station takes over the table', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page);
    const map = page.getByTestId('map-page');
    await expect(map).toHaveAttribute('data-focus', 'console');
    await expect(map).toHaveAttribute('data-hall', 'open');
    await expect(map).toHaveAttribute('data-paused', 'false');
    // left alone, the turntable brings the next machine to the front, words included
    await expect(map).toHaveAttribute('data-focus', 'sound', { timeout: 22_000 });
    await expect(page.getByTestId('exhibit-placard')).toContainText('声音变成数字');
    await expect(page.getByTestId('exhibit-sound')).toHaveAttribute('aria-current', 'true');
    await expectCanvasPainted(page);
    // on the journey map a pointed-at station names itself, its world and the question it leaves
    await page.goto('/?quality=low#/atlas');
    const atlas = page.getByTestId('atlas-page');
    await page.getByTestId('stop-O01').hover();
    await expect(atlas).toHaveAttribute('data-mark', 'O01');
    await expect(page.getByTestId('atlas-card')).toContainText('从通电到第一个进程');
    await expect(page.getByTestId('atlas-card')).toContainText('CPU 却只有一颗');
    await expect(page.getByTestId('world-link-os')).toHaveAttribute('data-active', 'true');
    await page.mouse.move(400, 90);
    await expect(page.getByTestId('atlas-card')).toHaveCount(0);
    await expectCanvasPainted(page);
    await expectNoErrors(guards);
  });

  test('opening a world tracks the click without shielding inputs and Back returns to the journey map', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page, '#/atlas', { key: V2_KEY, value: demoWorkspace() });
    await expect(page.getByTestId('atlas-page')).toBeVisible();
    await expectCanvasPainted(page);
    const source = await page.locator('.stage canvas').elementHandle();
    await page.evaluate(() => {
      const app = document.querySelector('.app')!;
      const log: string[] = [];
      const observer = new MutationObserver(() => {
        log.push(app.getAttribute('data-transition')!);
        if (log.includes('idle')) observer.disconnect();
      });
      observer.observe(app, { attributes: true, attributeFilter: ['data-transition'] });
      Object.assign(window, { moves: log });
    });
    await page.getByTestId('world-link-cpu').click();
    await expect(page.locator('.veil')).toHaveCount(0);
    await expect(page).toHaveURL(/#\/w\/cpu$/);
    await expect(page.getByTestId('world-page')).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 5000 });
    expect(await page.evaluate(() => (window as unknown as { moves: string[] }).moves)).toEqual(['out', 'hold', 'in', 'idle']);
    expect(await source!.evaluate((c) => c === document.querySelector('.stage canvas'))).toBe(true);
    await expectCanvasPainted(page);
    await page.goBack();
    await expect(page.getByTestId('atlas-page')).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 5000 });
    await expectCanvasPainted(page);
    await expectNoErrors(guards);
  });

  test('map → world → level → next lesson runs without a single error', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page, '#/', { key: V2_KEY, value: demoWorkspace({ introsSeen: { D01: true, D02: true } }) });
    await page.getByTestId('open-atlas').click();
    await page.getByTestId('world-link-bits').click();
    await expect(page.getByTestId('world-page')).toBeVisible();
    await page.goto('/?quality=low#/w/bits/D01');
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D01');
    await page.locator('.topbar__crumbs').getByRole('button', { name: '比特之源' }).click();
    await expect(page.getByTestId('world-page')).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 5000 });
    await expectNoErrors(guards);
  });

  test('the mute switch is remembered across reloads', async ({ page }) => {
    await openApp(page);
    const btn = page.getByTestId('sound-toggle-btn');
    await expect(btn).toHaveAttribute('data-sound', 'on');
    await btn.click();
    await expect(btn).toHaveAttribute('data-sound', 'off');
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await page.reload();
    await expect(page.getByTestId('sound-toggle-btn')).toHaveAttribute('data-sound', 'off');
    await page.getByTestId('sound-toggle-btn').click();
    await page.reload();
    await expect(page.getByTestId('sound-toggle-btn')).toHaveAttribute('data-sound', 'on');
  });

  test('reduced motion switches transitions off and stops the patrol', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page);
    await page.getByTestId('settings-menu-btn').click();
    await page.getByTestId('motion-reduced').click();
    await expect(page.locator('.app')).toHaveAttribute('data-motion', 'reduced');
    await page.getByTestId('settings-menu-btn').click();
    await expect(page.getByTestId('map-page')).toHaveAttribute('data-paused', 'true');
    // the table is simply there, without a turn
    await page.getByTestId('exhibit-disk').click();
    await expect(page.getByTestId('map-page')).toHaveAttribute('data-focus', 'disk', { timeout: 400 });
    await page.getByTestId('exhibit-console').click();
    await page.getByTestId('open-atlas').click();
    await page.getByTestId('world-link-bits').click();
    await expect(page.getByTestId('world-page')).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 1500 });
    await expect(page.locator('.travel-contact, .veil')).toHaveCount(0);
    await expectNoErrors(guards);
  });
});
