import { expect, test, type Locator, type Page } from '@playwright/test';
import type { LogicLevelId } from '../../src/worlds/logic/engine/contracts.ts';
import { CARDS } from '../../src/worlds/logic/levels/cards.ts';
import { fullLibrary, parseCircuitDraft, reduceCircuit, serializeCircuitDraft, starterState, type CircuitState } from '../../src/worlds/logic/levels/circuitRuntime.ts';
import { trayParts } from '../../src/worlds/logic/levels/kit.ts';
import { solutionScript } from '../../src/worlds/logic/levels/solutions.ts';
import { planBoard } from '../../src/worlds/logic/scenes/lab/boardPlan.ts';
import { BOARD_TOP, MAIN, MAT, PANEL_TILT, SMALL, STEP, TRAY_X, benchCamera, deskAt, frontOf, panelAt, wells, type BoardSize } from '../../src/worlds/logic/scenes/lab/layout.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

type P3 = readonly [number, number, number];
const introsSeen = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`L${String(i + 1).padStart(2, '0')}`, true]));

/** Screen position of a point on the bench, from the camera the lesson declares. Needs no hook inside the app. */
async function onScreen(page: Page, act: number, size: BoardSize, [px, py, pz]: P3): Promise<[number, number]> {
  const box = (await page.locator('.stage canvas').boundingBox())!;
  const { position: e, target: t } = benchCamera(act, size);
  const norm = (v: number[]) => v.map((k) => k / Math.hypot(...v));
  const f = norm([t[0] - e[0], t[1] - e[1], t[2] - e[2]]);
  const r = norm([-f[2], 0, f[0]]);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [act * STEP + px - e[0], py - e[1], pz - e[2]];
  const dot = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  const k = box.height / 2 / Math.tan((42 * Math.PI) / 360) / dot(f);
  return [box.x + box.width / 2 + dot(r) * k, box.y + box.height / 2 - dot(u) * k];
}

/** The board as the app has it now, read from the save. */
const board = async (page: Page, id: LogicLevelId): Promise<CircuitState> => {
  const draft = await page.evaluate(([key, id]) => JSON.parse(localStorage.getItem(key) ?? '{}').drafts?.[`v3:${id}`], [V2_KEY, id] as const);
  return { ...starterState(id), ...parseCircuitDraft(draft, id) };
};

const solved = (id: LogicLevelId) => solutionScript(id).build().actions.reduce((s, a) => reduceCircuit(s, a.action), starterState(id));

async function demonstrate(page: Page) {
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 60_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('演示验证通过');
}

test('three boards at one bench: the first by hand on the stage, a box of gates to take along at the end', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/w/logic/L01', { key: V2_KEY, value: demoWorkspace({ introsSeen, drafts: { 'v3:L03': serializeCircuitDraft(solved('L03')) } }) }, 'scene');
  await expectCanvasPainted(page, '.level-stage canvas');
  const surface = (await page.locator('.stage canvas').elementHandle())!;
  const tag = (text: string) => page.locator('.stage .s-label').filter({ hasText: text });
  await expect(tag('Y 还没接线')).toBeVisible();

  // take the chip out of the tray
  const { z, scale } = deskAt(SMALL);
  const parts = trayParts('L01', {});
  const [wx, wz] = wells(parts.length).at(parts.findIndex((p) => p.kind === 'NAND'));
  await page.mouse.click(...(await onScreen(page, 0, SMALL, [(TRAY_X + wx) * scale, MAT + 0.42 * scale, z + wz * scale])));
  await expect(page.locator('.react-flow__node')).toHaveCount(3);
  await expect.poll(async () => (await board(page, 'L01')).circuit.nodes.length).toBe(3);

  // three leads, pulled from pin to pin
  const now = await board(page, 'L01');
  const gate = now.circuit.nodes.find((n) => n.type === 'NAND')!.id;
  const plan = planBoard(now.circuit, fullLibrary(now), { width: SMALL.width, depth: SMALL.depth });
  const pin = (node: string, k: number, out: boolean) => {
    const p = plan.pins.filter((x) => x.node === node && x.out === out)[k];
    return onScreen(page, 0, SMALL, [p.x, MAT + BOARD_TOP + 0.03, SMALL.z + p.z]);
  };
  const edges = page.locator('.react-flow__edge');
  const pull = async (from: [number, number], to: [number, number], count: number) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 10 });
    await expect(tag('松手接上')).toBeVisible();
    await page.mouse.up();
    await expect(edges).toHaveCount(count);
  };
  await pull(await pin('A', 0, true), await pin(gate, 0, false), 1);
  await pull(await pin('A', 0, true), await pin(gate, 1, false), 2);
  await pull(await pin(gate, 0, true), await pin('Y', 0, false), 3);
  await expect(tag('Y = 1')).toBeVisible();

  // the switch on the panel is the same switch as in the editor
  const [, py, panelZ] = panelAt(frontOf(SMALL));
  const [ly, lz] = [0.5, 0];
  const a = plan.inputs[0].x;
  await page.mouse.click(...(await onScreen(page, 0, SMALL, [a, MAT + py + ly * Math.cos(PANEL_TILT) - lz * Math.sin(PANEL_TILT), panelZ + ly * Math.sin(PANEL_TILT) + lz * Math.cos(PANEL_TILT)])));
  await expect(tag('A = 1')).toBeVisible();
  await expect(tag('Y = 0')).toBeVisible();

  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await page.getByTestId('next-lesson-btn').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'L02');
  await demonstrate(page);
  await page.getByTestId('next-lesson-btn').click();
  // the third board is the player's own, wired on an earlier day
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'L03');
  await page.getByTestId('submit-grade-btn').click();

  // the second board was only shown, so its gates are not in the player's box
  await expect(page.getByTestId('payoff-relic')).toContainText('一盒自己封装的门');
  await expect(page.getByTestId('payoff-relic')).toContainText('3 种门');
  await expect(page.getByTestId('payoff-relic')).toContainText('32 个');
  await expect(page.getByTestId('payoff')).toContainText('还需独立完成 L02');
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  await page.getByTestId('next-lesson-btn').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'L04');
  await expect(page.getByTestId('carried-relic')).toContainText('一盒自己封装的门');
  await expect(page.getByTestId('carried-relic')).toHaveAttribute('data-own', 'true');
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  await expectNoErrors(guards);
});

const passed = { L13: { lessonId: 'L13', completedAt: '2026-12-01T00:00:00.000Z', origin: 'user', hintsUsed: 0, stars: 3 } };

test('a program laid out in cards runs on the CPU from L13, tick for tick like the reference machine', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/w/logic/L14', { key: V2_KEY, value: demoWorkspace({ introsSeen, completions: passed, drafts: { 'v3:L13': serializeCircuitDraft(solved('L13')) } }) }, 'scene');
  await expectCanvasPainted(page, '.level-stage canvas');
  const at = (p: P3) => onScreen(page, 3, MAIN, p);
  const { z } = deskAt(MAIN);
  for (const [i] of CARDS.slice(0, 8).entries()) {
    const [x, dz] = wells(CARDS.length).at(i);
    await page.mouse.click(...(await at([TRAY_X + x, MAT + 0.26, z + dz])));
  }
  const note = page.getByTestId('logic-own-note');
  await expect(note).toContainText('扳过来');
  await page.mouse.click(...(await at([4.05 + 0.6, MAT + 0.35, z - 0.6])));
  await expect(page.getByTestId('logic-cpu-own')).toHaveAttribute('aria-pressed', 'true');
  // 跑完, the fourth button on the panel
  const [, py, panelZ] = panelAt(frontOf(MAIN));
  await page.mouse.click(...(await at([-(MAIN.width + 0.7) / 2 + 0.78 + 3 * 1.18, MAT + py + 0.45, panelZ - 0.18])));
  await expect(note).toContainText('每一拍都和参考机一样', { timeout: 20_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toContainText('输出 3、2、1、0');
  await expectNoErrors(guards);
});

test('a CPU taken apart after L13 says where it parts from the reference machine', async ({ page }) => {
  test.setTimeout(60_000);
  // the memory listens on every tick instead of only when told to
  let s = solved('L13');
  const old = s.circuit.wires.find((w) => w.target === 'memory' && w.targetHandle === 'we')!;
  s = reduceCircuit(s, { type: 'remove', nodeIds: [], wireIds: [old.id] });
  s = reduceCircuit(s, { type: 'connect', id: 'bad', source: 'E', sourceHandle: 'out', target: 'memory', targetHandle: 'we' });
  await openApp(page, '#/w/logic/L14', { key: V2_KEY, value: demoWorkspace({ introsSeen, completions: passed, drafts: { 'v3:L13': serializeCircuitDraft(s) } }) });
  await demonstrate(page);
  await page.getByTestId('stay-btn').click({ timeout: 4000 }).catch(() => undefined);
  await page.getByTestId('payoff').getByRole('button', { name: '重新观察' }).click();
  await page.getByTestId('logic-cpu-own').click();
  await page.getByTestId('logic-run').click();
  await expect(page.getByTestId('logic-own-note')).toHaveText(/第 \d+ 拍 \w+ 不同：应为 .+，你的是 .+/);
});

test('the whole computer can be wired from the panel with the keyboard alone', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/w/logic/L13', { key: V2_KEY, value: demoWorkspace({ introsSeen }) });
  const press = async (target: Locator) => {
    await target.focus();
    await page.keyboard.press('Enter');
  };
  const nodes = page.locator('.react-flow__node');
  await expect(nodes.first()).toBeVisible();
  const ids = () => nodes.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id!));
  const mine = new Map<string, string>();
  for (const { action: a } of solutionScript('L13').build().actions) {
    if (a.type === 'addNode') {
      const before = await ids();
      if (a.kind === 'COMPONENT') await press(page.getByTestId(`palette-chip-${a.componentKey}`));
      else {
        if (a.bits) await page.getByTestId('palette-bits').selectOption(String(a.bits));
        await press(page.getByTestId(`palette-${a.kind}`));
      }
      await expect(nodes).toHaveCount(before.length + 1);
      mine.set(a.id, (await ids()).find((id) => !before.includes(id))!);
    } else if (a.type === 'connect') {
      await page.getByLabel('输出焊盘').selectOption(`${mine.get(a.source) ?? a.source}:${a.sourceHandle}`);
      await page.getByLabel('输入焊盘').selectOption(`${mine.get(a.target) ?? a.target}:${a.targetHandle}`);
      await press(page.getByRole('button', { name: '接线', exact: true }));
    }
  }
  await press(page.getByTestId('submit-grade-btn'));
  await expect(page.getByTestId('payoff')).toContainText('L13');
  await expect(page.getByTestId('payoff')).toContainText('通过');
  await expectNoErrors(guards);
});
