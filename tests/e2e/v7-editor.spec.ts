import { expect, test } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();
test.describe.configure({ mode: 'parallel' });

const introsSeen = { L04: true, R03: true, C02: true, C07: true, V04: true };
const NAMES = { 'logic/L04': '电路图', 'cpu/V04': '机器码', 'cpu/R03': '汇编程序', 'compiler/C02': '源程序', 'compiler/C07': '规则表' };

for (const [at, name] of Object.entries(NAMES))
  test(`${at} gives the scene the whole width and opens its editor on request`, async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page, `#/w/${at}`, { key: V2_KEY, value: demoWorkspace({ introsSeen }) }, 'scene');
    await expectCanvasPainted(page, '.level-stage canvas');
    const dock = page.locator('.level-dock');
    const button = page.getByTestId('editor-toggle');
    const width = async () => (await page.locator('.level-stage').boundingBox())!.width;
    const all = page.viewportSize()!.width;
    await expect(button).toHaveText(name);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(dock).toBeHidden();
    await expect(dock).toHaveAttribute('inert');
    expect(await width()).toBe(all);
    // from the keyboard, as somebody who cannot use the scene would
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(dock).toBeVisible();
    await expect(dock).not.toHaveAttribute('inert');
    expect(await width()).toBeLessThan(all * 0.6);
    // a player who likes it open keeps it open
    await page.reload();
    await expect(dock).toBeVisible();
    await button.click();
    await expect(button).toHaveText(name);
    await expect(dock).toBeHidden();
    await expectNoErrors(guards);
  });

test('a sandbox is for writing, so its editor is simply there', async ({ page }) => {
  await openApp(page, '#/w/compiler/S-COMPILER', { key: V2_KEY, value: demoWorkspace() }, 'scene');
  await expect(page.locator('.level-dock')).toBeVisible();
  await expect(page.getByTestId('editor-toggle')).toHaveCount(0);
});
