import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { heights, outcome, rodName } from '../../src/apps/tree/engine/board.ts';
import { FOUR, NARROW, PASSING, PUZZLES, work } from '../../src/apps/tree/engine/exam.ts';
import { METHODS, BUDGET } from '../../src/apps/tree/engine/methods.ts';
import { winningMoves } from '../../src/apps/tree/engine/prove.ts';
import { think } from '../../src/apps/tree/engine/search.ts';
import { HALF, thousands } from '../../src/apps/tree/model.ts';
import { attachErrorGuards, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

type Watched = Window & { minds: { born: number; ended: number } };
/** Counts the search threads the page starts and ends. */
const watchThreads = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as Watched;
    w.minds = { born: 0, ended: 0 };
    const Real = window.Worker;
    window.Worker = class extends Real {
      private readonly mine: boolean;
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.mine = String(url).includes('mind.worker');
        if (this.mine) w.minds.born += 1;
      }
      override terminate() {
        if (this.mine) w.minds.ended += 1;
        super.terminate();
      }
    };
  });
const minds = (page: Page) => page.evaluate(() => (window as unknown as Watched).minds);
const panel = (page: Page) => page.getByTestId('tree-panel');
const stage = (page: Page, name: string) => expect(panel(page)).toHaveAttribute('data-stage', name, { timeout: 15_000 });
const duel = (page: Page, name: string) => expect(panel(page)).toHaveAttribute('data-duel', name, { timeout: 15_000 });
const idle = (page: Page, timeout = 20_000) => expect(panel(page)).toHaveAttribute('data-job', 'none', { timeout });
const settled = async (page: Page) => {
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await expectCanvasPainted(page, '.level-stage canvas');
};
/** Turns a dial by hand, a little further each time, until it shows what it should. */
const turn = async (page: Page, [x, y]: readonly [number, number], done: () => Promise<boolean>) => {
  const at = (a: number) => [x + 48 * Math.sin(a), y - 32 * Math.cos(a)] as const;
  await page.mouse.move(...at(-0.6));
  await page.mouse.down();
  for (let a = -0.5; a < 2.6 && !(await done()); a += 0.1) await page.mouse.move(...at(a));
  await page.mouse.up();
};
/** The tip of every rod on a picture of 1440 × 900, rod by rod. */
const TIPS: readonly (readonly [number, number])[] = [
  [605, 565], [707, 553], [805, 543], [899, 530],
  [590, 521], [686, 511], [776, 501], [863, 493],
  [578, 483], [667, 475], [751, 467], [833, 459],
  [568, 452], [650, 445], [729, 438], [806, 430],
];
/** The middle of the dials that are turned by hand. */
const DIAL = { guess: [230, 676] } as const;
const ROD = 'ABCD';
/** Puts a bead down from the strip. */
const drop = async (page: Page, rod: number) => {
  await page.getByTestId(`tree-column-${ROD[rod & 3]}`).click();
  await page.getByTestId(`tree-row-${(rod >> 2) + 1}`).click();
  await page.getByTestId('tree-drop').click();
};
/** The winning way of whoever knows it. */
const best = (moves: readonly number[]) => {
  for (const n of [1, 3, 5, 7, 9]) {
    const [rod] = winningMoves(moves, n);
    if (rod !== undefined) return rod;
  }
  return think(moves, METHODS.value, { depth: 3, budget: BUDGET }).rod;
};

test('a whole game with the pointer: what stands on the dome is what the search really did', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await watchThreads(page);
  await openApp(page, '#/app/tree/play');
  await settled(page);
  await expectZeroOuterScroll(page);
  await page.getByTestId('tree-start-half').click();
  await stage(page, 'yours');
  const moves = [...HALF];
  await expect(panel(page)).toHaveAttribute('data-beads', String(moves.length));
  for (let turn = 0; turn < 9; turn += 1) {
    const rod = best(moves);
    moves.push(rod);
    // the first touch waits until the hall answers at all
    await expect(async () => {
      if ((await panel(page).getAttribute('data-stage')) === 'yours') await page.mouse.click(...TIPS[rod]);
      await expect(panel(page)).not.toHaveAttribute('data-stage', 'yours', { timeout: 700 });
    }).toPass({ timeout: 15_000 });
    if ((await panel(page).getAttribute('data-stage')) === 'over') break;
    const t = work({ kind: 'reply', moves, look: 3 });
    await expect(panel(page)).toHaveAttribute('data-beads', String(moves.length + 1), { timeout: 15_000 });
    moves.push(t.rod);
    await expect(page.getByTestId('tree-nodes')).toHaveText(thousands(t.nodes));
    await expect(page.getByTestId('tree-note')).toContainText(`选 ${rodName(t.rod)}`);
    if (turn > 0) continue;
    // a star of the tree: the rack shows the position it stands for
    await expect(async () => {
      await page.mouse.click(753, 335);
      await expect(page.getByTestId('tree-note')).toContainText('假如走', { timeout: 700 });
    }).toPass({ timeout: 15_000 });
    await page.getByTestId('tree-peek-off').click();
  }
  await stage(page, 'over');
  await expect(page.getByTestId('tree-end')).toHaveText('你赢了。');
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 8000 });

  // one comparison of this very game, down to the gates
  await page.getByTestId('trace-btn').click();
  const trace = page.getByTestId('trace-down');
  await expect(trace).toContainText('你这盘棋');
  const next = page.getByTestId('trace-next');
  await expect(async () => {
    if (await next.isEnabled()) await next.click();
    await expect(page.getByTestId('trace-check')).toHaveAttribute('data-same', 'true', { timeout: 50 });
  }).toPass({ timeout: 30_000, intervals: [30] });
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);

  // the thread that searched is gone with the page
  expect((await minds(page)).born).toBeGreaterThan(0);
  await page.evaluate(() => (location.hash = '#/'));
  await expect(page.locator('[data-testid=app-page]')).toHaveCount(0);
  await expect.poll(async () => { const m = await minds(page); return m.born - m.ended; }).toBe(0);
  await expectNoErrors(guards);
});

test('dragging a bead, looking up, taking back, and leaving in the middle of a thought', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await watchThreads(page);
  await openApp(page, '#/app/tree/play');
  await settled(page);
  await expect(async () => {
    await page.mouse.move(465, 745);
    await page.mouse.down();
    await page.mouse.move(600, 620, { steps: 6 });
    await page.mouse.move(707, 600, { steps: 6 });
    await page.mouse.up();
    await expect(panel(page)).not.toHaveAttribute('data-beads', '0', { timeout: 700 });
  }).toPass({ timeout: 15_000 });
  await stage(page, 'yours');
  await expect(panel(page)).toHaveAttribute('data-beads', '2');
  await expect(page.getByTestId('tree-nodes')).toHaveText(thousands(work({ kind: 'reply', moves: [1], look: 3 }).nodes));
  // up to the dome with the key on the desk, and back from the strip: up there no desk is in the picture
  const up = page.getByTestId('tree-up');
  await expect(up).toHaveText('抬头看树');
  await page.mouse.click(1295, 640);
  await expect(up).toHaveText('低头看棋');
  await page.waitForTimeout(1500);
  await page.mouse.click(700, 575);
  await expect(page.getByTestId('tree-note')).toContainText('假如走');
  await up.click();
  await expect(up).toHaveText('抬头看树');
  await page.waitForTimeout(1500);
  await page.getByTestId('tree-peek-off').click();
  await page.mouse.click(...TIPS[1]);
  await stage(page, 'yours');
  await expect(panel(page)).toHaveAttribute('data-beads', '4');
  // whoever plays on while looking up sees the rack again
  await up.click();
  await expect(up).toHaveText('低头看棋');
  await drop(page, 2);
  await expect(up).toHaveText('抬头看树');
  await stage(page, 'yours');
  for (const beads of ['4', '2', '0']) {
    await page.getByTestId('tree-undo').click();
    await expect(panel(page)).toHaveAttribute('data-beads', beads);
    await idle(page);
  }

  // six moves ahead in an open position takes a moment; nobody waits for it
  await page.getByTestId('tree-look').fill('5');
  await drop(page, 5);
  await page.evaluate(() => (location.hash = '#/'));
  await expect(page.locator('[data-testid=app-page]')).toHaveCount(0);
  await expect.poll(async () => { const m = await minds(page); return m.born - m.ended; }).toBe(0);
  // the game waits where it was left
  await page.evaluate(() => (location.hash = '#/app/tree/play'));
  await expect(panel(page)).toHaveAttribute('data-beads', '2', { timeout: 20_000 });
  await expectNoErrors(guards);
});

test('guess, reveal, break the policy and repair it, with the pointer in the scene alone', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/tree/inspect');
  await settled(page);
  // nothing is given away before the guess: neither the button nor the switch answers
  await expect(page.getByTestId('tree-same')).toHaveCount(0);
  await expect(page.getByTestId('tree-reveal')).toBeDisabled();
  await page.mouse.click(1160, 625);
  await page.waitForTimeout(400);
  await expect(panel(page)).toHaveAttribute('data-job', 'none');
  await expect(page.getByTestId('tree-same')).toHaveCount(0);
  await turn(page, DIAL.guess, async () => Number(await page.getByTestId('tree-guess-left').inputValue()) >= 3);
  await expect(page.getByTestId('tree-reveal')).toBeEnabled();
  const guessed = [90, 70, 50, 30, 15][Number(await page.getByTestId('tree-guess-left').inputValue()) - 1];
  await expect(async () => {
    // a second pull would already ask for the next position
    if ((await panel(page).getAttribute('data-job')) === 'none') await page.mouse.click(1160, 625);
    await expect(page.getByTestId('tree-same')).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 30_000 });
  const same = work({ kind: 'same', at: 0 });
  await expect(page.getByTestId('tree-same')).toHaveAttribute('data-same', 'true');
  await expect(page.getByTestId('tree-same')).toContainText(thousands(same.full.last));
  await expect(page.getByTestId('tree-same')).toContainText(thousands(same.cut.last));
  await expect(page.getByTestId('tree-same')).toContainText(`你猜 ${guessed}%，实际 ${((100 * same.cut.last) / same.full.last).toFixed(1)}%`);

  // four methods, equally many positions
  await page.mouse.click(240, 531);
  await expect(page.getByTestId('tree-probe-force')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tree-reveal')).toBeDisabled();
  await page.mouse.click(476, 384);
  await expect(page.getByTestId('tree-method-cut')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(1210, 672);
  await expect(page.getByTestId('tree-force')).toBeVisible({ timeout: 20_000 });
  const four = work({ kind: 'force' });
  await expect(page.getByTestId('tree-force')).toHaveAttribute('data-depth', String(four.policy.depth));
  await page.mouse.click(240, 376);
  await expect(page.getByTestId('tree-force')).toHaveAttribute('data-depth', String(four.full.depth));
  await expect(page.getByTestId('tree-force')).toContainText(FOUR.safe.includes(four.full.rod) ? '守得住' : '会输');

  // three moves are too few
  await page.mouse.click(240, 575);
  await expect(page.getByTestId('tree-probe-narrow')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(1205, 672);
  await duel(page, 'strike');
  await expect(page.getByTestId('tree-duel-note')).toContainText(`它走了 ${rodName(work({ kind: 'narrow', keep: 3 }).rod)}`);
  await page.mouse.click(...TIPS[NARROW.block]);
  await duel(page, 'lost');
  await expect(page.getByTestId('tree-duel-note')).toContainText(`轮到它时，${rodName(NARROW.block)} 被剪在外面；它走完以后，也没算到你会放在 ${rodName(NARROW.block)}`);
  await expect(page.getByTestId('app-act-done')).toHaveCount(0);
  // the dial by hand: more moves, and the same position again
  const keep = async () => Number(await page.getByTestId('tree-keep').inputValue());
  await turn(page, [230, 672], async () => (await keep()) > 5);
  await expect.poll(keep).toBeGreaterThan(5);
  await page.mouse.click(1205, 672);
  await duel(page, 'held');
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 8000 });
  await expectNoErrors(guards);
});

/** How far two pictures of the same size are apart: the mean difference of a colour value, 0 to 255. */
const apart = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(async (pictures) => {
    const [p, q] = await Promise.all(pictures.map(async (code) => {
      const image = new Image();
      image.src = `data:image/png;base64,${code}`;
      await image.decode();
      const c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      c.drawImage(image, 0, 0);
      return c.getImageData(0, 0, image.width, image.height).data;
    }));
    return p.reduce((sum, v, i) => sum + Math.abs(v - q[i]), 0) / p.length;
  }, [a.toString('base64'), b.toString('base64')]);

test('walking back and forth: no desk of another act stands in the picture', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // the two desks beside the rack, above the strip and below the sky
  const sides = async () => {
    await page.waitForTimeout(2500);
    return Promise.all([{ x: 20, y: 470, width: 420, height: 290 }, { x: 1000, y: 470, width: 420, height: 290 }].map((clip) => page.screenshot({ clip })));
  };
  const alone: Record<string, Buffer[]> = {};
  for (const act of ['play', 'inspect', 'build']) {
    await openApp(page, `#/app/tree/${act}`);
    // a new page: only this act has ever been on it
    await page.reload();
    await settled(page);
    alone[act] = await sides();
  }
  // the measure tells desks apart
  expect(await apart(page, alone.play[1], alone.inspect[1])).toBeGreaterThan(8);
  await openApp(page, '#/app/tree/play');
  await page.reload();
  await settled(page);
  for (const act of ['play', 'inspect', 'build', 'inspect', 'play']) {
    await page.getByTestId(`app-act-${act}`).click();
    await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', act);
    const now = await sides();
    for (const side of [0, 1]) expect(await apart(page, alone[act][side], now[side]), `${act}, ${side ? 'right' : 'left'}`).toBeLessThan(3);
  }
  await expectNoErrors(guards);
});

test('walking back and forth: in every act the desk on either side answers the pointer', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/tree/play');
  await settled(page);
  const walk = async (act: string) => {
    await page.getByTestId(`app-act-${act}`).click();
    await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', act);
    // until the camera stands still
    await page.waitForTimeout(2200);
  };
  const beads = async () => Number(await panel(page).getAttribute('data-beads'));
  /** A bead out of the bowl on the left, then the key on the right that takes it back. */
  const play = async () => {
    const before = await beads();
    await expect(async () => {
      if ((await beads()) === before) {
        await page.mouse.move(465, 745);
        await page.mouse.down();
        await page.mouse.move(600, 620, { steps: 6 });
        await page.mouse.move(707, 600, { steps: 6 });
        await page.mouse.up();
      }
      await expect(panel(page)).toHaveAttribute('data-beads', String(before + 2), { timeout: 8000 });
    }).toPass({ timeout: 25_000 });
    await stage(page, 'yours');
    await page.mouse.click(1305, 690);
    await expect(panel(page)).toHaveAttribute('data-beads', String(before));
    await idle(page);
  };
  await play();

  await walk('inspect');
  await turn(page, DIAL.guess, async () => (await page.getByTestId('tree-guess-left').inputValue()) !== '0');
  await expect(page.getByTestId('tree-guess-left')).not.toHaveValue('0');
  await page.mouse.click(1160, 625);
  await expect(page.getByTestId('tree-same')).toBeVisible({ timeout: 15_000 });

  await walk('build');
  await page.mouse.click(...BUILD.lever);
  await expect(page.getByTestId('tree-cut-1')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(...BUILD.third);
  await expect(page.getByTestId('tree-puzzle-3')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(...BUILD.judge);
  await expect(page.getByTestId('tree-judge-net')).toHaveAttribute('aria-pressed', 'true');

  await walk('inspect');
  await page.mouse.click(240, 575);
  await expect(page.getByTestId('tree-probe-narrow')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(1205, 672);
  await duel(page, 'strike');

  await walk('play');
  await play();
  await expectNoErrors(guards);
});

test('a finished game that nobody looked into says what is missing, and has its tree when one comes back', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/app/tree/play');
  await settled(page);
  await page.getByTestId('tree-start-half').click();
  const moves = [...HALF];
  while ((await panel(page).getAttribute('data-stage')) !== 'over') {
    const rod = best(moves);
    moves.push(rod);
    await drop(page, rod);
    if (outcome(moves).over) break;
    moves.push(work({ kind: 'reply', moves, look: 3 }).rod);
    await expect(panel(page)).toHaveAttribute('data-beads', String(moves.length), { timeout: 15_000 });
    await stage(page, 'yours');
  }
  await stage(page, 'over');
  const note = page.getByTestId('tree-note'), done = page.getByTestId('app-act-done');
  await expect(note).toContainText('你赢了。还差一步：点一个星点');
  await expect(done).toHaveCount(0);
  const seen = await page.getByTestId('tree-nodes').textContent();
  await page.getByTestId('app-act-inspect').click();
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'inspect');
  await page.getByTestId('app-act-play').click();
  await expect(note).toContainText('你赢了。还差一步：点一个星点');
  await expect(page.getByTestId('tree-nodes')).toHaveText(seen!);
  await page.getByTestId('tree-peek-best').click();
  await expect(done).toContainText('这一幕通过', { timeout: 8000 });
  await expectNoErrors(guards);
});

test('a setting is judged by eight real positions: three ways to fail, two ways to pass', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/tree/build');
  await settled(page);
  const submit = page.getByTestId('submit-grade-btn'), app = page.getByTestId('app-page');
  await submit.click();
  await expect(app).toContainText('不剪枝，看 4 步就太多了', { timeout: 20_000 });
  const set = async (depth: number, width: number) => {
    await page.getByTestId('tree-depth').fill(String(depth));
    await page.getByTestId('tree-width').fill(String([16, 12, 8, 6, 4, 2].indexOf(width)));
  };
  await page.getByTestId('tree-cut-1').click();
  await page.getByTestId('tree-judge-dice').click();
  await set(5, 8);
  await submit.click();
  await expect(app).toContainText('乱打分', { timeout: 20_000 });
  await page.getByTestId('tree-judge-net').click();
  await set(5, 2);
  await submit.click();
  await expect(app).toContainText('每步只留 2 种走法', { timeout: 20_000 });
  const slim = PASSING.find((s) => s.width < 16)!, wide = PASSING.find((s) => s.width === 16)!;
  await set(slim.depth, slim.width);
  await page.getByTestId('tree-trial').click();
  await idle(page);
  await expect(page.getByTestId('tree-report')).toContainText('局面');
  await expect(page.getByTestId('tree-puzzle-8')).toContainText('✓');
  await submit.click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过', { timeout: 20_000 });
  await page.reload();
  await settled(page);
  await set(wide.depth, wide.width);
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过', { timeout: 20_000 });
  expect(PUZZLES.length).toBe(8);
  await expectNoErrors(guards);
});

test('the setting with the pointer in the scene alone', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/tree/build');
  await settled(page);
  // the brass switch, the judge, the dial
  await expect(async () => {
    // a second pull would open it again
    await page.mouse.click(...BUILD.lever);
    await expect(page.getByTestId('tree-cut-1')).toHaveAttribute('aria-pressed', 'true', { timeout: 5000 });
  }).toPass({ timeout: 30_000 });
  await page.mouse.click(...BUILD.judge);
  await expect(page.getByTestId('tree-judge-net')).toHaveAttribute('aria-pressed', 'true');
  await turn(page, BUILD.depth, async () => (await page.getByTestId('tree-depth').inputValue()) === '5');
  await expect(page.getByTestId('tree-depth')).toHaveValue('5');
  await page.mouse.click(...BUILD.go);
  await expect(page.getByTestId('tree-puzzle-1')).toContainText('✓', { timeout: 20_000 });
  await page.mouse.click(...BUILD.third);
  await expect(page.getByTestId('tree-puzzle-3')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过', { timeout: 20_000 });
  await expectNoErrors(guards);
});
const BUILD = { lever: [286, 622], judge: [1200, 701], depth: [157, 680], go: [1330, 672], third: [315, 452] } as const;

test('all three acts from the keyboard', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/app/tree/play');
  await settled(page);
  const press = async (id: string, ...keys: string[]) => {
    await page.getByTestId(id).focus();
    for (const k of keys.length ? keys : ['Enter']) await page.keyboard.press(k);
  };
  await press('tree-start-half');
  await stage(page, 'yours');
  const moves = [...HALF];
  for (let turn = 0; turn < 9; turn += 1) {
    const rod = best(moves);
    await press(`tree-column-${ROD[rod & 3]}`);
    await press(`tree-row-${(rod >> 2) + 1}`);
    await expect(page.getByTestId('tree-drop')).toHaveText(`放到 ${rodName(rod)}`);
    await press('tree-drop');
    moves.push(rod);
    if ((await panel(page).getAttribute('data-stage')) === 'over') break;
    moves.push(work({ kind: 'reply', moves, look: 3 }).rod);
    await expect(panel(page)).toHaveAttribute('data-beads', String(moves.length), { timeout: 15_000 });
    if (turn === 0) {
      await press('tree-peek', 'ArrowRight');
      await expect(page.getByTestId('tree-note')).toContainText('假如走');
      await press('tree-deeper');
      await press('tree-peek-off');
    }
  }
  expect(heights(moves).every((h) => h <= 4)).toBe(true);
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 8000 });
  await press('next-act-btn');
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'inspect');
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await press('tree-guess-left', 'ArrowRight');
  await press('tree-reveal');
  await expect(page.getByTestId('tree-same')).toBeVisible({ timeout: 20_000 });
  await press('tree-probe-force');
  await press('tree-method-policy');
  await press('tree-reveal');
  await expect(page.getByTestId('tree-force')).toBeVisible({ timeout: 20_000 });
  await press('tree-probe-narrow');
  await press('tree-duel');
  await duel(page, 'strike');
  await press(`tree-column-${ROD[NARROW.block & 3]}`);
  await press(`tree-row-${(NARROW.block >> 2) + 1}`);
  await press('tree-drop');
  await duel(page, 'lost');
  await press('tree-keep', 'End');
  await press('tree-duel');
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 15_000 });
  await press('next-act-btn');
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'build');
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await press('tree-cut-1');
  await press('tree-judge-net');
  await press('tree-depth', 'ArrowRight');
  await expect(page.getByTestId('tree-depth')).toHaveValue('5');
  await press('submit-grade-btn');
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过', { timeout: 20_000 });
  await expectNoErrors(guards);
});

test('demonstrations finish every act and stay out of own work', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/tree/build');
  await page.getByTestId('tree-depth').fill('2');
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 40_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('演示走完了', { timeout: 20_000 });
  await page.getByRole('button', { name: '返回我的进度' }).click();
  await expect(page.getByTestId('tree-depth')).toHaveValue('2');
  for (const act of ['play', 'inspect']) {
    await page.getByTestId(`app-act-${act}`).click();
    await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', act);
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-4').click();
    await expect(page.getByTestId('app-act-done')).toContainText('演示走完了', { timeout: 60_000 });
  }
  await expectNoErrors(guards);
});

test('each act passes the accessibility audit', async ({ page }) => {
  test.setTimeout(90_000);
  for (const [act, probe] of [['play', ''], ['inspect', ''], ['inspect', 'force'], ['inspect', 'narrow'], ['build', '']]) {
    await openApp(page, `#/app/tree/${act}`);
    if (probe) await page.getByTestId(`tree-probe-${probe}`).click();
    if (act === 'play') {
      await drop(page, 5);
      await expect(page.getByTestId('tree-nodes')).toBeVisible({ timeout: 15_000 });
    }
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${act} ${probe}`).toEqual([]);
  }
});
