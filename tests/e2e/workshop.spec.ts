import { existsSync, readFileSync } from 'node:fs';
import { chromium, expect, test, type Locator, type Page } from '@playwright/test';

function resolveFallbackChromeExecutable(): string | undefined {
  if (existsSync(chromium.executablePath())) {
    return undefined;
  }
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter((p): p is string => Boolean(p));

  return candidates.find((candidate) => existsSync(candidate));
}

const fallbackExecutable = resolveFallbackChromeExecutable();
test.use({
  viewport: { width: 1440, height: 900 },
  ...(fallbackExecutable
    ? {
        launchOptions: {
          executablePath: fallbackExecutable,
        },
      }
    : {}),
});

function attachErrorGuards(page: Page): {
  readonly consoleErrors: string[];
  readonly pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
  });

  return { consoleErrors, pageErrors };
}

/**
 * Strictly verifies that the current workbench fits inside a locked `1440x900`
 * fullscreen cockpit with ZERO outer vertical or horizontal page scrolling.
 */
async function expectZeroOuterScroll(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
  }));
  expect(metrics.innerWidth).toBe(1440);
  expect(metrics.innerHeight).toBe(900);
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight + 2);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 2);
}

/**
 * Verifies an element is visible and fully contained inside the `1440x900` viewport.
 */
async function expectInViewport(
  page: Page,
  locator: Locator
): Promise<{ x: number; y: number; width: number; height: number }> {
  await expect(locator).toBeVisible();
  const [box, vp] = await Promise.all([
    locator.boundingBox(),
    page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight })),
  ]);
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(10);
  expect(box!.height).toBeGreaterThan(10);
  expect(box!.x).toBeGreaterThanOrEqual(-2);
  expect(box!.y).toBeGreaterThanOrEqual(-2);
  expect(box!.x + box!.width).toBeLessThanOrEqual(vp.w + 2);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.h + 2);
  return box!;
}

/**
 * Runs Auto-Solve on the active lesson, verifies `0.5x / 1x / 2x` speed buttons
 * (default `1x` with `aria-pressed="true"`) and `Pause / Resume` controls live while
 * maintaining zero outer scroll, switches live to `2x` so playback finishes briskly,
 * and waits for `ready_to_submit`.
 */
async function runAndVerifyPacedAutoSolve(
  page: Page,
  options: {
    readonly testPauseResume?: boolean;
    readonly expectDefaultSpeed1?: boolean;
  } = {}
): Promise<void> {
  const { testPauseResume = true, expectDefaultSpeed1 = true } = options;

  const autoSolveBtn = page.getByTestId('auto-solve-btn');
  await expect(autoSolveBtn).toBeVisible();
  await expect(autoSolveBtn).toBeEnabled();
  await autoSolveBtn.click();

  const autoSolveBar = page.getByTestId('auto-solve-bar');
  await expect(autoSolveBar).toBeVisible();
  await expect(autoSolveBar).toHaveAttribute('data-status', 'running');
  await expect(page.getByTestId('auto-solve-stop-btn')).toBeVisible();

  const speed05 = page.getByTestId('auto-solve-speed-0.5');
  const speed1 = page.getByTestId('auto-solve-speed-1');
  const speed2 = page.getByTestId('auto-solve-speed-2');
  const pauseBtn = page.getByTestId('auto-solve-pause-btn');

  await expect(speed05).toBeVisible();
  await expect(speed1).toBeVisible();
  await expect(speed2).toBeVisible();
  await expect(pauseBtn).toBeVisible();
  await expect(pauseBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(pauseBtn).toHaveAttribute('data-paused', 'false');
  await expect(pauseBtn).toContainText('暂停');

  if (expectDefaultSpeed1) {
    await expect(speed1).toHaveAttribute('aria-pressed', 'true');
    await expect(speed1).toHaveAttribute('data-active', 'true');
    await expect(speed05).toHaveAttribute('aria-pressed', 'false');
    await expect(speed2).toHaveAttribute('aria-pressed', 'false');
  }

  // Expanding the Auto-Solve bar must never introduce outer scrolling
  await expectZeroOuterScroll(page);

  if (testPauseResume) {
    await pauseBtn.click();
    await expect(pauseBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(pauseBtn).toHaveAttribute('data-paused', 'true');
    await expect(pauseBtn).toContainText('继续');
    await expect(autoSolveBar).toHaveAttribute('data-paused', 'true');
    await expectZeroOuterScroll(page);

    // Remain frozen while paused, then resume cleanly
    await page.waitForTimeout(180);
    await expect(autoSolveBar).toHaveAttribute('data-status', 'running');
    await expect(autoSolveBar).toHaveAttribute('data-paused', 'true');

    await pauseBtn.click();
    await expect(pauseBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(pauseBtn).toHaveAttribute('data-paused', 'false');
    await expect(pauseBtn).toContainText('暂停');
    await expect(autoSolveBar).toHaveAttribute('data-paused', 'false');
  }

  // Live speed switch to 2x completes human-paced animation briskly
  await speed2.click();
  await expect(speed2).toHaveAttribute('aria-pressed', 'true');
  await expect(speed2).toHaveAttribute('data-active', 'true');
  await expect(speed1).toHaveAttribute('aria-pressed', 'false');

  await expect(autoSolveBar).toHaveAttribute('data-status', 'ready_to_submit', {
    timeout: 20000,
  });
  await expectZeroOuterScroll(page);
}

test.describe('CS Workshop v2 Zero-Scroll Cockpit & Paced Auto-Solve E2E', () => {
  test('1. Homepage renders in Light Academic Blueprint theme, toggles to Dark Oscilloscope theme, shows refined TopBar & hero, and persists across reload', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await expect(page.getByTestId('track-home')).toBeVisible();

    // Default Light Academic Blueprint theme (#F3F6FA)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('.cw-shell')).toHaveAttribute('data-theme', 'light');
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).toBe('rgb(243, 246, 250)');

    // Refined TopBar segmented nav rail (5 views) & initial 0/34 progress
    const navRail = page.locator('.cw-nav-rail');
    await expect(navRail).toBeVisible();
    await expect(navRail.locator('.cw-nav-tab')).toHaveCount(5);
    for (const tabName of ['总览', '门级电路', 'CS-RISC-16', 'Mini-C 编译', '智能计算']) {
      await expect(navRail.getByRole('button', { name: tabName })).toBeVisible();
    }
    await expect(navRail.getByRole('button', { name: '总览' })).toHaveAttribute(
      'data-active',
      'true'
    );
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');

    // Dual-track hero, telemetry card & both track cards
    await expect(page.getByRole('heading', { level: 1 })).toContainText('CS Workshop');
    await expect(page.getByTestId('hero-primary-cta')).toContainText('进入第一关 L01');
    await expect(page.getByTestId('home-overall-progress')).toContainText('0/34');
    await expect(page.getByTestId('home-origin-breakdown')).toContainText('独立 0');
    await expect(page.getByTestId('home-origin-breakdown')).toContainText('自动 0');
    await expect(page.getByTestId('track-card-computing')).toBeVisible();
    await expect(page.getByTestId('track-card-computing')).toContainText(
      '计算系统：门级 → CS-RISC-16 → Mini-C'
    );
    await expect(page.getByTestId('track-card-neural')).toBeVisible();
    await expect(page.getByTestId('track-card-neural')).toContainText(
      '智能计算：M-P 神经元 → Self-Attention → Mini-GPT'
    );

    // All 4 stage cards & progress badges
    for (const stage of ['logic', 'risc', 'compiler', 'neural']) {
      await expect(page.locator(`[data-stage-card="${stage}"]`)).toBeVisible();
      await expect(page.getByTestId(`stage-progress-${stage}`)).toBeVisible();
    }

    // Toggle to Dark Oscilloscope theme (#0A0F16)
    await page.getByTestId('theme-toggle-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.cw-shell')).toHaveAttribute('data-theme', 'dark');
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(darkBg).toBe('rgb(10, 15, 22)');

    // Reload and confirm Dark Oscilloscope theme & v2 homepage persist cleanly
    await page.reload();
    await expect(page.getByTestId('track-home')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.cw-shell')).toHaveAttribute('data-theme', 'dark');
    const persistedDarkBg = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor
    );
    expect(persistedDarkBg).toBe('rgb(10, 15, 22)');
    await expect(page.getByTestId('track-card-computing')).toBeVisible();
    await expect(page.getByTestId('track-card-neural')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. Guided prerequisite guard, Demo full-unlock toggle, Reset confirmation preserving Dark theme, and Export/Import JSON roundtrip with auto provenance', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await expect(page.getByTestId('track-home')).toBeVisible();

    // Guided mode blocks locked lesson L02 and shows prerequisite warning toast
    await expect(page.getByTestId('unlock-mode-toggle')).toHaveAttribute('data-mode', 'guided');
    await expect(page.getByTestId('demo-mode-banner')).toHaveCount(0);
    await expect(page.getByTestId('lesson-chip-L01')).toHaveAttribute('data-locked', 'false');
    await expect(page.getByTestId('lesson-chip-L02')).toHaveAttribute('data-locked', 'true');
    await expect(page.getByTestId('lesson-chip-L02')).toHaveAttribute('data-state', 'locked');

    await page.getByTestId('lesson-chip-L02').click();
    await expect(page.getByTestId('track-home')).toBeVisible();
    const lockedToast = page.getByTestId('app-toast');
    await expect(lockedToast).toBeVisible();
    await expect(lockedToast).toHaveAttribute('data-kind', 'warning');
    await expect(lockedToast).toContainText('L02');
    await expect(lockedToast).toContainText('L01');

    // Toggle to Demo full-unlock mode and verify banner + unlocked chips
    await page.getByTestId('unlock-mode-toggle').click();
    await expect(page.getByTestId('demo-mode-banner')).toBeVisible();
    await expect(page.getByTestId('demo-mode-banner')).toContainText('演示模式全解锁');
    await expect(page.getByTestId('lesson-chip-L02')).toHaveAttribute('data-locked', 'false');
    await expect(page.getByTestId('lesson-chip-N08')).toHaveAttribute('data-locked', 'false');

    // Switch to Dark theme to verify Reset preserves Dark theme preference
    await page.getByTestId('theme-toggle-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Earn a real 'auto' completion + draft on R01 via Auto-Solve (at 2x) -> Submit
    await page.getByTestId('lesson-chip-R01').click();
    await expect(page.locator('[data-workbench="risc"]')).toBeVisible();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('R01');
    await expectZeroOuterScroll(page);

    await runAndVerifyPacedAutoSolve(page, {
      testPauseResume: false,
      expectDefaultSpeed1: true,
    });
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');

    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'pass');
    await expect(page.getByLabel('判题结果')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('lesson-origin-badge')).toContainText('自动通关');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');

    // Return to homepage and confirm 'auto' completion provenance reflects across metrics & chips
    await page.getByRole('button', { name: '总览' }).click();
    await expect(page.getByTestId('track-home')).toBeVisible();
    await expect(page.getByTestId('stage-progress-risc')).toContainText('1/6');
    await expect(page.getByTestId('home-origin-breakdown')).toContainText('自动 1');
    await expect(page.getByTestId('lesson-chip-R01')).toHaveAttribute('data-state', 'auto');

    // Export workspace JSON and validate downloaded content (including 'auto' completion provenance)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-json-btn').click(),
    ]);
    const exportedPath = await download.path();
    expect(exportedPath).toBeTruthy();
    const exportedText = readFileSync(exportedPath!, 'utf8');
    const exportedJson = JSON.parse(exportedText) as {
      version: number;
      theme: string;
      unlockMode: string;
      completions: Record<string, { origin?: string; lessonId?: string }>;
      drafts: Record<string, { solvedBy?: string }>;
    };
    expect(exportedJson.version).toBe(1);
    expect(exportedJson.theme).toBe('dark');
    expect(exportedJson.unlockMode).toBe('demo');
    expect(exportedJson.completions.R01).toBeDefined();
    expect(exportedJson.completions.R01.origin).toBe('auto');
    expect(exportedJson.drafts['risc:R01']).toBeDefined();
    expect(exportedJson.drafts['risc:R01'].solvedBy).toBe('auto');

    // Open Reset confirmation modal -> Cancel first -> data stays intact
    await page.getByTestId('reset-progress-btn').click();
    await expect(page.getByTestId('reset-confirm-modal')).toBeVisible();
    await page.getByTestId('cancel-reset-btn').click();
    await expect(page.getByTestId('reset-confirm-modal')).toHaveCount(0);
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');

    // Open Reset confirmation modal -> Confirm -> completions & drafts wiped, Dark theme preserved
    await page.getByTestId('reset-progress-btn').click();
    await expect(page.getByTestId('reset-confirm-modal')).toBeVisible();
    await page.getByTestId('confirm-reset-btn').click();
    await expect(page.getByTestId('reset-confirm-modal')).toHaveCount(0);
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');
    await expect(page.getByTestId('stage-progress-risc')).toContainText('0/6');
    await expect(page.getByTestId('home-origin-breakdown')).toContainText('自动 0');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const storedAfterReset = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('cs-workshop:workspace:v1') ?? '{}')
    );
    expect(storedAfterReset.theme).toBe('dark');
    expect(Object.keys(storedAfterReset.completions ?? {})).toHaveLength(0);
    expect(Object.keys(storedAfterReset.drafts ?? {})).toHaveLength(0);

    // Importing malformed JSON is rejected cleanly without mutating state
    await page.getByTestId('import-json-input').setInputFiles({
      name: 'bad-save.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 99, theme: 'light', drafts: [] }), 'utf8'),
    });
    await expect(page.getByTestId('app-toast')).toHaveAttribute('data-kind', 'error');
    await expect(page.getByTestId('app-toast')).toContainText('导入被拒绝');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Re-importing the valid exported JSON restores 'auto' completion provenance, drafts, mode, and Dark theme
    await page.getByTestId('import-json-input').setInputFiles({
      name: 'cs-workshop-save.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportedText, 'utf8'),
    });
    await expect(page.getByTestId('app-toast')).toHaveAttribute('data-kind', 'success');
    await expect(page.getByTestId('app-toast')).toContainText('存档校验通过并已载入');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');
    await expect(page.getByTestId('stage-progress-risc')).toContainText('1/6');
    await expect(page.getByTestId('home-origin-breakdown')).toContainText('自动 1');
    await expect(page.getByTestId('lesson-chip-R01')).toHaveAttribute('data-state', 'auto');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const storedAfterImport = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('cs-workshop:workspace:v1') ?? '{}')
    );
    expect(storedAfterImport.completions?.R01?.origin).toBe('auto');

    // Anti-bypass check: entering locked L05 in Demo mode and toggling back to Guided redirects to L01
    await page.getByTestId('lesson-chip-L05').click();
    await expect(page.locator('[data-workbench="logic"]')).toBeVisible();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('L05');
    await expectZeroOuterScroll(page);
    await page.getByTestId('unlock-mode-toggle').click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('L01');
    await expect(page.getByTestId('app-toast')).toHaveAttribute('data-kind', 'warning');
    await expect(page.getByTestId('app-toast')).toContainText('L05');
    await expect(page.getByTestId('app-toast')).toContainText('L01');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. Logic track (default guided mode): L01 zero-scroll cockpit + paced Auto-Solve (1x -> Pause/Resume -> 2x) -> Submit -> L02, plus L05 zero-scroll Carry vs V', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await expect(page.getByTestId('unlock-mode-toggle')).toHaveAttribute('data-mode', 'guided');

    // Open L01 in default guided mode
    await page.getByTestId('lesson-chip-L01').click();
    await expect(page.locator('[data-workbench="logic"]')).toBeVisible();
    await expect(page.getByTestId('lesson-rail-logic')).toBeVisible();
    await expect(page.getByTestId('lesson-action-header')).toBeVisible();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('L01');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');

    // Zero outer scroll at 1440x900 + canvas & truth table simultaneously visible in viewport
    await expectZeroOuterScroll(page);
    const canvasBox = await expectInViewport(page, page.getByTestId('logic-canvas'));
    const dockBox = await expectInViewport(page, page.getByTestId('logic-bottom-dock'));
    await expectInViewport(page, page.locator('.lw-table'));
    await expectInViewport(page, page.getByLabel('电路实时诊断摘要'));
    expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(dockBox.y + 8);

    const nextBtn = page.getByTestId('next-lesson-btn');
    await expect(nextBtn).toBeDisabled();

    // Run human-paced Auto-Solve: default 1x -> Pause -> Resume -> live 2x -> ready_to_submit
    await runAndVerifyPacedAutoSolve(page, {
      testPauseResume: true,
      expectDefaultSpeed1: true,
    });

    // CRITICAL ANTI-FAKE-PASS CHECK: progress MUST STILL be 0/34 before clicking Submit!
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');
    await expect(nextBtn).toBeDisabled();
    await expect(page.getByTestId('lesson-origin-badge')).toHaveCount(0);
    await expect(page.getByTestId('rail-lesson-L01')).toHaveAttribute('data-state', 'pending');
    await expect(page.locator('.react-flow__node')).toHaveCount(3);

    // Click Submit -> real Web Worker gate-level judge runs and passes
    const submitBtn = page.getByTestId('submit-grade-btn');
    await expect(submitBtn).toHaveAttribute('data-ready-pulse', 'true');
    await submitBtn.click();

    const banner = page.getByTestId('submission-banner');
    await expect(banner).toBeVisible({ timeout: 15000 });
    await expect(banner).toHaveAttribute('data-kind', 'pass');
    await expectZeroOuterScroll(page);
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');
    await expect(page.getByTestId('lesson-origin-badge')).toContainText('自动通关');
    await expect(page.getByTestId('rail-lesson-L01')).toHaveAttribute('data-state', 'auto');
    await expect(page.locator('.lw-table tbody tr[data-passed="true"]')).toHaveCount(2);

    // Next Lesson button unlocks -> smooth transition to L02
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('L02');
    await expect(page.getByTestId('rail-lesson-L02')).toHaveAttribute('data-active', 'true');
    await expectZeroOuterScroll(page);

    // Switch to Demo mode and verify L05 zero-scroll cockpit + Carry vs V contrast card
    await page.getByTestId('unlock-mode-toggle').click();
    await page.getByTestId('rail-lesson-L05').click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('L05');
    await expectZeroOuterScroll(page);
    await expectInViewport(page, page.getByTestId('logic-canvas'));
    await expectInViewport(page, page.getByTestId('logic-bottom-dock'));
    await expectInViewport(page, page.getByLabel('Carry 与溢出 V 快捷实验'));
    await expect(page.locator('.lw-table')).toBeVisible();

    const contrastCard = page.locator('.cw-contrast-card');
    await expect(contrastCard).toBeVisible();
    await expect(contrastCard).toContainText('无符号进位 Carry (C) vs 有符号补码溢出 V');
    await expect(contrastCard).toContainText('Ch1 p42–44');
    await expect(contrastCard).toContainText('无符号进位 / 借位 Carry (C)');
    await expect(contrastCard).toContainText('有符号补码溢出 Overflow (V)');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. CS-RISC-16 track (default guided mode): R01 zero-scroll side-by-side cockpit + paced Auto-Solve -> Submit -> R02, plus R06 16x16 MMIO framebuffer', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await expect(page.getByTestId('unlock-mode-toggle')).toHaveAttribute('data-mode', 'guided');

    // Open R01 in default guided mode
    await page.getByTestId('lesson-chip-R01').click();
    await expect(page.locator('[data-workbench="risc"]')).toBeVisible();
    await expect(page.getByTestId('lesson-rail-risc')).toBeVisible();
    await expect(page.getByTestId('lesson-action-header')).toBeVisible();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('R01');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');

    // Zero outer scroll at 1440x900 + Editor, Datapath SVG, Registers & 16x16 Framebuffer simultaneously visible
    await expectZeroOuterScroll(page);
    const editorBox = await expectInViewport(page, page.getByLabel('CS-RISC-16 汇编编辑器'));
    const datapathBox = await expectInViewport(
      page,
      page.getByLabel('CS-RISC-16 周期精确微架构数据通路')
    );
    await expectInViewport(page, page.locator('.risc-datapath-svg'));
    await expectInViewport(page, page.getByLabel('寄存器组与标志位'));
    const fbBox = await expectInViewport(page, page.getByLabel('16×16 MMIO 像素显存画布'));
    expect(editorBox.x + editorBox.width).toBeLessThanOrEqual(datapathBox.x + 8);
    expect(datapathBox.x + datapathBox.width).toBeLessThanOrEqual(fbBox.x + 40);

    const nextBtn = page.getByTestId('next-lesson-btn');
    await expect(nextBtn).toBeDisabled();

    // Run human-paced Auto-Solve: default 1x -> Pause -> Resume -> live 2x -> ready_to_submit
    await runAndVerifyPacedAutoSolve(page, {
      testPauseResume: true,
      expectDefaultSpeed1: true,
    });

    // Confirm NOT yet completed before Submit!
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');
    await expect(nextBtn).toBeDisabled();
    await expect(page.getByTestId('lesson-origin-badge')).toHaveCount(0);
    await expect(page.getByTestId('rail-lesson-R01')).toHaveAttribute('data-state', 'pending');

    // Preview execution already produced real OutNum hex output with zero diagnostics
    await expect(page.locator('.risc-diag-list')).toHaveCount(0);
    const outNumBox = page.locator('.risc-console-box').first();
    await expect(outNumBox).not.toContainText('（尚无输出）');
    await expect(outNumBox).toContainText('0x');

    // Submit -> real CS-RISC-16 grader passes -> Next Lesson unlocks
    const submitBtn = page.getByTestId('submit-grade-btn');
    await expect(submitBtn).toHaveAttribute('data-ready-pulse', 'true');
    await submitBtn.click();

    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'pass');
    await expectZeroOuterScroll(page);
    await expect(page.getByLabel('判题结果')).toBeVisible();
    await expect(page.getByLabel('判题结果')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByLabel('判题结果')).toContainText('PASS');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');
    await expect(page.getByTestId('lesson-origin-badge')).toContainText('自动通关');

    // Click Next Lesson -> lands smoothly on R02
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('R02');
    await expect(page.getByTestId('rail-lesson-R02')).toHaveAttribute('data-active', 'true');
    await expectZeroOuterScroll(page);

    // Toggle Demo mode to inspect R06 MMIO 16x16 framebuffer via Auto-Solve + Submit
    await page.getByTestId('unlock-mode-toggle').click();
    await page.getByTestId('rail-lesson-R06').click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('R06');

    await expectZeroOuterScroll(page);
    await expectInViewport(page, page.getByLabel('CS-RISC-16 汇编编辑器'));
    await expectInViewport(page, page.getByLabel('CS-RISC-16 周期精确微架构数据通路'));
    await expectInViewport(page, page.getByLabel('16×16 MMIO 像素显存画布'));

    // Speed 2x persists across lesson switches within the workbench
    await page.getByTestId('auto-solve-btn').click();
    const autoSolveBar = page.getByTestId('auto-solve-bar');
    await expect(autoSolveBar).toHaveAttribute('data-status', 'running');
    await expect(page.getByTestId('auto-solve-speed-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(autoSolveBar).toHaveAttribute('data-status', 'ready_to_submit', {
      timeout: 20000,
    });
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');

    // Verify 16x16 MMIO pixel framebuffer canvas actually drew diagonal pixels during Auto-Solve
    const fbCanvas = page.getByLabel('16×16 MMIO 像素显存画布');
    await expectInViewport(page, fbCanvas);
    const auditFramebuffer = async () =>
      fbCanvas.evaluate((canvas) => {
        const el = canvas as HTMLCanvasElement;
        const ctx = el.getContext('2d');
        if (!ctx) return null;
        const sampleCell = (gx: number, gy: number) => {
          const d = ctx.getImageData(gx * 14 + 7, gy * 14 + 7, 1, 1).data;
          return `${d[0]},${d[1]},${d[2]}`;
        };
        return {
          mainDiag0: sampleCell(0, 0),
          mainDiag7: sampleCell(7, 7),
          antiDiag0: sampleCell(15, 0),
          offDiag: sampleCell(1, 0),
        };
      });

    const preSubmitPixels = await auditFramebuffer();
    expect(preSubmitPixels).not.toBeNull();
    expect(preSubmitPixels!.mainDiag0).not.toBe(preSubmitPixels!.offDiag);
    expect(preSubmitPixels!.mainDiag7).toBe(preSubmitPixels!.mainDiag0);
    expect(preSubmitPixels!.antiDiag0).toBe(preSubmitPixels!.mainDiag0);

    // Submit R06 -> passes cleanly and updates progress to 2/34
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'pass');
    await expectZeroOuterScroll(page);
    await expect(page.getByLabel('判题结果')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('2/34');
    await expect(page.getByTestId('lesson-origin-badge')).toContainText('自动通关');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('5. Mini-C Compiler track (C01): zero-scroll 2x2 4-stage cockpit with Source, Tokens, AST, Assembly, Call Stack & 16x16 pixel screen simultaneously visible', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await expect(page.getByTestId('unlock-mode-toggle')).toHaveAttribute('data-mode', 'guided');

    await page.getByRole('button', { name: 'Mini-C 编译' }).click();
    await expect(page.locator('[data-workbench="compiler"]')).toBeVisible();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('C01');

    // Zero outer scroll at 1440x900 + all 4 compiler stages + stack + framebuffer visible simultaneously
    await expectZeroOuterScroll(page);
    const sourceBox = await expectInViewport(page, page.getByTestId('compiler-source-panel'));
    const asmBox = await expectInViewport(page, page.getByTestId('compiler-asm-view'));
    const tokenBox = await expectInViewport(page, page.getByTestId('compiler-token-view'));
    const astBox = await expectInViewport(page, page.getByTestId('compiler-ast-view'));
    await expectInViewport(page, page.getByTestId('compiler-stack-panel'));
    await expectInViewport(page, page.getByTestId('compiler-fb-canvas'));

    // Verify 2x2 matrix geometry (Stage 1 | Stage 4 above Stage 2 | Stage 3)
    expect(sourceBox.x + sourceBox.width).toBeLessThanOrEqual(asmBox.x + 8);
    expect(tokenBox.x + tokenBox.width).toBeLessThanOrEqual(astBox.x + 8);
    expect(sourceBox.y + sourceBox.height).toBeLessThanOrEqual(tokenBox.y + 8);
    expect(asmBox.y + asmBox.height).toBeLessThanOrEqual(astBox.y + 8);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('6. Neural track (default guided mode): N01 zero-scroll cockpit + paced Auto-Solve -> Submit -> N02, plus N06 Self-Attention & N08 Mini-GPT zero-scroll simultaneous views', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await expect(page.getByTestId('unlock-mode-toggle')).toHaveAttribute('data-mode', 'guided');

    // Open N01 in default guided mode
    await page.getByTestId('lesson-chip-N01').click();
    await expect(page.locator('[data-workbench="neural"]')).toBeVisible();
    await expect(page.getByTestId('lesson-rail-neural')).toBeVisible();
    await expect(page.getByTestId('lesson-action-header')).toBeVisible();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('N01');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('M-P 神经元与逻辑门');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');

    // Zero outer scroll at 1440x900 + Sliders & Live 2D Decision Boundary simultaneously visible side-by-side
    await expectZeroOuterScroll(page);
    const sliderBox = await expectInViewport(page, page.getByLabel('权重 w1'));
    await expectInViewport(page, page.getByLabel('权重 w2'));
    await expectInViewport(page, page.getByLabel('偏置 b'));
    const plotBox = await expectInViewport(page, page.getByRole('img', { name: /线性决策平面/ }));
    await expectInViewport(page, page.getByLabel('实时数学判题检查清单'));
    expect(sliderBox.x + sliderBox.width).toBeLessThanOrEqual(plotBox.x + 40);

    const nextBtn = page.getByTestId('next-lesson-btn');
    await expect(nextBtn).toBeDisabled();

    // Run human-paced Auto-Solve on N01: default 1x -> Pause -> Resume -> live 2x -> ready_to_submit
    await runAndVerifyPacedAutoSolve(page, {
      testPauseResume: true,
      expectDefaultSpeed1: true,
    });

    // Confirm NOT auto-completed before clicking Submit!
    await expect(page.getByLabel('实时数学判题检查清单')).toContainText('100%');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');
    await expect(nextBtn).toBeDisabled();
    await expect(page.getByTestId('lesson-origin-badge')).toHaveCount(0);
    await expect(page.getByTestId('rail-lesson-N01')).toHaveAttribute('data-state', 'pending');

    // Click Submit -> passes real grader -> unlocks N02
    const submitBtn = page.getByTestId('submit-grade-btn');
    await expect(submitBtn).toHaveAttribute('data-ready-pulse', 'true');
    await submitBtn.click();

    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'pass');
    await expectZeroOuterScroll(page);
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');
    await expect(page.getByTestId('lesson-origin-badge')).toContainText('自动通关');
    await expect(page.getByTestId('rail-lesson-N01')).toHaveAttribute('data-state', 'auto');

    // Click Next Lesson -> lands smoothly on N02
    await expect(nextBtn).toBeEnabled();
    await nextBtn.click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('N02');
    await expect(page.getByTestId('rail-lesson-N02')).toHaveAttribute('data-active', 'true');
    await expectZeroOuterScroll(page);

    // Switch to Demo mode to verify N06 Self-Attention & N08 Mini-GPT zero-scroll + Auto-Solve + Submit
    await page.getByTestId('unlock-mode-toggle').click();

    // N06: Self-Attention (Q/K/V, Causal Mask, Dual-Head Arcs & Heatmap simultaneously visible)
    await page.getByTestId('rail-lesson-N06').click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('N06');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Self-Attention 自注意力工坊'
    );
    await expectZeroOuterScroll(page);
    const arcsBox = await expectInViewport(page, page.getByLabel('词元间自注意力连线弧'));
    const heatmapBox = await expectInViewport(page, page.locator('.nw-heatmap-table'));
    await expectInViewport(page, page.getByLabel('实时数学判题检查清单'));
    expect(arcsBox.x + arcsBox.width).toBeLessThanOrEqual(heatmapBox.x + 24);

    // Persisted 2x speed runs briskly on N06
    const autoSolveBar = page.getByTestId('auto-solve-bar');
    await page.getByTestId('auto-solve-btn').click();
    await expect(autoSolveBar).toHaveAttribute('data-status', 'running');
    await expect(page.getByTestId('auto-solve-speed-2')).toHaveAttribute('aria-pressed', 'true');
    await expect(autoSolveBar).toHaveAttribute('data-status', 'ready_to_submit', {
      timeout: 20000,
    });
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');
    await expect(page.locator('.nw-metric-box', { hasText: '上三角权重和' })).toContainText(
      '0.0000'
    );

    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'pass');
    await expectZeroOuterScroll(page);
    await expect(page.getByLabel('实时数学判题检查清单')).toContainText('100%');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('2/34');
    await expect(page.getByTestId('lesson-origin-badge')).toContainText('自动通关');

    // N08: Mini-GPT Autoregressive Inference Lab (Sliders & Top-8 Probability Bars simultaneously visible)
    await page.getByTestId('rail-lesson-N08').click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('N08');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Mini-GPT 自回归大模型推理实验室'
    );
    await expectZeroOuterScroll(page);

    const tempSliderBox = await expectInViewport(page, page.getByLabel('采样温度 Temperature'));
    await expectInViewport(page, page.getByLabel('Top-K 截断'));
    await expectInViewport(page, page.getByLabel('Top-P 核采样'));
    const probChart = page.getByLabel('候选词元 Logits 与采样概率分布');
    const probChartBox = await expectInViewport(page, probChart);
    await expectInViewport(page, page.getByLabel('自回归生成词元序列'));
    await expectInViewport(page, page.getByLabel('实时数学判题检查清单'));
    expect(tempSliderBox.x + tempSliderBox.width).toBeLessThanOrEqual(probChartBox.x + 60);

    // Verify probability bar chart renders real next-token candidates & percentages
    expect(await probChart.locator('.nw-prob-row').count()).toBeGreaterThanOrEqual(5);
    await expect(probChart).toContainText('%');
    expect(await probChart.locator('.nw-prob-bar-filtered').count()).toBeGreaterThanOrEqual(4);

    // Run smooth Auto-Solve on N08 -> generates real tokens & runs experiments -> ready_to_submit
    await page.getByTestId('auto-solve-btn').click();
    await expect(autoSolveBar).toHaveAttribute('data-status', 'ready_to_submit', {
      timeout: 20000,
    });
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('2/34');

    const tokenStrip = page.getByLabel('自回归生成词元序列');
    const generatedPills = tokenStrip.locator('.nw-token-pill[data-generated="true"]');
    expect(await generatedPills.count()).toBeGreaterThanOrEqual(1);
    const generatedTokenText = (await generatedPills.first().textContent())?.trim() ?? '';
    expect(generatedTokenText.length).toBeGreaterThan(0);

    // Submit N08 -> passes real grader -> increments progress to 3/34
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'pass');
    await expectZeroOuterScroll(page);
    await expect(page.getByLabel('实时数学判题检查清单')).toContainText('100%');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('3/34');
    await expect(page.getByTestId('lesson-origin-badge')).toContainText('自动通关');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
