import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { digitalClip, measuredToneClip, mixClip, originalClip, type Clip } from '../../src/apps/sound/engine/render.ts';
import { comb, noiseAt } from '../../src/apps/sound/engine/pcm.ts';
import { curveOf, tone } from '../../src/apps/sound/engine/wave.ts';
import { attachErrorGuards, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

type Tapped = Window & { sounds: { data: number[]; gain: number }[]; asked: number };
/** Keeps a copy of every recording-sized buffer the page really starts. */
const tapLoudspeaker = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as Tapped;
    w.sounds = [];
    w.asked = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: []) {
      if (this.buffer && this.buffer.sampleRate === 48_000 && this.buffer.duration > 0.9) w.sounds.push({ data: Array.from(this.buffer.getChannelData(0)), gain: 0 });
      return start.apply(this, args);
    };
  });
const lastSound = (page: Page) => page.evaluate(() => (window as unknown as Tapped).sounds.at(-1)?.data ?? []);
const count = (page: Page) => page.evaluate(() => (window as unknown as Tapped).sounds.length);
async function expectPlayed(page: Page, clip: Clip) {
  const got = await lastSound(page), want = clip.data[0];
  expect(got.length).toBe(want.length);
  let gap = 0;
  for (let i = 0; i < want.length; i += 1) gap = Math.max(gap, Math.abs(got[i] - want[i]));
  expect(gap).toBeLessThan(1e-6);
}
const panel = (page: Page) => page.getByTestId('sound-panel');
const quiet = (page: Page) => expect(panel(page)).toHaveAttribute('data-listen', 'no', { timeout: 8000 });
const settled = async (page: Page) => {
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await expectCanvasPainted(page, '.level-stage canvas');
  await page.waitForTimeout(900);
};
const drag = async (page: Page, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number]) => {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 10 });
  await page.mouse.up();
};

test('the whole studio from the strip: what is played is what the engine computed', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await tapLoudspeaker(page);
  await openApp(page, '#/app/sound/play');
  await expectCanvasPainted(page, '.level-stage canvas');
  await expectZeroOuterScroll(page);

  await page.getByTestId('sound-record').click();
  await expect(panel(page)).toHaveAttribute('data-taped', 'true', { timeout: 9000 });
  await expect(page.getByTestId('sound-codes')).toContainText(Array.from(comb(curveOf(tone('voice')), 16, 3)).join('，'));
  await page.getByTestId('sound-original').click();
  await expect.poll(() => count(page)).toBe(1);
  await expectPlayed(page, originalClip(tone('voice')));
  await quiet(page);
  await page.getByTestId('sound-digital').click();
  await expect.poll(() => count(page)).toBe(2);
  await expectPlayed(page, digitalClip(tone('voice'), 4000, 3));
  await quiet(page);
  await expect(page.getByTestId('app-act-done')).toHaveCount(0);
  // a fader plays the new setting by itself
  await page.getByTestId('sound-bits').fill('4');
  await expect.poll(() => count(page)).toBe(3);
  await expectPlayed(page, digitalClip(tone('voice'), 4000, 6));
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 8000 });

  await page.getByTestId('next-act-btn').click();
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'inspect');
  await page.getByTestId('sound-bar-2000').click();
  await quiet(page);
  await page.getByTestId('sound-reveal').click();
  await expect(page.getByTestId('sound-folded')).toContainText('1,000', { timeout: 9000 });
  await expect.poll(() => count(page)).toBe(5);
  await expectPlayed(page, measuredToneClip(3000, 4000));
  await page.getByTestId('sound-probe-noise').click();
  await page.getByTestId('sound-guess-left').fill('1');
  await page.getByTestId('sound-reveal').click();
  await expect(page.getByTestId('sound-db')).toContainText('31.2');
  await expect(page.getByTestId('sound-db')).toContainText('31.9');
  await quiet(page);
  await page.getByTestId('sound-probe-mix').click();
  await page.getByTestId('sound-level-a').fill('3');
  await page.getByTestId('sound-level-b').fill('3');
  await expect(page.getByTestId('sound-over')).toHaveAttribute('data-over', '1425');
  await page.waitForTimeout(400);
  await expectPlayed(page, mixClip(3, 3, 'wrap'));
  await quiet(page);
  await page.getByTestId('sound-mode-clip').click();
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 8000 });

  // one addition of this very mix, down to the gates
  await page.getByTestId('trace-btn').click();
  const trace = page.getByTestId('trace-down');
  await expect(trace).toContainText('低音推子');
  const next = page.getByTestId('trace-next');
  // multiply, hand over, eleven instructions, hand over
  for (let i = 0; i < 13; i += 1) await next.click();
  await expect(page.getByTestId('trace-check')).toHaveAttribute('data-same', 'true');
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);

  await page.getByTestId('next-act-btn').click();
  // greed first
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('太大了：要 384,000 字节');
  await page.getByTestId('sound-choose-rate').fill('1');
  await page.getByTestId('sound-channels-1').click();
  await page.getByTestId('sound-choose-half').click();
  await page.getByTestId('sound-choose-bits').fill('4');
  await page.getByTestId('sound-trial').click();
  await expect(page.getByTestId('sound-report')).toContainText('5,200 赫兹变成了 2,800 赫兹');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('铃声折回来');
  // the end of the sound does not take the verdict away
  await page.waitForTimeout(2600);
  await expect(page.getByTestId('app-page')).toContainText('铃声折回来');
  await page.getByTestId('sound-choose-rate').fill('2');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过');
  await expectNoErrors(guards);
});

test('the first two acts with the pointer in the scene alone', async ({ page }) => {
  test.setTimeout(120_000);
  const guards = attachErrorGuards(page);
  await tapLoudspeaker(page);
  await openApp(page, '#/app/sound/play');
  await settled(page);
  // pull the string, press the keys, push the fader
  await drag(page, [640, 250], [560, 400]);
  await expect(panel(page)).toHaveAttribute('data-source', 'own');
  await page.mouse.click(1200, 635);
  await expect(panel(page)).toHaveAttribute('data-sweeping', 'string');
  await expect(panel(page)).toHaveAttribute('data-taped', 'true', { timeout: 9000 });
  await page.mouse.click(1228, 685);
  await expect(panel(page)).toHaveAttribute('data-listen', 'original');
  await quiet(page);
  await page.mouse.click(1260, 748);
  await expect(panel(page)).toHaveAttribute('data-listen', 'digital');
  await quiet(page);
  await drag(page, [410, 765], [437, 690]);
  await expect(page.getByTestId('sound-rate')).not.toHaveValue('2');
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 8000 });

  await page.getByTestId('next-act-btn').click();
  await settled(page);
  await page.mouse.click(675, 720);
  await expect(page.getByTestId('sound-bar-1500')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(1233, 690);
  await expect(page.getByTestId('sound-folded')).toContainText('1,000', { timeout: 9000 });
  await page.mouse.click(655, 103);
  await settled(page);
  await drag(page, [640, 460], [640, 405]);
  await expect(page.getByTestId('sound-guess-left')).toHaveValue('3');
  await page.mouse.click(1175, 690);
  await expect(page.getByTestId('sound-db')).toBeVisible();
  await page.mouse.click(650, 760);
  await expect(page.getByTestId('sound-db')).toContainText(noiseAt(8).db.toFixed(1));
  await page.mouse.click(880, 103);
  await settled(page);
  await drag(page, [396, 722], [425, 640]);
  await drag(page, [737, 722], [737, 640]);
  await expect(page.getByTestId('sound-over')).toHaveAttribute('data-over', '1425');
  await quiet(page);
  await page.mouse.click(1265, 640);
  await expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 8000 });
  await expectNoErrors(guards);
});

test('the curve of the slide, chosen in the scene, reads as the numbers of the slide', async ({ page }) => {
  test.setTimeout(60_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/sound/play');
  await settled(page);
  await page.mouse.click(995, 690);
  await expect(panel(page)).toHaveAttribute('data-source', 'slide');
  await expect(page.getByTestId('sound-tone-slide')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('sound-record').click();
  await expect(panel(page)).toHaveAttribute('data-taped', 'true', { timeout: 9000 });
  await expect(page.getByTestId('sound-codes')).toContainText('8 次：0，3，4，3，4，6，8，6');
  await page.getByTestId('sound-bits').fill('2');
  await expect(page.getByTestId('sound-codes')).toContainText('8 次：0，2，2，2，2，3，4，3');
  await expect(page.getByTestId('sound-slide')).toContainText('这叫量化');
  await expectNoErrors(guards);
});

test('the commission with the pointer in the scene alone', async ({ page }) => {
  test.setTimeout(60_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/sound/build');
  await settled(page);
  // the room answers as soon as it stands, however long that takes on a busy machine
  await expect(async () => {
    await page.mouse.click(1140, 640);
    await expect(page.getByTestId('sound-choose-half')).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 15_000 });
  await page.mouse.click(1325, 688);
  await expect(page.getByTestId('sound-choose-half')).toHaveAttribute('aria-pressed', 'true');
  await drag(page, [402, 685], [370, 752]);
  await expect(page.getByTestId('sound-choose-rate')).toHaveValue('2');
  await drag(page, [741, 685], [742, 704]);
  await expect(page.getByTestId('sound-choose-bits')).toHaveValue('4');
  await page.mouse.click(1195, 750);
  await expect(page.getByTestId('sound-report')).toContainText('实际 36,000 字节');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过');
  // the journey goes on from here
  await page.getByTestId('next-stop-btn').click();
  await expect(page.locator('[data-testid=app-page][data-app=sound]')).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 5000 });
  await expectNoErrors(guards);
});

test('mute and leaving stop the sound, the microphone is asked for once and only on request', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await tapLoudspeaker(page);
  await page.addInitScript(() => {
    const w = window as unknown as Tapped & { refuse: boolean; tracks: MediaStreamTrack[] };
    w.refuse = true;
    w.tracks = [];
    // a stand-in for the device, not for the page: an endless hum on a real media stream
    navigator.mediaDevices.getUserMedia = async () => {
      w.asked += 1;
      if (w.refuse) throw new DOMException('no', 'NotAllowedError');
      const ctx = new AudioContext(), hum = ctx.createOscillator(), out = ctx.createMediaStreamDestination();
      hum.frequency.value = 440;
      hum.connect(out);
      hum.start();
      w.tracks.push(...out.stream.getTracks());
      return out.stream;
    };
  });
  const asked = () => page.evaluate(() => (window as unknown as Tapped).asked);
  await openApp(page, '#/app/sound/play');
  await page.getByTestId('sound-mic').click();
  await expect(page.getByTestId('sound-mic-note')).toContainText('不保存，也不上传');
  expect(await asked()).toBe(0);
  await page.getByTestId('sound-mic-go').click();
  await expect(page.getByTestId('sound-mic-failed')).toContainText('没有得到话筒的许可');
  await page.getByTestId('sound-mic-close').click();
  // refused, and everything still works
  await page.getByTestId('sound-original').click();
  await expect.poll(() => count(page)).toBe(1);
  await quiet(page);

  await page.evaluate(() => ((window as unknown as { refuse: boolean }).refuse = false));
  await page.getByTestId('sound-mic').click();
  await page.getByTestId('sound-mic-go').click();
  await expect(panel(page)).toHaveAttribute('data-source', 'mic', { timeout: 12_000 });
  expect(await asked()).toBe(2);
  expect(await page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.every((t) => t.readyState === 'ended'))).toBe(true);
  await page.getByTestId('sound-original').click();
  await expect.poll(() => count(page)).toBe(2);
  expect((await lastSound(page)).length).toBe(96_000);
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  expect(stored).not.toContain('spoken');
  expect(stored).not.toContain('"mic"');

  // hidden: silent at once
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(panel(page)).toHaveAttribute('data-listen', 'no', { timeout: 500 });
  await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }));

  // muted: the picture runs, no samples leave
  await page.getByRole('button', { name: /声音|静音/ }).first().click();
  await expect(page.getByTestId('sound-muted')).toBeVisible();
  await page.getByTestId('sound-original').click();
  await expect(panel(page)).toHaveAttribute('data-listen', 'original');
  await quiet(page);
  expect(await count(page)).toBe(2);
  await expectNoErrors(guards);
});

test('demonstrations finish every act and stay out of own work', async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page, '#/app/sound/build');
  await page.getByTestId('sound-choose-rate').fill('0');
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 30_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('演示走完了');
  await page.getByRole('button', { name: '返回我的进度' }).click();
  await expect(page.getByTestId('sound-choose-rate')).toHaveValue('0');
  for (const act of ['play', 'inspect']) {
    await page.getByTestId(`app-act-${act}`).click();
    await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', act);
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-4').click();
    await expect(page.getByTestId('app-act-done')).toContainText('演示走完了', { timeout: 40_000 });
  }
});

test('each act passes the accessibility audit', async ({ page }) => {
  test.setTimeout(60_000);
  for (const [act, probe] of [['play', ''], ['inspect', ''], ['inspect', 'noise'], ['inspect', 'mix'], ['build', '']]) {
    await openApp(page, `#/app/sound/${act}`);
    if (probe) await page.getByTestId(`sound-probe-${probe}`).click();
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${act} ${probe}`).toEqual([]);
  }
});
