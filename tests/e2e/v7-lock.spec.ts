import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { publicOf, show, weigh } from '../../src/apps/lock/engine/knapsack.ts';
import { groupsOf, readMessage } from '../../src/apps/lock/engine/message.ts';
import { OUTSIDE } from '../../src/apps/lock/model.ts';
import { attachErrorGuards, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const STAGE = '.level-stage canvas';
const panel = (page: Page) => page.getByTestId('lock-panel');
const app = (page: Page) => page.getByTestId('app-page');
/** The camera has arrived and there is something to see. */
const ready = async (page: Page) => {
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await expectCanvasPainted(page, STAGE);
};
/** Taps an object until the page answers: the camera may still be on its way for the first try. */
const tap = (page: Page, [x, y]: readonly [number, number], answer: () => Promise<void>) =>
  expect(async () => {
    await page.mouse.click(x, y);
    await answer();
  }).toPass({ timeout: 15_000, intervals: [300, 600, 1000] });
const drag = async (page: Page, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number]) => {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 12 });
  await page.mouse.up();
};
const soon = { timeout: 700 };

test('the whole vault from the strip, down to the gates and on to the last scene', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/lock/play');
  await expectCanvasPainted(page, STAGE);
  await expectZeroOuterScroll(page);

  // two letters: four groups, two of them by hand
  await page.getByTestId('lock-message').fill('Hi');
  const groups = groupsOf(readMessage('Hi')!.bits), totals = groups.map((g) => weigh(OUTSIDE, g));
  await page.getByTestId('lock-post').click();
  await expect(page.getByTestId('lock-pan')).toContainText('14 还没放上去');
  for (const [k, g] of groups.slice(0, 2).entries()) {
    for (const [i, b] of g.entries()) if (b) await page.getByTestId(`lock-weight-${i}`).click();
    await expect(page.getByTestId('lock-pan')).toContainText(`天平上 ${totals[k]}`);
    await page.getByTestId('lock-post').click();
  }
  await expect(panel(page)).toHaveAttribute('data-sent', totals.slice(0, 2).join(' '));
  await page.getByTestId('lock-rest').click();
  await expect(panel(page)).toHaveAttribute('data-sent', totals.join(' '));
  await page.getByTestId('lock-enter').click();

  for (let k = 0; k < 2; k += 1) {
    await page.getByTestId('lock-turn').fill(String(totals[k]));
    for (const i of [3, 2, 1, 0]) {
      const key = page.getByTestId(`lock-try-${i}`);
      // an empty rest settles all the lighter ones at once
      if (await key.isEnabled()) await key.click();
    }
    await expect(panel(page)).toHaveAttribute('data-opened', String(k + 1), { timeout: 6000 });
  }
  await page.getByTestId('lock-rest').click();
  await expect(page.getByTestId('lock-result')).toContainText('读作 Hi');
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过');

  await page.getByTestId('trace-btn').click();
  const trace = page.getByTestId('trace-down');
  await expect(trace).toContainText('私钥盘的乘数');
  // how often: worked out from this very message
  await expect(page.getByText('4 × 16 = 64')).toBeVisible();
  // multiply, hand over, nine instructions, hand over
  for (let i = 0; i < 11; i += 1) await page.getByTestId('trace-next').click();
  await expect(page.getByTestId('trace-check')).toHaveAttribute('data-same', 'true');
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);

  await page.getByTestId('next-act-btn').click();
  await expect(app(page)).toHaveAttribute('data-act', 'inspect');
  await expect(page.getByTestId('lock-reveal')).toBeDisabled();
  await page.getByTestId('lock-spin-4').click();
  await expect(panel(page)).toHaveAttribute('data-spinning', 'no', { timeout: 8000 });
  // nothing is chosen for the player, and there is no answer before all three guesses
  await expect(page.getByTestId('lock-guess-note')).toContainText('20、40、100 个还没猜');
  for (const [n, v] of [[20, 1], [40, 4], [100, 7]]) {
    await expect(page.getByTestId(`lock-guess-${n}`)).toHaveValue('-1');
    await expect(page.getByTestId('lock-reveal')).toBeDisabled();
    await page.getByTestId(`lock-guess-${n}`).fill(String(v));
  }
  await page.getByTestId('lock-reveal').click();
  await expect(page.getByTestId('lock-spans')).toContainText('1,048,576', { timeout: 15_000 });
  await expect(page.getByTestId('lock-spans')).toContainText('（实测）');
  await expect(page.getByTestId('lock-spans')).toContainText('（外推）');
  // the guess stands beside what came out
  for (const said of ['20 个：你猜 1 分钟，其实', '40 个：你猜 1 年，其实', '100 个：你猜宇宙年龄，其实']) await expect(page.getByTestId('lock-spans')).toContainText(said);
  await page.getByTestId('lock-probe-rule').click();
  for (const i of [3, 2, 1, 0]) await page.getByTestId(`lock-rule-${i}`).click();
  await expect(page.getByTestId('lock-rule-left')).toContainText('1101');
  await page.getByTestId('lock-bet-yes').click();
  for (const i of [3, 2, 1, 0]) await page.getByTestId(`lock-rule-${i}`).click();
  await expect(page.getByTestId('lock-rule-left')).toHaveAttribute('data-left', '9');
  await expect(page.getByTestId('lock-rule-left')).toContainText('没猜对');
  await page.getByTestId('lock-probe-factor').click();
  await page.getByTestId('lock-bench-modulus').fill('35');
  await expect(page.getByTestId('lock-fault')).toHaveAttribute('data-kind', 'clash');
  await expect(page.getByTestId('lock-fault')).toContainText('消息 0010 和 0101 都重 25');
  await expect(page.getByTestId('lock-fault')).toContainText('再拨到没有公因数的数');
  await expect(page.getByTestId('app-act-done')).toHaveCount(0);
  await page.getByTestId('lock-bench-modulus').fill('37');
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过');
  // one addition of this act: the public weight that was just worked out again
  await page.getByTestId('trace-btn').click();
  await expect(trace).toContainText('私有的 17 乘 25 得 425');
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);

  await page.getByTestId('next-act-btn').click();
  await page.getByTestId('submit-grade-btn').click();
  await expect(app(page)).toContainText('第 3 个是 8，前面加起来已经有 8');
  const key = { weights: [2, 5, 9, 20], modulus: 40, multiplier: 15 };
  for (const [i, w] of key.weights.entries()) await page.getByTestId(`lock-choose-${i}`).fill(String(w));
  await page.getByTestId('lock-choose-modulus').fill(String(key.modulus));
  await page.getByTestId('lock-choose-multiplier').fill(String(key.multiplier));
  await page.getByTestId('submit-grade-btn').click();
  await expect(app(page)).toContainText('15 和 40 都能被 5 整除');
  await page.getByTestId('lock-choose-modulus').fill('41');
  await page.getByTestId('lock-trial').click();
  await expect(page.getByTestId('lock-report')).toContainText('ROSE、LILY、IRIS，一个字母都不差');
  await page.getByTestId('submit-grade-btn').click();
  await expect(app(page)).toContainText('全部通过');

  // the byte of the first lesson goes in, is locked, and comes back
  await expect(page.getByTestId('lock-closing')).toContainText(groupsOf(readMessage('10111100')!.bits).map((g) => weigh(publicOf({ ...key, modulus: 41 }), g)).join('、'), { timeout: 8000 });
  await expect(page.getByTestId('lock-closing')).toContainText('拓展');
  await expect(page.getByTestId('lock-closing')).toContainText('1982');
  await page.getByTestId('lock-close-again').click();
  await expect(panel(page)).toHaveAttribute('data-closing', '2');
  await expectCanvasPainted(page, STAGE);
  await expectNoErrors(guards);
});

test('the first act with the pointer in the room alone', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/lock/play');
  await ready(page);
  const pan = page.getByTestId('lock-pan');
  // 1011: one weight carried over, two tapped
  await expect(async () => {
    await drag(page, [138, 272], [420, 440]);
    await expect(page.getByTestId('lock-weight-0')).toHaveAttribute('aria-pressed', 'true', soon);
  }).toPass({ timeout: 15_000 });
  await tap(page, [297, 275], () => expect(page.getByTestId('lock-weight-2')).toHaveAttribute('aria-pressed', 'true', soon));
  await tap(page, [378, 282], () => expect(page.getByTestId('lock-weight-3')).toHaveAttribute('aria-pressed', 'true', soon));
  await expect(pan).toContainText('天平上 46');
  await tap(page, [1168, 690], () => expect(panel(page)).toHaveAttribute('data-sent', '46', soon));
  await tap(page, [138, 272], () => expect(page.getByTestId('lock-weight-0')).toHaveAttribute('aria-pressed', 'true', soon));
  await tap(page, [213, 275], () => expect(page.getByTestId('lock-weight-1')).toHaveAttribute('aria-pressed', 'true', soon));
  await tap(page, [1168, 690], () => expect(panel(page)).toHaveAttribute('data-sent', '46 27', soon));
  // the door swings open; walk in
  await tap(page, [1168, 690], () => expect(panel(page)).toHaveAttribute('data-side', 'in', soon));
  await ready(page);
  // a turn of the wheel by hand, then let it run to its stop
  await expect(async () => {
    await drag(page, [950, 240], [1020, 320]);
    expect(Number(await page.getByTestId('lock-turn').inputValue())).toBeGreaterThan(3);
  }).toPass({ timeout: 15_000 });
  await tap(page, [1130, 690], () => expect(page.getByTestId('lock-turn')).toHaveValue('46', soon));
  const weight = [[127, 238], [212, 252], [295, 262], [380, 278]] as const;
  const tries = async (list: readonly number[]) => {
    for (const i of list) await tap(page, weight[i], () => expect(page.getByTestId(`lock-try-${i}`)).toBeDisabled(soon));
  };
  await tries([3, 2, 1]);
  await page.mouse.click(...weight[0]);
  await expect(panel(page)).toHaveAttribute('data-opened', '1', { timeout: 8000 });
  await tap(page, [1130, 690], () => expect(page.getByTestId('lock-turn')).toHaveValue('27', soon));
  await tries([3, 2, 1]);
  await page.mouse.click(...weight[0]);
  await expect(page.getByTestId('lock-result')).toContainText(show([1, 0, 1, 1]), { timeout: 8000 });
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过');
  await expectNoErrors(guards);
});

test('the second act with the pointer in the room alone', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/lock/inspect');
  await ready(page);
  await tap(page, [1090, 690], () => expect(panel(page)).toHaveAttribute('data-spinning', '4', soon));
  await expect(panel(page)).toHaveAttribute('data-spinning', 'no', { timeout: 8000 });
  const guess = async (n: number) => Number(await page.getByTestId(`lock-guess-${n}`).inputValue());
  // the first mark is chosen like any other, by pressing the rail there
  await page.mouse.click(201, 660);
  await expect(page.getByTestId('lock-guess-20')).toHaveValue('0');
  await drag(page, [188, 711], [430, 711]);
  await expect.poll(() => guess(40)).toBeGreaterThan(0);
  // the key stays dead until the third slide has moved
  await page.mouse.click(1195, 757);
  await expect(page.getByTestId('lock-reveal')).toBeDisabled();
  await expect(page.getByTestId('lock-reveal')).toHaveText('揭晓');
  await drag(page, [138, 766], [620, 766]);
  await expect.poll(() => guess(100)).toBeGreaterThan(5);
  await tap(page, [1195, 757], () => expect(page.getByTestId('lock-spans')).toBeVisible({ timeout: 6000 }));
  // the signpost leads on
  await tap(page, [1290, 600], () => expect(page.getByTestId('lock-rule-3')).toBeVisible(soon));
  await ready(page);
  const weight = [[127, 238], [212, 252], [295, 262], [380, 278]] as const, steel = [[138, 272], [213, 275], [297, 275], [378, 282]] as const;
  const solve = async (at: typeof weight | typeof steel) => {
    for (const i of [3, 2, 1, 0]) await tap(page, at[i], () => expect(page.getByTestId(`lock-rule-${i}`)).toBeDisabled(soon));
  };
  await solve(weight);
  await tap(page, [1190, 790], () => expect(page.getByTestId('lock-rule-3')).toHaveText('18', soon));
  await solve(steel);
  await expect(page.getByTestId('lock-rule-left')).toHaveAttribute('data-left', '9');
  await tap(page, [1290, 640], () => expect(page.getByTestId('lock-fault')).toBeVisible(soon));
  await ready(page);
  // 37 becomes 35 on the units wheel, two taps on its lower half; the key puts it back
  await tap(page, [861, 757], () => expect(page.getByTestId('lock-bench-modulus')).toHaveValue('35', soon));
  await expect(page.getByTestId('lock-fault')).toHaveAttribute('data-kind', 'clash');
  await tap(page, [1170, 710], () => expect(page.getByTestId('lock-fault')).toHaveAttribute('data-kind', 'none', soon));
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过');
  await expectNoErrors(guards);
});

test('a lock for the florist with the pointer in the room alone', async ({ page }) => {
  test.setTimeout(60_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/lock/build');
  await ready(page);
  const value = async (id: string) => Number(await page.getByTestId(`lock-choose-${id}`).inputValue());
  // 8 is not more than 3 + 5: one tap over the column makes it 9
  await tap(page, [262, 235], async () => expect(await value('2')).toBeGreaterThan(8));
  // 12 becomes about 20 by pulling the column up
  await drag(page, [335, 325], [335, 288]);
  await expect.poll(() => value('3')).toBeGreaterThan((await value('2')) + 8);
  // 24 is less than all of them together: tens wheel up; then an odd multiplier
  await tap(page, [806, 695], async () => expect(await value('modulus')).toBeGreaterThan(50));
  await page.mouse.click(582, 695);
  await expect(page.getByTestId('lock-choose-multiplier')).toHaveValue('7');
  await tap(page, [1170, 710], () => expect(page.getByTestId('lock-report')).toContainText('IRIS，一个字母都不差', soon));
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过');
  // the door of the last scene starts it again
  await expect(panel(page)).toHaveAttribute('data-closing', '1', { timeout: 8000 });
  await ready(page);
  await tap(page, [700, 320], () => expect(panel(page)).not.toHaveAttribute('data-closing', '1', soon));
  await expectNoErrors(guards);
});

test('demonstrations finish every act and stay out of own work', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/lock/build');
  await page.getByTestId('lock-choose-0').fill('4');
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 30_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('演示走完了');
  await page.getByRole('button', { name: '返回我的进度' }).click();
  await expect(page.getByTestId('lock-choose-0')).toHaveValue('4');
  for (const act of ['play', 'inspect']) {
    await page.getByTestId(`app-act-${act}`).click();
    await expect(app(page)).toHaveAttribute('data-act', act);
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-4').click();
    await expect(page.getByTestId('app-act-done')).toContainText('演示走完了', { timeout: 45_000 });
  }
  await expectNoErrors(guards);
});

test('each act passes the accessibility audit', async ({ page }) => {
  test.setTimeout(90_000);
  for (const [act, then] of [['play', []], ['inspect', []], ['inspect', ['lock-probe-rule']], ['inspect', ['lock-probe-factor']], ['build', ['lock-trial']]] as const) {
    await openApp(page, `#/app/lock/${act}`);
    for (const id of then) await page.getByTestId(id).click();
    await expect(panel(page)).toBeVisible();
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${act} ${then}`).toEqual([]);
  }
});

test('coming and going leaves nothing behind', async ({ page }) => {
  test.setTimeout(180_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/');
  await page.goto('/?quality=low&measure#/app/lock/play');
  type Held = { geometries: number; textures: number };
  const held = () => page.locator(STAGE).first().evaluate((c) => JSON.parse((c as HTMLCanvasElement).dataset.resources ?? '{}') as Held);
  // an object counts once it has been drawn, so every stop lasts until the count stands still
  const drawn = async () => {
    await ready(page);
    let last = -1, same = 0;
    await expect
      .poll(async () => {
        const n = (await held()).geometries;
        same = n === last ? same + 1 : 0;
        last = n;
        return same;
      }, { timeout: 15_000, intervals: [250] })
      .toBeGreaterThan(3);
  };
  const tour = async () => {
    for (const act of ['play', 'inspect', 'build', 'play']) {
      await page.evaluate((a) => (location.hash = `#/app/lock/${a}`), act);
      await expect(app(page)).toHaveAttribute('data-act', act);
      await drawn();
      if (act === 'inspect') for (const p of ['rule', 'factor', 'guess']) {
        await page.getByTestId(`lock-probe-${p}`).click();
        await drawn();
      }
    }
    const now = await held();
    await page.evaluate(() => (location.hash = '#/app/sound/play'));
    await expect(app(page)).toHaveAttribute('data-app', 'sound');
    await drawn();
    return now;
  };
  // the first two tours build what stays; from then on one more object a visit would show
  await tour();
  const before = await tour();
  for (let i = 0; i < 3; i += 1) await tour();
  const after = await tour(), story = JSON.stringify([before, after]);
  expect(before.geometries).toBeGreaterThan(20);
  expect(after.geometries - before.geometries, story).toBeLessThan(4);
  expect(after.textures - before.textures, story).toBeLessThan(4);
  await expectNoErrors(guards);
});
