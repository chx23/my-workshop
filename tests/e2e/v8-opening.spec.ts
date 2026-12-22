import { expect, test, type Page } from '@playwright/test';
import { GUIDE_SEEN, PREFS_KEY, attachErrorGuards, expectCanvasPainted, expectNoErrors, useLocalChrome } from './helpers.ts';

useLocalChrome();

const map = (page: Page) => page.getByTestId('map-page');
const seen = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').opening, PREFS_KEY);
/** Arrives with the guide already read, and the opening seen or not. */
async function arrive(page: Page, hash: string, opening: boolean) {
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: PREFS_KEY, value: JSON.stringify({ ...GUIDE_SEEN, opening }) }
  );
  await page.goto(`/?quality=low${hash}`);
}

test('the first visit sees one pixel become the hall, and only once', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await arrive(page, '#/', false);
  await expect(map(page)).toHaveAttribute('data-opening', 'full');
  await expect(page.locator('.first-pixel')).toBeAttached();
  // nothing under the black page can be reached meanwhile
  expect(await page.getByTestId('hero-primary-cta').evaluate((el) => !!el.closest('[inert]'))).toBe(true);
  await expect(map(page)).not.toHaveAttribute('data-opening', { timeout: 20_000 });
  await expect(page.locator('.first-pixel')).toHaveCount(0);
  await expectCanvasPainted(page);
  expect(await seen(page)).toBe(true);
  await expect(page).toHaveURL(/#\/$/);
  await page.getByTestId('hero-primary-cta').click();
  await expect(page).toHaveURL(/#\/play\/maze$/);
  await page.goto('/?quality=low#/');
  await page.reload();
  await expect(page.getByTestId('hero-primary-cta')).toBeVisible();
  await expect(page.locator('.first-pixel')).toHaveCount(0);
  await expectNoErrors(guards);
});

for (const [by, act] of [
  ['a key', (page: Page) => page.keyboard.press('ArrowUp')],
  ['a click', (page: Page) => page.mouse.click(720, 450)],
] as const)
  test(`${by} brings the opening to its end and does nothing else`, async ({ page }) => {
    await arrive(page, '#/', false);
    await expect(page.getByTestId('opening-hint')).toBeAttached();
    await act(page);
    await expect(map(page)).not.toHaveAttribute('data-opening', { timeout: 3000 });
    await expect(map(page)).toHaveAttribute('data-focus', 'console');
    await expect(page).toHaveURL(/#\/$/);
    expect(await seen(page)).toBe(true);
  });

test('a link into the course and reduced motion both skip it', async ({ page }) => {
  await arrive(page, '#/play/maze', false);
  await expect(page.getByTestId('maze-position')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hero-primary-cta')).toBeVisible();
  await expect(map(page)).not.toHaveAttribute('data-opening');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?quality=low#/');
  await page.reload();
  await expect(page.getByTestId('hero-primary-cta')).toBeVisible();
  await expect(map(page)).not.toHaveAttribute('data-opening');
});

test('the settings play it again, from any page', async ({ page }) => {
  await arrive(page, '#/atlas', true);
  await expect(page.getByTestId('atlas-page')).toBeVisible();
  await page.getByTestId('settings-menu-btn').click();
  await page.getByTestId('replay-opening-btn').click();
  await expect(map(page)).toHaveAttribute('data-opening', 'full');
  await expect(page).toHaveURL(/#\/$/);
  await page.keyboard.press('Space');
  await expect(map(page)).not.toHaveAttribute('data-opening', { timeout: 3000 });
  await expect(page.getByTestId('hero-primary-cta')).toBeVisible();
});
