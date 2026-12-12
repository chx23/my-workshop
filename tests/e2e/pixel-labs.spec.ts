import { expect, test, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome({ width: 1280, height: 800 });
type Point = [number, number, number];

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
    if (asm) await pick(page, [1.2, 5.6, 0.6], [0.2, 1.9, -9.5], [-1.95 + 2 * 0.26, 0.45 + 6 * 0.26, -10.9]);
    else await pick(page, [-0.2, 5.4, 16.8], [-0.3, 3.2, 0], [-2.3 + 2 * 0.15, 4.7 + 6 * 0.15, -3.4]);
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
  const click = (p: Point) => pick(page, [0, 12.5, 10.5], [0, 0, -2.6], p);
  await click([-1.5 * 0.62, 0.08, -8.4 + 4 * 0.62]);
  await expect(page.getByTestId('r08-addr')).toContainText('地址 622');
  await expect(page.getByTestId('r08-word')).toHaveValue('34');
  await click([0, 0.26, 1 - 3.5 * 0.36]);
  await expect(page.getByTestId('r08-addr')).toContainText('地址 604');
  await page.getByTestId('r08-config-3').click();
  await expect(page.getByTestId('r08-other-rate')).toContainText('87.5%');
  await click([-1.14, 0.25, -8.4 + 8.93 * 0.62]);
  await expect(page.getByTestId('r08-rate')).toContainText('87.5%');
  await expect(page.getByTestId('r08-other-rate')).toContainText('0%');
  await expectNoErrors(guards);
});
