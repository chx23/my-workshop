import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { SECTORS, trackOf } from '../../src/apps/disk/engine/drive.ts';
import { homeOf } from '../../src/apps/disk/engine/files.ts';
import { work } from '../../src/apps/disk/engine/job.ts';
import { personOf } from '../../src/apps/disk/engine/people.ts';
import { survey } from '../../src/apps/disk/engine/survey.ts';
import { ms, planOf, restore, WANTED } from '../../src/apps/disk/model.ts';
import { attachErrorGuards, expectCanvasPainted, expectNoErrors, expectZeroOuterScroll, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const panel = (page: Page) => page.getByTestId('disk-panel');
/** The machine has finished what it was doing. */
const still = (page: Page) => expect(panel(page)).toHaveAttribute('data-run', 'no', { timeout: 25_000 });
const done = (page: Page) => expect(page.getByTestId('app-act-done')).toContainText('这一幕通过', { timeout: 5000 });
const settled = async (page: Page) => {
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await expectCanvasPainted(page, '.level-stage canvas');
};
type Spot = readonly [number, number];
const drag = async (page: Page, [x0, y0]: Spot, [x1, y1]: Spot) => {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 5 });
  await page.mouse.move(x1, y1, { steps: 5 });
  await page.mouse.up();
};
/** Clicks in the scene until the scene answers, however long the room takes to stand on a busy machine. */
const press = (page: Page, [x, y]: Spot, answer: () => Promise<void>) =>
  expect(async () => {
    await page.mouse.click(x, y);
    await answer();
  }).toPass({ timeout: 20_000 });
const running = (page: Page, what: string) => () => expect(panel(page)).toHaveAttribute('data-run', what, { timeout: 900 });
const chosen = (page: Page, id: string) => () => expect(page.getByTestId(id)).toHaveAttribute('aria-pressed', 'true', { timeout: 900 });

test('all three acts from the keyboard: guess, answer, break, mend, fail, pass', async ({ page }) => {
  test.setTimeout(180_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/disk/play');
  await settled(page);
  await expectZeroOuterScroll(page);
  const account = page.getByTestId('disk-account');
  const enter = async (id: string) => {
    await page.getByTestId(id).focus();
    await page.keyboard.press('Enter');
  };
  const slide = async (id: string, key: string, times: number) => {
    await page.getByTestId(id).focus();
    for (let i = 0; i < times; i += 1) await page.keyboard.press(key);
  };

  // the wrong track first
  await expect(page.getByTestId('disk-hundred')).toBeDisabled();
  await enter('disk-go');
  await expect(panel(page)).toHaveAttribute('data-run', 'seek');
  await still(page);
  await expect(account).toContainText('没有要找的人');
  let at = 0;
  for (const id of WANTED) {
    const track = trackOf(homeOf(id));
    await slide('disk-track', track > at ? 'ArrowRight' : 'ArrowLeft', Math.abs(track - at));
    await expect(page.getByTestId('disk-track')).toHaveValue(String(track));
    await enter('disk-go');
    await still(page);
    await expect(account).toContainText(`找到${personOf(id)!.name}`);
    at = track;
  }
  await expect(page.getByTestId('app-act-done')).toHaveCount(0);
  await enter('disk-hundred');
  await expect(panel(page)).toHaveAttribute('data-run', 'hundred');
  await still(page);
  await done(page);

  // one block address, down to the gates
  const last = homeOf(WANTED[2]);
  await page.getByTestId('trace-btn').click();
  const trace = page.getByTestId('trace-down');
  await expect(trace).toContainText(`第 ${trackOf(last)} 道，等到第 ${last % SECTORS} 扇区`);
  for (let i = 0; i < 11; i += 1) await page.getByTestId('trace-next').click();
  await expect(page.getByTestId('trace-check')).toHaveAttribute('data-same', 'true');
  await page.keyboard.press('Escape');
  await expect(trace).toHaveCount(0);

  await enter('next-act-btn');
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'inspect');
  await expect(page.getByTestId('disk-bills')).toHaveCount(0);
  // nothing is picked for the player, and without a pick there is no answer
  const open = async () => {
    for (const o of ['sequence', 'index', 'hash']) await expect(page.getByTestId(`disk-org-${o}`)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('disk-reveal')).toBeDisabled();
    await expect(page.getByTestId('disk-ask')).toContainText('先猜');
  };
  await open();
  await enter('disk-org-index');
  await expect(page.getByTestId('disk-ask')).toHaveCount(0);
  await enter('disk-reveal');
  await still(page);
  await expect(page.getByTestId('disk-bills')).toContainText('哈希文件读 1 块');
  // the index is in memory now; without power it has to be read again
  await enter('disk-again');
  await still(page);
  await expect(page.getByTestId('disk-power')).toBeEnabled();
  await enter('disk-power');
  await expect(page.getByTestId('disk-power')).toBeDisabled();
  await enter('disk-probe-range');
  await open();
  await enter('disk-org-hash');
  await enter('disk-reveal');
  await still(page);
  await expect(page.getByTestId('disk-bills')).toContainText('哈希文件读 41 块');
  await enter('disk-probe-buckets');
  const chain = page.getByTestId('disk-chain');
  await slide('disk-buckets', 'ArrowLeft', 1);
  await expect(chain).toHaveAttribute('data-used', '8');
  await expect(chain).toHaveAttribute('data-most', String(survey({ ...planOf(restore(), 'hash'), buckets: 40 }).most));
  await enter('disk-again');
  await still(page);
  await expect(chain).toContainText('把它修好');
  await expect(page.getByTestId('app-act-done')).toHaveCount(0);
  await slide('disk-buckets', 'ArrowRight', 1);
  await enter('disk-again');
  await still(page);
  await done(page);

  await enter('next-act-btn');
  await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', 'build');
  // as it was left: from the front of the file every time
  await enter('submit-grade-btn');
  await expect(page.getByTestId('app-page')).toContainText('每次都从文件开头读起');
  // the end of a trial does not take the verdict away
  await enter('disk-choose-hash');
  await enter('disk-trial');
  await enter('submit-grade-btn');
  await expect(page.getByTestId('app-page')).toContainText('全班只落进 8 个桶');
  await page.waitForTimeout(9000);
  await expect(page.getByTestId('app-page')).toContainText('全班只落进 8 个桶');
  await slide('disk-choose-buckets', 'ArrowRight', 2);
  await slide('disk-main', 'Home', 1);
  await slide('disk-main', 'ArrowRight', 6);
  await expect(page.getByTestId('disk-main')).toHaveValue('6');
  await enter('submit-grade-btn');
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过');
  await expectNoErrors(guards);
});

test('the first two acts with the pointer in the scene alone', async ({ page }) => {
  test.setTimeout(180_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/disk/play');
  await settled(page);
  const account = page.getByTestId('disk-account');
  const names = WANTED.map((id) => personOf(id)!.name);
  // a sector under the pointer is a sector to read
  await press(page, [300, 480], running(page, 'seek'));
  await still(page);
  await expect(page.getByTestId('disk-track')).not.toHaveValue('0');
  await page.getByTestId('reset-level-btn').click();
  await expect(page.getByTestId('disk-track')).toHaveValue('0');
  // the arm: head on track 0, then on track 7
  await expect(async () => {
    await drag(page, [568, 277], [530, 307]);
    await running(page, 'seek')();
  }).toPass({ timeout: 20_000 });
  await still(page);
  await expect(account).toContainText(`找到${names[0]}`);
  // same track: the arm is only touched
  await page.mouse.click(640, 400);
  await still(page);
  await expect(account).toContainText(`找到${names[1]}`);
  await drag(page, [530, 307], [500, 337]);
  await still(page);
  await expect(account).toContainText(`找到${names[2]}`);
  await page.mouse.click(1256, 735);
  await expect(panel(page)).toHaveAttribute('data-run', 'hundred');
  await still(page);
  await done(page);

  await page.getByTestId('next-act-btn').click();
  await settled(page);
  // the last key is dead until one of the three has been picked, the file that lies there included
  await page.mouse.click(1175, 738);
  await page.waitForTimeout(400);
  await expect(panel(page)).toHaveAttribute('data-run', 'no');
  await expect(page.getByTestId('disk-reveal')).toBeDisabled();
  await press(page, [995, 675], chosen(page, 'disk-org-sequence'));
  await expect(page.getByTestId('disk-reveal')).toBeEnabled();
  await press(page, [1147, 675], chosen(page, 'disk-org-index'));
  await page.mouse.click(1175, 738);
  await expect(panel(page)).toHaveAttribute('data-run', 'reveal');
  await still(page);
  await expect(panel(page)).toHaveAttribute('data-shown', 'find');
  await press(page, [1128, 620], chosen(page, 'disk-probe-range'));
  await page.mouse.click(1175, 738);
  await expect(page.getByTestId('disk-reveal')).toBeDisabled();
  await press(page, [1302, 675], chosen(page, 'disk-org-hash'));
  await page.mouse.click(1175, 738);
  await expect(panel(page)).toHaveAttribute('data-run', 'reveal');
  await still(page);
  await expect(panel(page)).toHaveAttribute('data-shown', 'find,range');
  await press(page, [1272, 620], chosen(page, 'disk-probe-buckets'));
  await drag(page, [1010, 682], [985, 692]);
  await expect(page.getByTestId('disk-chain')).toHaveAttribute('data-used', '8');
  await page.mouse.click(1260, 740);
  await expect(panel(page)).toHaveAttribute('data-run', 'again');
  await still(page);
  await drag(page, [985, 692], [1010, 682]);
  await expect(page.getByTestId('disk-chain')).toHaveAttribute('data-used', '41');
  await page.mouse.click(1260, 740);
  await expect(panel(page)).toHaveAttribute('data-run', 'again');
  await still(page);
  await done(page);
  await expectNoErrors(guards);
});

test('the commission with the pointer: files are carried to their tracks', async ({ page }) => {
  test.setTimeout(90_000);
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/disk/build');
  await settled(page);
  await press(page, [1072, 620], chosen(page, 'disk-choose-index'));
  await press(page, [1035, 678], chosen(page, 'disk-choose-partial'));
  // on top of the log: wrong answers
  await drag(page, [697, 678], [420, 678]);
  await expect(page.getByTestId('disk-main')).toHaveValue('5');
  await expect(page.getByTestId('disk-report')).toContainText('互相盖掉');
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-page')).toContainText('日志把记录盖掉了');
  await drag(page, [420, 678], [465, 678]);
  await expect(page.getByTestId('disk-main')).toHaveValue('6');
  await drag(page, [93, 727], [282, 727]);
  await expect(page.getByTestId('disk-index-track')).toHaveValue('4');
  await page.mouse.click(1175, 740);
  await expect(panel(page)).toHaveAttribute('data-run', 'trial');
  await still(page);
  const r = work({ org: 'index', main: 6, index: 'partial', indexTrack: 4, buckets: 40 });
  await expect(page.getByTestId('disk-report')).toContainText(`28 次全对；总时间不超过 1,000 毫秒：用了 ${ms(r.bill.total)} 毫秒`);
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('全部通过');
  // the journey goes on from here, also while the disk is still turning
  await page.getByTestId('disk-trial').click();
  await page.evaluate(() => void (location.hash = '#/'));
  await expect(page.getByTestId('app-page')).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle', { timeout: 5000 });
  await expectNoErrors(guards);
});

test('with reduced motion nothing is waited for', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/disk/inspect');
  await expect(page.getByTestId('disk-reveal')).toBeVisible();
  await page.getByTestId('disk-org-sequence').click();
  await page.getByTestId('disk-reveal').click();
  await expect(page.getByTestId('disk-bills')).toContainText('顺序文件读 31 块', { timeout: 1500 });
  await expectNoErrors(guards);
});

test('demonstrations finish every act and stay out of own work', async ({ page }) => {
  test.setTimeout(150_000);
  await openApp(page, '#/app/disk/build');
  await page.getByTestId('disk-main').fill('3');
  await page.getByTestId('auto-solve-btn').click();
  await page.getByTestId('auto-solve-speed-4').click();
  await expect(page.getByTestId('auto-solve-bar')).toHaveAttribute('data-status', 'ready_to_submit', { timeout: 30_000 });
  await page.getByTestId('submit-grade-btn').click();
  await expect(page.getByTestId('app-act-done')).toContainText('演示走完了');
  await page.getByRole('button', { name: '返回我的进度' }).click();
  await expect(page.getByTestId('disk-main')).toHaveValue('3');
  for (const act of ['play', 'inspect']) {
    await page.getByTestId(`app-act-${act}`).click();
    await expect(page.getByTestId('app-page')).toHaveAttribute('data-act', act);
    await page.getByTestId('auto-solve-btn').click();
    await page.getByTestId('auto-solve-speed-4').click();
    await expect(page.getByTestId('app-act-done')).toContainText('演示走完了', { timeout: 60_000 });
  }
});

test('the strips leave the scene its room, and pass the accessibility audit', async ({ page }) => {
  test.setTimeout(60_000);
  for (const [act, click] of [['play', ''], ['inspect', ''], ['inspect', 'disk-probe-buckets'], ['build', 'disk-choose-index']]) {
    await openApp(page, `#/app/disk/${act}`);
    if (click) await page.getByTestId(click).click();
    await page.waitForTimeout(600);
    const share = await page.evaluate(() => {
      const shown = [...document.querySelectorAll('[data-testid=app-page] .chip--strong')].map((e) => e.getBoundingClientRect());
      return shown.reduce((s, r) => s + r.width * r.height, 0) / (innerWidth * innerHeight);
    });
    expect(share, `${act} ${click}`).toBeGreaterThan(0.01);
    expect(share, `${act} ${click}`).toBeLessThan(0.22);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), `${act} ${click}`).toEqual([]);
  }
});
