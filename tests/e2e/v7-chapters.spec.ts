import { expect, test } from '@playwright/test';
import { journeyChapters, stopAfter } from '../../src/platform/journeys.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, skipIntro, useLocalChrome } from './helpers.ts';

useLocalChrome();

/** With CHAPTER_SHOTS=<dir> every act and every closing scene is photographed for a look by eye. */
const SHOTS = process.env.CHAPTER_SHOTS;

test.describe.configure({ mode: 'parallel' });

for (const chapter of journeyChapters) {
  test(`chapter ${chapter.id} plays through its ${chapter.stepIds.length} acts on one canvas and leads on`, async ({ page }) => {
    test.setTimeout(60_000 + chapter.stepIds.length * 60_000);
    const guards = attachErrorGuards(page);
    const shot = (name: string) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : undefined);
    await openApp(page, `#/w/${chapter.world}/${chapter.id}`, { key: V2_KEY, value: demoWorkspace() }, 'scene');
    await expectCanvasPainted(page, '.level-stage canvas');
    const surface = (await page.locator('.stage canvas').elementHandle())!;
    await page.evaluate(() => ((window as unknown as { sameLoad: boolean }).sameLoad = true));

    for (const [i, id] of chapter.stepIds.entries()) {
      await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', id, { timeout: 15_000 });
      await skipIntro(page);
      await page.getByTestId('auto-solve-btn').click();
      await page.getByTestId('auto-solve-speed-4').click();
      await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 45_000 });
      await shot(`${chapter.id}-${i + 1}-${id}`);
      await page.getByTestId('submit-grade-btn').click();
      await expect(page.getByTestId('payoff')).toContainText('演示验证通过', { timeout: 15_000 });
      if (i < chapter.stepIds.length - 1) await page.getByTestId('next-lesson-btn').click();
    }

    if (SHOTS) await page.waitForTimeout(4500);
    await shot(`${chapter.id}-closing`);
    expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas')), 'one canvas from first act to last').toBe(true);
    // a demonstration is not the player's own work
    await expect(page.getByTestId('topbar-progress-badge')).toContainText('大关 0/25');
    await expect(page.getByTestId('payoff')).toContainText(chapter.story!.leaves);

    const stop = stopAfter(chapter.id);
    await page.getByTestId('next-lesson-btn').click();
    if (!stop) await expect(page.getByTestId('atlas-page')).toBeVisible({ timeout: 15_000 });
    else if (stop.route.name === 'level') await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', stop.route.lessonId, { timeout: 15_000 });
    else await expect(page).toHaveURL(/#\/(app|play)\//, { timeout: 15_000 });
    expect(await page.evaluate(() => (window as unknown as { sameLoad?: boolean }).sameLoad), 'no page load on the way').toBe(true);
    await expectNoErrors(guards);
  });
}
