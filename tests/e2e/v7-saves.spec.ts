import { expect, test, type Page } from '@playwright/test';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectNoErrors, openApp, originOf, useLocalChrome } from './helpers.ts';

useLocalChrome();

const JOURNEY = 'cs-workshop:journey:v1';
const at = '2026-12-22T00:00:00.000Z';
const read = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}'), key);
const journeyWith = (rate: number, acts: Record<string, unknown> = {}) => ({ version: 1, relics: {}, acts, drafts: { sound: { v: 1, rate, bits: 5 } } });
const importFile = (page: Page, value: unknown) =>
  page.getByTestId('import-json-input').setInputFiles({ name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });
/** Longer than the half second after which the application saves. */
const settle = (page: Page) => page.waitForTimeout(900);

test('a file whose journey cannot be read changes nothing, not even the half that can', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/sound/play');
  await page.getByTestId('sound-rate').fill('4');
  await expect.poll(async () => (await read(page, JOURNEY)).drafts?.sound?.rate).toBe(8000);
  const before = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  const done = { L01: { lessonId: 'L01', origin: 'user', completedAt: at, hintsUsed: 0 } };
  for (const journey of [null, { version: 2 }, { version: 1, acts: [] }]) {
    await importFile(page, { ...demoWorkspace({ completions: done }), journey });
    await expect(page.getByTestId('app-toast').last()).toContainText('现在的进度没有动');
  }
  await settle(page);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe(before);
  expect(await originOf(page, 'L01')).toBeUndefined();
  await expectNoErrors(guards);
});

test('an import or a reset inside an application takes its place: the old machine is not written back', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/app/sound/play');
  await page.getByTestId('sound-rate').fill('4');
  // at once, while the change is still waiting to be saved
  await importFile(page, { ...demoWorkspace(), journey: journeyWith(24_000, { 'sound:play': { completedAt: at, origin: 'user' } }) });
  await expect(page.getByTestId('app-toast').last()).toContainText('存档已导入');
  await expect(page.getByTestId('sound-rate')).toHaveValue('7');
  await expect(page.getByTestId('app-act-play')).toHaveAttribute('data-done', 'user');
  await settle(page);
  expect((await read(page, JOURNEY)).drafts.sound).toMatchObject({ rate: 24_000, bits: 5 });

  await page.getByTestId('sound-rate').fill('1');
  await page.getByTestId('settings-menu-btn').click();
  await page.getByTestId('reset-progress-btn').click();
  await page.getByTestId('confirm-reset-btn').click();
  await expect(page.getByTestId('sound-rate')).toHaveValue('2');
  await expect(page.getByTestId('app-act-play')).toHaveAttribute('data-done', 'none');
  await settle(page);
  await page.reload();
  await expect(page.getByTestId('sound-rate')).toHaveValue('2');
  expect((await read(page, JOURNEY)).acts).toEqual({});
  await expectNoErrors(guards);
});

test('two tabs share one save: neither loses what the other did, and a reset in one reaches the other', async ({ page, context }) => {
  test.setTimeout(60_000);
  await openApp(page, '#/app/sound/play', { key: V2_KEY, value: demoWorkspace() });
  await expect(page.getByTestId('app-page')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/?quality=low#/app/disk');
  await expect(other.getByTestId('app-page')).toBeVisible();
  await settle(other);

  // the first tab finishes an act and a lesson, as its own code would write them
  await page.evaluate(
    ([key, v2, when]) => {
      const j = JSON.parse(localStorage.getItem(key)!);
      localStorage.setItem(key, JSON.stringify({ ...j, acts: { ...j.acts, 'sound:play': { completedAt: when, origin: 'user' } } }));
      const w = JSON.parse(localStorage.getItem(v2)!);
      localStorage.setItem(v2, JSON.stringify({ ...w, completions: { ...w.completions, L01: { lessonId: 'L01', origin: 'user', completedAt: when, hintsUsed: 0 } } }));
    },
    [JOURNEY, V2_KEY, at] as const,
  );
  await expect(other.getByTestId('topbar-progress-badge')).toContainText('检查点 1/');
  // the other one goes on with its own things and writes them
  await other.getByTestId('settings-menu-btn').click();
  await other.getByTestId('unlock-guided').click();
  await other.keyboard.press('Escape');
  await other.evaluate(() => (location.hash = '#/app/video'));
  await expect(other.locator('[data-app="video"]')).toBeVisible();
  await settle(other);
  await expect.poll(async () => (await read(page, V2_KEY)).unlockMode).toBe('guided');
  expect(await originOf(page, 'L01')).toBe('user');
  const j = await read(page, JOURNEY);
  expect(j.acts['sound:play'].origin).toBe('user');
  expect(Object.keys(j.drafts).sort()).toEqual(['disk', 'sound', 'video']);

  await page.getByTestId('settings-menu-btn').click();
  await page.getByTestId('reset-progress-btn').click();
  await page.getByTestId('confirm-reset-btn').click();
  await expect(other.getByTestId('topbar-progress-badge')).toContainText('检查点 0/');
  await other.close({ runBeforeUnload: false });
  await settle(page);
  expect((await read(page, JOURNEY)).acts).toEqual({});
  expect(await originOf(page, 'L01')).toBeUndefined();
});

test('a draft the level can no longer read is set aside before the level writes its own', async ({ page }) => {
  const guards = attachErrorGuards(page);
  const old = { tab: 'enc', n: '91', phi: '72', e: 5, d: '29', enc: [11, 47], dec: [null, null] };
  await openApp(page, '#/w/theory/T05', { key: V2_KEY, value: demoWorkspace({ introsSeen: { T05: true }, drafts: { 'v3:T05': old } }) });
  await expect(page.getByTestId('app-toast')).toContainText('旧草稿另存了一份');
  await expect.poll(async () => (await read(page, V2_KEY)).drafts['v3:T05'].n).toBe('');
  expect((await read(page, V2_KEY)).drafts['kept:v3:T05']).toEqual(old);
  // said once
  await page.reload();
  await expect(page.getByTestId('level-page')).toBeVisible();
  await settle(page);
  await expect(page.getByTestId('app-toast')).toHaveCount(0);
  expect((await read(page, V2_KEY)).drafts['kept:v3:T05']).toEqual(old);
  await expectNoErrors(guards);
});

test('an open level starts again when another tab clears or imports, and does not write its old work back', async ({ page, context }) => {
  await openApp(page, '#/w/bits/D01', { key: V2_KEY, value: demoWorkspace({ introsSeen: { D01: true } }) });
  await page.getByTestId('d01-bits-1').click();
  await expect(page.getByTestId('d01-value')).toHaveText('2');
  await settle(page);
  const mine = (await read(page, V2_KEY)).drafts['v3:D01'];
  const other = await context.newPage();
  await other.goto('/?quality=low#/atlas');
  await other.getByTestId('settings-menu-btn').click();
  await other.getByTestId('reset-progress-btn').click();
  await other.getByTestId('confirm-reset-btn').click();
  await expect(page.getByTestId('d01-value')).toHaveText('0');
  await settle(page);
  expect((await read(page, V2_KEY)).drafts['v3:D01']).not.toEqual(mine);

  await page.getByTestId('d01-bits-2').click();
  await importFile(other, demoWorkspace({ introsSeen: { D01: true }, drafts: { 'v3:D01': mine } }));
  await expect(page.getByTestId('d01-value')).toHaveText('2');
  await settle(page);
  expect((await read(page, V2_KEY)).drafts['v3:D01']).toEqual(mine);
});

test('an export holds the change made a moment ago, on a level and in an application', async ({ page }) => {
  const exported = async () => {
    await page.getByTestId('settings-menu-btn').click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-json-btn').click()]);
    const parts: Buffer[] = [];
    for await (const part of await file.createReadStream()) parts.push(part as Buffer);
    return JSON.parse(Buffer.concat(parts).toString());
  };
  await openApp(page, '#/app/sound/play');
  await page.getByTestId('sound-rate').fill('4');
  // a demonstration right after must not cost the change either
  await page.getByTestId('auto-solve-btn').click();
  expect((await exported()).journey.drafts.sound.rate).toBe(8000);

  await page.evaluate(() => (location.hash = '#/w/bits/D01'));
  await page.getByTestId('d01-bits-1').click();
  const file = await exported();
  await settle(page);
  expect(file.drafts['v3:D01']).toEqual((await read(page, V2_KEY)).drafts['v3:D01']);
  await expect(page.getByTestId('d01-value')).toHaveText('2');
});
