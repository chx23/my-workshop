import { expect, test } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

function seen(...ids: string[]) {
  return { key: V2_KEY, value: demoWorkspace({ introsSeen: Object.fromEntries(ids.map((id) => [id, true])) }) };
}

test('wheel hands the chip to the player, assembly and system motion changes stay interactive', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page);
  await expectCanvasPainted(page);
  const map = page.getByTestId('map-page');
  await page.mouse.move(800, 300);
  await page.mouse.wheel(0, -100);
  await expect(map).toHaveAttribute('data-paused', 'true');
  await page.getByRole('button', { name: '拆解芯片' }).click();
  await expect(map).toHaveAttribute('data-act', 'layers');
  await page.getByRole('button', { name: '重新组装' }).click();
  await page.getByRole('button', { name: /继续巡视/ }).click();
  await expect(map).toHaveAttribute('data-paused', 'false');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(map).toHaveAttribute('data-paused', 'true');
  await expect(page.getByRole('button', { name: '动效已减弱' })).toBeDisabled();
  await page.getByTestId('open-atlas').click();
  await page.getByTestId('world-link-bits').click();
  await expect(page.getByTestId('world-page')).toBeVisible();
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await expectNoErrors(guards);
});

test('D05 actual pointer drag snaps, Escape cancels, release merges and undo restores', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/w/bits/D05', seen('D05'));
  await expectCanvasPainted(page);
  const point = async (text: string) => {
    const label = page.locator('.stage .s-label').filter({ hasText: new RegExp('^' + text + '$') });
    await expect(label).toBeVisible();
    const box = (await label.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 + 40 };
  };
  const start = async () => {
    const from = await point('D 5'),
      to = await point('C 15');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await expect(page.locator('.stage .s-label').filter({ hasText: '松开合并成 20' })).toBeVisible();
  };
  await start();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.getByTestId('d05-count')).toHaveText('4');
  await start();
  await page.mouse.up();
  await expect(page.getByTestId('d05-count')).toHaveText('3');
  await page.getByTestId('d05-undo').click();
  await expect(page.getByTestId('d05-count')).toHaveText('4');
  await expectNoErrors(guards);
});

test('an immediate reduced-motion exit and reload keep the last uncommitted switch', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/w/bits/D01', seen('D01'));
  await page.getByTestId('d01-bits-0').click();
  await page.locator('.topbar__crumbs button').click();
  await page.getByTestId('rail-lesson-D01').click();
  await expect(page.getByTestId('d01-value')).toHaveText('1');
  await page.getByTestId('d01-bits-2').click();
  await page.reload();
  await expect(page.getByTestId('d01-value')).toHaveText('5');
});

test('a completed demo survives reload without becoming a personal pass', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/w/bits/D01', seen('D01'));
  await page.getByTestId('auto-solve-btn').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit');
  await page.reload();
  await expect(page.getByTestId('d01-value')).toHaveText('200');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('演示验证通过');
  await expect(page.getByTestId('lesson-origin-badge')).toContainText('看过演示');
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) ?? '{}').completions?.D01?.origin === 'auto', V2_KEY);
});

test('one canvas survives hall, journey map, world, real D01 pass, observation, next lesson and Back', async ({ page }) => {
  test.setTimeout(60_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/', seen('D01', 'D02'));
  await expectCanvasPainted(page);
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  const same = async () => {
    await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
    await expectCanvasPainted(page);
    expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  };
  await page.getByTestId('open-atlas').click();
  await expect(page.getByTestId('atlas-page')).toBeVisible();
  await same();
  await page.getByTestId('world-link-bits').click();
  await expect(page.getByTestId('world-page')).toBeVisible();
  await same();
  await page.getByTestId('rail-lesson-D01').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D01');
  await same();
  for (const n of [6, 19, 85, 200]) {
    for (let bit = 0; bit < 8; bit++) if (n & (1 << bit)) await page.getByTestId('d01-bits-' + bit).click();
    await expect(page.getByTestId('d01-value')).toHaveText(String(n));
    await page.getByTestId('d01-lock').click();
  }
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await expect(page.getByTestId('lesson-origin-badge')).toContainText('已通关');
  expect((await page.locator('.payoff__card').boundingBox())!.x).toBeGreaterThan(0.6 * page.viewportSize()!.width);
  // the next act starts by itself unless the player asks to stay
  await page.getByTestId('stay-btn').click();
  await page.getByRole('button', { name: '重新观察' }).click();
  await expect(page.getByTestId('payoff')).toHaveCount(0);
  await expect(page.getByTestId('d01-value')).toHaveText('200');
  await page.getByRole('button', { name: '展开任务' }).click();
  await page.getByTestId('submit-grade-btn').click();
  await page.getByTestId('next-lesson-btn').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D02');
  await same();
  await page.goBack();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D01');
  await same();
  await expect(page.getByTestId('d01-value')).toHaveText('200');
  await expectNoErrors(guards);
});

test('resizing the L13 editor and hiding tasks change the usable 3D viewport', async ({ page }) => {
  await openApp(page, '#/w/logic/L13', seen('L13'));
  await expectCanvasPainted(page);
  const width = async () => (await page.locator('.stage canvas').boundingBox())!.width;
  const original = await width();
  const handle = page.getByRole('separator', { name: '调整工作区宽度' });
  await handle.press('ArrowRight');
  await expect.poll(width).toBeLessThan(original);
  await page.getByRole('button', { name: '收起任务' }).click();
  await expect.poll(width).toBeGreaterThan(original + 200);
  await page.getByRole('button', { name: '恢复默认视角' }).click();
  await page.getByRole('button', { name: '展开任务' }).click();
  await expect(page.getByTestId('submit-grade-btn')).toBeVisible();
});
