import { expect, test } from '@playwright/test';
import { ALL_LESSONS, ALL_SANDBOXES, getLevelLoader } from '../../src/platform/catalog.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

/** Every lesson that has a level module registered (the rest still show the under-construction stage). */
const BUILT = [...ALL_LESSONS, ...ALL_SANDBOXES].filter((l) => getLevelLoader(l.id));
const introsSeen = Object.fromEntries(BUILT.map((l) => [l.id, true]));

test.describe('every built level boots', () => {
  for (const lesson of BUILT) {
    test(`${lesson.world}/${lesson.id} renders its stage and panel without errors`, async ({ page }) => {
      const guards = attachErrorGuards(page);
      await openApp(page, `#/w/${lesson.world}/${lesson.id}`, { key: V2_KEY, value: demoWorkspace({ introsSeen }) });
      const level = page.getByTestId('level-page');
      await expect(level).toHaveAttribute('data-lesson', lesson.id);
      await expect(level).not.toHaveAttribute('data-placeholder', /.+/);
      await expect(level).toHaveAttribute('data-phase', 'play');
      await expect(page.locator('.level-dock > *').first()).toBeVisible();
      await expectCanvasPainted(page, '.level-stage canvas');
      await expectZeroOuterScroll(page);
      if (lesson.kind === 'lesson') await expect(page.getByTestId('submit-grade-btn')).toBeEnabled();
      await expectNoErrors(guards);
    });
  }
});
