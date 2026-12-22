import { expect, test, type Page } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';
import { CONTROL, FLOOR, LAMP, WHEEL, SLOT, bayX, floorY, keyX, lampY, onDrum, onShelf, slotX, stripAt, wheelX } from '../../src/worlds/bits/scenes/darkroom/geometry.ts';
import { BYTE_CAMERAS, STATIONS as BENCHES } from '../../src/worlds/bits/scenes/bytelab/layout.ts';
import { BEAM, CLOSING_CAMERA, PICTURE_CAMERAS, STATIONS } from '../../src/worlds/bits/scenes/darkroom/layout.ts';

useLocalChrome();

const JOURNEY = 'cs-workshop:journey:v1';
const introsSeen = { D04: true, D05: true, D06: true, L01: true };
type P3 = readonly [number, number, number];

/** Where a point of the room is on screen, seen from the camera of an act (lens: 42° upright). */
function eye(camera: { readonly position: P3; readonly target: P3 }) {
  const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a: P3): P3 => a.map((v) => v / Math.hypot(...a)) as unknown as P3;
  const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ahead = unit(sub(camera.target, camera.position));
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  // the canvas lies under the top bar and is as wide as the window
  const lens = 420 / Math.tan((21 * Math.PI) / 180);
  return (p: P3): [number, number] => {
    const d = sub(p, camera.position);
    const k = lens / dot(d, ahead);
    return [720 + dot(d, right) * k, 480 - dot(d, up) * k];
  };
}
const inAct = (act: 0 | 1 | 2) => {
  const see = eye(PICTURE_CAMERAS[act]);
  return ([x, y, z]: P3) => see([STATIONS[act] + x, y, z]);
};
/** Opens the chapter with a byte brought from the one before: 65, the letter A. */
async function arrive(page: Page) {
  await openApp(page, '#/w/bits/D04', { key: V2_KEY, value: demoWorkspace({ introsSeen }) });
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 1, relics: { D01: { kind: 'byte', data: { pattern: 65 }, caption: '01000001', at: '2026-12-01T00:00:00.000Z' } }, acts: {}, drafts: {} })), JOURNEY);
  await page.reload();
  await expectCanvasPainted(page, '.level-stage canvas');
  await expect(page.getByTestId('carried-relic')).toHaveAttribute('data-own', 'true');
  await expect(page.getByTestId('carried-relic')).toContainText('01000001');
}
const relicOf = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').relics?.D04, JOURNEY);

async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 6 });
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
}

test('a picture is stored in one room: printed, packed and put away with nothing but the pointer', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await arrive(page);
  await page.waitForTimeout(600);

  // act one, at the drum
  const one = inAct(0);
  const press = (x: number, y: number) => page.mouse.click(...one(onDrum(x, y)));
  await press(-4.72, 0);
  await expect(page.getByTestId('d04-ascii')).toHaveText('65');
  for (const bit of [3, 1]) await press(keyX(bit), 0);
  await expect(page.getByTestId('d04-ascii')).toHaveText('75');
  await page.getByTestId('d04-rounds-1').click();
  // one guess is wrong on purpose: pressing shows it, and it can be put right
  for (const [i, n] of [1, 2, 4, 4].entries()) await press(bayX(i) + slotX(n), SLOT.y);
  await expect(page.getByTestId('d04-utf8-2-4')).toHaveAttribute('aria-pressed', 'true');
  await press(4.72, 0);
  await press(bayX(2) + slotX(3), SLOT.y);
  await expect(page.getByTestId('d04-utf8-2-3')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('d04-rounds-2').click();
  const lamp = (i: number, v: number) => one(onDrum(LAMP.x + (v / 255 - 0.5) * LAMP.length, lampY(i), 0.3));
  await drag(page, lamp(0, 0), [lamp(0, 255)[0] + 30, lamp(0, 255)[1]]);
  await expect(page.getByTestId('d04-slide-0')).toHaveValue('255');
  await page.mouse.click(...lamp(1, 192));
  await expect.poll(async () => Math.abs(Number(await page.getByTestId('d04-slide-1').inputValue()) - 192)).toBeLessThan(9);
  // the last step to an exact colour is what the swatches of the strip are for
  await page.getByTestId('d04-ch-1-192').click();
  await expect(page.getByTestId('d04-rgb')).toHaveText('255, 192, 0');
  await page.getByTestId('d04-rounds-3').click();
  const turn = async (i: number, times: number) => {
    for (let n = 0; n < Math.abs(times); n += 1) await press(wheelX(i), WHEEL.y + Math.sign(times) * WHEEL.tab);
  };
  // one byte a pixel first: the paper develops only a third of the way down
  for (const [i, by] of [[1, 3], [3, -3], [4, 2]] as const) await turn(i, by);
  await expect(page.getByTestId('d04-size')).toHaveValue('307200');
  await press(3.9, -0.14);
  await expect(page.getByTestId('d04-rows')).toHaveText('第 160 行，共 480 行');
  for (const [i, by] of [[1, -4], [2, 2], [3, 4], [4, 4]] as const) await turn(i, by);
  await expect(page.getByTestId('d04-size')).toHaveValue('921600');
  await press(3.9, -0.14);
  await expect(page.getByTestId('d04-rows')).toHaveText('第 480 行，共 480 行');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await page.getByTestId('next-lesson-btn').click();

  // act two, on the rail and at the desk
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D05');
  await page.waitForTimeout(700);
  const two = inAct(1);
  const weight = async (text: string): Promise<[number, number]> => {
    const label = page.locator('.stage .s-label').filter({ hasText: new RegExp(`^${text}$`) });
    await expect(label).toBeVisible();
    const box = (await label.boundingBox())!;
    // a single weight hangs below its label, a joined group is held by its arm
    return [box.x + box.width / 2, box.y + box.height / 2 + (text.includes(' ') ? 40 : 0)];
  };
  await drag(page, await weight('D 5'), await weight('C 15'));
  await expect(page.getByTestId('d05-count')).toHaveText('3');
  // the wrong pair, taken apart again with the button on the shelf
  await page.mouse.click(...(await weight('B 30')));
  await page.mouse.click(...(await weight('A 50')));
  await expect(page.getByTestId('d05-count')).toHaveText('2');
  await page.mouse.click(...two(onShelf(CONTROL.undo)));
  await expect(page.getByTestId('d05-count')).toHaveText('3');
  await drag(page, await weight('B 30'), await weight('20'));
  await expect(page.getByTestId('d05-count')).toHaveText('2');
  await drag(page, await weight('A 50'), await weight('50'));
  await expect(page.getByTestId('d05-codes')).toHaveText('A=0 B=10 C=110 D=111');
  await page.getByTestId('d05-rounds-1').click();
  for (const pair of [['D 1', 'C 1'], ['R 2', 'B 2'], ['2', '4'], ['A 5', '6']]) await drag(page, await weight(pair[0]), await weight(pair[1]));
  await expect(page.getByTestId('d05-count')).toHaveText('1');
  await page.getByTestId('d05-rounds-2').click();
  const wind = async (k: number, total: string) => {
    const [x, y, z] = stripAt(k - 2);
    await page.mouse.click(...two([x, BEAM.y + y, BEAM.z + z]));
    await expect(page.getByTestId('d05-rle-total')).toHaveText('—');
    await page.mouse.click(...two(onShelf(CONTROL.crank)));
    await expect(page.getByTestId('d05-rle-total')).toHaveText(total);
  };
  await wind(2, '42');
  await wind(4, '30');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await page.getByTestId('next-lesson-btn').click();

  // act three, in the building
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D06');
  await page.waitForTimeout(700);
  const three = inAct(2);
  const floor = (i: number) => three([FLOOR.right - 1.6, floorY(i) - FLOOR.height / 2 + 0.16, -0.2]);
  for (const [from, to] of [[1, 0], [3, 1], [4, 2]]) await drag(page, floor(from), floor(to));
  await page.mouse.click(...three([4.78, 1.55, 0.8]));
  await expect(page.getByTestId('d06-tower')).toHaveAttribute('data-tone', 'green');
  await page.getByTestId('d06-rounds-1').click();
  await page.waitForTimeout(200);
  const rate = (h: number) => three(onShelf(CONTROL.rate.x + (h / 100 - 0.5) * CONTROL.rate.length));
  const sendAll = () => page.mouse.click(...three(onShelf(CONTROL.send)));
  await drag(page, rate(50), rate(20));
  await expect(page.getByTestId('d06-avg')).toHaveText('—');
  await sendAll();
  const slow = Number.parseFloat(await page.getByTestId('d06-avg').innerText());
  expect(slow).toBeGreaterThan(60);
  await page.mouse.click(...rate(95));
  for (let n = 0; n < 6 && Number(await page.getByTestId('d06-hit').inputValue()) !== 95; n += 1) {
    const now = Number(await page.getByTestId('d06-hit').inputValue());
    await page.mouse.click(...three(onShelf(now < 95 ? CONTROL.more : CONTROL.less)));
  }
  await expect(page.getByTestId('d06-hit')).toHaveValue('95');
  await sendAll();
  await expect(page.getByTestId('d06-avg')).toHaveText('7.8 ns');
  await expect(page.getByTestId('d06-total')).toHaveText('780 ns');
  await page.getByTestId('submit-grade-btn').click();

  // the picture is home; the player can still move it to another floor
  await expect(page.getByTestId('payoff-relic')).toContainText('原来 49 位，压缩后只要 30 位，住在固态盘');
  await page.waitForTimeout(900);
  const last = eye(CLOSING_CAMERA);
  await page.mouse.click(...last([STATIONS[2] + FLOOR.right - 1.6, floorY(2) - FLOOR.height / 2 + 0.16, -0.2]));
  await expect(page.getByTestId('payoff-relic')).toContainText('住在主存');
  const relic = await relicOf(page);
  expect(relic.kind).toBe('image');
  expect(relic.data).toMatchObject({ size: 7, rawBits: 49, packedBits: 30 });
  await expectNoErrors(guards);
});

test('every step can also be done from the strip with the keyboard', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await arrive(page);
  const enter = (id: string) => page.getByTestId(id).press('Enter');
  const pass = async (id: string) => {
    await enter('submit-grade-btn');
    await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
    await enter('next-lesson-btn');
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', id);
  };
  for (const bit of [6, 3, 1, 0]) await enter(`d04-bits-${bit}`);
  await enter('d04-rounds-1');
  for (const i of [0, 1, 2, 3]) await enter(`d04-utf8-${i}-${i + 1}`);
  await enter('d04-press');
  await enter('d04-rounds-2');
  for (const [c, v] of [[0, 255], [1, 192], [2, 0]]) await enter(`d04-ch-${c}-${v}`);
  await enter('d04-rounds-3');
  await page.getByTestId('d04-size').fill('921600');
  await enter('d04-develop');
  await pass('D05');
  for (const id of [3, 2, 2, 1, 1, 0]) await enter(`d05-root-${id}`);
  await expect(page.getByTestId('d05-codes')).toHaveText('A=0 B=10 C=110 D=111');
  await enter('d05-rounds-1');
  for (const id of [4, 3, 2, 1, 2, 1, 1, 0]) await enter(`d05-root-${id}`);
  await expect(page.getByTestId('d05-count')).toHaveText('1');
  await enter('d05-rounds-2');
  await enter('d05-rle-5');
  await enter('d05-wind');
  await expect(page.getByTestId('d05-rle-total')).toHaveText('30');
  await pass('D06');
  for (const i of [0, 2, 1, 3, 2]) await enter(`d06-swap-${i}`);
  await enter('d06-time');
  await expect(page.getByTestId('d06-tower')).toHaveAttribute('data-tone', 'green');
  await enter('d06-rounds-1');
  await page.getByTestId('d06-hit').fill('95');
  await enter('d06-send');
  await expect(page.getByTestId('d06-avg')).toHaveText('7.8 ns');
  await enter('submit-grade-btn');
  await expect(page.getByTestId('payoff-relic')).toContainText('压缩后只要 30 位');
  await expectNoErrors(guards);
});

test('the chapter runs from arrival to settlement on one canvas, without a page load', async ({ page }) => {
  test.setTimeout(180_000);
  const guards = attachErrorGuards(page);
  await arrive(page);
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  await page.evaluate(() => ((window as unknown as { sameLoad: boolean }).sameLoad = true));
  for (const id of ['D04', 'D05', 'D06']) {
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', id);
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-4').click();
    await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 40_000 });
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('payoff')).toBeVisible();
    if (id !== 'D06') await page.getByTestId('next-lesson-btn').click();
  }
  await expect(page.getByTestId('payoff-relic')).toContainText('压缩后只要 30 位');
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { sameLoad?: boolean }).sameLoad)).toBe(true);
  await page.getByTestId('next-lesson-btn').click();
  // the leg ends in something to use
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-app', 'sound');
  await expectNoErrors(guards);
});

test('the ring of sixteen patterns keeps its values covered until the pick is turned over: pointer, keyboard and strip', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/w/bits/D02', { key: V2_KEY, value: demoWorkspace({ introsSeen: { D02: true } }) });
  await expectCanvasPainted(page, '.level-stage canvas');
  await page.waitForTimeout(600);
  const see = eye(BYTE_CAMERAS[1]);
  const press = (x: number, y: number, z: number) => page.mouse.click(...see([BENCHES[1] + x, y, z]));
  // sixteen pillars round a ring of radius 3.55, every one 0.95 high while covered
  const pillar = (p: number) => press(3.55 * Math.sin((p * Math.PI) / 8), 0.42 + 0.95, -2.35 - 3.55 * Math.cos((p * Math.PI) / 8));
  const turnOver = () => press(5.8, 0.15, 1.75);
  const pick = page.getByTestId('d02-pick'), told = page.getByTestId('d02-told');

  // with the pointer: a wrong pillar first
  await pillar(0b1010);
  await expect(pick).toHaveText('1010 = ?');
  await turnOver();
  await expect(pick).toHaveText('1010 = −2');
  await expect(told).toContainText('不是 −5');
  await pillar(0b1101);
  await expect(pick).toHaveText('1101 = ?');
  await expect(told).toHaveText('');
  await turnOver();
  await expect(pick).toHaveText('1101 = −5');
  await expect(told).toContainText('断开');

  // with the keyboard
  const enter = async (id: string) => {
    await page.getByTestId(id).focus();
    await page.keyboard.press('Enter');
  };
  await enter('d02-rounds-1');
  await expect(page.getByTestId('d02-view-onesComplement')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('d02-check')).toBeDisabled();
  await enter('d02-tile-10');
  await expect(pick).toHaveText('1010 = ?');
  // reading the ring another way does not give an open question away
  await page.getByTestId('d02-view-twosComplement').click();
  await expect(pick).toHaveText('1010 = ?');
  await enter('d02-check');
  await expect(pick).toHaveText('1010 = −5');
  await expect(page.getByTestId('d02-view-onesComplement')).toHaveAttribute('aria-pressed', 'true');

  // with the strip
  await page.getByTestId('d02-rounds-2').click();
  await page.getByTestId('d02-tile-11').click();
  await expect(pick).toHaveText('1011 = ?');
  await page.getByTestId('d02-check').click();
  await expect(pick).toHaveText('1011 = −5');
  // a ring that comes back from a draft is covered again, with the picks still on it
  await page.waitForTimeout(700);
  await page.reload();
  await expectCanvasPainted(page, '.level-stage canvas');
  await expect(pick).toHaveText('1011 = ?');
  // sums are walked on an open ring
  await page.getByTestId('d02-rounds-4').click();
  await page.getByTestId('d02-tile-8').click();
  await expect(pick).toHaveText('1000 = −8');
  await expectNoErrors(guards);
});

test('one more than eight switches can hold', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/w/bits/D01', { key: V2_KEY, value: demoWorkspace({ introsSeen: { D01: true } }) });
  await expectCanvasPainted(page, '.level-stage canvas');
  for (let bit = 0; bit < 8; bit += 1) await page.getByTestId(`d01-bits-${bit}`).click();
  await expect(page.getByTestId('d01-value')).toHaveText('255');
  await page.getByTestId('d01-add').click();
  await expect(page.getByTestId('d01-value')).toHaveText('0');
  await expect(page.getByTestId('d01-hint')).toContainText('第九位没地方放');
  await page.getByTestId('d01-add').click();
  await expect(page.getByTestId('d01-value')).toHaveText('1');
  await expect(page.getByTestId('d01-hint')).toHaveText('还差 5');
  await expectNoErrors(guards);
});
