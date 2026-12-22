import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { packClip, planOf, showClip, travelOrder } from '../../src/apps/video/engine/clip.ts';
import { deliver, ONE_WAY } from '../../src/apps/video/engine/job.ts';
import { changed, CUT } from '../../src/apps/video/engine/movie.ts';
import { attachErrorGuards, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const SLIDE = 'IBBPBBPBBIBBP';
const panel = (page: Page) => page.getByTestId('video-panel');
const done = (page: Page) => page.getByTestId('app-act-done');
const still = (page: Page) => expect(panel(page)).toHaveAttribute('data-running', 'false', { timeout: 12_000 });
const settled = async (page: Page) => {
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await expectCanvasPainted(page, '.level-stage canvas');
};
const drag = async (page: Page, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number]) => {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 6 });
  await page.mouse.move(x1, y1, { steps: 6 });
  await page.mouse.up();
};
/** Where the pictures of the two light tables are on a page of 1440 × 900. */
const short = [155, 262, 360, 452, 545, 635, 722, 811, 900, 990, 1080, 1175, 1280].map((x) => [x, 510] as const);
const long = [130, 183, 235, 285, 338, 390, 440, 487, 534, 580, 627, 672, 720, 766, 812, 860, 907, 952, 1000, 1048, 1098, 1148, 1200, 1254, 1305].map((x) => [x, 512] as const);
/** The picture on the screen as grey values, taken from the page itself. */
async function screen(page: Page): Promise<number[]> {
  const shot = (await page.screenshot({ clip: { x: 455, y: 110, width: 370, height: 280 } })).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = document.createElement('canvas');
    c.width = 74;
    c.height = 56;
    const g = c.getContext('2d')!;
    g.drawImage(image, 0, 0, 74, 56);
    return Array.from(g.getImageData(0, 0, 74, 56).data).filter((_, i) => i % 4 === 1);
  }, shot);
}
/** Share of the screen that looks clearly different. */
const apart = (a: readonly number[], b: readonly number[]) => a.filter((v, i) => Math.abs(v - b[i]) > 24).length / a.length;

test('all three acts from the keyboard, with the numbers of the engine', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  const key = async (id: string, ...keys: string[]) => {
    await page.getByTestId(id).focus({ timeout: 10_000 });
    for (const k of keys) await page.keyboard.press(k);
  };
  const times = (k: string, n: number) => Array.from({ length: n }, () => k);
  await openApp(page, '#/app/video/play');
  await settled(page);
  await expectZeroOuterScroll(page);
  await key('video-pull', 'End');
  await expect(page.getByTestId('video-size')).toContainText('25 张，一共 172,800 字节');
  await key('video-run', 'Enter');
  await expect(panel(page)).toHaveAttribute('data-running', 'true');
  await still(page);
  await key('video-view-less', 'Enter');
  await key('video-at', 'Home', ...times('ArrowRight', 14));
  await expect(panel(page)).toHaveAttribute('data-at', '16');
  await expect(page.getByTestId('video-changed')).toContainText(`${changed(CUT).toLocaleString('en-US')} 个像素`);
  // seen is not answered, and a wrong answer says how little changed there
  await expect(done(page)).toHaveCount(0);
  await key('video-at', 'ArrowRight');
  await key('video-claim', 'Enter');
  await expect(page.getByTestId('video-claim-note')).toHaveText(`这一张只变了 ${Math.round((changed(CUT + 1) / 6912) * 100)}%，再找找。`);
  await expect(done(page)).toHaveCount(0);
  await key('video-at', 'ArrowLeft');
  await expect(page.getByTestId('video-claim-note')).toHaveCount(0);
  await key('video-claim', 'Enter');
  await expect(done(page)).toContainText('这一幕通过');

  await key('next-act-btn', 'Enter');
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'inspect');
  await expect(page.getByTestId('video-reveal')).toBeDisabled();
  await key('video-guess', ...times('ArrowRight', 3));
  await key('video-reveal', 'Enter');
  await expect(page.getByTestId('video-note')).toContainText('只剩 1,225 字节');
  await key('video-at', 'ArrowRight', 'ArrowRight');
  await key('video-kind-B', 'Enter');
  await expect(page.getByTestId('video-probe-kinds')).toContainText('✓');
  await key('video-probe-order', 'Enter');
  await key('video-guess', ...times('ArrowRight', 4));
  await key('video-reveal', 'Enter');
  await still(page);
  await expect(page.getByTestId('video-note')).toContainText(travelOrder(planOf(SLIDE)).map((i) => i + 1).join(', '));
  await key('video-probe-cut', 'Enter');
  await key('video-guess', ...times('ArrowRight', 5));
  await key('video-reveal', 'Enter');
  await still(page);
  await expect(panel(page)).toHaveAttribute('data-wrong', '2,3,4,5,6,7,8,9');
  await expect(done(page)).toHaveCount(0);
  await key('video-at', ...times('ArrowRight', 3));
  await key('video-kind-I', 'Enter');
  await expect(panel(page)).toHaveAttribute('data-wrong', '2,3,4');
  await expect(done(page)).toContainText('这一幕通过');

  // one pixel of the picture on the screen now, down to the gates
  await key('trace-btn', 'Enter');
  const trace = page.getByTestId('trace-down');
  await expect(trace).toContainText('第 5 张是 I 帧');
  await expect(trace).toContainText('正是银幕上这一点的亮度');
  await expect(trace).toContainText('参考画面里的亮度');
  const next = page.getByTestId('trace-next');
  await expect(async () => {
    await next.click({ timeout: 500 });
    await expect(page.getByTestId('trace-check')).toHaveAttribute('data-same', 'true', { timeout: 150 });
  }).toPass({ timeout: 20_000 });
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);

  await key('next-act-btn', 'Enter');
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'build');
  await key('submit-grade-btn', 'Enter');
  await expect(page.getByTestId('app-page')).toContainText(`太大了：${deliver(planOf('I'.repeat(25)), 0).bytes.toLocaleString('en-US')} 字节`);
  // three at a time all the way, the cut included: too large, and the screen says why
  await key('video-at', 'Home', 'ArrowRight');
  for (let i = 0; i < 8; i += 1) {
    await key('video-kind-BBP', 'Enter');
    await key('video-at', 'ArrowRight');
  }
  await key('video-slack', ...times('ArrowRight', 3));
  await expect(panel(page)).toHaveAttribute('data-plan', 'IBBPBBPBBPBBPBBPBBPBBPBBP');
  await key('submit-grade-btn', 'Enter');
  await expect(page.getByTestId('app-page')).toContainText(`第 16 张换了镜头，和前一张几乎没有一处像，存差别反而要 ${deliver(planOf('IBBPBBPBBPBBPBBPBBPBBPBBP'), 4).clip.sizes[15].toLocaleString('en-US')} 字节`);
  // a complete picture at the cut: small enough, but the way to picture 15 is still too long
  await key('video-at', 'Home', ...times('ArrowRight', 15));
  await key('video-kind-I', 'Enter');
  await key('submit-grade-btn', 'Enter');
  await expect(page.getByTestId('app-page')).toContainText('要解 7 张才能看到');
  await key('video-at', 'Home', ...times('ArrowRight', 6));
  await key('video-kind-I', 'Enter');
  await expect(page.getByTestId('video-report')).toHaveAttribute('data-bytes', String(deliver(ONE_WAY, 4).bytes));
  await key('submit-grade-btn', 'Enter');
  await expect(done(page)).toContainText('全部通过');
  await expectNoErrors(guards);
});

test('the first two acts with the pointer in the scene alone: guess, break, repair', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/video/play');
  await settled(page);
  // take the end of the film and walk away with it
  await expect(async () => {
    await drag(page, [1283, 520], [70, 560]);
    await expect(panel(page)).toHaveAttribute('data-out', '25', { timeout: 700 });
  }).toPass({ timeout: 20_000 });
  await page.mouse.click(640, 745);
  await expect(panel(page)).toHaveAttribute('data-running', 'true');
  await still(page);
  await page.mouse.click(1020, 745);
  await expect(panel(page)).toHaveAttribute('data-view', 'less');
  // along the strip with the button held
  await drag(page, [580, 512], [766, 516]);
  await expect(panel(page)).toHaveAttribute('data-at', '14');
  // the key on the desk: this one is it. The first answer is wrong
  await page.mouse.click(1225, 745);
  await expect(page.getByTestId('video-claim-note')).toContainText('再找找');
  await drag(page, [766, 512], [855, 518]);
  await expect(panel(page)).toHaveAttribute('data-at', '16');
  await expect(done(page)).toHaveCount(0);
  await page.mouse.click(1225, 745);
  await expect(done(page)).toContainText('这一幕通过');

  await page.getByTestId('next-act-btn').click();
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'inspect');
  await settled(page);
  await expect(async () => {
    await page.mouse.click(455, 648);
    await expect(page.getByTestId('video-guess')).not.toHaveValue('0', { timeout: 700 });
  }).toPass({ timeout: 20_000 });
  await page.mouse.click(767, 745);
  await expect(page.getByTestId('video-note')).toContainText('只剩 1,225 字节');
  // carry a B to the seventh picture
  await drag(page, [461, 720], short[6]);
  await expect(panel(page)).toHaveAttribute('data-plan', 'IIIPIIBIIIIII');

  await page.getByTestId('video-probe-order').click();
  await page.mouse.click(...short[3]);
  await expect(page.getByTestId('video-guess')).toHaveValue('4');
  await page.mouse.click(767, 745);
  await still(page);
  await page.getByTestId('video-probe-cut').click();
  await page.mouse.click(...short[1]);
  await page.waitForTimeout(700);
  await page.mouse.click(...short[7]);
  await expect(page.getByTestId('video-guess')).toHaveValue('8');
  await page.mouse.click(767, 745);
  await still(page);
  const wrong = showClip(packClip(planOf(SLIDE), 0), [3]).wrong.flatMap((w, i) => (w || i === 3 ? [i + 1] : []));
  await expect(panel(page)).toHaveAttribute('data-wrong', wrong.join());
  await expect(done(page)).toHaveCount(0);
  // the spoiled picture is really on the screen
  await page.mouse.click(...short[7]);
  await expect(panel(page)).toHaveAttribute('data-at', '8');
  await page.waitForTimeout(500);
  const spoilt = await screen(page);
  // scissors on the gap put the piece back
  await drag(page, [575, 725], short[3]);
  await expect(panel(page)).toHaveAttribute('data-wrong', '');
  await page.mouse.click(...short[7]);
  await page.waitForTimeout(500);
  const whole = await screen(page);
  // the engine says how much of picture 8 is clearly wrong; the screen, softened by its light, must show at least half of that
  const clip = packClip(planOf(SLIDE), 0), meant = apart(Array.from(showClip(clip, [3]).pictures[7]), Array.from(clip.frames[7].picture));
  expect(meant).toBeGreaterThan(0.05);
  expect(apart(spoilt, whole)).toBeGreaterThan(meant / 2);
  expect(apart(whole, await screen(page))).toBeLessThan(0.01);
  await expect(done(page)).toHaveCount(0);
  // cut again, and stop the spoiling with a complete picture
  await page.mouse.click(575, 725);
  await page.mouse.click(...short[3]);
  await expect(panel(page)).toHaveAttribute('data-wrong', wrong.join());
  await drag(page, [248, 720], short[4]);
  await expect(panel(page)).toHaveAttribute('data-wrong', '2,3,4');
  await expect(done(page)).toContainText('这一幕通过');
  await expectNoErrors(guards);
});

test('the job with the pointer in the scene alone, refused first', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/video/build');
  await settled(page);
  await expect(async () => {
    await drag(page, [518, 725], long[1]);
    await expect(panel(page)).toHaveAttribute('data-plan', /^IBBPI/, { timeout: 700 });
  }).toPass({ timeout: 20_000 });
  // taken up with a press, three clips go wherever the hand points
  await page.mouse.click(518, 725);
  for (const i of [7, 10, 16, 19, 22]) await page.mouse.click(...long[i]);
  await page.mouse.click(373, 725);
  for (const i of [4, 5, 13, 14]) await page.mouse.click(...long[i]);
  await expect(panel(page)).toHaveAttribute('data-plan', ONE_WAY.join(''));
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('还可以差得再多一点');
  await page.mouse.click(1050, 720);
  await expect(page.getByTestId('video-slack')).toHaveValue('3');
  await expect(page.getByTestId('video-report')).toHaveAttribute('data-bytes', String(deliver(ONE_WAY, 4).bytes));
  await page.getByTestId('submit-grade-btn').click();
  await expect(done(page)).toContainText('全部通过');
  // the work is still there after a walk outside
  await page.getByTestId('next-stop-btn').click();
  await expect(page.locator('[data-testid=app-page][data-app=video]')).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 5000 });
  await openApp(page, '#/app/video/build');
  await settled(page);
  await expect(panel(page)).toHaveAttribute('data-plan', ONE_WAY.join(''));
  await expectNoErrors(guards);
});

test('demonstrations finish every act and stay out of own work', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/video/build');
  await settled(page);
  await page.getByTestId('video-slack').fill('1');
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 40_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(done(page)).toContainText('演示走完了');
  await page.getByRole('button', { name: '返回我的进度' }).click();
  await expect(page.getByTestId('video-slack')).toHaveValue('1');
  for (const act of ['play', 'inspect']) {
    await page.getByTestId(`app-act-${act}`).click();
    await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', act);
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-4').click();
    await expect(done(page)).toContainText('演示走完了', { timeout: 40_000 });
  }
  await expectNoErrors(guards);
});

test('reduced motion: the film still runs, at most three pictures a second', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/app/video/play');
  await settled(page);
  await page.getByTestId('video-pull').fill('9');
  const start = Date.now();
  await page.getByTestId('video-run').click();
  await expect(panel(page)).toHaveAttribute('data-running', 'true');
  await still(page);
  expect(Date.now() - start).toBeGreaterThan(2900);
});

test('each act passes the accessibility audit and leaves the scene most of the page', async ({ page }) => {
  test.setTimeout(90_000);
  for (const [act, probe] of [['play', ''], ['inspect', ''], ['inspect', 'order'], ['inspect', 'cut'], ['build', '']]) {
    await openApp(page, `#/app/video/${act}`);
    if (probe) {
      await page.getByTestId(`video-probe-${probe}`).click();
      await page.getByTestId('video-guess').fill('4');
      await page.getByTestId('video-reveal').click();
      await still(page);
    }
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${act} ${probe}`).toEqual([]);
    const area = await page.evaluate(() => [...document.querySelectorAll('.app-card, [data-testid=video-panel]')].reduce((n, el) => n + el.getBoundingClientRect().width * el.getBoundingClientRect().height, 0) / (innerWidth * innerHeight));
    expect(area).toBeLessThan(0.22);
  }
});
