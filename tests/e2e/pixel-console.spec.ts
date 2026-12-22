import { test, expect, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { V2_KEY, demoWorkspace, openApp, originOf, useLocalChrome, expectCanvasPainted, attachErrorGuards, expectNoErrors } from './helpers.ts';
useLocalChrome();

async function project(page: Page, point: [number, number, number]) {
  // the picture narrows when the words of the hall give way to those of the console: measure it at rest
  const canvas = page.locator('.stage canvas');
  await expect.poll(() => canvas.evaluate((c) => Math.abs(c.clientWidth - c.closest('.stage')!.clientWidth) + Math.abs(c.clientHeight - c.closest('.stage')!.clientHeight))).toBeLessThan(2);
  const box = (await canvas.boundingBox())!;
  const lens = new PerspectiveCamera(42, box.width / box.height, 0.1, 400);
  lens.position.set(0.42, 16.69, 5.5);
  lens.lookAt(0, 0.69, 0);
  lens.updateMatrixWorld();
  const p = new Vector3(...point).project(lens);
  return { x: box.x + (box.width * (p.x + 1)) / 2, y: box.y + (box.height * (1 - p.y)) / 2 };
}

test('physical stick, actual pixel, register phases, Mini-C source, L04 carry, back and reload', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  await page.getByTestId('hero-primary-cta').click();
  await expect(page).toHaveURL(/#\/play\/maze$/);
  await expectCanvasPainted(page);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('maze-position')).toContainText('撞墙');
  const p = await project(page, [-5.35, 2.51, 0.35]);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x, p.y - 42, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('maze-position')).toContainText('(2, 1)　1 步');
  const pixel = await project(page, [-5.5 * 0.42, 1.021, 1.5 * 0.42]);
  await page.mouse.click(pixel.x, pixel.y);
  await expect(page.getByTestId('pixel-index')).toContainText('0101');
  await page.getByRole('button', { name: '颜色 0', exact: true }).click();
  await expect(page.getByTestId('pixel-index')).toContainText('0000');
  await page.getByText('恢复进入实验前的颜色').click();
  await expect(page.getByTestId('pixel-index')).toContainText('0101');
  const dive = page.getByTestId('dive');
  await dive.click();
  await expect(page.locator('.formula')).toContainText('0xF92');
  await expect(page.getByTestId('write-log')).toContainText('STR');
  await dive.click();
  for (const phase of ['取指', '译码', '执行']) {
    await expect(page.getByTestId('phase-state')).toContainText(phase);
    if (phase !== '执行') await page.getByText('下一拍', { exact: true }).click();
  }
  await dive.click();
  await expect(page.getByTestId('source-call')).toContainText('pixel(x, y, color)');
  await dive.click();
  await expect(page.getByTestId('gate-proof')).toContainText('结果一致');
  await page.getByText('试试 15 + 1').click();
  await expect(page.getByTestId('gate-proof')).toContainText('= 16');
  await page.getByText('Cin = 0').click();
  await expect(page.getByTestId('gate-proof')).toContainText('= 17');
  await page.getByText('返回这局游戏').click();
  await page.reload();
  await expect(page.getByTestId('maze-position')).toContainText('(2, 1)');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('大关 0/25');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('检查点 0/');
  await expectNoErrors(guards);
});

test('reverse wheel takes over before settling and native scrolling stays in the panel', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/play/maze');
  await expectCanvasPainted(page);
  const canvas = await page.locator('.stage canvas').elementHandle();
  await page.mouse.move(970, 400);
  await page.mouse.wheel(0, -160);
  await expect(page).toHaveURL(/play\/pixel$/);
  await page.mouse.wheel(0, 150);
  await expect(page).toHaveURL(/play\/maze$/);
  await page.mouse.move(210, 350);
  await page.mouse.wheel(0, -150);
  await expect(page).toHaveURL(/play\/maze$/);
  await page.locator('.layer-nav button').filter({ hasText: '电路' }).click();
  await page.locator('.layer-nav button').filter({ hasText: '显存' }).click();
  await expect(page).toHaveURL(/play\/memory$/);
  await page.goBack();
  await expect(page).toHaveURL(/play\/gates$/);
  await expect(page.getByTestId('gate-proof')).toContainText('结果一致');
  expect(await canvas!.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  await expectNoErrors(guards);
});

test('step and auto search follow actual directions without personal credit', async ({ page }) => {
  await openApp(page, '#/play/maze');
  await page.getByText('逐步搜索').click();
  await expect(page.locator('.frontier')).toContainText('已发现 2 格');
  await page.getByText('自动寻路').click();
  await expect(page.getByTestId('maze-position')).toContainText('抵达出口', { timeout: 20000 });
  await expect(page.getByTestId('maze-position')).toContainText('8 步');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('大关 0/25');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('检查点 0/');
});

test('learning from a demo cannot turn it into a pass and the personal draft returns', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/w/bits/D01');
  await page.getByTestId('d01-bits-1').click();
  await page.getByTestId('auto-solve-btn').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit');
  await page.getByTestId('d01-bits-0').click();
  await page.getByTestId('d01-bits-0').click();
  await page.reload();
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('演示验证通过');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('大关 0/25');
  await expect.poll(() => originOf(page, 'D01')).toBe('auto');
  await page.getByRole('button', { name: '关闭通关结果' }).click();
  await page.getByTestId('reset-level-btn').click();
  await expect(page.getByTestId('d01-value')).toHaveText('2');
});
test('a mixed older save keeps its access and maps to chapters', async ({ page }) => {
  const completions = Object.fromEntries(
    ['I01', 'O03', 'O04', 'L01', 'L02'].map((lessonId) => [
      lessonId,
      { lessonId, origin: lessonId === 'L02' ? 'auto' : 'user', completedAt: '2026-12-01T00:00:00.000Z', hintsUsed: 0 },
    ])
  );
  await openApp(page, '#/w/ai', { key: V2_KEY, value: demoWorkspace({ completions }) });
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('大关 1/25');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('5/73');
  await expect(page.getByTestId('rail-lesson-I01')).toHaveAttribute('data-origin', 'user');
  await expect(page.getByTestId('rail-lesson-I02')).toHaveAttribute('data-origin', 'none');
  // the chapter opens at its first act that is still missing
  await page.getByTestId('chapter-I01').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'I02');
  await expect(page.getByTestId('act-I02')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('act-line').getByRole('button')).toHaveCount(3);
});

test('wheel over a real map node drills into the lesson and reverses back', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/w/bits');
  await expectCanvasPainted(page);
  const box = (await page.locator('.stage canvas').boundingBox())!;
  const lens = new PerspectiveCamera(42, box.width / box.height, 0.1, 400);
  lens.position.set(0, 20.7, 20.7);
  lens.lookAt(-4.9, 0, 2);
  lens.updateMatrixWorld();
  const n = new Vector3(-7.5, 1.04, 3.1).project(lens);
  await page.mouse.move(box.x + (box.width * (n.x + 1)) / 2, box.y + (box.height * (1 - n.y)) / 2);
  await expect(page.getByTestId('rail-lesson-D01')).toHaveAttribute('data-hover', 'true');
  await page.mouse.wheel(0, -145);
  await expect(page.getByTestId('d01-value')).toBeVisible();
  await page.mouse.move(400, 380);
  await page.mouse.wheel(0, 145);
  await expect(page).toHaveURL(/#\/w\/bits$/);
  await expectNoErrors(guards);
});

test('returning from R04 demo isolates CodeMirror undo history from the personal editor', async ({ page }) => {
  await openApp(page, '#/w/cpu/R04', { key: V2_KEY, value: demoWorkspace() });
  const editor = page.getByTestId('asm-editor').locator('.cm-content');
  const original = await editor.innerText();
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('asm-out')).toHaveText('50', { timeout: 30000 });
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit');
  expect(await editor.innerText()).not.toEqual(original);
  await page.getByTestId('reset-level-btn').click();
  await editor.click();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await editor.innerText()).toEqual(original);
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('submission-banner')).toContainText('通过 0 / 4');
});

test('sparse legacy progress opens the unlocked second step in guided mode', async ({ page }) => {
  const completions = { L01: { lessonId: 'L01', origin: 'user', completedAt: '2026-12-01T00:00:00.000Z', hintsUsed: 0 } };
  await openApp(page, '#/w/logic', { key: V2_KEY, value: demoWorkspace({ completions, unlockMode: 'guided' }) });
  const item = page.getByTestId('rail-lesson-L01');
  // finished acts stay open for another look; the chapter itself goes on with the next one
  await expect(item).toHaveAttribute('data-locked', 'false');
  await expect(page.getByTestId('rail-lesson-L03')).toHaveAttribute('data-locked', 'true');
  await page.getByTestId('chapter-L01').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'L02');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('大关 0/25');
});

test('automatic movement invalidates an earlier colour undo even after browser Back', async ({ page }) => {
  await openApp(page, '#/play/maze');
  await page.getByTestId('dive').click();
  await page.getByRole('button', { name: '颜色 9', exact: true }).click();
  await page.goBack();
  await page.getByText('自动寻路').click();
  await expect(page.getByTestId('maze-position')).toContainText('1 步', { timeout: 16000 });
  await page.getByTestId('dive').click();
  await expect(page.getByText('恢复进入实验前的颜色')).toBeDisabled();
  await page.getByText('返回游戏', { exact: true }).click();
  await expect(page.getByTestId('maze-position')).not.toContainText('0 步');
});
