import { expect, test, type Page } from '@playwright/test';
import { GUIDE_SEEN, V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const seed = (page: Page, seen: string) =>
  page.addInitScript(([key, value, prefs]) => {
    localStorage.setItem(key, value);
    localStorage.setItem('cs-workshop:prefs:v1', prefs);
  }, [V2_KEY, JSON.stringify(demoWorkspace({ quality: 'high', introsSeen: { [seen]: true } })), JSON.stringify(GUIDE_SEEN)] as const);

/** How much fine detail the picture holds: the mean step between neighbouring pixels of the middle of the stage. */
async function detail(page: Page): Promise<number> {
  const shot = await page.screenshot({ clip: { x: 420, y: 240, width: 560, height: 520 }, scale: 'css' });
  return page.evaluate(async (src) => {
    const bitmap = await createImageBitmap(await (await fetch(src)).blob());
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    c.drawImage(bitmap, 0, 0);
    const { data, width } = c.getImageData(0, 0, bitmap.width, bitmap.height);
    let sum = 0;
    for (let i = 0; i < data.length - width * 4 - 4; i += 4) sum += Math.abs(data[i + 1] - data[i + 5]) + Math.abs(data[i + 1] - data[i + 1 + width * 4]);
    return sum / (data.length / 4);
  }, 'data:image/png;base64,' + shot.toString('base64'));
}

test('the fine tier keeps its picture sharp while the shaders of later rooms are prepared', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await seed(page, 'L04');
  await page.goto('/?quality=high#/w/logic/L04');
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'L04');
  await page.waitForTimeout(1200);
  const early = await detail(page);
  expect(early).toBeGreaterThan(2);
  // the preparation starts after about a hundred frames and is over within a second
  await page.waitForTimeout(4500);
  expect(await detail(page)).toBeGreaterThan(early * 0.8);
  await expectNoErrors(guards);
});

test('leaving covers the stage until the next place is ready, and never for longer', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await seed(page, 'D01');
  await page.goto('/?quality=high#/w/bits');
  await expect(page.getByTestId('world-page')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const log: string[] = [];
    new MutationObserver(() => log.push(document.documentElement.dataset.stage ?? 'open')).observe(document.documentElement, { attributes: true, attributeFilter: ['data-stage'] });
    Object.assign(window, { cover: log });
  });
  await page.getByTestId('rail-lesson-D01').click();
  await expect(page.getByTestId('level-page')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { cover: string[] }).cover)).toEqual(['covered', 'open']);
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  // Back has no departure of its own: it is covered all the same
  await page.goBack();
  await expect(page.getByTestId('world-page')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { cover: string[] }).cover)).toEqual(['covered', 'open', 'covered', 'open']);
  await expectNoErrors(guards);
});

test('nothing of the next place is drawn before its shaders are ready', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await seed(page, 'D01');
  // A shader first used in the same breath as it is linked holds the page up until the driver is done with it.
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const { linkProgram, getProgramInfoLog, shaderSource, attachShader } = gl;
    const lit = new WeakSet<object>();
    const linked = new WeakMap<object, number>();
    const hasty: number[] = [];
    let ready = 0;
    Object.assign(window, { shaders: () => ({ hasty: hasty.length, ready }), shadersFrom: () => void ((hasty.length = 0), (ready = 0)) });
    gl.shaderSource = function (shader, text) {
      // the materials of a room, lit by its studio; not shadows, effects or the cover itself
      if (text.includes('#define USE_ENVMAP')) lit.add(shader);
      return shaderSource.call(this, shader, text);
    };
    gl.attachShader = function (program, shader) {
      if (lit.has(shader)) lit.add(program);
      return attachShader.call(this, program, shader);
    };
    gl.linkProgram = function (program) {
      linked.set(program, performance.now());
      return linkProgram.call(this, program);
    };
    gl.getProgramInfoLog = function (program) {
      if (lit.has(program)) {
        const since = performance.now() - linked.get(program)!;
        if (since < 5) hasty.push(since);
        else ready += 1;
      }
      return getProgramInfoLog.call(this, program);
    };
  });
  await page.goto('/?quality=high#/');
  await expect(page.getByTestId('open-atlas')).toBeVisible();
  await page.waitForTimeout(3000);
  await page.evaluate(() => (window as unknown as { shadersFrom: () => void }).shadersFrom());
  await page.getByTestId('open-atlas').click();
  await expect(page.getByTestId('atlas-page')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-stage', 'covered');
  await page.waitForTimeout(1500);
  const { hasty, ready } = await page.evaluate(() => (window as unknown as { shaders: () => { hasty: number; ready: number } }).shaders());
  expect(hasty).toBe(0);
  expect(ready, 'the table brings materials of its own').toBeGreaterThan(1);
  await expectNoErrors(guards);
});

test('the keepsake of one chapter is carried in sight to the bench of the next', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/w/bits/D03', { key: V2_KEY, value: demoWorkspace({ introsSeen: { D03: true, D04: true } }) });
  await expectCanvasPainted(page, '.level-stage canvas');
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 60_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toBeVisible();
  // made ready while the card is read
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.stage canvas')!;
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    new MutationObserver(() => seen.push(`${canvas.dataset.carrying ?? 'none'} ${location.hash}`)).observe(canvas, { attributeFilter: ['data-carrying'] });
  });
  await page.getByTestId('next-lesson-btn').click();
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D04');
  await expect.poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(['held #/w/bits/D03', 'down #/w/bits/D04', 'none #/w/bits/D04']);
  await expectNoErrors(guards);
});
