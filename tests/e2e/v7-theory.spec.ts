import { expect, test, type Page } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const introsSeen = { T01: true, T02: true, T03: true, T04: true, T05: true };
const relics = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('cs-workshop:journey:v1') ?? '{}').relics ?? {});

async function enter(page: Page, id: string) {
  await openApp(page, `#/w/theory/${id}`, { key: V2_KEY, value: demoWorkspace({ introsSeen }) });
  await expectCanvasPainted(page, '.level-stage canvas');
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  // software rendering takes its time to bring the camera down to the bench
  await page.waitForTimeout(3000);
}

/** Press at the first point, visit the others, let go at the last. */
async function draw(page: Page, points: readonly (readonly [number, number])[]) {
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 8 });
  await page.mouse.up();
}

test('slow, and useful: the vault plays from the first map to a byte that can be locked', async ({ page }) => {
  test.setTimeout(150_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'T04');
  await expectZeroOuterScroll(page);
  await expect(page.getByTestId('carried-relic')).toContainText('一台纸带机');
  const surface = (await page.locator('.stage canvas').elementHandle())!;

  // the cord is pulled from peg to peg by hand
  await draw(page, [[150, 495], [380, 425], [510, 530], [280, 605]]);
  await expect(page.getByTestId('t04-path')).toHaveText('A → B → C → D → A');
  await expect(page.getByTestId('t04-length')).toContainText('最短');
  await page.getByTestId('t04-survey').click();
  await page.getByTestId('t04-tab-1').click();
  for (const i of [1, 2, 3, 4, 5]) await page.getByTestId(`t04-city-${i}`).click();
  await expect(page.getByTestId('t04-length')).toContainText('最短');
  await page.getByTestId('t04-tab-growth').click();
  await page.getByTestId('t04-q1-2').click();
  await page.getByTestId('t04-n').focus();
  await page.keyboard.press('End');
  await expect(page.getByTestId('t04-count')).toContainText('1.9 年');
  await page.getByTestId('t04-q2-2').click();
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff')).toContainText('这一幕通过');
  await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'T05', { timeout: 12_000 });
  await page.waitForTimeout(2600);

  await page.getByTestId('t05-n').fill('95');
  await page.getByTestId('t05-phi').fill('72');
  await page.getByTestId('t05-e-5').click();
  await page.getByTestId('t05-d').fill('29');
  await expect(page.getByTestId('t05-dcheck')).toContainText('余 1');
  await page.getByTestId('t05-tab-enc').click();
  // wind the hand on the vault door and let go: once times 72
  await draw(page, [[805, 315], [880, 340], [900, 400]]);
  await expect(page.getByTestId('t05-ring')).toHaveText('72^1 mod 95 = 72');
  const walk = async (steps: number) => {
    for (let i = 0; i < steps; i += 1) await page.getByTestId('t05-turn').click();
    await expect(page.getByTestId('t05-turn')).toBeDisabled();
    await page.getByTestId('t05-commit').click();
  };
  await walk(3);
  await page.getByTestId('t05-enc-pick-1').click();
  await walk(4);
  await page.getByTestId('t05-tab-dec').click();
  await walk(8);
  await page.getByTestId('t05-dec-pick-1').click();
  await walk(8);
  await expect(page.getByTestId('t05-dec-results')).toContainText('字母 Y');
  await expect(page.getByTestId('t05-dec-results')).toContainText('字母 O');
  // without the private key: the first key by hand, the rest one after another until the door opens
  await page.getByTestId('t05-tab-pick').click();
  await page.getByTestId('t05-guess-1').click();
  await page.getByTestId('t05-try').click();
  await page.getByTestId('t05-rush').click();
  await expect(page.getByTestId('t05-try')).toHaveText('试 29 把就开了', { timeout: 40_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('payoff-relic')).toContainText('从 72 锁成 2');
  const kept = await relics(page);
  expect(kept.T04).toMatchObject({ kind: 'publicLock', data: { n: 95, e: 5, message: 72, locked: 2 } });
  expect(await surface.evaluate((el) => el === document.querySelector('.stage canvas'))).toBe(true);
  // the closing scene locks the first byte by itself, and opens it again
  await page.waitForTimeout(3000);
  await expectCanvasPainted(page, '.level-stage canvas');
  await expectNoErrors(guards);
});

test('the attic: be the machine, then hand the trickster its own manual', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await enter(page, 'T01');
  await page.mouse.click(656, 660);
  await page.mouse.click(726, 660);
  await expect(page.getByTestId('t01-predict-0')).toHaveValue('*11**');
  // a card that does not match stays where it is, the right one moves the head
  await page.mouse.click(486, 322);
  await expect(page.getByTestId('t01-run-count')).toContainText('0 / 5');
  await page.mouse.click(497, 287);
  await expect(page.getByTestId('t01-run-count')).toContainText('1 / 5');
  // a plain click on the crank is one step as well
  await page.mouse.click(960, 628);
  await expect(page.getByTestId('t01-run-count')).toContainText('2 / 5');

  await enter(page, 'T03');
  await draw(page, [[700, 568], [740, 545], [775, 560]]);
  await expect(page.getByTestId('t03-says-1')).toBeVisible();
  await page.mouse.click(352, 467);
  await page.mouse.click(996, 497);
  await expect(page.getByTestId('t03-says-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('t03-actual-0')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  await draw(page, [[340, 645], [380, 600], [405, 575]]);
  await expect(page.getByTestId('t03-progress')).toContainText('已拆穿 1 个');
  await expectNoErrors(guards);
});
