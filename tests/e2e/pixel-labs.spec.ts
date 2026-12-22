import { expect, test, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { PRESS_CAMERAS, boardPoint, sheetSpot } from '../../src/worlds/compiler/scenes/printshop/layout.ts';
import { DRAW_CAMERAS, DRAW_STATIONS } from '../../src/worlds/cpu/scenes/draw/layout.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome({ width: 1280, height: 800 });

/** Pitch of the lamps on the R06 screen and of the numbers on the R08 memory board. */
const LAMP = 3.86 / 16;
const WORD = 4.3 / 8;

type Point = readonly [number, number, number];

async function openLab(page: Page, lab: 'C06' | 'R06' | 'R08') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/w/' + (lab === 'C06' ? 'compiler' : 'cpu') + '/' + lab, {
    key: V2_KEY, value: demoWorkspace({ introsSeen: { [lab]: true } }),
  });
  await expectCanvasPainted(page);
}

/** Project the physical device point through the default lens, then use a real pointer event. */
async function pick(page: Page, eye: Point, at: Point, target: Point) {
  const box = (await page.locator('.stage canvas').boundingBox())!;
  const camera = new PerspectiveCamera(42, box.width / box.height, 0.1, 400);
  camera.position.set(...eye);
  camera.lookAt(new Vector3(...at));
  camera.updateMatrixWorld();
  const ndc = new Vector3(...target).project(camera);
  await page.mouse.click(box.x + box.width * (ndc.x + 1) / 2, box.y + box.height * (1 - ndc.y) / 2);
}

for (const lab of ['R06', 'C06'] as const) {
  test(lab + ' traces a 3D pixel back to its last actual write, then a keyboard pick to an untouched pixel', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openLab(page, lab);
    const asm = lab === 'R06';
    const id = asm ? 'asm' : 'compiler';
    const editor = page.getByTestId(id + '-editor');
    await editor.locator('.cm-content').click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await page.keyboard.insertText(asm
      ? 'MOVI R0,5\nST R0,[0xF92]\nMOVI R0,1\nST R0,[0xF92]\nHLT'
      : 'int main(){\n  pixel(2,9,5);\n  pixel(2,9,1);\n  return 0;\n}');
    await page.getByTestId(id + '-run').click();
    await expect(page.getByTestId(id + '-status')).toContainText('已停机');
    if (asm) await pick(page, DRAW_CAMERAS[0].position, DRAW_CAMERAS[0].target, [1.98 - 5.5 * LAMP, 5.78 - 1.5 * LAMP, 1.18]);
    else {
      // the sheet of the press stands on the board of the third station
      const { position, target } = PRESS_CAMERAS[2];
      const [x, y] = sheetSpot(9 * 16 + 2);
      await pick(page, [...position], [...target], [...boardPoint(2, x, y, 0.08)]);
    }
    const trace = page.getByTestId(id + '-pixel-write');
    await expect(trace).toContainText(asm ? '汇编第 4 行' : '源码第 3 行');
    await expect(trace).toContainText('色号 5 → 1');
    await expect(editor.locator('.cm-line-linked')).toContainText(asm ? 'ST R0,[0xF92]' : 'pixel(2,9,1)');
    if (!asm) await expect(page.locator('.mc-asmrow[data-hot=true]')).toContainText('STR');
    await page.getByTestId('pixel-x').press('3');
    await expect(page.getByTestId('pixel-x')).toHaveValue('3');
    await expect(trace).toContainText('尚未写入');
    await expect(editor.locator('.cm-line-linked')).toHaveCount(0);
    await expectNoErrors(guards);
  });
}

test('R08 picks a word then a cache line from the live replay and compares traversal orders', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openLab(page, 'R08');
  const click = ([x, y, z]: Point) => pick(page, DRAW_CAMERAS[2].position, DRAW_CAMERAS[2].target, [DRAW_STATIONS[2] + x, y, z]);
  // row 4, column 2 of the memory board
  await click([-5.36 - 1.5 * WORD, 6.2 - 0.5 * WORD, 1.12]);
  await expect(page.getByTestId('r08-addr')).toContainText('地址 622');
  await expect(page.getByTestId('r08-word')).toHaveValue('34');
  // line 4 of the column cache
  await click([4.66 + 0.5 * 0.575, 7.24, 1.34]);
  await expect(page.getByTestId('r08-addr')).toContainText('地址 604');
  await page.getByTestId('r08-config-3').click();
  // no rate before the walk is over: that is the answer the player is asked to guess
  await expect(page.getByTestId('r08-rate')).toContainText('还没读');
  await page.getByTestId('r08-cursor').fill('63');
  await expect(page.getByTestId('r08-rate')).toContainText('0 / 63');
  await expect(page.getByTestId('r08-other-rate')).not.toContainText('%');
  await page.getByTestId('r08-cursor').fill('64');
  await expect(page.getByTestId('r08-other-rate')).toContainText('87.5%');
  // the nameplate 「按行读」
  await click([-1.84, 8.66, 1.15]);
  await expect(page.getByTestId('r08-rate')).toContainText('还没读');
  await page.getByTestId('r08-cursor').fill('64');
  await expect(page.getByTestId('r08-rate')).toContainText('87.5%');
  await expect(page.getByTestId('r08-other-rate')).toContainText('0%');
  await expectNoErrors(guards);
});
