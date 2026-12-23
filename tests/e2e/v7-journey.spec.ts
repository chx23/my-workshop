import { expect, test, type Page } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const JOURNEY = 'cs-workshop:journey:v1';
const introsSeen = { D01: true, D02: true, D03: true, D04: true };
const journey = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}'), JOURNEY);

test('three readings of one byte play as one chapter: same canvas, no page load, a keepsake at the end', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/w/bits/D01', { key: V2_KEY, value: demoWorkspace({ introsSeen, unlockMode: 'guided' }) });
  await expectCanvasPainted(page, '.level-stage canvas');
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  await page.evaluate(() => ((window as unknown as { sameLoad: boolean }).sameLoad = true));
  await expect(page.getByTestId('act-D02')).toBeDisabled();

  for (const n of [6, 19, 85, 200]) {
    for (let bit = 0; bit < 8; bit += 1) if (n & (1 << bit)) await page.getByTestId(`d01-bits-${bit}`).click();
    await page.getByTestId('d01-lock').click();
  }
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D02', { timeout: 9000 });

  // the second act by its demonstration, then handed back: it must not count as the player's own
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 30_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('演示验证通过');
  await page.getByTestId('next-lesson-btn').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D03');

  const bit = (n: number) => page.getByTestId(`d03-bits-${n}`).click();
  for (const n of [6, 4, 3, 0]) await bit(n);
  await page.getByTestId('d03-rounds-1').click();
  for (const n of [6, 5, 3, 1]) await bit(n);
  await page.getByTestId('d03-rounds-2').click();
  await page.getByTestId('d03-select').selectOption('188');
  await page.getByTestId('d03-rounds-3').click();
  await page.getByTestId('d03-select').selectOption('57');
  await page.getByTestId('d03-rounds-4').click();
  await page.getByTestId('d03-swap-0').click();
  await page.getByTestId('d03-swap-1').click();
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toContainText('10111100');
  await expect(page.getByTestId('payoff-relic')).toContainText('188');
  // one act was only watched, so the chapter is not the player's yet
  await expect(page.getByTestId('payoff')).toContainText('还需独立完成 D02');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('大关 0/25');
  expect((await journey(page)).relics.D01.kind).toBeTruthy();
  // another tab leaves a later keepsake: this closing scene takes note and does not send its own back
  const other = await page.context().newPage();
  await other.goto('/?quality=low#/atlas');
  await other.evaluate((k) => {
    const j = JSON.parse(localStorage.getItem(k)!);
    localStorage.setItem(k, JSON.stringify({ ...j, relics: { ...j.relics, D01: { ...j.relics.D01, caption: '另一页的字节', at: new Date(Date.now() + 1000).toISOString() } } }));
  }, JOURNEY);
  await page.waitForTimeout(600);
  expect((await journey(page)).relics.D01.caption).toBe('另一页的字节');
  await other.close();
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { sameLoad?: boolean }).sameLoad)).toBe(true);
  await page.getByTestId('next-lesson-btn').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D04');
  await expectNoErrors(guards);
});

test('the arm: write by hand, let it solve, follow one product to the gates', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/atlas');
  // the first press rides there, the second goes in
  await page.getByTestId('app-link-arm').click();
  await expect(page.getByTestId('stopboard')).toContainText('会看会想的机械臂');
  await page.getByTestId('app-link-arm').click();
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'play');
  await expectCanvasPainted(page, '.level-stage canvas');
  await expectZeroOuterScroll(page);
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await page.waitForTimeout(900);
  // a 1, drawn with the pointer on the tile in the scene
  await page.mouse.move(240, 510);
  await page.mouse.down();
  await page.mouse.move(236, 690, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByTestId('arm-tile-1')).toHaveAttribute('data-state', 'mine');
  // written work survives a reload
  await page.reload();
  await expect(page.getByTestId('arm-tile-1')).toHaveAttribute('data-state', 'mine');
  await page.getByTestId('arm-sample-all').click();
  await expect(page.getByTestId('arm-tile-1')).toHaveAttribute('data-state', 'mine');
  await page.getByTestId('arm-shuffle').click();
  await page.getByTestId('arm-bet-steps').fill('12');
  await page.getByTestId('arm-start').click();
  await expect(page.getByTestId('arm-panel')).toHaveAttribute('data-ending', 'done', { timeout: 45_000 });
  await expect(page.getByTestId('arm-bet-steps-out')).toHaveText(/^推了 \d+ 步，你猜 12 步。$/);
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过');

  await page.getByTestId('trace-btn').click();
  const trace = page.getByTestId('trace-down');
  await expect(trace).toContainText('你写的 1');
  const next = page.getByTestId('trace-next');
  await next.click();
  for (let i = 0; i < 9; i += 1) await next.click();
  const sum = await page.getByTestId('trace-r7').innerText();
  expect(Number(sum)).not.toBe(0);
  await next.click();
  await expect(page.getByTestId('trace-check')).toHaveAttribute('data-same', 'true');
  await expect(page.getByTestId('trace-check')).toContainText(sum);
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);
  await expectNoErrors(guards);
});

test('the arm: a costly controller fails, the balanced one passes, and only own work counts', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/arm/build');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('还没插');
  await page.getByTestId('arm-eye-conv').click();
  await page.getByTestId('arm-brain-distance').click();
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('超过了 50 万');
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 30_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('演示走完了');
  expect((await journey(page)).acts['arm:build'].origin).toBe('auto');
  await page.getByRole('button', { name: '返回我的进度' }).click();
  // the player's own, failing controller is back
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('超过了 50 万');
  await page.getByTestId('arm-eye-small').click();
  await page.getByTestId('arm-rule-on').click();
  await page.getByTestId('arm-stop').fill('4');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过');
  expect((await journey(page)).acts['arm:build'].origin).toBe('user');
  await expectNoErrors(guards);
});

test('the arm: a demonstration never leaks into own work by changing acts', async ({ page }) => {
  test.setTimeout(60_000);
  await openApp(page, '#/app/arm/build');
  await page.getByTestId('arm-eye-template').click();
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 30_000 });
  await page.getByTestId('app-act-inspect').click();
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'inspect');
  await page.getByTestId('app-act-build').click();
  await expect(page.getByTestId('arm-eye-template')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('还没插「脑」');
  await page.reload();
  await expect(page.getByTestId('arm-eye-template')).toHaveAttribute('aria-pressed', 'true');
  expect((await journey(page)).acts['arm:build']).toBeUndefined();
});

// Full quality on purpose: the fault lived in the effects that the fast tier does not draw.
test('the picture keeps moving when a room is left for another stage', async ({ page }) => {
  test.setTimeout(90_000);
  const broken: string[] = [];
  page.on('console', (m) => /GL_INVALID/.test(m.text()) && broken.push(m.text()));
  await openApp(page, '#/w/bits/D03', { key: V2_KEY, value: demoWorkspace({ introsSeen, unlockMode: 'demo' }) });
  await page.goto('/?quality=high#/w/bits/D03');
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-room', 'metrology');
  await page.waitForTimeout(1500);
  for (const [hash, id] of [['#/w/algo', null], ['#/w/bits/D01', 'D01'], ['#/', null]] as const) {
    await page.evaluate((h) => (location.hash = h), hash);
    if (id) await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', id);
    await page.waitForTimeout(1500);
  }
  expect(broken).toEqual([]);
});
