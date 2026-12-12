import { expect, test } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const ACTS = ['power', 'flood', 'layers', 'micro', 'seal', 'night'];
const WORLDS = ['bits', 'logic', 'cpu', 'compiler', 'os', 'algo', 'ai', 'theory'];

test.describe('home cinema', () => {
  test('home is alive: the swarm bursts from one bit into world emblems and answers hover', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page);
    const map = page.getByTestId('map-page');
    await expect(map).toBeVisible();
    expect(ACTS).toContain(await map.getAttribute('data-act'));
    // the opening flock condenses into an emblem within a few seconds, then moves on to another
    await expect.poll(async () => map.getAttribute('data-shape'), { timeout: 8000 }).toMatch(new RegExp(`^(${WORLDS.join('|')})$`));
    const first = await map.getAttribute('data-shape');
    await expect.poll(async () => map.getAttribute('data-shape'), { timeout: 14_000 }).not.toBe(first);
    // pointing at a world takes over the swarm and the caption
    await page.getByTestId('world-link-os').hover();
    await expect(map).toHaveAttribute('data-shape', 'os');
    await expect(page.getByTestId('home-feature')).toHaveAttribute('data-world', 'os');
    await expectCanvasPainted(page);
    await expectNoErrors(guards);
  });

  test('opening a world closes the veil, arrives, and Back returns to the chip', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page, '#/', { key: V2_KEY, value: demoWorkspace() });
    await expect(page.getByTestId('map-page')).toBeVisible();
    await page.getByTestId('world-link-cpu').click();
    // the veil closes before the route changes
    await expect(page.locator('.veil')).toHaveAttribute('data-phase', /out|hold/);
    await expect(page.locator('.app')).toHaveAttribute('data-transition', /out|hold|in/);
    await expect(page).toHaveURL(/#\/w\/cpu$/);
    await expect(page.getByTestId('world-page')).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 5000 });
    await expectCanvasPainted(page);
    await page.goBack();
    await expect(page.getByTestId('map-page')).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 5000 });
    await expectCanvasPainted(page);
    await expectNoErrors(guards);
  });

  test('map → world → level → next lesson runs without a single error', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page, '#/', { key: V2_KEY, value: demoWorkspace({ introsSeen: { D01: true, D02: true } }) });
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

  test('reduced motion switches transitions off and freezes the home swarm', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page);
    await page.getByTestId('settings-menu-btn').click();
    await page.getByTestId('motion-reduced').click();
    await expect(page.locator('.app')).toHaveAttribute('data-motion', 'reduced');
    await page.getByTestId('settings-menu-btn').click();
    await page.getByTestId('world-link-bits').click();
    await expect(page.getByTestId('world-page')).toBeVisible();
    await expect(page.locator('.veil')).toHaveAttribute('data-phase', 'idle', { timeout: 1500 });
    await expectNoErrors(guards);
  });
});
