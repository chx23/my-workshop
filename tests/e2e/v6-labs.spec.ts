import { expect, test, type Page } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, skipIntro, useLocalChrome } from './helpers.ts';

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
  await drag(page, [x + 0.016 * span, y + 0.155 * span], [x + 0.02 * span, y + 0.932 * span]);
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
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'L02');
  await expect(page.getByTestId('topbar-progress-badge')).toContainText('0/70');
  expect(await canvas!.evaluate(el=>el===document.querySelector('.stage canvas'))).toBe(true);
  await expectNoErrors(guards);
});

test('L04 compares reference carry lamps against an as yet unconnected circuit', async ({ page }) => {
  const guards = await lab(page, 'logic', 'L04');
  await page.locator('.lg-patch').getByRole('button', { name: '试 15 + 1' }).click();
  await expect(page.locator('.stage .s-label').filter({ hasText: /^C[1-4] 1$/ })).toHaveCount(4);
  await expect(page.locator('.stage .s-label').filter({ hasText: 'Cout 还没接线' })).toBeVisible();
  await expectNoErrors(guards);
});

test('O03 dial and panel follow the same quantum and CPU utilisation', async ({ page }) => {
  const guards = await lab(page, 'os', 'O03');
  await page.getByTestId('o03-rounds-3').click();
  const [x, y] = await center(page, /拖动外环 · 20 ms/);
  const [, mid] = await center(page, /^一圈 .*ms$/);
  const h = mid - y;
  await drag(page, [x - h * 0.66, y + h * 0.92], [x, y + h * 0.12]);
  await expect(page.getByTestId('o03-quantum')).toHaveValue('50');
  await expect(page.locator('.stage .s-label').filter({ hasText: '90.9%' })).toBeVisible();
  await expectNoErrors(guards);
});

test('O04 selects a scheduler on the race track then scrubs a different lane', async ({ page }) => {
  const guards = await lab(page, 'os', 'O04');
  const [x, y] = await center(page, /^短作业优先$/);
  const [start, endY] = await center(page, /^0$/);
  const [end] = await center(page, /^30$/);
  const scale = end - start;
  await page.mouse.click(x + scale * 0.28, y);
  const [goX, goY] = await center(page, /^开跑$/);
  await page.mouse.click(goX, goY + (endY - y) * 0.35);
  await expect(page.getByTestId('o04-time')).toBeVisible();
  const [laneX, laneY] = await center(page, /^先来先服务$/);
  await drag(page, [laneX + scale * 0.22, laneY], [laneX + scale * 0.45, laneY]);
  await expect(page.getByLabel('检查调度策略')).toHaveValue('fcfs');
  await expect(page.getByTestId('o04-queue')).toHaveText('CPU P1，等待 P2 → P3');
  await expectNoErrors(guards);
});

test('O06 dragging the producer advances just one instruction before the item becomes visible', async ({ page }) => {
  const guards = await lab(page, 'os', 'O06');
  const [x, y] = await center(page, /^生产者$/);
  const [cx] = await center(page, /^消费者$/);
  const width = cx - x;
  await drag(page, [x, y + width * 0.075], [x + width * 0.645, y]);
  await expect(page.locator('.stage .s-label').filter({ hasText: 'empty = 2' })).toBeVisible();
  await expect(page.getByTestId('o06-count')).toHaveText('0/3');
  for (let i = 0; i < 3; i++) await page.getByTestId('o06-step-0').click();
  await expect(page.getByTestId('o06-count')).toHaveText('1/3');
  await expectNoErrors(guards);
});

test('I01 can expand a candidate directly from the physical queue', async ({ page }) => {
  const guards = await lab(page, 'ai', 'I01');
  const [x, y] = await center(page, /^#0$/);
  await page.mouse.click(x, y + 21);
  await expect(page.getByTestId('i01-count-bfs')).toHaveText('1 / 7');
  await expectNoErrors(guards);
});

test('I02 exposes a single tile distance without selecting a predicted answer', async ({ page }) => {
  const guards = await lab(page, 'ai', 'I02');
  const [x, y] = await center(page, /^5$/);
  await page.mouse.click(x, y + 9);
  await expect(page.getByTestId('i02-score-0')).toHaveText('?');
  await expect(page.getByTestId('i02-distance')).toHaveText('棋盘 1 的 5 号棋子离目标 1 格');
  await expectNoErrors(guards);
});
