import { expect, test, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { homeView, LEAN, LIFT } from '../../src/platform/exhibits/view.ts';
import { atlasView } from '../../src/platform/map/view.ts';
import { STATION_BY_ID } from '../../src/platform/map/route.ts';
import { V2_KEY, attachErrorGuards, demoWorkspace, expectCanvasPainted, expectNoErrors, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const APPS = ['sound', 'video', 'boot', 'disk', 'arm', 'tree', 'lock'];
const intros = { introsSeen: { D01: true, D04: true, L01: true } };
const workspace = (over: Record<string, unknown> = {}) => ({ key: V2_KEY, value: demoWorkspace({ ...intros, ...over }) });
const map = (page: Page) => page.getByTestId('map-page');
const ready = async (page: Page) => {
  await expect(map(page)).toHaveAttribute('data-hall', 'open');
  await expectCanvasPainted(page);
};
/** Where a point of the scene is on the page, seen from a resting camera. */
async function project(page: Page, view: { position: readonly number[]; target: readonly number[] }, point: Vector3) {
  const box = (await page.locator('.stage canvas').boundingBox())!;
  const lens = new PerspectiveCamera(42, box.width / box.height, 0.1, 400);
  lens.position.fromArray([...view.position]);
  lens.lookAt(new Vector3().fromArray([...view.target]));
  lens.updateMatrixWorld();
  const p = point.clone().project(lens);
  return { x: box.x + (box.width * (p.x + 1)) / 2, y: box.y + (box.height * (1 - p.y)) / 2 };
}
const aspect = async (page: Page) => {
  const box = (await page.locator('.stage canvas').boundingBox())!;
  return box.width / box.height;
};
/** Presses on the bare floor of the hall, beside the console's controls, and pulls sideways. */
async function pull(page: Page, dx: number, steps: number) {
  await page.mouse.move(1000, 150);
  await page.mouse.down();
  await page.mouse.move(1000 + dx, 152, { steps });
  await page.mouse.up();
}

test('every machine can be brought to the front, with its words and its way in', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/', workspace());
  await ready(page);
  await expect(page.getByTestId('hero-primary-cta')).toBeVisible();
  for (const id of APPS) {
    await page.getByTestId(`exhibit-${id}`).click();
    await expect(map(page)).toHaveAttribute('data-focus', id);
    await expect(page.getByTestId(`exhibit-${id}`)).toHaveAttribute('aria-current', 'true');
    const placard = page.getByTestId('exhibit-placard');
    await expect(placard.getByRole('heading', { level: 1 })).not.toBeEmpty();
    expect(await placard.locator('li').count()).toBeGreaterThan(1);
    await expect(page.getByTestId(`app-link-${id}`)).toBeVisible();
  }
  await expect(map(page)).toHaveAttribute('data-paused', 'true');
  await page.getByTestId('exhibit-prev').click();
  await expect(map(page)).toHaveAttribute('data-focus', 'tree');
  await page.getByTestId('exhibit-next').click();
  await expect(map(page)).toHaveAttribute('data-focus', 'lock');
  // past the last one the whole hall comes back, and there every plate is a way in again
  await page.getByTestId('exhibit-next').click();
  await expect(map(page)).toHaveAttribute('data-focus', 'console');
  await expect(page.getByTestId('exhibit-next')).toHaveCount(0);
  await page.getByTestId('exhibit-lock').click();
  await expect(map(page)).toHaveAttribute('data-focus', 'lock');
  await page.getByRole('button', { name: '回到大厅' }).click();
  await expect(map(page)).toHaveAttribute('data-focus', 'console');
  await expectNoErrors(guards);
});

test('a real drag leads along the exhibits: a slow one moves one place, a throw runs further', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/', workspace());
  await ready(page);
  await pull(page, -380, 40);
  await expect(map(page)).toHaveAttribute('data-focus', 'sound');
  await expect(map(page)).toHaveAttribute('data-paused', 'true');
  // to the right it comes back
  await pull(page, 380, 40);
  await expect(map(page)).toHaveAttribute('data-focus', 'console');
  // a tremble is not a drag, and nothing behind the bare floor takes the click
  await pull(page, 3, 2);
  await page.waitForTimeout(500);
  await expect(map(page)).toHaveAttribute('data-focus', 'console');
  // the same short way, thrown: it runs on past the next machine
  await pull(page, -260, 3);
  await expect(map(page)).toHaveAttribute('data-focus', /^(video|boot)$/);
  await expectNoErrors(guards);
});

test('the console keeps its own controls: pulling the stick walks, it does not leave the console', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/', workspace());
  await ready(page);
  const ball = new Vector3(-5.35, 2.51, 0.35).applyAxisAngle(new Vector3(1, 0, 0), LEAN).add(new Vector3(0, LIFT, 0));
  const { x, y } = await project(page, homeView(0, await aspect(page)), ball);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 46, { steps: 8 });
  await page.mouse.up();
  await expect(page).toHaveURL(/#\/play\/maze$/);
  await expect(page.getByTestId('maze-position')).toContainText('(2, 1)　1 步');
});

test('arrows walk the maze in front of the console and lead on from the others', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/', workspace());
  await ready(page);
  await expect(page.getByTestId('hero-primary-cta')).toContainText('启动游戏机');
  await page.keyboard.press('ArrowUp');
  await expect(page).toHaveURL(/#\/play\/maze$/);
  await expect(page.getByTestId('maze-position')).toContainText('1 步');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hero-primary-cta')).toContainText('继续这局');
  await expect(map(page)).toHaveAttribute('data-focus', 'console');
  await page.getByTestId('exhibit-disk').focus();
  await page.keyboard.press('Enter');
  await expect(map(page)).toHaveAttribute('data-focus', 'disk');
  await page.keyboard.press('ArrowRight');
  await expect(map(page)).toHaveAttribute('data-focus', 'arm');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(map(page)).toHaveAttribute('data-focus', 'arm');
  await page.keyboard.press('Escape');
  await expect(map(page)).toHaveAttribute('data-focus', 'console');
});

test('into a machine by button, and back to the same machine', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/', workspace());
  await ready(page);
  await page.getByTestId('exhibit-arm').click();
  await page.getByTestId('app-link-arm').click();
  await expect(page).toHaveURL(/#\/app\/arm$/);
  await expect(page.getByTestId('app-page')).toBeVisible();
  await page.goBack();
  await expect(map(page)).toHaveAttribute('data-focus', 'arm');
  await expect(page.getByTestId('app-link-arm')).toBeVisible();
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  await expectCanvasPainted(page);
  await expectNoErrors(guards);
});

test('the wheel goes into whatever is in front, and a hand on the table calls the flight back', async ({ page }) => {
  await openApp(page, '#/', workspace());
  await ready(page);
  await page.getByTestId('exhibit-arm').click();
  await expect(map(page)).toHaveAttribute('data-focus', 'arm');
  await page.waitForTimeout(900);
  // changed their mind before landing
  await page.getByTestId('app-link-arm').click();
  await page.waitForTimeout(120);
  await page.getByTestId('exhibit-disk').click();
  await expect(map(page)).toHaveAttribute('data-focus', 'disk');
  await page.waitForTimeout(900);
  await expect(page).toHaveURL(/#\/$/);
  await page.getByTestId('exhibit-arm').click();
  await expect(map(page)).toHaveAttribute('data-focus', 'arm');
  await page.waitForTimeout(700);
  await page.mouse.move(960, 330);
  await page.mouse.wheel(0, 120);
  await expect(page).toHaveURL(/#\/app\/arm$/);
  await page.goBack();
  await expect(map(page)).toHaveAttribute('data-focus', 'arm');
  await page.getByTestId('exhibit-console').click();
  await expect(map(page)).toHaveAttribute('data-focus', 'console');
  await page.waitForTimeout(700);
  await page.mouse.move(960, 330);
  await page.mouse.wheel(0, 120);
  await expect(page).toHaveURL(/#\/play\/maze$/);
  await expect(page.getByTestId('maze-position')).toBeVisible();
});

test('the journey map: stations by keyboard and by pointing at the model itself', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '#/atlas', workspace());
  await expectCanvasPainted(page);
  await expect(page.locator('[data-testid^="stop-"]')).toHaveCount(25);
  await page.getByTestId('stop-D04').focus();
  // keyboard focus already rides there; Enter goes in
  await expect(page.getByTestId('stopboard')).toContainText('把一张图存下来');
  await expect(page.getByTestId('stopboard')).toContainText('一张压缩过的图');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/w\/bits\/D04$/);
  await page.goBack();
  await expect(page.getByTestId('atlas-page')).toBeVisible();
  await expect(page.locator('.app')).toHaveAttribute('data-transition', 'idle');
  // back at the station that was left, not at the start of the line
  await expect(page.getByTestId('atlas-page')).toHaveAttribute('data-halt', 'D04');
  await page.getByTestId('atlas-table').click();
  await page.waitForTimeout(400);

  const at = STATION_BY_ID.L01.at;
  const { x, y } = await project(page, atlasView('table', await aspect(page)), new Vector3(at.x, at.y + 0.35, at.z));
  await page.mouse.move(x, y);
  await expect(page.getByTestId('atlas-page')).toHaveAttribute('data-mark', 'L01');
  await expect(page.getByTestId('atlas-card')).toContainText('从一个与非门开始');
  await page.mouse.click(x, y);
  await expect(page).toHaveURL(/#\/w\/logic\/L01$/);
  await expectNoErrors(guards);
});

test('in guided mode a locked station says what is missing instead of opening', async ({ page }) => {
  await openApp(page, '#/atlas');
  await page.getByTestId('stop-T04').click();
  await expect(page.getByTestId('atlas-page')).toHaveAttribute('data-halt', 'T04');
  await page.getByTestId('placard-go').click();
  await expect(page.getByText(/这一关需要先完成/)).toBeVisible();
  await expect(page).toHaveURL(/#\/atlas$/);
  await page.getByRole('button', { name: '全部解锁' }).last().click();
  await page.getByTestId('stop-T04').click();
  await expect(page).toHaveURL(/#\/w\/theory\/T04$/);
});

test('the shelf shows what was really made, opens it, and leads back to its chapter', async ({ page }) => {
  const guards = attachErrorGuards(page);
  const at = '2026-12-02T00:00:00.000Z';
  const journey = {
    version: 1,
    relics: {
      D01: { kind: 'byte', data: { pattern: 75 }, caption: '01001011，读作 75', at },
      D04: { kind: 'image', data: { size: 'broken' }, caption: '坏掉的记录', at },
    },
    acts: {}, drafts: {},
  };
  await page.addInitScript((j) => localStorage.setItem('cs-workshop:journey:v1', JSON.stringify(j)), journey);
  await openApp(page, '#/atlas', workspace());
  await page.addInitScript((j) => localStorage.setItem('cs-workshop:journey:v1', JSON.stringify(j)), journey);
  await page.reload();
  await expect(page.getByTestId('atlas-page')).toBeVisible();
  await page.getByTestId('atlas-shelf').click();
  await expect(page.getByTestId('atlas-page')).toHaveAttribute('data-look', 'shelf');
  await expect(page.locator('[data-testid^="relic-"]')).toHaveCount(25);
  await expect(page.getByText('已经摆上 1 件，还空着 24 个位置。')).toBeVisible();
  await page.getByTestId('relic-D04').click();
  await expect(page.getByTestId('atlas-card')).toContainText('走完「把一张图存下来」');
  await expect(page.getByTestId('atlas-page')).toHaveAttribute('data-look', 'shelf');
  await page.getByTestId('relic-D01').click();
  await expect(page.getByTestId('atlas-page')).toHaveAttribute('data-look', 'piece');
  await expect(page.getByTestId('atlas-card')).toContainText('01001011，读作 75');
  await expectCanvasPainted(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('atlas-page')).toHaveAttribute('data-look', 'shelf');
  await page.getByTestId('relic-D01').click();
  await page.getByTestId('relic-go').click();
  await expect(page).toHaveURL(/#\/w\/bits\/D01$/);
  await expectNoErrors(guards);
});

test('the journey map can be reached from every exhibit', async ({ page }) => {
  await openApp(page);
  for (const id of ['console', 'disk', 'lock']) {
    await page.getByTestId(`exhibit-${id}`).click();
    await expect(page.getByTestId('map-page')).toHaveAttribute('data-focus', id);
    await page.getByTestId('open-atlas').click();
    await expect(page.getByTestId('atlas-page')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('map-page')).toHaveAttribute('data-focus', id);
  }
});

test('the tram is driven by wheel, drag and arrow keys and always comes to rest at a halt', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/atlas', workspace());
  await expectCanvasPainted(page);
  const atlas = page.getByTestId('atlas-page');
  await expect(atlas).toHaveAttribute('data-halt', 'D01');
  await page.mouse.move(1000, 420);
  await page.mouse.wheel(0, 120);
  await expect(atlas).toHaveAttribute('data-halt', 'D04');
  await expect(page.getByTestId('stopboard')).toContainText('把一张图存下来');
  await page.mouse.down();
  await page.mouse.move(1220, 425, { steps: 10 });
  await page.mouse.up();
  await expect(atlas).toHaveAttribute('data-halt', 'D01');
  await page.keyboard.press('End');
  await expect(atlas).toHaveAttribute('data-halt', 'lock');
  await page.keyboard.press('ArrowLeft');
  await expect(atlas).toHaveAttribute('data-halt', 'T04');
  await page.keyboard.press('Home');
  await expect(atlas).toHaveAttribute('data-halt', 'D01');
  // driving never opens anything by itself
  await expect(page).toHaveURL(/#\/atlas$/);
  await expectNoErrors(guards);
});

test('the quick directory finds a level by what is inside it and opens it from the keyboard', async ({ page }) => {
  const guards = attachErrorGuards(page);
  await openApp(page, '#/atlas', workspace());
  await page.getByTestId('atlas-list').click();
  await expect(page.locator('.directory__row')).toHaveCount(32);
  await expect(page.getByTestId('directory-search')).toBeFocused();
  await page.keyboard.type('补码之环');
  await expect(page.locator('.directory__row')).toHaveCount(1);
  await page.getByTestId('directory-search').fill('');
  await page.getByTestId('directory-world-os').click();
  await expect(page.locator('.directory__row')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('directory')).toHaveCount(0);
  await page.getByTestId('atlas-list').click();
  await page.getByTestId('directory-L04').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/w\/logic\/L04$/);
  await expectNoErrors(guards);
});
