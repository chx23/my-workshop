import { existsSync } from 'node:fs';
import { chromium, expect, test, type Page } from '@playwright/test';

if (
  !existsSync(chromium.executablePath()) &&
  existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
) {
  test.use({ channel: 'chrome' });
}

function attachErrorCollectors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  return { consoleErrors, pageErrors };
}

async function assertZeroScroll2x2Cockpit(page: Page, expectPixelCanvas = true): Promise<void> {
  const metrics = await page.evaluate((checkCanvas) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollHeight = document.documentElement.scrollHeight;
    const scrollWidth = document.documentElement.scrollWidth;

    const readBox = (testId: string) => {
      const el = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      };
    };

    return {
      vw,
      vh,
      scrollHeight,
      scrollWidth,
      s1: readBox('compiler-source-panel'),
      s4: readBox('compiler-asm-view'),
      s2: readBox('compiler-token-view'),
      s3: readBox('compiler-ast-view'),
      stack: readBox('compiler-stack-panel'),
      canvas: checkCanvas ? readBox('compiler-fb-canvas') : null,
    };
  }, expectPixelCanvas);

  // Zero outer vertical or horizontal page scroll
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.vh + 2);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.vw + 2);

  // All 4 compiler stages must be simultaneously visible inside the viewport
  expect(metrics.s1).not.toBeNull();
  expect(metrics.s2).not.toBeNull();
  expect(metrics.s3).not.toBeNull();
  expect(metrics.s4).not.toBeNull();
  expect(metrics.stack).not.toBeNull();

  for (const box of [metrics.s1!, metrics.s2!, metrics.s3!, metrics.s4!, metrics.stack!]) {
    expect(box.width).toBeGreaterThan(120);
    expect(box.height).toBeGreaterThan(100);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(metrics.vh + 2);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(metrics.vw + 2);
  }

  // Verify 2×2 spatial matrix:
  // Top row: Stage 1 (Top-Left) beside Stage 4 (Top-Right)
  expect(Math.abs(metrics.s1!.top - metrics.s4!.top)).toBeLessThanOrEqual(4);
  expect(metrics.s1!.right).toBeLessThanOrEqual(metrics.s4!.left + 2);
  // Bottom row: Stage 2 (Bottom-Left) beside Stage 3 (Bottom-Right)
  expect(Math.abs(metrics.s2!.top - metrics.s3!.top)).toBeLessThanOrEqual(4);
  expect(metrics.s2!.right).toBeLessThanOrEqual(metrics.s3!.left + 2);
  // Top row strictly above bottom row
  expect(metrics.s1!.bottom).toBeLessThanOrEqual(metrics.s2!.top + 2);
  expect(metrics.s4!.bottom).toBeLessThanOrEqual(metrics.s3!.top + 2);

  if (expectPixelCanvas) {
    expect(metrics.canvas).not.toBeNull();
    expect(metrics.canvas!.width).toBeGreaterThanOrEqual(148);
    expect(metrics.canvas!.height).toBeGreaterThanOrEqual(148);
    expect(metrics.canvas!.top).toBeGreaterThanOrEqual(0);
    expect(metrics.canvas!.bottom).toBeLessThanOrEqual(metrics.vh + 2);
  }
}

async function openCompilerInGuidedMode(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  // Confirm we remain in default guided mode (DO NOT toggle Demo mode)
  await expect(page.getByTestId('unlock-mode-toggle')).toHaveAttribute('data-mode', 'guided');

  // Navigate to Mini-C Compiler stage
  await page.getByRole('button', { name: 'Mini-C 编译' }).click();
  await expect(page.locator('[data-workbench="compiler"]')).toBeVisible();
  await expect(page.getByTestId('lesson-rail-compiler')).toBeVisible();
  await expect(page.getByTestId('lesson-action-header')).toBeVisible();
}

async function openCompilerInDemoMode(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  // Switch to Demo mode (全解锁演示模式)
  const modeBtn = page.getByTestId('unlock-mode-toggle');
  if ((await modeBtn.getAttribute('data-mode')) === 'guided') {
    await modeBtn.click();
  }
  await expect(modeBtn).toHaveAttribute('data-mode', 'demo');

  // Navigate to Mini-C Compiler stage
  await page.getByRole('button', { name: 'Mini-C 编译' }).click();
  await expect(page.locator('[data-workbench="compiler"]')).toBeVisible();
}

test.describe('Mini-C 4-Stage Visual Compiler Workbench E2E', () => {
  test('renders zero-scroll 2x2 cockpit at 1440x900 & 1280x800, verifies 0.5x/1x/2x & Pause/Resume during guided C01 Auto-Solve -> Submit -> C02', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInGuidedMode(page);

    // Verify Zero-Scroll 2×2 Cockpit at 1440×900 AND 1280×800
    await assertZeroScroll2x2Cockpit(page, true);
    await page.setViewportSize({ width: 1280, height: 800 });
    await assertZeroScroll2x2Cockpit(page, true);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Next lesson button (C02) must be disabled before C01 is submitted & passed
    const nextBtn = page.getByTestId('next-lesson-btn');
    await expect(nextBtn).toBeDisabled();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('C01');

    // Auto-Solve button MUST be available in default guided mode
    const autoSolveBtn = page.getByTestId('auto-solve-btn');
    await expect(autoSolveBtn).toBeVisible();
    await expect(autoSolveBtn).toBeEnabled();

    // Start 3-phase human-paced Auto-Solve animation (default 1x)
    await autoSolveBtn.click();
    const autoSolveBar = page.getByTestId('auto-solve-bar');
    await expect(autoSolveBar).toBeVisible();
    await expect(autoSolveBar).toHaveAttribute('data-status', 'running');

    // Verify 0.5x / 1x / 2x speed controls and Pause/Resume button appear live
    const speed05 = page.getByTestId('auto-solve-speed-0.5');
    const speed1 = page.getByTestId('auto-solve-speed-1');
    const speed2 = page.getByTestId('auto-solve-speed-2');
    const pauseBtn = page.getByTestId('auto-solve-pause-btn');

    await expect(speed05).toBeVisible();
    await expect(speed1).toBeVisible();
    await expect(speed2).toBeVisible();
    await expect(speed1).toHaveAttribute('data-active', 'true');
    await expect(pauseBtn).toBeVisible();
    await expect(pauseBtn).toHaveAttribute('data-paused', 'false');
    await expect(pauseBtn).toContainText('暂停');

    // Verify Pause freezes playback & Resume continues cleanly
    await pauseBtn.click();
    await expect(pauseBtn).toHaveAttribute('data-paused', 'true');
    await expect(pauseBtn).toContainText('继续');
    await expect(autoSolveBar).toHaveAttribute('data-paused', 'true');
    await assertZeroScroll2x2Cockpit(page, true);

    await pauseBtn.click();
    await expect(pauseBtn).toHaveAttribute('data-paused', 'false');
    await expect(pauseBtn).toContainText('暂停');

    // Switch live to 2x so E2E completes briskly while still exercising all 3 real phases
    await speed2.click();
    await expect(speed2).toHaveAttribute('data-active', 'true');

    // Wait for smooth animation to finish into ready_to_submit
    await expect(autoSolveBar).toHaveAttribute('data-status', 'ready_to_submit', {
      timeout: 18000,
    });

    // CRITICAL ANTI-FAKE-PASS CHECK: Auto-Solve MUST NOT auto-complete or unlock next lesson before Submit!
    await expect(nextBtn).toBeDisabled();
    await expect(page.getByTestId('rail-lesson-C01')).toHaveAttribute('data-state', 'pending');
    await expect(page.getByTestId('lesson-origin-badge')).toHaveCount(0);

    // Submit button pulses ready -> click 「提交判题」 to trigger real CS-RISC-16 grader
    const submitBtn = page.getByTestId('submit-grade-btn');
    await expect(submitBtn).toHaveAttribute('data-ready-pulse', 'true');
    await submitBtn.click();

    // Verify real grader passes & SubmissionBanner renders pass state with ZERO page overflow
    const banner = page.getByTestId('submission-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-kind', 'pass');
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'true');
    await assertZeroScroll2x2Cockpit(page, true);

    // Provenance recorded as 'auto' (自动通关) and C02 unlocks!
    await expect(page.getByTestId('lesson-origin-badge')).toContainText('自动通关');
    await expect(page.getByTestId('rail-lesson-C01')).toContainText('自动');
    await expect(nextBtn).toBeEnabled();

    // Click 「下一关」 to advance cleanly to C02
    await nextBtn.click();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('C02');
    await expect(page.getByTestId('compiler-source-panel')).toContainText('C02');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('links AST node click across all 4 simultaneously visible stages with zero scroll', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInGuidedMode(page);
    await assertZeroScroll2x2Cockpit(page, true);

    // Click a BinaryExpr AST node (e.g. b * c in C01)
    const binaryNode = page
      .getByTestId('compiler-ast-view')
      .locator('[data-node-kind="BinaryExpr"]')
      .first();
    await expect(binaryNode).toBeVisible();
    await binaryNode.click();

    await expect(binaryNode).toHaveAttribute('data-selected', 'true');

    // Verify source panel active-span highlight updates
    const activeSpan = await page
      .getByTestId('compiler-source-panel')
      .getAttribute('data-active-span');
    expect(activeSpan).toMatch(/^\d+:\d+$/);
    await expect(page.locator('.mc-source-mark')).toBeVisible();

    // Verify generated CS-RISC-16 assembly lines are linked & highlighted right beside Source
    const linkedAsmRows = page
      .getByTestId('compiler-asm-view')
      .locator('[data-linked="true"]');
    expect(await linkedAsmRows.count()).toBeGreaterThan(0);

    // Verify single-row toolbar link status pill shows AST + Assembly + Hex Addr without shifting layout
    const linkStatus = page.getByTestId('compiler-link-status');
    await expect(linkStatus).toContainText('BinaryExpr');
    await expect(linkStatus).toContainText('汇编');
    await expect(linkStatus).toContainText('0x');
    await assertZeroScroll2x2Cockpit(page, true);

    // Click a Token capsule and verify token selection links to source span
    const firstBuiltinToken = page
      .getByTestId('compiler-token-view')
      .locator('[data-kind="builtin"]')
      .first();
    await firstBuiltinToken.click();
    await expect(firstBuiltinToken).toHaveAttribute('data-selected', 'true');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('runs C04 (ref int pass-by-reference swap) via Auto-Solve + real CS-RISC stack inspection with auto provenance persistence', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInDemoMode(page);

    // Select C04
    await page.getByTestId('rail-lesson-C04').click();
    await expect(page.getByTestId('compiler-source-panel')).toContainText('C04');
    await assertZeroScroll2x2Cockpit(page, true);

    // Switch bottom inspector tab to 「任务与对照」 and verify Course Contrast Card
    await page.getByTestId('compiler-inspector-tab-contrast').click();
    await expect(page.locator('.cw-contrast-card')).toContainText('值传递 vs 引用传递');

    // Starter pass-by-value code should fail grading
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'false');
    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'fail');

    // Run smooth Auto-Solve on C04 (switch to 2x for brisk E2E execution)
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-2').click();
    await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute(
      'data-status',
      'ready_to_submit',
      { timeout: 18000 }
    );
    await expect(page.getByTestId('compiler-source-panel')).toContainText('自动通关源码');

    // Reload to verify draft & solvedBy='auto' provenance persist across reload
    await page.reload();
    await expect(page.locator('[data-workbench="compiler"]')).toBeVisible();
    await expect(page.getByTestId('compiler-source-panel')).toContainText('自动通关源码');

    // Step instructions into swap(&a, &b) and verify live Call Stack Frames show ref address pointers
    const stepBtn = page.getByRole('button', { name: '单步' });
    for (let i = 0; i < 23; i += 1) {
      await stepBtn.click();
    }
    const stackPanel = page.getByTestId('compiler-stack-panel');
    await expect(stackPanel).toContainText('swap()');
    await expect(stackPanel).toContainText('main()');
    await expect(stackPanel).toContainText(/ref x→0x[0-9A-F]{3}/);
    await expect(stackPanel).toContainText(/ref y→0x[0-9A-F]{3}/);

    // Grade compiled C04 solution on real CS-RISC-16 VM
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('compiler-grade-result')).toContainText('4/4 通过');
    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'pass');

    // Verify real OutNum [0xE00] output for default inputs [10, 25, 5] => [30, 10]
    await expect(page.getByTestId('compiler-out-num')).toContainText('30, 10');

    // Verify lesson completion badge reflects auto provenance ('自动')
    await expect(page.getByTestId('rail-lesson-C04')).toContainText('自动');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('runs C06 (pixel graphics challenge) through Auto-Solve + MMIO 16x16 framebuffer and supports C06->N01 cross-stage jump', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInDemoMode(page);

    // Select C06
    await page.getByTestId('rail-lesson-C06').click();
    await expect(page.getByTestId('compiler-source-panel')).toContainText('C06');
    await assertZeroScroll2x2Cockpit(page, true);

    // Run smooth Auto-Solve on C06 -> switch to 2x -> watches progressive pixel drawing -> ready_to_submit
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-2').click();
    await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute(
      'data-status',
      'ready_to_submit',
      { timeout: 18000 }
    );

    // Submit & verify real 256-pixel oracle grading passes
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('compiler-grade-result')).toContainText('256 像素');
    await expect(page.getByTestId('rail-lesson-C06')).toContainText('自动');

    // Verify the 16x16 MMIO framebuffer canvas actually painted >= 4 distinct colors
    const distinctColors = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="compiler-fb-canvas"]');
      if (!canvas) return 0;
      const ctx = canvas.getContext('2d');
      if (!ctx) return 0;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set<string>();
      for (let i = 0; i < data.length; i += 4 * 12) {
        colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      }
      return colors.size;
    });
    expect(distinctColors).toBeGreaterThanOrEqual(4);

    // Verify cross-stage C06 -> N01 next button navigates seamlessly into Neural workbench
    const nextBtn = page.getByTestId('next-lesson-btn');
    await expect(nextBtn).toBeEnabled();
    await expect(nextBtn).toHaveAttribute('data-cross-stage', 'true');
    await expect(nextBtn).toContainText('N01');
    await nextBtn.click();
    await expect(page.locator('[data-workbench="neural"]')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('gates next-lesson button in guided mode until manual user solution passes with user provenance', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInGuidedMode(page);
    await assertZeroScroll2x2Cockpit(page, true);

    // Next lesson button (C02) must be disabled before C01 passes
    const nextBtn = page.getByTestId('next-lesson-btn');
    await expect(nextBtn).toBeDisabled();

    // Fix C01 in editor by hand and submit
    const editor = page.getByRole('textbox', { name: 'Mini-C 源码编辑器' });
    await editor.fill(
      [
        'int main() {',
        '  int a = in();',
        '  int b = in();',
        '  int c = in();',
        '  out(a + b * c);',
        '  out((a + b) * c - a % 3);',
        '  return 0;',
        '}',
      ].join('\n')
    );
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'pass');

    // User earned completion -> badge is '已通' (user origin) and next lesson C02 unlocks!
    await expect(page.getByTestId('rail-lesson-C01')).toContainText('已通');
    await expect(page.getByTestId('rail-lesson-C01')).toHaveAttribute('data-state', 'user');
    await expect(nextBtn).toBeEnabled();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
