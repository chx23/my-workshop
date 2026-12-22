import { expect, test, type Page } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const JOURNEY = 'cs-workshop:journey:v1';
const introsSeen = Object.fromEntries(['I01', 'I02', 'I03', 'N01', 'N02', 'N03', 'N04', 'N05', 'N06', 'N07', 'N08'].map((id) => [id, true]));
/** Where things stand at 1440 × 900 in the last act of the sentence. */
const PIPE = [238, 472] as const;
const SEAT = [790, 585] as const;
const VALVE = [[991, 448], [1026, 436], [1070, 455], [1088, 497]] as const;
const read = (page: Page, id: string) => page.getByTestId(id).inputValue();

async function enter(page: Page, id: string, workspace: Parameters<typeof demoWorkspace>[0] = {}, journey?: unknown) {
  const guards = attachErrorGuards(page);
  await openApp(page, `#/w/ai/${id}`, { key: V2_KEY, value: demoWorkspace({ introsSeen, ...workspace }) });
  if (journey) {
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [JOURNEY, JSON.stringify(journey)] as const);
    await page.reload();
  }
  await expectCanvasPainted(page, '.level-stage canvas');
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await page.waitForTimeout(900);
  return guards;
}

/** Down, along the points, up: the scenes only listen to real pointers. */
async function pull(page: Page, ...points: readonly (readonly [number, number])[]) {
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 10 });
  await page.mouse.up();
}

test('the tree chapter plays through on one canvas: buckets in, the player’s own search tree out', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = await enter(page, 'I01', { unlockMode: 'guided', completions: { A02: { lessonId: 'A02', origin: 'user', completedAt: '2026-12-01T00:00:00.000Z', hintsUsed: 0 } } }, { version: 1, relics: { FS01: { kind: 'buckets', data: { buckets: [[10], [], [7, 12], [3], []] }, caption: '4 条记录分进 5 个桶', at: '2026-12-01T00:00:00.000Z' } } });
  await expect(page.getByTestId('carried-relic')).toHaveAttribute('data-own', 'true');
  await expect(page.getByTestId('carried-relic')).toContainText('4 条记录分进 5 个桶');
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  await page.evaluate(() => ((window as unknown as { sameLoad: boolean }).sameLoad = true));
  await expect(page.getByTestId('act-I02')).toBeDisabled();

  // breadth first takes the head of the queue, depth first the top of the stack; both stand first in the strip
  for (const [round, mode, picks] of [[0, 'bfs', 7], [1, 'dfs', 6]] as const) {
    await page.getByTestId(`i01-rounds-${round}`).click();
    for (let i = 1; i <= picks; i += 1) {
      await page.getByTestId(`i01-open-${mode}`).getByRole('button').first().click();
      await expect(page.getByTestId(`i01-count-${mode}`)).toHaveText(`${i} / ${picks}`);
    }
  }
  await page.getByTestId('i01-rounds-2').click();
  await page.getByTestId('i01-run').click();
  await expect(page.getByTestId('i01-expanded')).toHaveText('58');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'I02', { timeout: 9000 });

  for (const [i, far] of [7, 5, 11].entries()) for (let k = 0; k < far; k += 1) await page.getByTestId(`i02-inc-${i}`).click();
  await page.getByTestId('i02-rounds-1').click();
  await page.getByTestId('i02-run').click();
  await page.getByTestId('i02-heuristic-manhattan').click();
  // a bent estimate still arrives, by a longer way
  await page.getByTestId('i02-bias-triple').click();
  await page.getByTestId('i02-run').click();
  await expect(page.getByTestId('i02-runs')).toContainText('走 13 步');
  await page.getByTestId('i02-bias-honest').click();
  await page.getByTestId('i02-run').click();
  await expect(page.getByTestId('i02-runs')).toContainText('展开 16 个，走 11 步');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'I03', { timeout: 9000 });

  // three rounds by hand, reading the upper bounds off the strip as a player would
  const branches = page.getByTestId('i03-children').getByRole('button');
  for (let step = 0; step < 24 && (await page.getByTestId('i03-done').textContent()) !== '3 / 3'; step += 1) {
    const bounds = (await branches.allTextContents()).map((t) => Number(/上界 ([\d.]+)/.exec(t)![1]));
    if (bounds.length) await branches.nth(bounds.indexOf(Math.max(...bounds))).click();
    else await page.locator('[data-testid^="i03-do-"]').click();
  }
  await expect(page.getByTestId('i03-done')).toHaveText('3 / 3');
  await page.getByTestId('i03-rounds-1').click();
  // ten games are too few to see the threat, three hundred are enough
  await page.getByTestId('i03-run-10').click();
  await expect(page.getByTestId('i03-runs')).toContainText('10 局：推荐左中');
  await page.getByTestId('i03-run-300').click();
  await expect(page.getByTestId('i03-runs')).toContainText('300 局：推荐下中');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toContainText('翻看 30 个局面，展开 16 个，走 11 步到终点');
  const relics = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).relics, JOURNEY);
  expect(relics.I01.kind).toBe('searchTree');
  expect(relics.I01.data.path).toHaveLength(12);
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { sameLoad?: boolean }).sameLoad)).toBe(true);

  // and the next room opens with it
  await page.getByTestId('next-lesson-btn').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'N01');
  await expect(page.getByTestId('carried-relic')).toContainText('展开 16 个');
  await expectNoErrors(guards);
});

test('the pane of glass turns and slides under the hand, and never parts xor', async ({ page }) => {
  const guards = await enter(page, 'N01');
  await page.getByTestId('n01-gate-XOR').click();
  await page.waitForTimeout(700);
  const dials = async () => Promise.all(['n01-w1', 'n01-w2', 'n01-b'].map((id) => read(page, id)));
  const start = await dials();
  await pull(page, [517, 430], [600, 330]);
  const slid = await dials();
  expect(slid).not.toEqual(start);
  await expect(page.getByTestId('n01-correct')).not.toHaveText('4 / 4');
  await page.getByTestId('n01-guess-3').click();
  await page.getByRole('button', { name: '让机器全试一遍' }).click();
  await expect(page.getByTestId('n01-table').locator('xpath=ancestor::*[contains(@class,"ak-strip")]')).toContainText('最好 3 / 4', { timeout: 9000 });
  await expectNoErrors(guards);
});

test('a tag hangs on the template it is dropped on, and a dial label takes a click', async ({ page }) => {
  const guards = await enter(page, 'N02');
  // straight onto the picture, where a hand would put it; the bench plane lies far behind it there
  await pull(page, [911, 571], [700, 450], [456, 310]);
  await expect(page.getByTestId('n02-saturatedFn-sigmoid')).toHaveAttribute('aria-pressed', 'true');
  await pull(page, [929, 639], [850, 450], [776, 340]);
  await expect(page.getByTestId('n02-nonSaturatingPosFn-relu')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('act-N03').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'N03');
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await page.waitForTimeout(2200);
  await page.mouse.click(357, 543);
  await expect(page.getByTestId('n03-hidden-1-NAND')).toHaveAttribute('aria-pressed', 'true');
  await expectNoErrors(guards);
});

test('the organ: turn the valve, take a word by hand, drag the next one into the sentence', async ({ page }) => {
  const guards = await enter(page, 'N08');
  await expect(page.getByTestId('n08-seq')).toHaveText('（开头） Transformer 通过 注意力 预测');
  await page.mouse.click(...PIPE);
  await expect(page.getByTestId('n08-seq')).toHaveText('（开头） Transformer 通过 注意力 预测 下一个');
  await pull(page, PIPE, SEAT);
  await expect(page.getByTestId('n08-seq')).toHaveText(/预测 下一个 \S+/);
  const before = Number(await read(page, 'n08-temp'));
  await pull(page, ...VALVE);
  await expect.poll(async () => Number(await read(page, 'n08-temp'))).toBeGreaterThan(before + 0.4);
  await expectNoErrors(guards);
});

test('guess first, look second: the answer shows only after that search has run', async ({ page }) => {
  const guards = await enter(page, 'I02');
  await page.getByTestId('i02-rounds-1').click();
  await page.waitForTimeout(900);
  // the keys on the desk itself
  await page.mouse.click(947, 571);
  await expect(page.getByTestId('i02-guess-tens')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(1112, 648);
  await expect(page.getByTestId('i02-runs')).toContainText('BFS：展开 847 个');
  await page.getByTestId('act-I03').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'I03');
  await page.getByTestId('i03-rounds-1').click();
  await page.getByTestId('i03-guess-short').click();
  await expect(page.getByTestId('i03-guess-short')).toHaveAttribute('aria-pressed', 'true');
  await expectNoErrors(guards);
});

test('the sign beside the sentence says whether the next word really changed', async ({ page }) => {
  const guards = await enter(page, 'N06');
  const sign = page.getByTestId('n06-next');
  await expect(sign).toHaveText('它接着会说「下一个」82%');
  await page.getByTestId('n06-cover-1').click();
  await expect(sign).toHaveText('还是这个词，把握变了：「下一个」81%，原来 82%');
  await page.getByTestId('n06-cover-0').click();
  await expect(sign).toHaveText('接的词变了：「Token」47%，原来是「下一个」82%');
  await page.getByTestId('n06-tidy').click();
  await expect(sign).toHaveText('它接着会说「下一个」82%');
  await expectNoErrors(guards);
});

test('an opening with one word left to draw says how to go on', async ({ page }) => {
  const guards = await enter(page, 'N08');
  await page.getByTestId('n08-temp').fill('1.3');
  await expect(page.getByTestId('n08-stuck')).toHaveCount(0);
  await page.getByTestId('n08-prompt').selectOption('recursion-stack');
  await expect(page.getByTestId('n08-stuck')).toContainText('温度拧到 2、留最高 8 根');
  await page.getByTestId('n08-temp').fill('2');
  await page.getByTestId('n08-topk-8').click();
  await expect(page.getByTestId('n08-stuck')).toHaveCount(0);
  await expectNoErrors(guards);
});
