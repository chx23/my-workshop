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

async function openCompilerInDemoMode(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  // Switch to Demo mode (全解锁演示模式)
  const modeBtn = page.getByRole('button', { name: /闯关模式|演示全解锁/ });
  const label = await modeBtn.textContent();
  if (label && label.includes('闯关模式')) {
    await modeBtn.click();
  }
  await expect(page.getByRole('button', { name: /演示全解锁/ })).toBeVisible();

  // Navigate to Mini-C Compiler stage
  await page.getByRole('button', { name: 'Mini-C 编译' }).click();
  await expect(page.locator('[data-workbench="compiler"]')).toBeVisible();
}

test.describe('Mini-C 4-Stage Visual Compiler Workbench E2E', () => {
  test('links AST node click to both source span highlight and generated CS-RISC-16 assembly block', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInDemoMode(page);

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
    const firstKeywordToken = page
      .getByTestId('compiler-token-view')
      .locator('[data-kind="builtin"]')
      .first();
    await firstKeywordToken.click();
    await expect(firstKeywordToken).toHaveAttribute('data-selected', 'true');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('runs C04 (ref int pass-by-reference swap) through real compilation + CS-RISC execution with demo provenance', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInDemoMode(page);

    // Select C04
    await page.locator('.cw-lesson-item', { hasText: 'C04' }).click();
    await expect(page.getByTestId('compiler-source-panel')).toContainText('C04');

    // Verify Course Contrast Card for Value vs Reference Passing
    await expect(page.locator('.cw-contrast-card')).toContainText('值传递 vs 引用传递');

    // Starter pass-by-value code should fail grading
    await page.getByTestId('compiler-grade-btn').click();
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'false');

    // Load official reference program (demo provenance)
    await page.getByTestId('compiler-load-demo-btn').click();
    await expect(page.getByTestId('compiler-source-panel')).toContainText('官方参考演示');

    // Reload to verify draft & loadedFromDemo provenance persist across reload
    await page.reload();
    await expect(page.locator('[data-workbench="compiler"]')).toBeVisible();
    await expect(page.getByTestId('compiler-source-panel')).toContainText('官方参考演示');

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

    // Grade compiled C04 reference on real CS-RISC-16 VM
    await page.getByTestId('compiler-grade-btn').click();
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('compiler-grade-result')).toContainText('4/4 通过');

    // Verify real OutNum [0xE00] output for default inputs [10, 25, 5] => [30, 10]
    await expect(page.getByTestId('compiler-out-num')).toContainText('30, 10');

    // Verify lesson completion badge reflects demo provenance ('演示')
    await expect(page.locator('.cw-lesson-item', { hasText: 'C04' })).toContainText('演示');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('runs C06 (pixel graphics challenge) through real compilation + MMIO 16x16 framebuffer execution', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await openCompilerInDemoMode(page);

    // Select C06
    await page.locator('.cw-lesson-item', { hasText: 'C06' }).click();
    await expect(page.getByTestId('compiler-source-panel')).toContainText('C06');

    // Load official reference program & grade
    await page.getByTestId('compiler-load-demo-btn').click();
    await page.getByTestId('compiler-grade-btn').click();

    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('compiler-grade-result')).toContainText('256 像素');
    await expect(page.locator('.cw-lesson-item', { hasText: 'C06' })).toContainText('演示');

    // Verify the 16x16 MMIO framebuffer canvas actually painted non-background colors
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

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('gates next-lesson button in guided mode until current lesson passes', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    // Stay in guided mode and navigate to Mini-C Compiler (C01)
    await page.getByRole('button', { name: 'Mini-C 编译' }).click();
    await expect(page.locator('[data-workbench="compiler"]')).toBeVisible();

    // Next lesson button (C02) must be disabled before C01 passes
    const nextBtn = page.getByTestId('compiler-next-lesson-btn');
    await expect(nextBtn).toBeDisabled();

    // Demo load button must NOT appear in guided mode
    await expect(page.getByTestId('compiler-load-demo-btn')).toHaveCount(0);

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
    await page.getByTestId('compiler-grade-btn').click();
    await expect(page.getByTestId('compiler-grade-result')).toHaveAttribute('data-passed', 'true');

    // User earned completion -> badge is '已通' and next lesson C02 unlocks!
    await expect(page.locator('.cw-lesson-item', { hasText: 'C01' })).toContainText('已通');
    await expect(nextBtn).toBeEnabled();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
