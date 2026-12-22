import { expect, test, type Page } from '@playwright/test';
import { DIAL_AT, GO_AT, LANE_W, LANE_X, LANES, PLATE_X, QUANTUM_ARC, R_QUANTUM } from '../../src/worlds/os/scenes/clock/layout.ts';
import { RACK_HOMES } from '../../src/worlds/os/scenes/flat/layout.ts';
import { LEAN, TRAY_X, TRAY_Z } from '../../src/worlds/ai/scenes/garden/layout.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, originOf, skipIntro, useLocalChrome } from './helpers.ts';

useLocalChrome();

async function lab(page: Page, world: string, id: string) {
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, `#/w/${world}/${id}`, { key: V2_KEY, value: demoWorkspace({ introsSeen: { [id]: true } }) });
  await skipIntro(page);
  await expectCanvasPainted(page);
  return guards;
}

type Point = [number, number];

// The labels follow their world coordinates even when the side panel changes width.
async function center(page: Page, text: RegExp): Promise<Point> {
  const label = page.locator('.stage .s-label').filter({ hasText: text }).first();
  await expect(label).toBeVisible();
  const { x, y, width, height } = (await label.boundingBox())!;
  return [x + width / 2, y + height / 2];
}

// Things without a label of their own are found through the camera that draws them.
async function onStage(page: Page, x: number, y: number, z: number): Promise<Point> {
  return page.evaluate(
    (p) => {
      const { camera, canvas, Vector3 } = (window as unknown as { __stage: { camera: unknown; canvas: HTMLCanvasElement; Vector3: new (...a: number[]) => { project(c: unknown): { x: number; y: number } } } }).__stage;
      const v = new Vector3(...p).project(camera);
      const r = canvas.getBoundingClientRect();
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height] as [number, number];
    },
    [x, y, z]
  );
}

async function drag(page: Page, from: Point, to: Point, during?: () => Promise<void>) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 10 });
  await during?.();
  await page.mouse.up();
}

test('D04 physical and keyboard sliders change the same palette entry', async ({ page }) => {
  const guards = await lab(page, 'bits', 'D04');
  await page.getByTestId('d04-rounds-2').click();
  const [x, y] = await center(page, /^R 0$/);
  const [mid] = await center(page, /拖动滑块调色/);
  await drag(page, [mid, y], [x - (x - mid) * 0.18, y]);
  await expect(page.getByTestId('d04-slide-0')).toHaveValue('255');
  await page.getByTestId('d04-slide-1').press('ArrowRight');
  await expect(page.getByTestId('d04-rgb')).toHaveText('255, 1, 0');
  await expect(page.locator('.stage .s-label').filter({ hasText: '#FF0100' })).toBeVisible();
  await expectNoErrors(guards);
});

test('DS02 pointer preview, cancellation, destructive order and undo share the actual memory table', async ({ page }) => {
  const guards = await lab(page, 'algo', 'DS02');
  // the wires are free once the first route has been guessed
  await page.getByTestId('quiz-path-input').fill('0x44 0x32 0x4A 0x3C');
  await page.getByTestId('quiz-path-commit').click();
  await expect(page.getByTestId('quiz-path')).toContainText('对了');
  const [sx, sy] = await center(page, /^0x4A$/);
  const [tx, ty] = await center(page, /^Carol 0x38$/);
  const bill = page.getByTestId('list-ptr-0x33');
  const wire = (during?: () => Promise<void>) => drag(page, [sx, sy + 6], [tx, ty + 12], during);
  await wire(async () => {
    await expect(page.locator('.stage .s-label').filter({ hasText: '松开写入 0x38' })).toBeVisible();
    await expect(bill).toHaveValue('74');
    await page.keyboard.press('Escape');
  });
  await expect(bill).toHaveValue('74');
  await wire();
  await expect(bill).toHaveValue('56');
  const lost = page.locator('.stage .s-label').filter({ hasText: '无法到达 David、Fred' });
  await expect(lost).toHaveCount(1);
  await expect(lost).toBeVisible();
  await page.getByTestId('list-undo').click();
  await expect(bill).toHaveValue('74');
  await expect(page.locator('.ad__status')).toContainText('Alice → Bill → David → Fred');
  await expectNoErrors(guards);
});

test('L01 drags a 3D lead, unplugs it, then wires a NAND using the accessible controls', async ({ page }) => {
  const guards = await lab(page, 'logic', 'L01');
  const [x, y] = await center(page, /^A = 0$/);
  const [, outY] = await center(page, /^Y 还没接线$/);
  const span = outY - y;
  // the pins lie between the switch and the lamp, a third of the way in and just short of it
  await drag(page, [x, y + 0.32 * span], [x, y + 0.92 * span]);
  const edges = page.locator('.react-flow__edge');
  await expect(edges).toHaveCount(1);
  const src = page.getByLabel('输出焊盘');
  const dest = page.getByLabel('输入焊盘');
  const connect = page.getByRole('button', { name: '接线', exact: true });
  await expect(page.locator('.stage .s-label').filter({ hasText: 'Y = 0' })).toBeVisible();
  await dest.selectOption('Y:in');
  await page.getByRole('button', { name: '拔线', exact: true }).click();
  await expect(edges).toHaveCount(0);
  await page.getByTestId('palette-NAND').click();
  await src.selectOption('A:out');
  await dest.selectOption({ index: 2 });
  await connect.click();
  await dest.selectOption({ index: 3 });
  await connect.click();
  await src.selectOption({ index: 2 });
  await dest.selectOption('Y:in');
  await connect.click();
  await expect(edges).toHaveCount(3);
  await expect(page.locator('.stage .s-label').filter({ hasText: 'Y = 1' })).toBeVisible();
  const canvas = await page.locator('.stage canvas').elementHandle();
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  // with reduced motion nothing moves on by itself; the player says when
  await expect(page.getByTestId('stay-btn')).toHaveCount(0);
  await page.getByTestId('next-lesson-btn').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'L02');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('大关 0/25');
  await expect.poll(() => originOf(page, 'L01')).toBe('user');
  expect(await canvas!.evaluate(el=>el===document.querySelector('.stage canvas'))).toBe(true);
  await expectNoErrors(guards);
});

test('L04 compares reference carry lamps against an as yet unconnected circuit', async ({ page }) => {
  const guards = await lab(page, 'logic', 'L04');
  await page.locator('.lg-patch').getByRole('button', { name: '试 15 + 1' }).click();
  // the carries are chalked on the slate, one over each column
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __stage: { scene: { getObjectByName(n: string): { userData: { carries: number[] } } | undefined } } }).__stage.scene.getObjectByName('slate')?.userData.carries))
    .toEqual([1, 1, 1, 1]);
  await expect(page.locator('.stage .s-label').filter({ hasText: 'Cout 还没接线' })).toBeVisible();
  await expectNoErrors(guards);
});

test('O03 dial and panel follow the same quantum and CPU utilisation', async ({ page }) => {
  const guards = await lab(page, 'os', 'O03');
  await page.getByTestId('o03-rounds-3').click();
  const weight = (ms: number) => {
    const a = (((ms - 5) / 95) * 2 - 1) * QUANTUM_ARC;
    return onStage(page, DIAL_AT[0] + Math.sin(a) * R_QUANTUM, DIAL_AT[1] + Math.cos(a) * R_QUANTUM, DIAL_AT[2] + 0.2);
  };
  await drag(page, await weight(20), await weight(50));
  await expect(page.getByTestId('o03-quantum')).toHaveValue('50');
  await expect(page.locator('.stage .s-label').filter({ hasText: '90.9%' })).toBeVisible();
  await expectNoErrors(guards);
});

test('O04 selects a scheduler on the race track then scrubs a different lane', async ({ page }) => {
  const guards = await lab(page, 'os', 'O04');
  const [fcfs, , sjf] = LANES;
  await page.mouse.click(...(await onStage(page, PLATE_X, sjf.y + 0.1, sjf.z + 0.5)));
  await page.mouse.click(...(await onStage(page, GO_AT[0], GO_AT[1] + 0.3, GO_AT[2])));
  await expect(page.getByTestId('o04-time')).toBeVisible();
  const shaft = (part: number) => onStage(page, LANE_X + LANE_W * part, fcfs.y + 0.2, fcfs.z + 0.5);
  await drag(page, await shaft(0.05), await shaft(0.4));
  await expect(page.getByLabel('检查调度策略')).toHaveValue('fcfs');
  await expect(page.getByTestId('o04-queue')).toHaveText('CPU P1，等待 P2 → P3');
  await expectNoErrors(guards);
});

test('O06 dragging the producer advances just one instruction before the item becomes visible', async ({ page }) => {
  const guards = await lab(page, 'os', 'O06');
  const [x, z] = RACK_HOMES[0];
  await drag(page, await onStage(page, x, 1.1, z), await onStage(page, x + 2, 1.1, z));
  await expect(page.locator('.stage .s-label').filter({ hasText: 'empty = 2' })).toBeVisible();
  await expect(page.getByTestId('o06-count')).toHaveText('0/3');
  for (let i = 0; i < 3; i++) await page.getByTestId('o06-step-0').click();
  await expect(page.getByTestId('o06-count')).toHaveText('1/3');
  await expectNoErrors(guards);
});

test('I01 can expand a candidate directly from the physical queue', async ({ page }) => {
  const guards = await lab(page, 'ai', 'I01');
  // the first position hangs at the foot of the fan; its number is engraved now, not a page label
  await page.mouse.click(474, 477);
  await expect(page.getByTestId('i01-count-bfs')).toHaveText('1 / 7');
  await expectNoErrors(guards);
});

test('I02 exposes a single tile distance without selecting a predicted answer', async ({ page }) => {
  const guards = await lab(page, 'ai', 'I02');
  // tile 5 in the middle of the top row of the first tray, one cell up the leaning board
  const [up, out] = [0.86, 0.26];
  await page.mouse.click(...(await onStage(page, TRAY_X[0], 0.2 + 1.48 * Math.cos(LEAN) + up * Math.cos(LEAN) - out * Math.sin(LEAN), TRAY_Z + up * Math.sin(LEAN) + out * Math.cos(LEAN))));
  await expect(page.getByTestId('i02-score-0')).toHaveText('?');
  await expect(page.getByTestId('i02-distance')).toHaveText('棋盘 1 的 5 号棋子离目标 1 格');
  await expectNoErrors(guards);
});
