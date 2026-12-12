import { expect, test, type Page } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, skipIntro, useLocalChrome } from './helpers.ts';

useLocalChrome();

async function replaceEditor(page: Page, testId: string, text: string): Promise<void> {
  const content = page.getByTestId(testId).locator('.cm-content');
  await content.click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await page.keyboard.insertText(text);
}

test.describe('CPU world: R04 reference level', () => {
  test('optional intro plays on request, then the datapath and editor are live', async ({ page }) => {
    const guards = attachErrorGuards(page);
    await openApp(page, '#/w/cpu/R04', { key: V2_KEY, value: demoWorkspace() });
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-phase', 'play');
    await page.getByTestId('play-intro').click();
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-phase', 'intro');
    await skipIntro(page);
    await expectCanvasPainted(page);
    await expect(page.getByTestId('asm-editor')).toContainText('square:');

    await page.getByTestId('asm-step-instr').click();
    await expect(page.getByTestId('asm-status')).not.toContainText('程序已汇编');
    await page.getByTestId('asm-run').click();
    await expect(page.getByTestId('asm-status')).toContainText('已停机');
    // The starter's square() returns 0, so the sum is 0.
    await expect(page.getByTestId('asm-out')).toHaveText('0');
    await expectNoErrors(guards);
  });

  test('starter fails grading; a hand-written fix passes and is recorded as the player', async ({ page }) => {
    await openApp(page, '#/w/cpu/R04', { key: V2_KEY, value: demoWorkspace({ introsSeen: { R04: true } }) });
    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('submission-banner')).toContainText('通过 0 / 4');

    const source = await page.getByTestId('asm-editor').locator('.cm-content').innerText();
    const fixed = source.replace('  MOVI R0, 0', '  LDR R1, [FP + 2]\n  MUL R0, R1, R1');
    expect(fixed).not.toBe(source);
    await replaceEditor(page, 'asm-editor', fixed);
    await page.getByTestId('asm-run').click();
    await expect(page.getByTestId('asm-out')).toHaveText('50');

    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('payoff')).toBeVisible();
    await expect(page.getByTestId('lesson-origin-badge')).not.toContainText('演示');
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) ?? '{}').completions?.R04?.origin === 'user', V2_KEY);
  });

  test('auto-solve honours speed and pause, stops before submitting, then records origin auto', async ({ page }) => {
    test.setTimeout(90_000);
    const guards = attachErrorGuards(page);
    await openApp(page, '#/w/cpu/R04', { key: V2_KEY, value: demoWorkspace({ introsSeen: { R04: true } }) });
    await page.getByTestId('auto-solve-btn').click();
    const bar = page.getByTestId('auto-solve-bar');
    await expect(bar).toBeVisible();
    await page.getByTestId('auto-solve-speed-2').click();
    await page.getByTestId('auto-solve-pause-btn').click();
    const snapshot = async () => `${await page.getByTestId('asm-editor').locator('.cm-content').innerText()}|${await page.getByTestId('asm-status').innerText()}|${await bar.innerText()}`;
    const frozen = await snapshot();
    await page.waitForTimeout(1500);
    expect(await snapshot()).toBe(frozen);
    await page.getByTestId('auto-solve-pause-btn').click();

    await expect(page.getByTestId('asm-out')).toHaveText('50', { timeout: 60_000 });
    await expect(page.getByTestId('payoff')).toHaveCount(0);
    const before = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), V2_KEY);
    expect(before.completions?.R04).toBeUndefined();

    await page.getByTestId('submit-grade-btn').click();
    await expect(page.getByTestId('payoff')).toBeVisible();
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) ?? '{}').completions?.R04?.origin === 'auto', V2_KEY);
    await expectNoErrors(guards);
  });
});
