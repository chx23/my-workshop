import { expect, test } from '@playwright/test';
import { attachErrorGuards, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

test('a confirmed departure can be reversed before it changes the URL', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page);
  await expectCanvasPainted(page);
  const home = page.url();
  const launch = page.getByRole('button', { name: /从第一课开始/ });
  const box = (await launch.boundingBox())!;
  const brand = (await page.locator('.topbar__brand').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.click(brand.x + brand.width / 2, brand.y + brand.height / 2);
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await page.waitForTimeout(400);
  expect(page.url()).toBe(home);
  await expectCanvasPainted(page);
  await expectNoErrors(guards);
});

test('a newer destination replaces the old click while controls are still active', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/atlas');
  await expectCanvasPainted(page);
  const historyLength = await page.evaluate(() => history.length);
  const first = (await page.getByTestId('world-link-bits').boundingBox())!;
  const second = (await page.getByTestId('world-link-cpu').boundingBox())!;
  await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.click(second.x + second.width / 2, second.y + second.height / 2);
  await expect(page).toHaveURL(/#\/w\/cpu$/);
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  expect(await page.evaluate(() => history.length)).toBe(historyLength + 1);
  await expectCanvasPainted(page);
  await expectNoErrors(guards);
});
