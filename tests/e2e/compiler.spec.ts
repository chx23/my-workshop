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

async function openCompilerInGuidedMode(page: Page): Promise<void> {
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
  test('completes C01 via smooth Auto-Solve in default guided mode, passes real grader on submit, and advances to C02', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInGuidedMode(page);

    // Next lesson button (C02) must be disabled before C01 is submitted & passed
    const nextBtn = page.getByTestId('next-lesson-btn');
    await expect(nextBtn).toBeDisabled();
    await expect(page.getByTestId('lesson-id-pill')).toHaveText('C01');

    // Auto-Solve button MUST be available in default guided mode
    const autoSolveBtn = page.getByTestId('auto-solve-btn');
    await expect(autoSolveBtn).toBeVisible();
    await expect(autoSolveBtn).toBeEnabled();

    // Start 3-phase smooth Auto-Solve animation
    await autoSolveBtn.click();
    const autoSolveBar = page.getByTestId('auto-solve-bar');
    await expect(autoSolveBar).toBeVisible();

    // Wait for smooth animation to finish into ready_to_submit
    await expect(autoSolveBar).toHaveAttribute('data-status', 'ready_to_submit', {
      timeout: 15000,
    });

    // CRITICAL ANTI-FAKE-PASS CHECK: Auto-Solve MUST NOT auto-complete or unlock next lesson before Submit!
    await expect(nextBtn).toBeDisabled();
    await expect(page.getByTestId('rail-lesson-C01')).toHaveAttribute('data-state', 'pending');
    await expect(page.getByTestId('lesson-origin-badge')).toHaveCount(0);

    // Submit button pulses ready -> click 「提交判题」 to trigger real CS-RISC-16 grader
    const submitBtn = page.getByTestId('submit-grade-btn');
    await expect(submitBtn).toHaveAttribute('data-ready-pulse', 'true');
    await submitBtn.click();

    // Verify real grader passes & SubmissionBanner renders pass state with metrics
    const banner = page.getByTestId('submission-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-kind', 'pass');
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'true');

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

  test('links AST node click to both source span highlight and generated CS-RISC-16 assembly block', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInGuidedMode(page);

    // All 4 stages should be visible on C01
    await expect(page.getByTestId('compiler-source-panel')).toBeVisible();
    await expect(page.getByTestId('compiler-token-view')).toBeVisible();
    await expect(page.getByTestId('compiler-ast-view')).toBeVisible();
    await expect(page.getByTestId('compiler-asm-view')).toBeVisible();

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

    // Verify generated CS-RISC-16 assembly lines are linked & highlighted
    const linkedAsmRows = page
      .getByTestId('compiler-asm-view')
      .locator('[data-linked="true"]');
    expect(await linkedAsmRows.count()).toBeGreaterThan(0);

    // Verify linked status banner shows AST + Source + Assembly + Hex Addr
    const linkStatus = page.getByTestId('compiler-link-status');
    await expect(linkStatus).toContainText('BinaryExpr');
    await expect(linkStatus).toContainText('汇编');
    await expect(linkStatus).toContainText('0x');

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

    // Verify Course Contrast Card for Value vs Reference Passing
    await expect(page.locator('.cw-contrast-card')).toContainText('值传递 vs 引用传递');

    // Starter pass-by-value code should fail grading
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'false');
    await expect(page.getByTestId('submission-banner')).toHaveAttribute('data-kind', 'fail');

    // Run smooth Auto-Solve on C04
    await page.getByTestId('auto-solve-btn').click();
    await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute(
      'data-status',
      'ready_to_submit',
      { timeout: 15000 }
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

    // Run smooth Auto-Solve on C06 -> watches progressive pixel drawing -> ready_to_submit
    await page.getByTestId('auto-solve-btn').click();
    await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute(
      'data-status',
      'ready_to_submit',
      { timeout: 15000 }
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
