import { expect, test, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { RELICS } from '../../src/platform/relics.ts';
import { HALL_CAMERAS, PLACES as HALL } from '../../src/worlds/algo/scenes/hall/layout.ts';
import { nX } from '../../src/worlds/algo/scenes/hall/terrainMath.ts';
import { NEAR, START } from '../../src/worlds/algo/scenes/hall/trailMath.ts';
import { SORTING_CAMERAS } from '../../src/worlds/algo/scenes/sorting/layout.ts';
import { chainAt, inputAt, waitingAt } from '../../src/worlds/algo/scenes/sorting/sortingMath.ts';
import { bedAt, rackAt } from '../../src/worlds/algo/scenes/vault/bedMath.ts';
import { VAULT_CAMERA } from '../../src/worlds/algo/scenes/vault/layout.ts';
import { PLACES as WELL, WELL_CAMERAS } from '../../src/worlds/algo/scenes/well/layout.ts';
import { CELLS, cellAt } from '../../src/worlds/algo/scenes/well/wellMath.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, skipIntro, useLocalChrome } from './helpers.ts';

useLocalChrome();

type Point = readonly [number, number, number];
type View = { readonly position: Point; readonly target: Point };
const introsSeen = Object.fromEntries(['A02', 'A03', 'A04', 'A05', 'DS01', 'DS02', 'DS03', 'DS04', 'FS01', 'FS02'].map((id) => [id, true]));
const enter = async (page: Page, id: string) => {
  await openApp(page, `#/w/algo/${id}`, { key: V2_KEY, value: demoWorkspace({ introsSeen }) });
  await expectCanvasPainted(page, '.level-stage canvas');
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await page.waitForTimeout(700);
};

/** Where a point of the room is on screen, from the act's own camera. */
async function hand(page: Page, view: View) {
  const box = (await page.locator('.stage canvas').boundingBox())!;
  const camera = new PerspectiveCamera(42, box.width / box.height, 0.1, 400);
  camera.position.set(...view.position);
  camera.lookAt(...view.target);
  camera.updateMatrixWorld();
  const at = (p: Point): [number, number] => {
    const v = new Vector3(...p).project(camera);
    return [box.x + ((v.x + 1) / 2) * box.width, box.y + ((1 - v.y) / 2) * box.height];
  };
  return {
    async tap(p: Point) {
      await page.mouse.move(...at(p));
      await page.waitForTimeout(60);
      await page.mouse.click(...at(p));
    },
    async drag(from: Point, to: Point) {
      await page.mouse.move(...at(from));
      await page.waitForTimeout(60);
      await page.mouse.down();
      await page.mouse.move(...at(to), { steps: 14 });
      await page.waitForTimeout(60);
      await page.mouse.up();
      await page.waitForTimeout(500);
    },
  };
}

async function answer(page: Page, answers: Readonly<Record<string, string>>) {
  for (const [id, value] of Object.entries(answers)) {
    await page.getByTestId(`quiz-${id}-input`).fill(value);
    await page.getByTestId(`quiz-${id}-commit`).click();
    await expect(page.getByTestId(`quiz-${id}`)).toContainText('对了');
  }
}
const submit = async (page: Page, says: string) => {
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText(says);
};
const now = (page: Page, id: string) => expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', id, { timeout: 12_000 });

test('A0 the same eight records from the track to the terrain: one canvas, two keepsakes, own counts', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/w/algo/A01', { key: V2_KEY, value: demoWorkspace({ introsSeen }) });
  // the chapter opens on what the last one left: a lock
  await expect(page.getByTestId('carried-relic')).toContainText(RELICS.O05.sample.caption);
  await skipIntro(page);
  await expectCanvasPainted(page, '.level-stage canvas');
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  await page.evaluate(() => ((window as unknown as { sameLoad: boolean }).sameLoad = true));
  await page.waitForTimeout(900);

  // the trolley cannot be pushed before the guess; after it, it can
  const track = await hand(page, HALL_CAMERAS[0]);
  const start: Point = [START[0], 0.6, NEAR];
  await track.drag(start, [-2.2, 0.6, NEAR]);
  await expect(page.getByTestId('loop-replay')).toContainText('先猜');
  for (const [k, runs] of ['2', '∞', '0', '1'].entries()) {
    const quiz = page.getByTestId(`quiz-c${k + 1}`);
    if (k) await quiz.locator('.aq__num').click();
    await page.getByTestId(`quiz-c${k + 1}-opt-${runs}`).click();
    await page.getByTestId(`quiz-c${k + 1}-commit`).click();
    await expect(quiz).toContainText('对了');
    if (k) continue;
    await expect(page.getByTestId('loop-replay')).toContainText('0 /');
    await track.drag(start, [-2.2, 0.6, NEAR]);
    await expect(page.getByTestId('loop-replay')).not.toContainText('0 /');
  }
  await submit(page, '这一幕通过');
  await now(page, 'A02');

  // the player's own search, both ways for the same person
  const looks = async (way: 'scan' | 'half') => {
    await page.getByTestId(`drill-${way}`).click();
    while (await page.getByTestId('drill-turn').isEnabled()) await page.getByTestId('drill-turn').click();
    return Number((await page.getByTestId('drill-count').innerText()).match(/\d+/)![0]);
  };
  const scanned = await looks('scan');
  const halved = await looks('half');
  // what the second question asks about has not happened yet
  await expect(page.getByTestId('quiz-seq-input')).toBeDisabled();
  await page.getByTestId('quiz-seq').locator('.aq__num').click();
  await expect(page.getByTestId('algo-quiz')).toContainText('先用二分查找找到它');
  for (let i = 0; i < 20; i += 1) {
    const status = await page.getByTestId('search-status').innerText();
    if (status.startsWith('找到了')) break;
    const [, mid, goal] = status.match(/学号 (\d+)；.*要找 (\d+)/)!.map(Number);
    await page.getByTestId(`search-pick-${goal < mid ? 'left' : goal > mid ? 'right' : 'hit'}`).click();
  }
  await answer(page, { worst: '15', seq: '21378', time: '0.15' });
  await submit(page, '这一幕通过');
  await now(page, 'A03');
  await page.waitForTimeout(1500);

  // the first card by hand, the rest by the panel
  const row = await hand(page, HALL_CAMERAS[2]);
  const slot = (i: number, y: number): Point => [HALL[2] - 4.9 + i * 1.24, y, 2.1];
  await row.drag(slot(1, 1.75), slot(0, 2.1));
  await expect(page.getByTestId('sort-row')).toContainText('12↓38');
  for (const [k, gap] of [2, 0, 3, 2, 6, 3].entries()) {
    if (k === 1) await answer(page, { pass3: '7 12 38 55 40 21 66 30' });
    await page.getByTestId(`sort-gap-${gap}`).click();
  }
  await answer(page, { comps: '17', worst: '28' });
  await submit(page, '这一幕通过');
  await now(page, 'A05');
  await page.waitForTimeout(1500);

  // push the amount of data to the cliff by hand
  const terrain = await hand(page, HALL_CAMERAS[3]);
  const knob = (n: number): Point => [HALL[3] - 0.2 + nX(n), 0.55, 2.5];
  await terrain.drag(knob(8), knob(40));
  await expect(page.getByTestId('growth-n')).toHaveValue('40');
  await answer(page, { nlogn16: '64', 'n2-16': '256', 'exp-ratio': '65536', 'max-n2': '1000' });
  await submit(page, '通关');
  await expect(page.getByTestId('payoff-relic')).toContainText(new RegExp(`找 \\d+ 号.+：一张张翻 ${scanned} 次，从中间翻 ${halved} 次；8 张插入排序 17 次`));
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('cs-workshop:journey:v1') ?? '{}').relics.A01);
  expect(kept.kind).toBe('counts');
  expect(kept.data.counts.map((c: { compares: number }) => c.compares)).toEqual([scanned, halved, 17]);
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { sameLoad?: boolean }).sameLoad)).toBe(true);
  // and the next chapter opens with it
  await page.getByTestId('next-lesson-btn').click();
  await now(page, 'A04');
  await expectNoErrors(guards);
});

test('DS03 blocks taken from the wrong place stay where they are', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'DS03');
  await answer(page, { head: '8', tail: '4', free: '4', stack: 'C D B' });
  const h = await hand(page, WELL_CAMERAS[1]);
  const cell = (i: number): Point => {
    const [x, y, z] = cellAt(i, 0.45);
    return [WELL[1] + x, y, z];
  };
  const queue = page.getByTestId('queue-state');
  const before = await queue.innerText();
  // somebody stands in front of cell 6: only the head may leave
  await h.drag(cell(6), [WELL[1] + 3, 0.6, 3.1]);
  await expect(queue).toHaveText(before);
  await h.drag(cell(5), [WELL[1] + 3, 0.6, 3.1]);
  await expect(queue).toContainText('头 6');
  // the newcomer goes to the tail, and only there
  const waiting: Point = [WELL[1] + 7.35, 0.62, 1.9];
  await h.drag(waiting, cell(4));
  await expect(queue).toContainText('尾 2');
  await h.drag(waiting, cell(2));
  await expect(queue).toContainText('尾 3');
  // fill it up: the pointers meet; keep one cell empty and they do not
  await page.getByTestId('queue-enqueue').click();
  await expect(queue).toContainText('头 6 尾 4');
  await page.getByTestId('queue-enqueue').click();
  await page.getByTestId('queue-enqueue').click();
  await expect(queue).toContainText('头 6 尾 6');
  await expectNoErrors(guards);
});

test('DS03 the last step under the lid: fill the ring, empty it by hand, and it still passes', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'DS03');
  await answer(page, { head: '8', tail: '4', free: '4', stack: 'C D B' });
  const queue = page.getByTestId('queue-state');
  for (const op of ['dequeue', 'dequeue', 'dequeue', 'enqueue', 'enqueue']) await page.getByTestId(`queue-${op}`).click();
  await expect(queue).toContainText('头 8 尾 4');
  for (const op of ['push', 'push', 'push', 'pop', 'push', 'pop', 'pop']) await page.getByTestId(`stack-${op}`).click();
  const h = await hand(page, WELL_CAMERAS[1]);
  // the lid goes on from either end of its one plate
  await h.tap([WELL[1] - 2.2, 0.2, -0.84]);
  await page.waitForTimeout(900);
  for (let i = 0; i < 4; i += 1) await page.getByTestId('queue-enqueue').click();
  await expect(queue).toContainText('头 8 尾 8');
  for (let i = 0; i < CELLS; i += 1) {
    const [x, y, z] = cellAt((8 + i) % CELLS, 0.45);
    await h.drag([WELL[1] + x, y, z], [WELL[1] + 3, 0.6, 3.1]);
    await expect(queue).toContainText(`头 ${(9 + i) % CELLS} 尾 8`);
  }
  await expect(queue).toContainText('空');
  await submit(page, '本步通过★★★');
  await expectNoErrors(guards);
});

test('DS02 the wires hold until the route is guessed, and a retry puts them back', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'DS02');
  const bill = page.getByTestId('list-ptr-0x33');
  await expect(bill).toBeDisabled();
  await expect(page.getByTestId('algo-panel')).toContainText('盖章后揭晓');
  // pulling the cord itself neither moves it nor turns the room
  const h = await hand(page, VAULT_CAMERA);
  await h.drag(bedAt(0x33 - 0x30, 0.32), bedAt(0x38 - 0x30, 0.32));
  await expect(bill).toHaveValue('74');
  await page.getByTestId('quiz-path-input').fill('0x44 0x32');
  await page.getByTestId('quiz-path-commit').click();
  await expect(bill).toBeEnabled();
  await h.drag(bedAt(0x33 - 0x30, 0.32), bedAt(0x38 - 0x30, 0.32));
  await expect(bill).toHaveValue('56');
  await page.getByTestId('quiz-path-retry').click();
  await expect(bill).toBeDisabled();
  await expect(bill).toHaveValue('74');
  await expectNoErrors(guards);
});

test('DS04 a letter dragged into the wrong cell hangs under nobody', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'DS04');
  const h = await hand(page, VAULT_CAMERA);
  await h.drag(rackAt(0), bedAt(0, 0.05));
  await expect(page.getByTestId('tree-slot-1')).toContainText('A');
  // cell 9 is a child of cell 4, which is empty; D belongs in 4 itself and can be moved there
  await h.drag(rackAt(3), bedAt(8, 0.05));
  await expect(page.getByTestId('tree-slot-9')).toContainText('D');
  await h.drag(bedAt(8, 0.2), bedAt(3, 0.05));
  await expect(page.getByTestId('tree-slot-4')).toContainText('D');
  await expect(page.getByTestId('tree-slot-9')).not.toContainText('D');
  await expectNoErrors(guards);
});

test('FS0 two sorted files become one, then every record finds its bucket', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'FS01');
  await answer(page, { comps: '9' });
  const belts = await hand(page, SORTING_CAMERAS[0]);
  const joint: Point = [4.2, 1.35, -0.2];
  const out = page.getByTestId('merge-output');
  // 12 is larger than 9: the gate stays shut
  await belts.drag(inputAt(0, 0), joint);
  await expect(out).not.toContainText('12');
  await belts.drag(inputAt(1, 0), joint);
  await expect(out).toContainText('9');
  await belts.tap(inputAt(0, 0));
  await expect(out).toContainText('9 12');
  for (const f of [1, 0, 0, 1, 1, 0, 0, 1, 1]) await page.getByTestId(`merge-take-${f}`).click();
  await expect(out).toContainText('9 12 20 25 31 33 34 47 58 60 72');
  // the same merge with a file nobody sorted comes out wrong
  await page.getByTestId('merge-mix').click();
  await expect(out).toContainText('9 20 31 12', { timeout: 20_000 });
  await page.getByTestId('merge-mix').click();
  await answer(page, { worst: '10' });
  await submit(page, '这一幕通过');
  await now(page, 'FS02');
  await page.waitForTimeout(1800);

  await answer(page, { c40: '3' });
  const table = await hand(page, SORTING_CAMERAS[1]);
  const mouth = (k: number): Point => chainAt(k, 40, 0, 1);
  await table.drag(waitingAt(0), mouth(3));
  await expect(page.getByTestId('hash-replay')).toContainText('0 /');
  await table.drag(waitingAt(0), mouth(0));
  await expect(page.getByTestId('hash-replay')).toContainText('1 /');
  await page.getByTestId('hash-replay-end').click();
  await answer(page, { b54: '13', c41: '1' });
  await page.getByTestId('hash-size-41').click();
  await page.getByTestId('hash-replay-end').click();
  // five buckets for multiples of five: nine records in one
  await page.getByTestId('hash-probe').fill('5');
  await expect(page.getByTestId('hash-cost')).toContainText('最挤 9 条');
  await page.getByTestId('hash-probe').fill('41');
  await answer(page, { birthday: '0.482' });
  await submit(page, '通关');
  await expect(page.getByTestId('payoff-relic')).toContainText('23 条记录分进 41 个桶');
  await expectNoErrors(guards);
});
