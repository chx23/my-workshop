import { TALK_ORIGIN } from '../config.ts';
import type { Pilot } from './pilot.ts';

/*
 * What the talk knows about the game. Only stable hooks are used: hash routes, data-testid
 * attributes and visible button text (see src/platform/shell/LevelPage.tsx and
 * src/platform/console/Readout.tsx). The game source is not modified.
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
    for (const k of ['cs-workshop:workspace:v2', 'cs-workshop:workspace:v1', 'cs-workshop:maze:v1']) localStorage.removeItem(k);
    const guide = { welcome: true, home: true, world: true, level: true };
    localStorage.setItem('cs-workshop:prefs:v1', JSON.stringify({ sound: true, motion: 'system', music: 0, effects: 60, guide }));
  } catch {
    // Storage blocked: the game still runs, the first-run guide may show once.
  }
}

/* ---------------- the pixel console (demo 1) ---------------- */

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

/** Press the panel's 「深入…」 button, as a player would. */
export async function dive(p: Pilot, s: AbortSignal, to: number) {
  await p.click('[data-testid=dive]', s, '「深入」按钮');
  await p.waitFor(() => layerNow(p) === to, s, '进入第 ' + (to + 1) + ' 层');
  await p.sleep(LAYER_SETTLE, s);
}

export async function stepPhases(p: Pilot, s: AbortSignal, animate: boolean) {
  await p.waitFor(() => p.q('[data-testid=phase-state]'), s, '取指、译码、执行读数');
  for (const name of ['译码', '执行']) {
    if (animate) await p.sleep(1500, s);
    await p.click(() => p.qText('.readout button', '下一拍'), s, '「下一拍」按钮', { cursor: animate });
    await p.waitFor(() => p.text('[data-testid=phase-state]').startsWith(name), s, name);
  }
}

export async function carryDemo(p: Pilot, s: AbortSignal, animate: boolean) {
  await p.waitFor(() => p.text('[data-testid=gate-proof]').includes('结果一致'), s, '加法器复算', 20000);
  if (animate) await p.sleep(2600, s);
  await p.click(() => p.qText('.readout button', '试试 15 + 1'), s, '「试试 15 + 1」按钮', { cursor: animate });
  await p.waitFor(() => p.text('[data-testid=gate-proof]').includes('边界实验'), s, '15 + 1 进位');
}

/** Esc, one layer at a time, back to the maze. */
export async function escapeToMaze(p: Pilot, s: AbortSignal) {
  for (let d = layerNow(p); d > 0; d--) {
    await p.key('Escape', s, 'Esc');
    await p.waitFor(() => layerNow(p) === d - 1, s, '返回第 ' + d + ' 层');
    await p.sleep(d === 1 ? 900 : 650, s);
  }
}

/* ---------------- C01 expression and syntax tree (demo 2) ---------------- */

export const C01 = '#/w/compiler/C01';
const bar = '[data-testid=auto-solve-bar]';
const label = (p: Pilot) => p.text('.autobar__label');

async function openC01(p: Pilot, s: AbortSignal) {
  await p.go(C01, s, 500);
  await p.waitFor(() => p.q('[data-testid=level-page]') || p.q('[data-testid=unlock-all-btn]'), s, 'C01 页面', 20000);
  if (p.q('[data-testid=unlock-all-btn]')) {
    await p.click('[data-testid=unlock-all-btn]', s, '「全部解锁」', { cursor: false });
  }
  const skip = await p.waitFor(() => p.q('[data-testid=skip-intro-btn]') || p.q('[data-testid=auto-solve-btn]'), s, 'C01 加载', 20000);
  if (skip.matches('[data-testid=skip-intro-btn]')) await p.click('[data-testid=skip-intro-btn]', s, '「跳过开场」', { cursor: false });
}

/** Starter code, no demo running, nothing graded yet on screen. */
export async function freshC01(p: Pilot, s: AbortSignal) {
  // Judge by what is on the page, not the route alone: an earlier drive may have been cut off on the
  // locked page or under the intro, with the route already at C01.
  const open = () =>
    p.hash === C01 && p.q('[data-testid=level-page]') && !p.q('[data-testid=unlock-all-btn]') && !p.q('[data-testid=skip-intro-btn]');
  if (p.hash === C01) await p.idle(s);
  if (!open()) await openC01(p, s);
  if (p.q('[data-testid=payoff]') || p.q('[data-testid=submission-banner]')) {
    // A graded run leaves the result card up: leave and come back for a clean page.
    await p.go('#/w/compiler', s, 200);
    await openC01(p, s);
  }
  if (p.q('[data-testid=auto-solve-stop-btn]')) await p.click('[data-testid=auto-solve-stop-btn]', s, '「停止」', { cursor: false });
  const resetBtn = () => p.q('[data-testid=reset-level-btn]:not([disabled])');
  if ((await p.waitFor(resetBtn, s, '「重来」按钮')).textContent?.includes('返回我的草稿')) {
    // After a demo the button brings back the speaker's own draft (hand edits included): step past it.
    await p.click('[data-testid=reset-level-btn]', s, '「返回我的草稿」', { cursor: false });
    await p.waitFor(() => resetBtn()?.textContent?.includes('重来'), s, '「重来」按钮');
  }
  // Always end on the starter code, even if a hand-edited draft was saved and reloaded.
  await p.click('[data-testid=reset-level-btn]', s, '「重来」', { cursor: false });
  await p.waitFor(() => p.q('[data-testid=auto-solve-btn]:not([disabled])') && !p.q(bar), s, 'C01 回到起始代码');
}

/** The game's own 「看演示」 runs on its own timer: pause it so the speaker's hand is the only one moving the game. */
export function holdGameDemo(p: Pilot) {
  if (p.alive) p.qText('[data-testid=auto-solve-pause-btn]', '暂停')?.click();
}

/** Captions of the game's own C01 demo where each beat of the talk stops. */
export const C01_STOPS = ['看 r2 这棵树', '树根换成了减号', '% 没有对应', '演示完成'] as const;

async function until(p: Pilot, s: AbortSignal, stop: string, timeout = 60000) {
  await p.waitFor(
    () => label(p).includes(stop) || (stop === '演示完成' && p.q(bar)?.getAttribute('data-status') === 'ready_to_submit'),
    s,
    '演示走到「' + stop + '」',
    timeout,
  );
}

async function pause(p: Pilot, s: AbortSignal, cursor: boolean) {
  await p.click('[data-testid=auto-solve-pause-btn]', s, '「暂停」', { cursor });
  await p.waitFor(() => label(p).startsWith('已暂停'), s, '演示暂停');
}

/** From the previous stop (or the start), play the game's demo up to `stop` and hold there. */
export async function playTo(p: Pilot, s: AbortSignal, stop: number) {
  if (stop === 0) await p.click('[data-testid=auto-solve-btn]', s, '「看演示」按钮');
  else await p.click(() => p.qText('[data-testid=auto-solve-pause-btn]', '继续'), s, '「继续」按钮');
  await until(p, s, C01_STOPS[stop]);
  if (C01_STOPS[stop] !== '演示完成') await pause(p, s, false);
}

/** Jump straight to a stop: the demo runs at 4× in the background, then holds. */
export async function restoreTo(p: Pilot, s: AbortSignal, stop: number) {
  await freshC01(p, s);
  await p.click('[data-testid=auto-solve-btn]', s, '「看演示」按钮', { cursor: false });
  await p.click('[data-testid=auto-solve-speed-4]', s, '4× 速度', { cursor: false });
  await until(p, s, C01_STOPS[stop]);
  if (C01_STOPS[stop] !== '演示完成') {
    await pause(p, s, false);
    await p.click('[data-testid=auto-solve-speed-1]', s, '1× 速度', { cursor: false });
  }
}

export async function submit(p: Pilot, s: AbortSignal, cursor: boolean) {
  await p.click('[data-testid=submit-grade-btn]', s, '「提交判题」按钮', { cursor });
  await p.waitFor(() => p.q('[data-testid=submission-banner]') || p.q('[data-testid=payoff]'), s, '判题结果', 20000);
  // Only a pass counts: a failed grade ends the drive, so the caption never announces a pass that did not happen.
  if (p.q('.grade--fail') && !p.q('[data-testid=payoff]')) throw new Error('C01 判题没有通过');
}
