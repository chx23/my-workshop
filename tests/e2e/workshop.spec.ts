import { existsSync, readFileSync } from 'node:fs';
import { chromium, expect, test, type Page } from '@playwright/test';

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
if (fallbackExecutable) {
  test.use({
    launchOptions: {
      executablePath: fallbackExecutable,
    },
  });
}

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

test.describe('CS Workshop Unified Platform & Core Tracks E2E', () => {
  test('1. Homepage renders in Light theme, toggles to Dark theme, shows both tracks, and persists across reload', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await expect(page.getByTestId('track-home')).toBeVisible();

    // Default Light theme (Academic Paper Workbench)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('.cw-shell')).toHaveAttribute('data-theme', 'light');
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).toBe('rgb(247, 248, 250)');

    // Both main tracks & all 4 stages are visible with initial 0/34 progress
    await expect(page.getByRole('heading', { level: 1 })).toContainText('CS Workshop');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');
    await expect(page.getByTestId('track-card-computing')).toBeVisible();
    await expect(page.getByTestId('track-card-computing')).toContainText('计算系统：门级 → CS-RISC-16 → Mini-C');
    await expect(page.getByTestId('track-card-neural')).toBeVisible();
    await expect(page.getByTestId('track-card-neural')).toContainText('智能计算：M-P 神经元 → Self-Attention → Mini-GPT');

    for (const stage of ['logic', 'risc', 'compiler', 'neural']) {
      await expect(page.locator(`[data-stage-card="${stage}"]`)).toBeVisible();
      await expect(page.getByTestId(`stage-progress-${stage}`)).toBeVisible();
    }

    // Toggle to Dark theme (Lab Dark)
    await page.getByTestId('theme-toggle-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.cw-shell')).toHaveAttribute('data-theme', 'dark');
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(darkBg).toBe('rgb(15, 20, 25)');

    // Reload and confirm dark theme + both tracks persist cleanly
    await page.reload();
    await expect(page.getByTestId('track-home')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.cw-shell')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByTestId('track-card-computing')).toBeVisible();
    await expect(page.getByTestId('track-card-neural')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. Guided prerequisite guard, Demo unlock toggle, Reset confirmation preserving theme, and Export/Import JSON roundtrip', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await expect(page.getByTestId('track-home')).toBeVisible();

    // Guided mode blocks locked lesson L02 and shows prerequisite toast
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

    // Toggle to Demo mode and verify full unlock banner + chips unlocked
    await page.getByTestId('unlock-mode-toggle').click();
    await expect(page.getByTestId('demo-mode-banner')).toBeVisible();
    await expect(page.getByTestId('demo-mode-banner')).toContainText('演示模式全解锁');
    await expect(page.getByTestId('lesson-chip-L02')).toHaveAttribute('data-locked', 'false');
    await expect(page.getByTestId('lesson-chip-N08')).toHaveAttribute('data-locked', 'false');

    // Switch to Dark theme to verify Reset preserves theme preference
    await page.getByTestId('theme-toggle-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Earn a real completion + draft on R01 so export/reset/import tests real data
    await page.getByTestId('lesson-chip-R01').click();
    await expect(page.locator('[data-workbench="risc"]')).toBeVisible();
    await page.getByRole('button', { name: '载入官方参考汇编' }).click();
    await page.getByTestId('risc-grade-btn').click();
    await expect(page.getByLabel('判题结果')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');

    // Return to homepage
    await page.getByRole('button', { name: '总览' }).click();
    await expect(page.getByTestId('track-home')).toBeVisible();
    await expect(page.getByTestId('stage-progress-risc')).toContainText('1/6');

    // Export workspace JSON and validate downloaded content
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
      completions: Record<string, unknown>;
      drafts: Record<string, unknown>;
    };
    expect(exportedJson.version).toBe(1);
    expect(exportedJson.theme).toBe('dark');
    expect(exportedJson.unlockMode).toBe('demo');
    expect(exportedJson.completions.R01).toBeDefined();
    expect(exportedJson.drafts['risc:R01']).toBeDefined();

    // Open Reset confirmation modal -> Cancel first -> data stays intact
    await page.getByTestId('reset-progress-btn').click();
    await expect(page.getByTestId('reset-confirm-modal')).toBeVisible();
    await page.getByTestId('cancel-reset-btn').click();
    await expect(page.getByTestId('reset-confirm-modal')).toHaveCount(0);
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');

    // Open Reset confirmation modal -> Confirm -> completions & drafts wiped, dark theme preserved!
    await page.getByTestId('reset-progress-btn').click();
    await expect(page.getByTestId('reset-confirm-modal')).toBeVisible();
    await page.getByTestId('confirm-reset-btn').click();
    await expect(page.getByTestId('reset-confirm-modal')).toHaveCount(0);
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');
    await expect(page.getByTestId('stage-progress-risc')).toContainText('0/6');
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

    // Re-importing the valid exported JSON restores completions, drafts, and mode
    await page.getByTestId('import-json-input').setInputFiles({
      name: 'cs-workshop-save.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportedText, 'utf8'),
    });
    await expect(page.getByTestId('app-toast')).toHaveAttribute('data-kind', 'success');
    await expect(page.getByTestId('app-toast')).toContainText('存档校验通过并已载入');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');
    await expect(page.getByTestId('stage-progress-risc')).toContainText('1/6');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Anti-bypass check: entering locked L05 in Demo mode and toggling back to Guided redirects to L01
    await page.getByTestId('lesson-chip-L05').click();
    await expect(page.locator('[data-workbench="logic"]')).toBeVisible();
    await expect(page.locator('.lw-header-title')).toContainText('L05');
    await page.getByTestId('unlock-mode-toggle').click();
    await expect(page.locator('.lw-header-title')).toContainText('L01');
    await expect(page.getByTestId('app-toast')).toHaveAttribute('data-kind', 'warning');
    await expect(page.getByTestId('app-toast')).toContainText('L05');
    await expect(page.getByTestId('app-toast')).toContainText('L01');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. Gate-Level Logic track (Demo mode): open L05 Carry vs V contrast, load reference on L01, run real test and increment progress', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await page.getByTestId('unlock-mode-toggle').click();
    await expect(page.getByTestId('demo-mode-banner')).toBeVisible();

    // Open L05 directly (tests lazy chunk load of LogicWorkbench + Carry vs V contrast card)
    await page.getByTestId('lesson-chip-L05').click();
    await expect(page.locator('[data-workbench="logic"]')).toBeVisible();
    await expect(page.locator('.lw-header-title')).toContainText('L05');

    const contrastCard = page.locator('.cw-contrast-card');
    await expect(contrastCard).toBeVisible();
    await expect(contrastCard).toContainText('无符号进位 Carry (C) vs 有符号补码溢出 V');
    await expect(contrastCard).toContainText('Ch1 p42–44');
    await expect(contrastCard).toContainText('无符号进位 / 借位 Carry (C)');
    await expect(contrastCard).toContainText('有符号补码溢出 Overflow (V)');
    await expect(page.getByLabel('Carry 与溢出 V 快捷实验')).toBeVisible();

    // Switch to L01, load official reference NAND->NOT circuit, and run real gate-level verification
    await page.locator('.lw-lesson-btn', { hasText: 'L01' }).click();
    await expect(page.locator('.lw-header-title')).toContainText('L01');
    await expect(page.getByTestId('logic-canvas')).toBeVisible();
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('0/34');

    await page.getByTestId('load-reference-btn').click();
    await expect(page.locator('.react-flow__node')).toHaveCount(3);

    await page.getByTestId('judge-circuit-btn').click();
    const notice = page.getByTestId('logic-notice');
    await expect(notice).toBeVisible({ timeout: 15000 });
    await expect(notice).toHaveAttribute('data-kind', 'success');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');
    await expect(page.locator('.lw-table tbody tr[data-passed="true"]')).toHaveCount(2);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. CS-RISC-16 track (Demo mode): open R01 & R06, load reference assembly, assemble/run/grade, verify MMIO output and 16x16 pixel framebuffer', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await page.getByTestId('unlock-mode-toggle').click();

    // Open R01 (lazy loads RiscWorkbench)
    await page.getByTestId('lesson-chip-R01').click();
    await expect(page.locator('[data-workbench="risc"]')).toBeVisible();
    await expect(page.locator('.risc-editor-header')).toContainText('R01');

    // Load reference assembly on R01, run, verify MMIO numerical output & grade pass
    await page.getByRole('button', { name: '载入官方参考汇编' }).click();
    await expect(page.locator('.risc-editor-header')).toContainText('官方参考演示');
    await expect(page.locator('.risc-diag-list')).toHaveCount(0);

    await page.getByRole('button', { name: '运行', exact: true }).click();
    const outNumBox = page.locator('.risc-console-box').first();
    await expect(outNumBox).not.toContainText('（尚无输出）');
    await expect(outNumBox).toContainText('0x');

    await page.getByTestId('risc-grade-btn').click();
    await expect(page.getByLabel('判题结果')).toBeVisible();
    await expect(page.getByLabel('判题结果')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByLabel('判题结果')).toContainText('PASS');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');

    // Switch to R06 (MMIO 16x16 pixel framebuffer)
    await page.locator('.cw-lesson-item', { hasText: 'R06' }).click();
    await expect(page.locator('.risc-editor-header')).toContainText('R06');

    await page.getByRole('button', { name: '载入官方参考汇编' }).click();
    await page.getByTestId('risc-grade-btn').click();
    await expect(page.getByLabel('判题结果')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('2/34');

    // Verify 16x16 MMIO pixel framebuffer canvas actually drew diagonal pixels distinct from background
    const fbCanvas = page.getByLabel('16×16 MMIO 像素显存画布');
    await expect(fbCanvas).toBeVisible();
    const pixelAudit = await fbCanvas.evaluate((canvas) => {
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
    expect(pixelAudit).not.toBeNull();
    expect(pixelAudit!.mainDiag0).not.toBe(pixelAudit!.offDiag);
    expect(pixelAudit!.mainDiag7).toBe(pixelAudit!.mainDiag0);
    expect(pixelAudit!.antiDiag0).toBe(pixelAudit!.mainDiag0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('5. Neural-to-MiniGPT track (Demo mode): open N01, N06 Self-Attention, and N08 Mini-GPT, verify real generation tokens and probability bars', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorGuards(page);

    await page.goto('/');
    await page.getByTestId('unlock-mode-toggle').click();

    // Open N01 (lazy loads NeuralWorkbench)
    await page.getByTestId('lesson-chip-N01').click();
    await expect(page.locator('[data-workbench="neural"]')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('M-P 神经元与逻辑门');
    await expect(page.getByLabel('权重 w1')).toBeVisible();

    await page.getByRole('button', { name: '载入官方参考方案' }).click();
    await expect(page.getByLabel('实时数学判题检查清单')).toContainText('100%');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('1/34');

    // Open N06 (Self-Attention Q/K/V)
    await page.locator('.cw-lesson-item', { hasText: 'N06' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Self-Attention 自注意力工坊');
    await expect(page.getByLabel('词元间自注意力连线弧')).toBeVisible();
    await page.getByRole('button', { name: '载入官方参考方案' }).click();
    await expect(page.getByLabel('实时数学判题检查清单')).toContainText('100%');
    await expect(page.locator('.nw-metric-box', { hasText: '上三角权重和' })).toContainText('0.0000');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('2/34');

    // Open N08 (Mini-GPT Autoregressive Inference Lab)
    await page.locator('.cw-lesson-item', { hasText: 'N08' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Mini-GPT 自回归大模型推理实验室');

    // Verify probability bar chart renders real next-token candidates & percentages
    const probChart = page.getByLabel('候选词元 Logits 与采样概率分布');
    await expect(probChart).toBeVisible();
    const probRows = probChart.locator('.nw-prob-row');
    expect(await probRows.count()).toBeGreaterThanOrEqual(5);
    await expect(probChart).toContainText('%');
    const barCount = await probChart.locator('.nw-prob-bar-filtered').count();
    expect(barCount).toBeGreaterThanOrEqual(4);

    // Step Mini-GPT autoregressive generation (+1) and verify real output token appended
    const tokenStrip = page.getByLabel('自回归生成词元序列');
    const initialTokenCount = await tokenStrip.locator('.nw-token-pill').count();
    expect(initialTokenCount).toBeGreaterThan(0);

    await page.getByRole('button', { name: '单步生成 (+1)' }).click();
    await expect(tokenStrip.locator('.nw-token-pill')).toHaveCount(initialTokenCount + 1);
    const generatedPills = tokenStrip.locator('.nw-token-pill[data-generated="true"]');
    await expect(generatedPills).toHaveCount(1);
    const generatedTokenText = (await generatedPills.first().textContent())?.trim() ?? '';
    expect(generatedTokenText.length).toBeGreaterThan(0);

    // Load reference on N08 and confirm real grader reaches 100% and completion increments
    await page.getByRole('button', { name: '载入官方参考方案' }).click();
    await expect(page.getByLabel('实时数学判题检查清单')).toContainText('100%');
    await expect(page.getByTestId('topbar-progress-badge')).toHaveText('3/34');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
