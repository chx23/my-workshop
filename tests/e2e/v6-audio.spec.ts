import { expect, test } from '@playwright/test';
import { attachErrorGuards, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

test('music and effects keep independent zeroes through mute and a reload', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page);
  const settings = page.getByTestId('settings-menu-btn');
  const music = page.getByTestId('music-volume');
  const effects = page.getByTestId('effects-volume');
  await settings.click();
  await music.press('Home');
  await effects.press('End');
  await page.getByTestId('sound-toggle-btn').click();
  await page.reload();
  await expect(page.getByTestId('sound-toggle-btn')).toHaveAttribute('aria-pressed', 'false');
  await settings.click();
  await expect(music).toHaveValue('0');
  await expect(effects).toHaveValue('100');
  await page.getByTestId('sound-toggle-btn').click();
  await settings.click();
  await expect(music).toHaveValue('0');
  await expect(effects).toHaveValue('100');
  await effects.press('Home');
  await music.press('End');
  await page.reload();
  await settings.click();
  await expect(music).toHaveValue('100');
  await expect(effects).toHaveValue('0');
  await expectNoErrors(guards);
});

test('the real master plays music after a gesture and fades to silence independently of the keys', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await page.addInitScript(() => {
    // Tap, do not substitute, the stream going to the hardware destination.
    const wire = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (this: AudioNode, dest: AudioNode | AudioParam, ...ports: number[]) {
      if (dest === this.context.destination) {
        const meter = this.context.createAnalyser();
        Reflect.apply(wire, this, [meter]);
        const samples = new Float32Array(meter.fftSize);
        Object.assign(window, {
          peak() {
            meter.getFloatTimeDomainData(samples);
            return samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
          },
        });
      }
      return Reflect.apply(wire, this, [dest, ...ports]);
    } as AudioNode['connect'];
  });
  await openApp(page);
  const peak = () => page.evaluate(() => (window as unknown as { peak?: () => number }).peak?.() ?? 0);
  expect(await peak()).toBe(0);
  await page.getByTestId('settings-menu-btn').click();
  await page.getByTestId('effects-volume').press('Home');
  await page.waitForTimeout(350);
  await expect.poll(peak).toBeGreaterThan(.001);
  await page.getByTestId('music-volume').press('Home');
  await expect.poll(peak).toBeLessThan(.00005);
  await page.getByTestId('music-volume').press('End');
  await expect.poll(peak).toBeGreaterThan(.001);
  await page.getByTestId('sound-toggle-btn').click();
  await expect.poll(peak).toBeLessThan(.001);
  await expectNoErrors(guards);
});
