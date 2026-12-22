import { expect, test, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { stepV8 } from '../../src/worlds/cpu/engine/v8.ts';
import { bootRound, correctPrediction, TRACE_ROUNDS } from '../../src/worlds/cpu/levels/v02Runtime.ts';
import { BYTE_CAMERAS, questionKey, STATIONS } from '../../src/worlds/cpu/scenes/byte/layout.ts';
import { DRAW_CAMERAS, DRAW_STATIONS } from '../../src/worlds/cpu/scenes/draw/layout.ts';
import { cardSpot, programCamera, PROGRAM_PITCH } from '../../src/worlds/cpu/scenes/word/layout.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

type Point = readonly [number, number, number];
interface Shot {
  readonly position: Point;
  readonly target: Point;
}

const JOURNEY = 'cs-workshop:journey:v1';
const ids = ['V01', 'V02', 'V03', 'V04', 'R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08'];
const introsSeen = Object.fromEntries(ids.map((id) => [id, true]));
const relics = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').relics ?? {}, JOURNEY);

/** A point on the sloping desk: `z` down the slope, `up` out of it. Same numbers as the hall. */
const TILT = 0.7;
const desk = (x: number, z: number, up = 0.15): Point => [x, 2.28 + up * Math.cos(TILT) - z * Math.sin(TILT), 2.72 + up * Math.sin(TILT) + z * Math.cos(TILT)];

async function screen(page: Page, shot: Shot, p: Point) {
  const box = (await page.locator('.stage canvas').boundingBox())!;
  const camera = new PerspectiveCamera(42, box.width / box.height, 0.1, 400);
  camera.position.set(...shot.position);
  camera.lookAt(new Vector3(...shot.target));
  camera.updateMatrixWorld();
  const ndc = new Vector3(...p).project(camera);
  return { x: box.x + (box.width * (ndc.x + 1)) / 2, y: box.y + (box.height * (1 - ndc.y)) / 2 };
}
async function press(page: Page, shot: Shot, p: Point) {
  const at = await screen(page, shot, p);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(120);
}
async function drag(page: Page, shot: Shot, from: Point, to: Point) {
  const [a, b] = [await screen(page, shot, from), await screen(page, shot, to)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i += 1) await page.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12);
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForTimeout(120);
}

async function open(page: Page, id: string, still = true, view: 'editor' | 'scene' = 'scene') {
  page.setDefaultTimeout(8000);
  if (still) await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, `#/w/cpu/${id}`, { key: V2_KEY, value: demoWorkspace({ introsSeen }) }, view);
  await expectCanvasPainted(page, '.level-stage canvas');
  await page.evaluate(() => ((window as unknown as { sameLoad: boolean }).sameLoad = true));
  return (await page.locator('.stage canvas').elementHandle())!;
}
const onAct = (page: Page, id: string) => expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', id, { timeout: 12_000 });
async function submit(page: Page, next?: string) {
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText(next ? '这一幕通过' : '通关');
  if (next) {
    await page.getByTestId('next-lesson-btn').click();
    await onAct(page, next);
    // the camera has to stand still before a hand can find anything
    await page.waitForTimeout(900);
  }
}
async function sameRoom(page: Page, surface: Awaited<ReturnType<typeof open>>) {
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { sameLoad?: boolean }).sameLoad)).toBe(true);
}

test('v7 cpu: the textbook machine from the keyboard, first act to keepsake, in one room', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  const surface = await open(page, 'V01', false, 'editor');

  for (const [i, word] of ['156C', '3345', '117A', '40AB', 'BBCF', '5056'].entries()) await page.getByTestId(`v01-input-${i}`).fill(word);
  await page.getByTestId('v01-read-6').press('Enter');
  await page.getByTestId('v01-opt-6-1').press('Enter');
  await page.getByTestId('v01-read-7').press('Enter');
  await page.getByTestId('v01-opt-7-3').press('Enter');
  await submit(page, 'V02');

  for (let round = 0; round < TRACE_ROUNDS.length; round += 1) {
    if (round > 0) await page.getByTestId('v02-next-round').press('Enter');
    for (let m = bootRound(round); !m.halted; m = stepV8(m)) {
      const { dest, value } = correctPrediction(m)!;
      await page.getByTestId(`v02-dest-${dest.kind}`).press('Enter');
      if (dest.kind === 'reg') await page.getByTestId(`v02-reg-${dest.index}`).press('Enter');
      if (dest.kind === 'mem') await page.getByTestId('v02-mem-addr').fill(dest.addr.toString(16));
      if (dest.kind !== 'halt') await page.getByTestId('v02-value').fill(value.toString(16).padStart(2, '0'));
      await page.getByTestId('v02-commit').press('Enter');
    }
  }
  await submit(page, 'V03');

  const mask = async (value: number) => {
    for (let bit = 0; bit < 8; bit += 1) {
      const key = page.getByTestId(`v03-bit-${bit}`);
      if ((await key.getAttribute('aria-pressed')) !== String(((value >> bit) & 1) === 1)) await key.press('Enter');
    }
  };
  const answers: readonly (readonly ['and' | 'or' | 'xor' | 'rot', number])[] = [['and', 0x0f], ['or', 0x80], ['xor', 0xff], ['rot', 3], ['rot', 4], ['xor', 0x03]];
  for (const [i, [op, n]] of answers.entries()) {
    await page.getByTestId(`v03-puzzle-${i}`).press('Enter');
    await page.getByTestId(`v03-op-${op}`).press('Enter');
    if (op === 'rot') await page.getByTestId('v03-rot').fill(String(n));
    else await mask(n);
    await page.getByTestId('v03-sweep').press('Enter');
    await expect(page.getByTestId('v03-check')).toContainText('256 种输入全部正确');
  }
  await submit(page, 'V04');

  const editor = page.getByTestId('v04-editor').locator('.cm-content');
  for (const word of ['23FF', '9423', '5443', '8605', 'B698']) {
    const blank = editor.locator('.cm-line', { hasText: /^\s*[0-9A-F]{2}\s*:?\s*\?{4}/ }).first();
    const text = (await blank.innerText()).replace('????', word);
    await blank.click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await page.keyboard.insertText(text);
  }
  // the exam's trap: −59 against 114, where the difference overflows
  await page.getByTestId('v04-input-3').press('Enter');
  await page.getByTestId('v04-run').press('Enter');
  await expect(page.getByTestId('v04-mem-A2')).toHaveText('C5');
  await submit(page);
  await expect(page.getByTestId('payoff-relic')).toBeVisible();
  const kept = (await relics(page)).V01;
  expect(kept.kind).toBe('machineCode');
  expect(kept.data.bytes.slice(4, 6)).toEqual([0x23, 0xff]);
  await sameRoom(page, surface);
  await page.getByTestId('next-lesson-btn').click();
  await onAct(page, 'R01');
  expect((await relics(page)).V01.data).toEqual(kept.data);
  await expectNoErrors(guards);
});

test('v7 cpu: draw, reorder and read by hand alone, with one drawing carried through three acts', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  const surface = await open(page, 'R06');

  const r06 = DRAW_CAMERAS[0];
  const card = (i: number) => {
    const [x, , z] = cardSpot(i, 5, true);
    return desk(x, z);
  };
  await press(page, r06, card(0));
  await press(page, r06, card(2));
  await expect(page.getByTestId('asm-editor')).toContainText('STR R1, [R0 + 0]');
  // the last card by a real drag: from the desk onto the rack, under the STR of the card before
  const eleventhRow: Point = [-2.6, 6.34 + (7.5 - 10.5) * 0.335, 1.16];
  await drag(page, r06, card(3), eleventhRow);
  await expect(page.getByTestId('asm-editor')).toContainText('SUB R0, R5, R2');
  await press(page, r06, desk(-1.62, 1.2));
  await expect(page.getByTestId('asm-status')).toContainText('已停机');
  await submit(page, 'R07');

  const r07 = DRAW_CAMERAS[1];
  const x7 = DRAW_STATIONS[1];
  const tray = (i: number) => desk(x7 - 6.98 + i * 1.43, -1.36, 0.25);
  await expect(page.getByTestId('r07-cycles')).toHaveText('24');
  await drag(page, r07, desk(x7 + 5.1, 0.62, 0.3), desk(x7 + 6.35, -0.02, 0.3));
  await expect(page.getByTestId('r07-forwarding')).toBeChecked();
  await expect(page.getByTestId('r07-cycles')).toHaveText('16');
  // a use before its value: the real machine gives another answer
  await drag(page, r07, tray(7), tray(6));
  await expect(page.getByTestId('r07-result')).toContainText('还没算好');
  await drag(page, r07, tray(6), tray(7));
  await expect(page.getByTestId('r07-result')).toContainText('和原来相同');
  await drag(page, r07, tray(3), tray(5));
  await expect(page.getByTestId('r07-cycles')).toHaveText('14');
  await submit(page, 'R08');

  const r08 = DRAW_CAMERAS[2];
  const x8 = DRAW_STATIONS[2];
  await press(page, r08, desk(x8 - 7.05 + 3 * 1.76, -0.12, 0.2));
  await expect(page.getByTestId('r08-rate')).toHaveText('还没读');
  await page.getByTestId('r08-cursor').fill('64');
  await expect(page.getByTestId('r08-rate')).toHaveText('0%');
  await press(page, r08, [x8 - 1.84, 8.66, 1.15]);
  await page.getByTestId('r08-cursor').fill('64');
  await expect(page.getByTestId('r08-rate')).toHaveText('87.5%');
  await submit(page);
  await expect(page.getByTestId('payoff-relic')).toContainText('32');
  const kept = (await relics(page)).R06;
  expect(kept.kind).toBe('drawing');
  expect(kept.data.pixels.filter(Boolean)).toHaveLength(32);
  expect(kept.data.pixels[3 * 16 + 3]).toBe(3);
  await sameRoom(page, surface);
  await expectNoErrors(guards);
});

for (const chapter of [['V01', 'V02', 'V03', 'V04'], ['R01', 'R02', 'R03'], ['R04', 'R05'], ['R06', 'R07', 'R08']]) {
  test(`v7 cpu: ${chapter.join(' ')} play through as demonstrations, each handed back ready to submit`, async ({ page }) => {
    test.setTimeout(150_000);
    const guards = attachErrorGuards(page);
    const surface = await open(page, chapter[0], false);
    for (const [i, id] of chapter.entries()) {
      await onAct(page, id);
      await page.getByTestId('auto-solve-btn').click();
      await page.getByTestId('auto-solve-speed-4').click();
      await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 40_000 });
      await page.getByTestId('submit-grade-btn').click();
      await expect(page.getByTestId('payoff')).toContainText('演示验证通过');
      if (i < chapter.length - 1) await page.getByTestId('next-lesson-btn').click();
    }
    // the picture has to come from the player's own R06 program, and a demonstration leaves that one untouched
    if (chapter[0] === 'R06') await expect(page.getByTestId('payoff-relic')).toHaveCount(0);
    else await expect(page.getByTestId('payoff-relic')).toBeVisible();
    await sameRoom(page, surface);
    await expectNoErrors(guards);
  });
}

/** Turns one thumbwheel from `now` to `want` on its brass keys, the short way round. */
async function wheel(page: Page, shot: Shot, x: number, z: number, now: number, want: number) {
  const up = (want - now + 16) % 16;
  const steps = up <= 8 ? up : up - 16;
  const at = await screen(page, shot, desk(x, z + (steps > 0 ? -1.01 : 1.01), 0.1));
  for (let i = 0; i < Math.abs(steps); i += 1) {
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(45);
  }
}

test('v7 cpu: the textbook machine by hand alone, wheels, cells, mask blocks and ring', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await open(page, 'V01');
  const camera = (i: number): Shot => BYTE_CAMERAS[i];
  const face = (i: number, x: number, y: number, up = 0.16): Point => [STATIONS[i] + x, y, 1 + up];
  const on = (i: number, x: number, z: number, up?: number) => desk(STATIONS[i] + x, z, up);

  const question = (k: number) => press(page, camera(0), on(0, questionKey(k)[0], questionKey(k)[2]));
  const words = [0x156c, 0x3345, 0x117a, 0x40ab, 0xbbcf, 0x5056];
  for (const [k, word] of words.entries()) {
    if (k > 0) await question(k);
    if (k === 0) {
      // the first digit by turning the wheel itself: one face down the slope is one more
      await drag(page, camera(0), on(0, -2.25, 0.02, 0.2), on(0, -2.25, 0.02 + 0.668, 0.2));
      await expect(page.getByTestId('v01-input-0')).toHaveValue('1000');
    }
    for (let place = 0; place < 4; place += 1) await wheel(page, camera(0), -2.25 + place * 1.8, 0.18, k === 0 && place === 0 ? 1 : 0, (word >> (12 - place * 4)) & 15);
    await expect(page.getByTestId(`v01-input-${k}`)).toHaveValue(word.toString(16).toUpperCase());
  }
  await press(page, camera(0), on(0, 6.2, 0.1));
  await question(6);
  await press(page, camera(0), face(0, 4.85, 5.6));
  await question(7);
  await press(page, camera(0), face(0, 4.85, 4.55));
  await submit(page, 'V02');

  for (let round = 0; round < TRACE_ROUNDS.length; round += 1) {
    if (round > 0) await press(page, camera(1), on(1, -7.25, -0.57));
    for (let m = bootRound(round); !m.halted; m = stepV8(m)) {
      const { dest, value } = correctPrediction(m)!;
      if (dest.kind === 'reg') await press(page, camera(1), face(1, 3.5 + (dest.index % 4) * 1.06, 8.26 - Math.floor(dest.index / 4) * 1.2));
      if (dest.kind === 'mem') {
        // the core plane is 7.06 by 5.2 with cells of 0.41 by 0.3
        await press(page, camera(1), face(1, -4.06 + ((dest.addr & 15) + 0.5) * 0.41, 8.64 - ((dest.addr >> 4) + 0.5) * 0.3, 0.05));
      }
      if (dest.kind === 'jump') await press(page, camera(1), on(1, -5.75, -0.95));
      if (dest.kind === 'halt') await press(page, camera(1), on(1, -7.15, 0.62));
      else {
        const shown = parseInt((await page.getByTestId('v02-value').inputValue()) || '0', 16);
        await wheel(page, camera(1), STATIONS[1] + 3.7, 0.05, shown >> 4, value >> 4);
        await wheel(page, camera(1), STATIONS[1] + 5.05, 0.05, shown & 15, value & 15);
      }
      await press(page, camera(1), on(1, 6.65, -0.1));
      await expect(page.getByTestId('v02-feedback')).toHaveClass(/v8p__ok/);
    }
  }
  await submit(page, 'V03');

  const answers: readonly (readonly [number, number])[] = [[0, 0x0f], [1, 0x80], [2, 0xff], [3, 3], [3, 4], [2, 0x03]];
  const spoke = (col: number): Point => face(2, -0.72 + Math.sin((col + 0.5) * (Math.PI / 4)) * 1.56, 6.32 + Math.cos((col + 0.5) * (Math.PI / 4)) * 1.56, 0.3);
  for (const [k, [op, n]] of answers.entries()) {
    await press(page, camera(2), on(2, -6.95, -1.66 + k * 0.55));
    const a = -Math.PI * 0.42 + (Math.PI * 0.84 * op) / 3;
    if (op > 0) await press(page, camera(2), on(2, 4.55 + Math.sin(a) * 1.2, -0.5 - Math.cos(a) * 1.12, 0.05));
    if (op < 3) for (let bit = 0; bit < 8; bit += 1) if ((n >> bit) & 1) await press(page, camera(2), on(2, -4.05 + (7 - bit) * 0.9, -0.62, 0.3));
    if (k === 3) for (let i = 0; i < n; i += 1) await press(page, camera(2), on(2, 5.25, 0.86));
    // the ring itself, dragged from the first place a quarter turn at a time
    if (k === 4) for (let i = 0; i < 2; i += 1) await drag(page, camera(2), spoke(0), spoke(2));
    await press(page, camera(2), on(2, 6.75, -0.3));
    await expect(page.getByTestId('v03-check')).toContainText('256 种输入全部正确');
  }
  await submit(page, 'V04');

  const patches: readonly (readonly [number, number])[] = [[0x84, 0x23ff], [0x86, 0x9423], [0x8a, 0x5443], [0x90, 0x8605], [0x92, 0xb698]];
  for (const [addr, word] of patches) {
    await press(page, camera(3), face(3, -2.42, 8.62 - ((addr - 0x80) / 2) * 0.362, 0.2));
    for (let place = 0; place < 4; place += 1) await wheel(page, camera(3), STATIONS[3] - 3.55 + place * 1.3, -0.72, 0, (word >> (12 - place * 4)) & 15);
  }
  await press(page, camera(3), on(3, -3.44 + 3 * 1.72, 1.5));
  await press(page, camera(3), on(3, 1.98, 0.36));
  await press(page, camera(3), on(3, 3.42, -1.05));
  await expect(page.getByTestId('v04-mem-A2')).toHaveText('C5');
  await submit(page);
  expect((await relics(page)).V01.kind).toBe('machineCode');
  await expectNoErrors(guards);
});

/** Which cards solve each program, and how the machine stops once a needed plate is lifted out. */
const PROGRAMS: Readonly<Record<string, { cards: readonly number[]; of: number; broken: RegExp }>> = {
  R01: { cards: [0, 1, 4, 5], of: 6, broken: /已停机/ },
  R02: { cards: [0, 2, 4, 5], of: 6, broken: /已停机/ },
  R03: { cards: [0, 1, 2, 4, 5, 6, 7], of: 8, broken: /已停机/ },
  R04: { cards: [0, 3], of: 5, broken: /PC|地址/ },
  R05: { cards: [0, 1, 2, 3, 4, 5, 6, 7, 8], of: 9, broken: /栈/ },
};
for (const acts of [['R01', 'R02', 'R03'], ['R04', 'R05']])
  test(`v7 cpu: ${acts.join(' ')} written with cards by hand, broken once and mended`, async ({ page }) => {
    test.setTimeout(120_000);
    const guards = attachErrorGuards(page);
    const surface = await open(page, acts[0]);
    for (const [i, id] of acts.entries()) {
      const x = i * PROGRAM_PITCH;
      const camera = programCamera(x);
      const { cards, of, broken } = PROGRAMS[id];
      for (const c of cards) {
        const [cx, , cz] = cardSpot(c, of, i === 0);
        await press(page, camera, desk(x + cx, cz));
      }
      const key = (k: number) => press(page, camera, desk(x + (k - 2) * 1.62, 1.2));
      await key(4);
      await key(1);
      await expect(page.getByTestId('asm-status')).toHaveText(broken);
      await page.getByTestId('submit-grade-btn').click();
      await expect(page.getByTestId('submission-banner')).toHaveClass(/grade--fail/);
      await key(4);
      await key(1);
      await expect(page.getByTestId('asm-status')).toContainText('已停机');
      await submit(page, acts[i + 1]);
    }
    await expect(page.getByTestId('payoff-relic')).toBeVisible();
    expect((await relics(page))[acts[0]].kind).toBe(acts[0] === 'R01' ? 'arrayProgram' : 'tower');
    await sameRoom(page, surface);
    await expectNoErrors(guards);
  });

test('v7 cpu: a guess waits for a program that is right for the numbers in front of it', async ({ page }) => {
  await openApp(page, '#/w/cpu/R03', { key: V2_KEY, value: demoWorkspace({ introsSeen: { R03: true } }) });
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-phase', 'play');
  // the program as it is found moves nothing
  await page.getByTestId('asm-ask-0').click();
  await page.getByTestId('asm-run').click();
  await expect(page.getByTestId('asm-status')).toContainText('已停机');
  await expect(page.getByTestId('asm-ask-wait')).toContainText('改对了再揭晓');
  await expect(page.getByTestId('asm-ask-told')).toHaveCount(0);
});

test('v7 cpu: focus deep in a long table never scrolls the page under its own title', async ({ page }) => {
  await openApp(page, '#/w/cpu/R07', { key: V2_KEY, value: demoWorkspace({ introsSeen: { R07: true } }) });
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-phase', 'play');
  const moved = await page.evaluate(() => {
    const el = document.querySelector('.page')!;
    el.scrollTop = 200;
    return el.scrollTop;
  });
  expect(moved).toBe(0);
});
