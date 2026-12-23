import { expect, test } from '@playwright/test';
import {
  V1_KEY,
  V2_KEY,
  attachErrorGuards,
  demoWorkspace,
  expectCanvasPainted,
  expectNoErrors,
  expectZeroOuterScroll,
  openApp, enterWorld } from './helpers.ts';
import { useLocalChrome } from './helpers.ts';

useLocalChrome();

test.describe('v3 shell', () => {
  test('the hall renders the console and eight exhibits, the journey map lists all eight worlds', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page);
    await expect(page.getByTestId('map-page')).toBeVisible();
    await expectCanvasPainted(page);
    for (const id of ['console', 'sound', 'video', 'boot', 'disk', 'arm', 'tree', 'lock']) {
      await expect(page.getByTestId(`exhibit-${id}`)).toBeVisible();
    }
    await expect(page.getByTestId('topbar-progress-badge')).toContainText('检查点 0/73');
    await expectZeroOuterScroll(page);
    await page.getByTestId('open-atlas').click();
    await expect(page).toHaveURL(/#\/atlas$/);
    await expectCanvasPainted(page);
    for (const id of ['bits', 'logic', 'cpu', 'compiler', 'os', 'algo', 'ai', 'theory']) {
      if (id === 'bits') await page.getByTestId('atlas-list').click();
      await page.getByTestId(`directory-world-${id}`).click();
      await expect(page.getByTestId(`world-link-${id}`)).toBeVisible();
    }
    await page.getByTestId('directory-close').click();
    await page.getByTestId('atlas-table').click();
    await expect(page.getByTestId('home-overall-progress')).toContainText('0 / 73');
    await expectZeroOuterScroll(page);
    await expectNoErrors(guards);
  });

  test('the main button of the journey map starts at the very first lesson', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('open-atlas').click();
    await page.getByTestId('placard-go').click();
    await expect(page).toHaveURL(/#\/w\/bits\/D01$/);
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D01');
  });

  test('world page lists lessons, deep links work and Back returns', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page, '#/', { key: V2_KEY, value: demoWorkspace() });
    await page.getByTestId('open-atlas').click();
    await enterWorld(page, 'cpu');
    await expect(page).toHaveURL(/#\/w\/cpu$/);
    await expect(page.getByTestId('world-page')).toBeVisible();
    await expect(page.getByTestId('lesson-rail-cpu').locator('[data-testid^="rail-lesson-"]')).toHaveCount(13);
    await expectCanvasPainted(page);
    await expectZeroOuterScroll(page);

    await page.getByTestId('rail-lesson-R04').click();
    await expect(page).toHaveURL(/#\/w\/cpu\/R04$/);
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'R04');
    await page.goBack();
    await expect(page.getByTestId('world-page')).toBeVisible();
    await page.goForward();
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'R04');
    await expectNoErrors(guards);
  });

  test('guided mode guards deep links to locked lessons', async ({ page }) => {
    await openApp(page, '#/w/cpu/R04');
    await expect(page.getByTestId('level-locked')).toBeVisible();
    await expect(page.getByTestId('missing-prerequisites')).toContainText('R03');
    await page.getByTestId('go-prerequisite-btn').click();
    await expect(page).toHaveURL(/#\/w\/cpu\/R03$/);
    await page.goBack();
    await page.getByTestId('unlock-all-btn').click();
    await expect(page.getByTestId('level-locked')).toHaveCount(0);
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'R04');
  });

  test('a v1 save is migrated: completions survive and the badge counts them', async ({ page }) => {
    await openApp(page, '#/', {
      key: V1_KEY,
      value: {
        version: 1,
        updatedAt: '2026-11-01T00:00:00.000Z',
        theme: 'dark',
        unlockMode: 'guided',
        activeView: 'risc',
        activeLessons: { logic: 'L03', risc: 'R02' },
        completions: {
          L01: { lessonId: 'L01', completedAt: '2026-11-01T00:00:00.000Z', origin: 'user', hintsUsed: 0 },
          R01: { lessonId: 'R01', completedAt: '2026-11-02T00:00:00.000Z', origin: 'auto', hintsUsed: 1 },
        },
        drafts: {},
        customLibraries: {},
      },
    });
    await expect(page.getByTestId('topbar-progress-badge')).toContainText('检查点 2/73');
    await page.waitForFunction((key) => {
      const raw = localStorage.getItem(key);
      return raw !== null && JSON.parse(raw).version === 2;
    }, V2_KEY);
  });

  test('settings: export downloads JSON, reset asks for confirmation', async ({ page }) => {
    await openApp(page, '#/', {
      key: V2_KEY,
      value: demoWorkspace({ completions: { D01: { lessonId: 'D01', completedAt: '2026-12-01T00:00:00.000Z', origin: 'user', hintsUsed: 0 } } }),
    });
    await expect(page.getByTestId('topbar-progress-badge')).toContainText('检查点 1/73');
    await page.getByTestId('settings-menu-btn').click();
    const download = page.waitForEvent('download');
    await page.getByTestId('export-json-btn').click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.json$/);

    await page.getByTestId('settings-menu-btn').click();
    await page.getByTestId('reset-progress-btn').click();
    await page.getByTestId('cancel-reset-btn').click();
    await expect(page.getByTestId('topbar-progress-badge')).toContainText('检查点 1/73');
    await page.getByTestId('settings-menu-btn').click();
    await page.getByTestId('reset-progress-btn').click();
    await page.getByTestId('confirm-reset-btn').click();
    await expect(page.getByTestId('topbar-progress-badge')).toContainText('检查点 0/73');
  });

  for (const size of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
  ]) {
    test(`zero outer scroll at ${size.width}x${size.height} on map, world and level`, async ({ page }) => {
      await page.setViewportSize(size);
      await openApp(page, '#/', { key: V2_KEY, value: demoWorkspace({ introsSeen: { R04: true } }) });
      await expectZeroOuterScroll(page);
      await page.goto(`/?quality=low#/w/cpu`);
      await expect(page.getByTestId('world-page')).toBeVisible();
      await expectZeroOuterScroll(page);
      await page.goto(`/?quality=low#/w/cpu/R04`);
      await expect(page.getByTestId('asm-workbench')).toBeVisible();
      await expectZeroOuterScroll(page);
    });
  }
});
