import { expect, test, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { compileMiniC } from '../../src/worlds/compiler/engine/pipeline.ts';
import { getCompilerLevel } from '../../src/worlds/compiler/levels/compilerLevels.ts';
import { tokensOnLine } from '../../src/worlds/compiler/levels/compilerRuntime.ts';
import { insertWord } from '../../src/worlds/compiler/levels/galley.ts';
import { analyse, createGrammarState, currentSentence, partialTree } from '../../src/worlds/compiler/levels/grammarRuntime.ts';
import { MOLDS, PLATE_AT, layPlate, layoutParseTree } from '../../src/worlds/compiler/scenes/grammarLayout.ts';
import { SPARES, SPARE_CASE, WORD_ROW, layWords, onDesk } from '../../src/worlds/compiler/scenes/pipelineLayout.ts';
import { COMPOSING_CAMERAS, PRESS_CAMERAS, TRACK_CAMERAS, boardPoint, deskPoint, sheetSpot, stationX } from '../../src/worlds/compiler/scenes/printshop/layout.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome({ width: 1440, height: 900 });

const JOURNEY = 'cs-workshop:journey:v1';
const IDS = ['C01', 'C07', 'C02', 'C03', 'C04', 'C05', 'C06'];
const introsSeen = Object.fromEntries(IDS.map((id) => [id, true]));
type Point = readonly [number, number, number];
type Shot = { readonly position: Point; readonly target: Point };

async function enter(page: Page, id: string, still = true, view: 'editor' | 'scene' = 'scene') {
  if (still) await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, `#/w/compiler/${id}`, { key: V2_KEY, value: demoWorkspace({ introsSeen }) }, view);
  await expectCanvasPainted(page, '.level-stage canvas');
}

/** Where a point of the room is on the screen, seen from the working position of an act. */
async function seen(page: Page, shot: Shot, p: Point) {
  const box = (await page.locator('.stage canvas').boundingBox())!;
  const camera = new PerspectiveCamera(42, box.width / box.height, 0.1, 400);
  camera.position.set(...shot.position);
  camera.lookAt(new Vector3(...shot.target));
  camera.updateMatrixWorld();
  const ndc = new Vector3(...p).project(camera);
  return [box.x + (box.width * (ndc.x + 1)) / 2, box.y + (box.height * (1 - ndc.y)) / 2] as const;
}
const tap = async (page: Page, shot: Shot, p: Point) => page.mouse.click(...(await seen(page, shot, p)));
async function drag(page: Page, shot: Shot, from: Point, to: Point) {
  await page.mouse.move(...(await seen(page, shot, from)));
  await page.mouse.down();
  await page.mouse.move(...(await seen(page, shot, to)), { steps: 14 });
  await page.mouse.up();
}
const editor = (page: Page) => page.getByTestId('compiler-editor').locator('.cm-content');
const lesson = (page: Page) => page.getByTestId('level-page');
const RUN = [2.2, 0.42] as const;

test('the machine room by mouse alone: a loop is laid, blocks are sorted, and the sorter goes along', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'C02');
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  const [track, bench] = TRACK_CAMERAS;
  // while (b != 0), then its three lines; each goes to the marked place
  for (const [x, z] of [[-2.3, -0.36], [-2.3, 0.3], [-0.36, 0.3], [0.92, 0.3]]) await tap(page, track, deskPoint(0, x, z));
  await expect(editor(page)).toContainText('int t = a % b;');
  await tap(page, track, deskPoint(0, ...RUN));
  await expect(page.getByTestId('compiler-status')).toContainText('已停机');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await page.getByTestId('next-lesson-btn').click();
  await expect(lesson(page)).toHaveAttribute('data-lesson', 'C03');

  await tap(page, bench, deskPoint(1, -2.55, -0.36));
  await tap(page, bench, deskPoint(1, -0.6, -0.36));
  await tap(page, bench, deskPoint(1, -2.75, 0.3));
  await tap(page, bench, deskPoint(1, 0.98, -0.36));
  await expect(editor(page)).toContainText('arr[j + 1] = key;');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toContainText('1 2 5 7 9');
  const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').relics.C02, JOURNEY);
  expect(kept).toMatchObject({ kind: 'sorter', data: { before: [9, 2, 7, 1, 5], after: [1, 2, 5, 7, 9] } });
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  await page.getByTestId('next-lesson-btn').click();
  await expect(lesson(page)).toHaveAttribute('data-lesson', 'C04');
  // the next room receives the player's own sorter, not the example
  await expect(page.getByTestId('carried-relic')).toHaveAttribute('data-own', 'true');
  await expect(page.getByTestId('carried-relic')).toContainText('9 2 7 1 5');
  await expectNoErrors(guards);
});

test('the press room by mouse alone: keys instead of copies, a tower of calls, a picture that can be traced', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'C04');
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  const [call, tower, press] = PRESS_CAMERAS;
  for (const x of [-3.05, -1.85, -0.65]) await tap(page, call, deskPoint(0, x, 0.37, 0.1));
  await expect(editor(page)).toContainText('swap(&a, &b);');
  await expect(editor(page)).toContainText('int addTo(ref int target, int d)');
  await page.getByTestId('submit-grade-btn').click();
  await page.getByTestId('next-lesson-btn').click();
  await expect(lesson(page)).toHaveAttribute('data-lesson', 'C05');

  await tap(page, tower, deskPoint(1, -2.3, -0.34));
  await expect(editor(page)).toContainText('return n * fact(n - 1);');
  await page.getByTestId('submit-grade-btn').click();
  await page.getByTestId('next-lesson-btn').click();
  await expect(lesson(page)).toHaveAttribute('data-lesson', 'C06');

  for (const x of [-3.2, -2.2, -1.2, 0.22]) await tap(page, press, deskPoint(2, x, -0.34));
  await expect(editor(page)).toContainText('pixel(15 - i, i, 5);');
  // the centre belongs behind the loop: dragged there, right above `return 0;`
  await drag(page, press, deskPoint(2, -2.9, 0.3), boardPoint(2, 2.7, -3.75));
  await expect(editor(page)).toContainText('pixel(8, 8, 4);');
  await tap(page, press, deskPoint(2, ...RUN));
  await expect(page.getByTestId('compiler-status')).toContainText('已停机');
  const [x, y] = sheetSpot(8 * 16 + 7);
  await tap(page, press, boardPoint(2, x, y, 0.08));
  await expect(page.getByTestId('compiler-pixel-write')).toContainText('色号');
  await expect(page.getByTestId('compiler-editor').locator('.cm-line-linked')).toContainText('pixel(7, 8, 4);');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toContainText('印了 96 下');
  const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').relics.C04, JOURNEY);
  expect(kept.kind).toBe('picture');
  expect(kept.data.pixels.filter((c: number) => c === 4)).toHaveLength(4);
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  await expectNoErrors(guards);
});

/** The words of the line on the composing desk, as they lie after an edit. */
const lineOf = (source: string) => tokensOnLine(compileMiniC(source).tokens, source.split('\n').findIndex((l) => l.includes('int r2')) + 1);

test('the composing room by mouse alone: brackets change the tree, a rule is dragged onto it', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'C01');
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  const [line] = COMPOSING_CAMERAS;
  let source = getCompilerLevel('C01').starterSource;
  // the caret waits behind the equals sign; the right half of a word puts it behind that word
  let caret = lineOf(source).findIndex((t) => t.value === '=') + 1;
  const behind = async (word: string) => {
    const words = layWords(lineOf(source));
    const n = words.map((w) => w.token.value).lastIndexOf(word);
    await tap(page, line, onDesk(words[n].x + words[n].width * 0.3, 0.22, WORD_ROW));
    caret = n + 1;
  };
  const setType = async (word: string) => {
    const n = SPARES.indexOf(word);
    await tap(page, line, onDesk(SPARE_CASE.x + ((n % 6) - 2.5) * 0.55, 0.3, SPARE_CASE.z + (n < 6 ? -0.34 : 0.34)));
    source = insertWord(source, lineOf(source), caret, word);
    caret += 1;
  };
  await setType('(');
  await behind('b');
  await setType(')');
  await expect(editor(page)).toContainText('int r2 = (a + b) * c;');
  await behind('c');
  for (const word of ['-', 'a', '%', '3']) await setType(word);
  await expect(editor(page)).toContainText('int r2 = (a + b) * c - a % 3;');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await page.getByTestId('next-lesson-btn').click();
  await expect(lesson(page)).toHaveAttribute('data-lesson', 'C07');
  const rule = (id: string) => page.getByTestId(`gram-rule-${id}`);
  await expect(rule('E2')).toHaveAttribute('aria-pressed', 'false');
  // the mould is carried from the desk to the red socket the tree has grown so far
  const start = createGrammarState();
  const outcome = analyse(start.enabled, currentSentence(start));
  const { nodes } = layoutParseTree(partialTree(start.enabled, outcome)!, outcome.tokens.length);
  const socket = nodes.find((n) => n.tree.symbol === 'Expression')!.position;
  const [x, y, z] = onDesk(...MOLDS.find((m) => m.c.id === 'E2')!.at);
  await drag(page, COMPOSING_CAMERAS[1], [stationX(1) + x, y, z], [stationX(1) + socket[0], socket[1], socket[2]]);
  await expect(rule('E2')).toHaveAttribute('aria-pressed', 'true');
  // the others with a tap each: a mould that is tapped goes to its own place
  for (const id of ['E3', 'T2', 'T3']) {
    const at = onDesk(...MOLDS.find((m) => m.c.id === id)!.at);
    await tap(page, COMPOSING_CAMERAS[1], [stationX(1) + at[0], at[1], at[2]]);
    await expect(rule(id)).toHaveAttribute('aria-pressed', 'true');
  }
  // one tree is not the whole story: the compiler of C01 gets the same sentence, and the two results are laid side by side
  const key = async (text: string, keys: readonly string[], n: number) =>
    tap(page, COMPOSING_CAMERAS[1], [stationX(1) + PLATE_AT[0] + layPlate(text, keys).keys[n].x, PLATE_AT[1], PLATE_AT[2]]);
  const duel = page.getByTestId('gram-duel');
  await key('恰好一棵树', ['和 C01 的编译器对一对'], 0);
  await expect(duel).toContainText('你的规则算出 15');
  await key('C01 的编译器也得 15 吗？', ['一样', '不一样'], 0);
  await expect(duel).toHaveAttribute('data-verdict', 'agree');
  await key('两边都得 15', ['换一句试试'], 0);
  await expect(duel).toContainText('你的规则算出 7');
  await expect(duel).not.toContainText('11');
  await key('C01 的编译器也得 7 吗？', ['一样', '不一样'], 1);
  await expect(duel).toHaveAttribute('data-verdict', 'order');
  await expect(duel).toContainText('(x − y) + z');
  await expect(duel).toContainText('12 − 3 = 9，9 + 2 = 11');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toContainText('(a + b) * c - a % 3');
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  await page.getByTestId('next-lesson-btn').click();
  await expect(lesson(page)).toHaveAttribute('data-lesson', 'C02');
  await expect(page.getByTestId('carried-relic')).toHaveAttribute('data-own', 'true');
  await expect(page.getByTestId('carried-relic')).toContainText('(a + b) * c - a % 3');
  await expectNoErrors(guards);
});

test('the panel and the keyboard alone solve every act of the compiler world', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'C07', true, 'editor');
  for (const id of ['E2', 'E3', 'T2', 'T3']) await page.getByTestId(`gram-rule-${id}`).press('Enter');
  for (const id of ['tab-machine', 'bet-same', 'gap', 'bet-differ']) await page.getByTestId(`gram-${id}`).press('Enter');
  await expect(page.getByTestId('gram-duel')).toHaveAttribute('data-verdict', 'order');
  await page.getByTestId('submit-grade-btn').press('Enter');
  await expect(page.getByTestId('payoff')).toContainText('通过');
  for (const id of ['C01', 'C02', 'C03', 'C04', 'C05', 'C06']) {
    await page.goto(`${page.url().split('#')[0]}#/w/compiler/${id}`);
    await expect(lesson(page)).toHaveAttribute('data-lesson', id);
    await editor(page).click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await page.keyboard.insertText(getCompilerLevel(id).referenceSource);
    await page.getByTestId('submit-grade-btn').press('Enter');
    await expect(page.getByTestId('payoff')).toContainText(/通过|通关/);
    await expect(lesson(page)).toHaveAttribute('data-passed', 'true');
  }
  await expectNoErrors(guards);
});

for (const id of IDS) {
  test(`${id}: the demonstration ends ready to be handed in, and passes`, async ({ page }) => {
    test.setTimeout(60_000);
    const guards = attachErrorGuards(page);
    // with motion on: reduced motion jumps to the end of a demonstration, and nothing of it would be watched
    await enter(page, id, false);
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-4').click();
    await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 30_000 });
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('payoff')).toContainText('演示验证通过');
    await expectNoErrors(guards);
  });
}
