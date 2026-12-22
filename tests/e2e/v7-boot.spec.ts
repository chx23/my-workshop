import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { runPlan, USED } from '../../src/apps/boot/engine/plan.ts';
import { laneOf } from '../../src/apps/boot/engine/race.ts';
import { answers, SWAP_REGS, takeTurns } from '../../src/apps/boot/engine/swap.ts';
import { attachErrorGuards, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

type Spot = readonly [number, number];
const panel = (page: Page) => page.getByTestId('boot-panel');
const still = (page: Page) => expect(panel(page)).toHaveAttribute('data-busy', 'no', { timeout: 14_000 });
const settled = async (page: Page) => {
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await page.waitForTimeout(1000);
};
const tap = (page: Page, [x, y]: Spot) => page.mouse.click(x, y);
const drag = async (page: Page, ...path: readonly Spot[]) => {
  await page.mouse.move(...path[0]);
  await page.mouse.down();
  for (const p of path.slice(1)) await page.mouse.move(...p, { steps: 10 });
  await page.mouse.up();
};
const thousands = (n: number) => n.toLocaleString('en-US');

test('the whole machine from the strip, wrong ways first', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/boot/play');
  await expectCanvasPainted(page, '.level-stage canvas');
  await expectZeroOuterScroll(page);

  await page.getByTestId('boot-power').click();
  await still(page);
  await page.getByTestId('boot-sector').fill('2');
  await page.getByTestId('boot-to-100').click();
  for (let i = 1; i <= 3; i += 1) {
    await page.getByTestId('boot-pull').click();
    await expect(panel(page)).toHaveAttribute('data-moved', String(i), { timeout: 5000 });
  }
  await page.getByTestId('boot-jump').click();
  await expect(page.getByTestId('boot-note')).toContainText('少搬了 1 块', { timeout: 5000 });
  await expect(page.getByTestId('boot-note')).toContainText('按「重新开机」');
  await expect(page.getByTestId('app-act-done')).toHaveCount(0);
  // the power button empties memory; the chip that cannot be written stops the machine at the first block
  await page.getByTestId('boot-power').click();
  await still(page);
  await expect(panel(page)).toHaveAttribute('data-moved', '0');
  await page.getByTestId('boot-to-0').click();
  await page.getByTestId('boot-pull').click();
  await expect(panel(page)).toHaveAttribute('data-ended', 'copy', { timeout: 5000 });
  await page.getByTestId('boot-power').click();
  await still(page);
  await page.getByTestId('boot-to-100').click();
  for (let i = 1; i <= 4; i += 1) {
    await page.getByTestId('boot-pull').click();
    await expect(panel(page)).toHaveAttribute('data-moved', String(i), { timeout: 5000 });
  }
  await page.getByTestId('boot-jump').click();
  await expect(page.getByTestId('boot-note')).toContainText('OS OK', { timeout: 5000 });
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过');
  // the address of the last block, down to the gates
  const trace = page.getByTestId('trace-down');
  await page.getByTestId('trace-btn').click();
  await expect(trace).toContainText('起点地址');
  await expect(trace).toContainText('0x10C');
  for (let i = 0; i < 11; i += 1) await page.getByTestId('trace-next').click();
  await expect(page.getByTestId('trace-check')).toHaveAttribute('data-same', 'true');
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);

  await page.getByTestId('next-act-btn').click();
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'inspect');
  await expect(page.getByTestId('boot-ask')).toContainText('搬 16 个字');
  await page.getByTestId('boot-guess-hand').fill('4');
  await page.getByTestId('boot-guess-dma').fill('1');
  await page.getByTestId('boot-reveal').click();
  await still(page);
  await expect(page.getByTestId('boot-race')).toContainText(`自己搬花了 CPU ${laneOf('poll').spent} 拍，交给 DMA 只花 ${laneOf('dma').spent} 拍`);
  await page.getByTestId('boot-clash').click();
  await expect(page.getByTestId('boot-beat')).not.toHaveValue(String(laneOf('poll').total));
  expect(laneOf('dma').run.waits[Number(await page.getByTestId('boot-beat').inputValue())]).toBe(1);
  await page.getByTestId('boot-probe-swap').click();
  await page.getByTestId('boot-reg-PC').click();
  await page.getByTestId('boot-reg-PC').click();
  await page.getByTestId('boot-rest').click();
  await page.getByTestId('boot-run').click();
  await expect(page.getByTestId('boot-outcome')).toContainText(`甲得 ${answers()[0]}，乙得 ${thousands(answers()[1])}`, { timeout: 8000 });
  await page.getByTestId('boot-harm-stop').click();
  // a register nobody uses proves nothing
  await page.getByTestId('boot-leave-R5').click();
  await page.getByTestId('boot-run').click();
  await expect(page.getByTestId('boot-outcome')).toContainText('漏存 R5 没出错', { timeout: 8000 });
  await expect(page.getByTestId('boot-outcome')).toContainText('再漏存一个用到的试试');
  await expect(page.getByTestId('app-act-done')).toHaveCount(0);
  await page.getByTestId('boot-leave-R3').click();
  await page.getByTestId('boot-run').click();
  await expect(page.getByTestId('boot-outcome')).toContainText(`乙得 ${thousands(takeTurns(SWAP_REGS.filter((r) => r !== 3)).results[1]!)}`, { timeout: 8000 });
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过');

  // an addition of this act: the last round of the first program, spoiled by the register left out
  await page.getByTestId('trace-btn').click();
  await expect(trace).toContainText('漏存了 R3');
  await expect(trace).toContainText(`加完得到 ${takeTurns(SWAP_REGS.filter((r) => r !== 3)).results[0]}`);
  for (let i = 0; i < 11; i += 1) await page.getByTestId('trace-next').click();
  await expect(page.getByTestId('trace-check')).toHaveAttribute('data-same', 'true');
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);

  await page.getByTestId('next-act-btn').click();
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('没存');
  await page.getByTestId('boot-disk-dma').click();
  await page.getByTestId('boot-keys-dma').click();
  for (const r of ['R1', 'R2', 'R3', 'R4', 'R5']) await page.getByTestId(`boot-keep-${r}`).click();
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('要凑满 8 个键才通知一次');
  await page.getByTestId('boot-keys-poll').click();
  await page.getByTestId('boot-slice').fill('3');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过');
  await expect(page.getByTestId('app-act-done')).toContainText(thousands(runPlan({ disk: 'dma', keys: 'poll', slice: 144, saves: USED }).beats));
  await expectNoErrors(guards);
});

test('the first two acts with the pointer in the scene alone', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/boot/play');
  await settled(page);
  await tap(page, [1221, 765]);
  await expect(panel(page)).toHaveAttribute('data-busy', 'waking');
  await still(page);
  // drag the platter round by one sector, then press the next one
  await drag(page, [378, 601], [330, 625], [273, 633]);
  await expect(page.getByTestId('boot-sector')).toHaveValue('1');
  await page.waitForTimeout(700);
  await tap(page, [378, 601]);
  await expect(page.getByTestId('boot-sector')).toHaveValue('2');
  await tap(page, [1078, 452]);
  await expect(page.getByTestId('boot-to-100')).toHaveAttribute('aria-pressed', 'true');
  for (let i = 1; i <= 4; i += 1) {
    if (i === 1) await drag(page, [495, 710], [580, 690], [661, 708]);
    else await tap(page, [495, 710]);
    await expect(panel(page)).toHaveAttribute('data-moved', String(i), { timeout: 5000 });
    await page.waitForTimeout(600);
  }
  await tap(page, [915, 767]);
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 6000 });

  await page.getByTestId('next-act-btn').click();
  await settled(page);
  await drag(page, [154, 719], [300, 719], [395, 719]);
  await expect(page.getByTestId('boot-guess-hand')).toHaveValue('3');
  await tap(page, [990, 719]);
  await expect(page.getByTestId('boot-guess-dma')).toHaveValue('2');
  await tap(page, [720, 723]);
  await expect(panel(page)).toHaveAttribute('data-busy', 'racing');
  await still(page);
  await tap(page, [1340, 720]);
  await expect(page.getByTestId('boot-beat')).not.toHaveValue(String(laneOf('poll').total));
  await tap(page, [1118, 606]);
  expect(Number(await page.getByTestId('boot-beat').inputValue())).toBeGreaterThan(300);
  await tap(page, [808, 103]);
  await settled(page);
  // the first register by hand, both ways; a value cannot go into a place that is taken
  await drag(page, [581, 597], [594, 461]);
  await expect(page.getByTestId('boot-reg-R1')).toContainText('存');
  await drag(page, [594, 461], [605, 374]);
  await expect(page.getByTestId('boot-reg-R1')).toContainText('取');
  await page.waitForTimeout(500);
  await drag(page, [581, 597], [594, 461]);
  await expect(page.getByTestId('boot-reg-R1')).toContainText('✓');
  await tap(page, [510, 461]);
  await expect(page.getByTestId('boot-reg-PC')).toContainText('取');
  await page.waitForTimeout(500);
  await tap(page, [489, 597]);
  await expect(page.getByTestId('boot-reg-PC')).toContainText('✓');
  await tap(page, [569, 781]);
  await page.waitForTimeout(700);
  await tap(page, [1249, 766]);
  await still(page);
  await expect(page.getByTestId('boot-outcome')).toContainText('和各自单独跑一模一样');
  await tap(page, [621, 773]);
  await expect(page.getByTestId('boot-harm-wrong')).toHaveAttribute('aria-pressed', 'true');
  await tap(page, [678, 461]);
  await expect(page.getByTestId('boot-leave-R2')).toHaveAttribute('aria-pressed', 'true');
  await tap(page, [1249, 766]);
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 8000 });
  await expect(page.getByTestId('boot-outcome')).toContainText('MUL R1, R1, R2');
  await expectNoErrors(guards);
});

test('the plan with the pointer in the scene alone', async ({ page }) => {
  test.setTimeout(60_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/boot/build');
  await settled(page);
  await tap(page, [107, 658]);
  await tap(page, [491, 658]);
  await expect(page.getByTestId('boot-disk-dma')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('boot-keys-irq')).toHaveAttribute('aria-pressed', 'true');
  for (const x of [1016, 1056, 1097, 1137, 1177]) await tap(page, [x, 594]);
  for (const r of ['PC', 'R1', 'R2', 'R3', 'R4', 'R5']) await expect(page.getByTestId(`boot-keep-${r}`)).toHaveAttribute('aria-pressed', 'true');
  // a turn of the knob and back
  await drag(page, [760, 584], [805, 594], [830, 612]);
  await expect(page.getByTestId('boot-slice')).not.toHaveValue('7');
  await page.getByTestId('boot-slice').fill('7');
  await tap(page, [871, 764]);
  await expect(panel(page)).toHaveAttribute('data-busy', 'trying');
  await still(page);
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过');
  await expectNoErrors(guards);
});

test('demonstrations finish every act and stay out of own work', async ({ page }) => {
  test.setTimeout(150_000);
  await openApp(page, '#/app/boot/build');
  await page.getByTestId('boot-slice').fill('2');
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 30_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('演示走完了');
  await page.getByRole('button', { name: '返回我的进度' }).click();
  await expect(page.getByTestId('boot-slice')).toHaveValue('2');
  await expect(page.getByTestId('boot-disk-poll')).toHaveAttribute('aria-pressed', 'true');
  for (const act of ['play', 'inspect']) {
    await page.getByTestId(`app-act-${act}`).click();
    await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', act);
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-4').click();
    await expect(page.getByTestId('app-act-done')).toContainText('演示走完了', { timeout: 40_000 });
  }
});

test('each act passes the accessibility audit', async ({ page }) => {
  test.setTimeout(60_000);
  for (const [act, probe] of [['play', ''], ['inspect', ''], ['inspect', 'swap'], ['build', '']]) {
    await openApp(page, `#/app/boot/${act}`);
    if (probe) await page.getByTestId(`boot-probe-${probe}`).click();
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${act} ${probe}`).toEqual([]);
  }
});

test('walking round the case and coming back leaves nothing behind on the graphics card', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await openApp(page);
  await page.goto('/?quality=low&measure#/app/boot/play');
  await settled(page);
  const held = async () => {
    await page.waitForTimeout(1200);
    return JSON.parse((await page.locator('.level-stage canvas').getAttribute('data-resources'))!) as { textures: number; geometries: number };
  };
  const round = async () => {
    for (const act of ['inspect', 'build', 'play']) {
      await page.getByTestId(`app-act-${act}`).click();
      await settled(page);
      if (act !== 'inspect') continue;
      await page.getByTestId('boot-probe-swap').click();
      await settled(page);
    }
    return held();
  };
  const once = await round(), twice = await round();
  expect(twice.textures).toBeLessThanOrEqual(once.textures);
  expect(twice.geometries).toBeLessThanOrEqual(once.geometries);
  // out of the door and in again: the same room, not a second one on top
  const first = await held();
  await page.evaluate(() => (location.hash = '#/'));
  await settled(page);
  await page.evaluate(() => (location.hash = '#/app/boot/play'));
  await expectCanvasPainted(page, '.level-stage canvas');
  await settled(page);
  const again = await held();
  expect(again.textures).toBeLessThanOrEqual(first.textures);
  expect(again.geometries).toBeLessThanOrEqual(first.geometries);
  await expectNoErrors(guards);
});
