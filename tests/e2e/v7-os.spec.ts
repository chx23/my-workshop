import { expect, test, type Page } from '@playwright/test';
import { Euler, Vector3 } from 'three';
import { KERNEL_FIRST_SECTOR, KERNEL_SECTORS } from '../../src/worlds/os/engine/boot.ts';
import { CONSOLE_AT, DIAL_AT, GO_AT, LANES, PLATE_X, QUANTUM_ARC, R_QUANTUM } from '../../src/worlds/os/scenes/clock/layout.ts';
import { CARDS_AT, HALL_CARDS_AT, HALL_GO_AT, LISTS, RULE_CARDS_AT, RULES_AT, TABLE_CARDS_AT } from '../../src/worlds/os/scenes/flat/layout.ts';
import { DISK_AT, ENTRY_DOCKS, LOAD_DOCKS, PADS, POWER_AT, ROM_AT } from '../../src/worlds/os/scenes/pc/layout.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

type P3 = readonly [number, number, number];
type Stage = { __stage: { scene: { getObjectByName(n: string): { getWorldPosition(v: unknown): { x: number; y: number; z: number } } | undefined }; camera: unknown; canvas: HTMLCanvasElement; Vector3: new (...a: number[]) => { x: number; y: number; z: number; project(c: unknown): { x: number; y: number } } } };

/** Where a point of the room, or a named figure in it, is on the screen now. */
const spot = (page: Page, what: P3 | string, up = 0): Promise<[number, number]> =>
  page.evaluate(
    ([w, dy]) => {
      const { scene, camera, canvas, Vector3: V } = (window as unknown as Stage).__stage;
      const p = new V();
      if (typeof w === 'string') scene.getObjectByName(w)!.getWorldPosition(p);
      else Object.assign(p, { x: w[0], y: w[1], z: w[2] });
      p.y += dy as number;
      p.project(camera);
      const r = canvas.getBoundingClientRect();
      return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height] as [number, number];
    },
    [what as string | number[], up] as const
  );

/** Waits until a figure has stopped walking. */
async function rest(page: Page, name: string) {
  let last = await spot(page, name);
  await expect.poll(async () => {
    const now = await spot(page, name);
    const far = Math.hypot(now[0] - last[0], now[1] - last[1]);
    last = now;
    return far;
  }, { timeout: 15_000, intervals: [120] }).toBeLessThan(0.5);
}

async function tap(page: Page, what: P3 | string, up = 0) {
  await page.mouse.move(...(await spot(page, what, up)));
  await page.mouse.down();
  await page.mouse.up();
}

async function drag(page: Page, from: P3 | string, to: P3, up = 0) {
  await page.mouse.move(...(await spot(page, from, up)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, to, up)), { steps: 8 });
  await page.mouse.up();
}

/** Card i of a leaning board with n cards. */
function card(at: P3, rotation: P3, i: number, n: number, scale = 1): P3 {
  const v = new Vector3(0, n * 0.46 + 0.24 - 0.35 - i * 0.46, 0.1).multiplyScalar(scale).applyEuler(new Euler(...rotation));
  return [at[0] + v.x, at[1] + v.y, at[2] + v.z];
}

async function open(page: Page, id: string, still: boolean) {
  const guards = attachErrorGuards(page);
  if (still) await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, `#/w/os/${id}`, { key: V2_KEY, value: demoWorkspace({ introsSeen: Object.fromEntries(['O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07'].map((x) => [x, true])) }) });
  await expectCanvasPainted(page);
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  const canvas = (await page.locator('.stage canvas').elementHandle())!;
  const same = () => canvas.evaluate((el) => el === document.querySelector('.stage canvas'));
  return { guards, same };
}

const at = (page: Page, id: string) => expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', id, { timeout: 12_000 });
const relicOf = (page: Page, chapter: string) => page.evaluate((c) => JSON.parse(localStorage.getItem('cs-workshop:journey:v1') ?? '{}').relics?.[c], chapter);

test('O01 and O02 by hand alone: load the system from the disk, then walk its first processes through their lives', async ({ page }) => {
  test.setTimeout(120_000);
  const { guards, same } = await open(page, 'O01', true);
  await tap(page, ROM_AT, 0.4);
  await expect(page.getByTestId('o01-pick').locator('[aria-checked=true]')).toContainText('ROM');
  await tap(page, POWER_AT, 0.4);
  await expect(page.getByTestId('o01-rounds-1')).toHaveAttribute('aria-selected', 'true');
  // sweep a hand over the sectors of the platter
  const sector = (i: number): P3 => {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    return [DISK_AT[0] + Math.sin(a) * 1.4, 1.42, DISK_AT[2] - Math.cos(a) * 1.4];
  };
  await drag(page, sector(KERNEL_FIRST_SECTOR), sector(KERNEL_FIRST_SECTOR + KERNEL_SECTORS - 1));
  await drag(page, LOAD_DOCKS[1], LOAD_DOCKS[2], 0.3);
  await drag(page, ENTRY_DOCKS[1], ENTRY_DOCKS[2], 0.3);
  await tap(page, POWER_AT, 0.4);
  await expect(page.getByTestId('o01-result')).toContainText('OS OK');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await page.getByTestId('next-lesson-btn').click();
  await at(page, 'O02');
  await page.waitForTimeout(600);

  // a jump that does not exist is refused, with the reason, and nothing changes
  await drag(page, 'P1', PADS.running.at, 0.7);
  await expect(page.getByTestId('o02-error')).toBeVisible();
  const life = ['P1 ready', 'P2 ready', 'P1 running', 'P1 waiting', 'P2 running', 'P3 ready', 'P2 ready', 'P1 ready', 'P3 running', 'P3 terminated', 'P2 running', 'P2 terminated', 'P1 running', 'P1 terminated'] as const;
  for (const [k, step] of life.entries()) {
    const [pid, to] = step.split(' ') as [string, keyof typeof PADS];
    await rest(page, pid);
    await drag(page, pid, PADS[to].at, 0.7);
    await expect(page.locator(`[data-testid="o02-${pid}-${to}"]`), step).toBeDisabled();
    if (k < life.length - 1) await expect(page.getByTestId('o02-progress'), step).toHaveText(`${k + 2} / ${life.length}`);
  }
  // everything is over: the robot pointed at last is the one to take along
  await tap(page, 'P3', 0.7);
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toBeVisible();
  expect((await relicOf(page, 'O01')).data).toMatchObject({ pid: 3, states: ['创建', '就绪', '运行', '退出'] });
  expect(await same()).toBe(true);
  await expectNoErrors(guards);
});

test('O03 and O04 by hand alone: turn the figures, drag the slice ring, guess, race, and take the timetable along', async ({ page }) => {
  test.setTimeout(120_000);
  const { guards, same } = await open(page, 'O03', true);
  const cards = (i: number) => card([-6.5, 1.5, -1.0], [-0.3, 0.2, 0], i, 4);
  const [cx, cy, cz] = CONSOLE_AT;
  // the tens drum: two figures up
  const tens: P3 = [cx - 0.7, cy + 0.62, cz + 0.36];
  await drag(page, tens, [tens[0], tens[1] + 0.48, tens[2]]);
  await expect(page.getByLabel('个数')).toHaveValue('20');
  await tap(page, [cx + 1.35, cy + 0.25, cz]);
  const tile = (i: number): P3 => [cx + (i - 1.5) * 1.96, cy + 0.55, cz + 0.1];
  for (const [round, id] of [[1, 1], [2, 2]]) {
    await tap(page, cards(round));
    await expect(page.getByTestId(`o03-rounds-${round}`)).toHaveAttribute('aria-selected', 'true');
    await tap(page, tile(id));
    await expect(page.getByTestId(`o03-pick-${round}`).locator('[aria-checked=true]')).toHaveCount(1);
  }
  await tap(page, cards(3));
  // the smallest slice: the processor is busy changing places
  const ring = (q: number): P3 => {
    const a = (((q - 5) / 95) * 2 - 1) * QUANTUM_ARC;
    return [DIAL_AT[0] + Math.sin(a) * R_QUANTUM, DIAL_AT[1] + Math.cos(a) * R_QUANTUM, DIAL_AT[2] + 0.2];
  };
  await drag(page, ring(20), ring(5));
  await expect(page.getByTestId('o03-quantum')).toHaveValue('5');
  const poor = parseFloat(await page.getByTestId('o03-util').innerText());
  await drag(page, ring(5), ring(45));
  await expect(page.getByTestId('o03-quantum')).toHaveValue('45');
  expect(parseFloat(await page.getByTestId('o03-util').innerText())).toBeGreaterThan(poor + 25);
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await page.getByTestId('next-lesson-btn').click();
  await at(page, 'O04');
  await page.waitForTimeout(600);

  const plate = (i: number): P3 => [PLATE_X, LANES[i].y + 0.1, LANES[i].z + 0.5];
  const races = (i: number) => card([7.95, 0.3, 4.4], [-0.42, 0.2, 0], i, 3);
  const go: P3 = [GO_AT[0], GO_AT[1] + 0.3, GO_AT[2]];
  await tap(page, plate(2));
  await tap(page, go);
  await expect(page.getByTestId('o04-avg-sjf')).toBeVisible();
  await tap(page, races(1));
  await tap(page, plate(1));
  await tap(page, go);
  await expect(page.getByTestId('o04-avg-rr')).toBeVisible();
  await tap(page, races(2));
  await drag(page, [18.2, 1.62, 4.66], [18.2, 2.34, 4.66]);
  await drag(page, [18.2, 1.62, 4.66], [18.2, 2.58, 4.66]);
  await expect(page.getByLabel('平均等待')).toHaveValue('7');
  await tap(page, go);
  // a long job pushed in front: the queue in order of arrival suffers, the shortest first hardly does
  await page.getByTestId('o04-rush').click();
  await tap(page, go);
  await expect(page.getByTestId('o04-rush-note')).toContainText('先来先服务从 10.25 变成 20.75');
  await expect(page.getByTestId('o04-rush-note')).toContainText('从 7 变成 7.75');
  await page.getByTestId('o04-rush').click();
  await expect(page.getByLabel('平均等待')).toHaveValue('7');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toBeVisible();
  const slots = (await relicOf(page, 'O03')).data.slots as { from: number; to: number }[];
  expect(slots.length).toBeGreaterThan(2);
  slots.slice(1).forEach((x, i) => expect(x.from).toBeGreaterThanOrEqual(slots[i].to));
  expect(await same()).toBe(true);
  // the timetable is waiting on the sideboard of the flat
  await page.getByTestId('next-lesson-btn').click();
  await at(page, 'O05');
  await expect(page.getByTestId('carried-relic')).toHaveAttribute('data-own', 'true');
  await expectNoErrors(guards);
});

test('one evening in the flat by hand: buy twice, lock the fridge, queue at the rack, deadlock the table and free it', async ({ page }) => {
  test.setTimeout(180_000);
  const { guards, same } = await open(page, 'O05', false);
  const trail = page.locator('.os-trail__step');
  const people = { kitchen: 1, hall: 4, table: 6 };
  /** One step for each, by a push on the figure itself, wherever it stands by now. */
  const push = async (first: number, steps: readonly number[]) => {
    for (const [k, p] of steps.entries()) {
      const name = `person-${first + p}`;
      await rest(page, name);
      await tap(page, name, 1.1);
      await expect(trail, `step ${k + 1}`).toHaveCount(k + 1);
    }
  };

  // no agreement: both look into the empty fridge, so both go shopping. The first step is a pull, not a click.
  const [x, y] = await spot(page, 'person-1', 1.1);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 70, y - 20, { steps: 6 });
  await page.mouse.up();
  await expect(trail).toHaveText(['小明']);
  await page.getByTestId('o05-undo').click();
  await push(people.kitchen, [0, 1, 0, 0, 0, 1, 1, 1]);
  await expect(page.getByTestId('o05-bread')).toHaveText('2');

  // from here on the walks are skipped
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const kitchen = (i: number) => card(CARDS_AT, [-0.42, 0.24, 0], i, 3);
  await tap(page, kitchen(1));
  await expect(page.getByTestId('o05-rounds-0')).toHaveAttribute('aria-selected', 'true');
  await push(people.kitchen, [0, 0, 1, 1, 0, 0, 0, 1, 1, 1]);
  await expect(page.getByTestId('o05-bread')).toHaveText('2');
  await tap(page, kitchen(2));
  await expect(page.getByTestId('o05-rounds-1')).toHaveAttribute('aria-selected', 'true');
  const plan = (i: number): P3 => [RULES_AT[0], RULES_AT[1] + 0.82 - i * 0.545, RULES_AT[2] + 0.1];
  await tap(page, plan(1));
  await expect(page.getByTestId('o05-verdict')).toContainText('0 份');
  await tap(page, plan(3));
  await expect(page.getByTestId('o05-verdict')).toContainText('每一种都正好一份');
  // 小红 takes the key first; 小明 cannot move until she has hung it back
  await push(people.kitchen, [1]);
  await tap(page, 'person-1', 1.1);
  await expect(page.locator('.stage .s-label').filter({ hasText: '钥匙在小红手里' })).toBeVisible();
  await expect(trail).toHaveCount(1);
  await page.getByTestId('submit-grade-btn').click();
  await page.getByTestId('next-lesson-btn').click();
  await at(page, 'O06');
  await page.waitForTimeout(600);

  // only the courier moves, until there is no free place left
  const line = page.getByTestId('o06-code-p').locator('[data-pc=true]');
  for (let k = 0; k < 40 && (await page.getByTestId('o06-step-0').isEnabled()); k += 1) {
    const before = await line.innerText();
    await tap(page, 'person-4', 1.1);
    await expect(line).not.toHaveText(before);
  }
  await expect(page.getByTestId('o06-count')).toHaveText('3/3');
  await tap(page, 'person-4', 1.1);
  await expect(page.locator('.stage .s-label').filter({ hasText: '没有空位牌' }).first()).toBeVisible();
  const hall = (i: number) => card(HALL_CARDS_AT, [-0.42, 0.12, 0], i, 2);
  await tap(page, hall(1));
  await expect(page.getByTestId('o06-rounds-1')).toHaveAttribute('aria-selected', 'true');
  const check: P3 = [HALL_GO_AT[0], HALL_GO_AT[1] + 0.25, HALL_GO_AT[2]];
  await tap(page, check);
  await expect(page.getByTestId('o06-verdict')).toContainText('死锁');
  // the brass turnbuckle exchanges the first two steps of the courier
  await tap(page, [LISTS[0][0] + 1.5, LISTS[0][1] + 1.42, LISTS[0][2] + 0.1]);
  await expect(page.getByTestId('o06-order-emptyFirst')).toHaveAttribute('aria-pressed', 'true');
  await tap(page, check);
  await expect(page.getByTestId('o06-verdict')).toContainText('不死锁');
  await page.getByTestId('submit-grade-btn').click();
  await page.getByTestId('next-lesson-btn').click();
  await at(page, 'O07');
  await page.waitForTimeout(600);

  await push(people.table, [0, 1, 2, 3, 4]);
  await expect(page.getByTestId('o07-status')).toContainText('死锁');
  await expect(page.locator('.stage .s-label').filter({ hasText: /^等 \d 号叉子$/ })).toHaveCount(5);
  await tap(page, card(TABLE_CARDS_AT, [-0.5, 0.12, 0], 1, 2));
  await expect(page.getByTestId('o07-rounds-1')).toHaveAttribute('aria-selected', 'true');
  const rule = (i: number): P3 => [RULE_CARDS_AT[0] + (i - 1) * 2.42, RULE_CARDS_AT[1], RULE_CARDS_AT[2] + 0.1];
  await tap(page, rule(0));
  await expect(page.getByTestId('o07-verdict')).toContainText('死锁');
  await tap(page, rule(1));
  await expect(page.getByTestId('o07-verdict')).toContainText('没有');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toContainText('小红、小明');
  expect((await relicOf(page, 'O05')).data).toEqual({ holders: ['小红', '小明'] });
  expect(await same()).toBe(true);
  await expectNoErrors(guards);
});
