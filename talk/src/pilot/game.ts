import { TALK_ORIGIN } from '../config.ts';
import type { Pilot } from './pilot.ts';

/*
 * What the talk knows about the game. Only stable hooks are used: hash routes, data-testid
 * attributes and visible button text. The game source is not modified.
 */

// Both rendering and resetting saves require a dedicated talk origin.
export function onTalkOrigin() {
  const { origin, hostname, port } = window.location;
  return origin === TALK_ORIGIN || origin === 'https://workshop-ppt.wenai.tech:20230' ||
    (['localhost', '127.0.0.1', '[::1]'].includes(hostname) && /^530\d$/.test(port));
}

export function resetGameStorage() {
  if (!onTalkOrigin()) return;
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cs-workshop:')) localStorage.removeItem(k);
    const introsSeen = { D03: true, D04: true, O03: true, N05: true };
    localStorage.setItem(
      'cs-workshop:workspace:v2',
      JSON.stringify({ version: 2, updatedAt: new Date(0).toISOString(), unlockMode: 'demo', quality: 'high', introsSeen, activeLessons: {}, completions: {}, drafts: {} }),
    );
    const guide = { welcome: true, home: true, world: true, level: true };
    localStorage.setItem('cs-workshop:prefs:v1', JSON.stringify({ sound: true, motion: 'system', music: 0, effects: 60, guide, opening: true }));
  } catch {
    // Storage blocked: the game still runs, the first-run guide may show once.
  }
}

const quiet = { cursor: false } as const;
const byId = (id: string) => `[data-testid=${id}]`;

/* ---------------- the hall ---------------- */

export const openingRuns = (p: Pilot) => !!p.q('[data-opening=full]');

/**
 * From one pixel to the whole hall, in the game itself. With motion reduced, by the Mac or in the game's own
 * settings, its menu has no such film to offer: the hall is simply there.
 */
export async function playOpening(p: Pilot, s: AbortSignal) {
  if (p.hash !== '#/') await p.go('#/', s, 0);
  if (openingRuns(p)) return;
  await p.click(byId('settings-menu-btn'), s, '设置', quiet);
  await p.waitFor(() => p.q(byId('export-json-btn')), s, '设置菜单', 4000);
  if (!p.q(byId('replay-opening-btn'))) return p.click(byId('settings-menu-btn'), s, '收起设置', quiet);
  await p.click(byId('replay-opening-btn'), s, '重看开场', { ...quiet, timeout: 4000 });
  await p.waitFor(() => openingRuns(p), s, '开场开始');
}
export const openingOver = (p: Pilot, s: AbortSignal) => p.waitFor(() => !openingRuns(p), s, '开场结束', 20000);

/** The whole hall, standing still: left alone it would soon set off on a tour of its exhibits. */
export async function hall(p: Pilot, s: AbortSignal) {
  await p.go('#/', s, 0);
  await openingOver(p, s);
  const pause = await p.waitFor(() => p.q('.hall-tools [aria-label=暂停巡视], .hall-tools [aria-label=继续巡视], .hall-tools [aria-label=动效已减弱]'), s, '大厅');
  if (pause.getAttribute('aria-label') === '暂停巡视') await p.click(() => pause, s, '暂停巡视', quiet);
  if (p.q('.hall-tools [aria-label=回到大厅]')) await p.click('.hall-tools [aria-label=回到大厅]', s, '回到大厅', quiet);
}

/* ---------------- the railway ---------------- */

export const stationName = (p: Pilot) => p.text('.stopboard__title');

export async function ride(p: Pilot, s: AbortSignal, stops: number) {
  for (let i = 0; i < stops; i++) {
    await p.key('ArrowRight', s, '');
    await p.sleep(620, s);
  }
}

/* ---------------- the arm ---------------- */

export const ARM = '#/app/arm';
export const armStage = (p: Pilot) => p.q(byId('arm-panel'))?.dataset.stage ?? 'idle';
/** 「推了 18 步，你猜 20 步。」 read back from the game: [pushed, guessed]. */
export const armScore = (p: Pilot) => (p.text(byId('arm-bet-steps-out')).match(/\d+/g) ?? []).map(Number);

/** All eight tiles written, the arm at rest. */
export async function armReady(p: Pilot, s: AbortSignal) {
  if (p.hash !== ARM) await p.go(ARM, s);
  await p.waitFor(() => p.q(byId('arm-panel')), s, '机械臂');
  if (armStage(p) !== 'idle' && armStage(p) !== 'end') await p.click(byId('arm-start'), s, '停下', quiet);
  if (p.q(byId('arm-sample-all'))) await p.click(byId('arm-sample-all'), s, '写好数字', quiet);
  await p.waitFor(() => p.q(byId('arm-shuffle') + ':not([disabled])'), s, '数字写好');
}
export async function armShuffle(p: Pilot, s: AbortSignal) {
  await armReady(p, s);
  await p.click(byId('arm-shuffle'), s, '打乱', quiet);
  await p.waitFor(() => p.q(byId('arm-bet-steps')), s, '可以下注');
}
export async function armRun(p: Pilot, s: AbortSignal, guess: number) {
  await p.waitFor(() => p.q(byId('arm-bet-steps')), s, '可以下注');
  const slider = p.q<HTMLInputElement>(byId('arm-bet-steps'))!;
  const win = p.win as unknown as typeof globalThis;
  // the way React hears of a value set from outside; it only listens to a change, so a bet on the
  // number the slider already shows goes by way of its neighbour
  for (const v of [guess === 1 ? 2 : guess - 1, guess]) {
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')!.set!.call(slider, String(v));
    slider.dispatchEvent(new win.Event('input', { bubbles: true }));
    await p.sleep(100, s);
  }
  await p.click(byId('arm-start'), s, '启动', quiet);
  await p.waitFor(() => armStage(p) !== 'idle', s, '机械臂开始', 4000);
  await armEnd(p, s);
}
export const armEnd = (p: Pilot, s: AbortSignal) => p.waitFor(() => armStage(p) === 'end', s, '机械臂拼完', 60000);

/* ---------------- a keepsake carried from D03 to D04 ---------------- */

const D03 = '#/w/bits/D03';
export const D04 = '#/w/bits/D04';

/**
 * Finishes D03 so its keepsake can be taken along. Done unseen while the talk is still telling the story
 * before it; every beat until then calls it again and it goes on from wherever the last call was cut off.
 */
export async function finishChapter(p: Pilot, s: AbortSignal) {
  if (p.hash === D03 && p.q(byId('payoff'))) return;
  if (p.hash !== D03) await p.go(D03, s);
  await p.waitFor(() => p.q(byId('level-page')), s, 'D03');
  const bar = () => p.q(byId('auto-solve-bar'));
  if (!bar()) {
    await p.click(byId('auto-solve-btn'), s, '看演示', quiet);
    await p.waitFor(bar, s, '演示开始');
  }
  if (p.q(byId('auto-solve-speed-4'))) await p.click(byId('auto-solve-speed-4'), s, '4 倍速', quiet);
  await p.waitFor(() => bar()?.dataset.status === 'ready_to_submit', s, 'D03 演示走完', 60000);
  await p.click(byId('submit-grade-btn'), s, '提交判题', quiet);
  await p.waitFor(() => p.q(byId('payoff')), s, '这一关通过', 20000);
}
export async function carryOver(p: Pilot, s: AbortSignal) {
  await p.waitFor(() => p.q(byId('next-lesson-btn')), s, '下一关');
  await p.click(byId('next-lesson-btn'), s, '下一关', quiet);
  await p.waitFor(() => p.hash === D04, s, '到了下一关', 15000);
  await p.idle(s);
}

/* ---------------- a level that shows itself how it is played ---------------- */

/** Starts a level's own demonstration from the beginning, at the speed of a person. It then runs by itself. */
export async function startDemo(p: Pilot, s: AbortSignal) {
  const bar = () => p.q(byId('auto-solve-bar'));
  await p.waitFor(() => p.q(byId('level-page')), s, '关卡');
  if (p.q(byId('auto-solve-stop-btn'))) {
    await p.click(byId('auto-solve-stop-btn'), s, '停下演示', quiet);
    await p.waitFor(() => !p.q(byId('auto-solve-stop-btn')), s, '演示停下');
  }
  await p.click(byId('auto-solve-btn'), s, '看演示', quiet);
  await p.waitFor(() => bar() && p.q(byId('auto-solve-speed-1')), s, '演示开始');
  await p.click(byId('auto-solve-speed-1'), s, '1 倍速', quiet);
}
/** What the demonstration is saying, and how far it is in percent. */
export const demoSays = (p: Pilot) => (p.q(byId('auto-solve-bar'))?.dataset.status === 'ready_to_submit' ? '演示完了。接下来，换你动手' : p.text(byId('auto-solve-bar') + ' .autobar__label'));
export const demoAt = (p: Pilot) => parseFloat(p.q(byId('auto-solve-bar') + ' .autobar__track span')?.style.width || '0');

/** The game's own demo runs on its own timer: hold it when the speaker takes the game over. */
export function holdGameDemo(p: Pilot) {
  if (p.alive) p.qText(byId('auto-solve-pause-btn'), '暂停')?.click();
}

/* ---------------- the pixel console  ---------------- */

export const LAYERS = ['maze', 'pixel', 'memory', 'cpu', 'source', 'gates'] as const;
export const layerHash = (d: number) => (d < 0 ? '#/' : '#/play/' + LAYERS[d]);
export const layerNow = (p: Pilot) => LAYERS.findIndex((n) => p.hash === '#/play/' + n);
/** Steps taken in this game, read from 「当前位置　(1, 1)　0 步」 (note the full-width spaces). */
export const stepsTaken = (p: Pilot) => Number(/(\d+)\s*步/.exec(p.text('[data-testid=maze-position]'))?.[1] ?? NaN);

/** The console's camera glides between layers; give it time before the next move. */
const LAYER_SETTLE = 1100;

/** Maze at the start cell; with `moved`, one step up so (2, 9) at 0xF92 has just been written. */
export async function freshMaze(p: Pilot, s: AbortSignal, moved: boolean) {
  await p.go(layerHash(0), s);
  await p.click(() => p.qText('.controls-pad button', '新一局'), s, '「新一局」按钮', { cursor: false });
  await p.waitFor(() => stepsTaken(p) === 0, s, '迷宫回到起点');
  if (moved) {
    await p.key('ArrowUp', s, '');
    await p.waitFor(() => stepsTaken(p) === 1, s, '向上走一步');
  }
}

/** Go straight to a layer of the console (used when restoring a beat). */
export async function jumpLayer(p: Pilot, s: AbortSignal, d: number) {
  await freshMaze(p, s, true);
  if (d > 0) await p.go(layerHash(d), s, LAYER_SETTLE);
}

/** Press the panel's 「深入…」 button. The panel is hidden here, so no cursor is drawn on it. */
export async function dive(p: Pilot, s: AbortSignal, to: number) {
  await p.click('[data-testid=dive]', s, '「深入」按钮', quiet);
  await p.waitFor(() => layerNow(p) === to, s, '进入第 ' + (to + 1) + ' 层');
  await p.sleep(LAYER_SETTLE, s);
}

export async function stepPhases(p: Pilot, s: AbortSignal, animate: boolean) {
  await p.waitFor(() => p.q('[data-testid=phase-state]'), s, '取指、译码、执行读数');
  for (const name of ['译码', '执行']) {
    if (animate) await p.sleep(1500, s);
    await p.click(() => p.qText('.readout button', '下一拍'), s, '「下一拍」按钮', quiet);
    await p.waitFor(() => p.text('[data-testid=phase-state]').startsWith(name), s, name);
  }
}

export async function carryDemo(p: Pilot, s: AbortSignal, animate: boolean) {
  await p.waitFor(() => p.text('[data-testid=gate-proof]').includes('结果一致'), s, '加法器复算', 20000);
  if (animate) await p.sleep(5200, s);
  await p.click(() => p.qText('.readout button', '试试 15 + 1'), s, '「试试 15 + 1」按钮', quiet);
  await p.waitFor(() => p.text('[data-testid=gate-proof]').includes('边界实验'), s, '15 + 1 进位');
}
