import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ALL_LESSONS, ALL_SANDBOXES } from '../../src/platform/catalog.ts';
import { V2_KEY, demoWorkspace, openApp, useLocalChrome } from './helpers.ts';

useLocalChrome();

const introsSeen = Object.fromEntries([...ALL_LESSONS, ...ALL_SANDBOXES].map((l) => [l.id, true]));
const SAMPLE: Array<[string, string]> = [
  ['map', '#/'],
  ['world', '#/w/cpu'],
  ['bits/D02', '#/w/bits/D02'],
  ['logic/L04', '#/w/logic/L04'],
  ['cpu/R04', '#/w/cpu/R04'],
  ['compiler/C01', '#/w/compiler/C01'],
  ['os/O03', '#/w/os/O03'],
  ['algo/A02', '#/w/algo/A02'],
  ['ai/N08', '#/w/ai/N08'],
  ['theory/T01', '#/w/theory/T01'],
  ['sound/play', '#/app/sound/play'],
  ['sound/inspect', '#/app/sound/inspect'],
  ['sound/build', '#/app/sound/build'],
  ['tree/play', '#/app/tree/play'],
  ['tree/inspect', '#/app/tree/inspect'],
  ['tree/build', '#/app/tree/build'],
  ['video/play', '#/app/video/play'],
  ['video/inspect', '#/app/video/inspect'],
  ['video/build', '#/app/video/build'],
  ['boot/play', '#/app/boot/play'],
  ['boot/inspect', '#/app/boot/inspect'],
  ['boot/build', '#/app/boot/build'],
  ['disk/play', '#/app/disk/play'],
  ['disk/inspect', '#/app/disk/inspect'],
  ['disk/build', '#/app/disk/build'],
  ['arm/play', '#/app/arm/play'],
  ['arm/inspect', '#/app/arm/inspect'],
  ['arm/build', '#/app/arm/build'],
  ['lock/play', '#/app/lock/play'],
  ['lock/inspect', '#/app/lock/inspect'],
  ['lock/build', '#/app/lock/build'],
];
// A11Y_ALL=1 audits every lesson and sandbox instead of the representative sample.
const PAGES: Array<[string, string]> = process.env.A11Y_ALL
  ? [['map', '#/'], ['atlas','#/atlas'], ['directory','#/atlas'], ['world','#/w/cpu'], ...SAMPLE.filter(([, hash]) => hash.startsWith('#/app/')), ...['maze','pixel','memory','cpu','source','gates'].map((d):[string,string]=>['play/'+d,'#/play/'+d]), ...[...ALL_LESSONS, ...ALL_SANDBOXES].map((l): [string, string] => [`${l.world}/${l.id}`, `#/w/${l.world}/${l.id}`])]
  : SAMPLE;

async function audit(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // The WebGL canvas is an image with an aria-label; its pixels are not DOM content.
    .exclude('canvas')
    .analyze();
  return result.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.length,
    sample: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
  }));
}

test.describe('accessibility (axe, WCAG 2.1 A/AA)', () => {
  test.describe.configure({ mode: "parallel" });
  for (const [name, hash] of PAGES) {
    test(`${name} has no WCAG A/AA violations`, async ({ page }) => {
      await openApp(page, hash, { key: V2_KEY, value: demoWorkspace({ introsSeen }) });
      if (name === 'directory') await page.getByTestId('atlas-list').click();
      await page.waitForTimeout(1500);
      const violations = await audit(page);
      expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
    });
  }

  test('the map and a lesson are usable with the keyboard alone', async ({ page }) => {
    await openApp(page, '#/', { key: V2_KEY, value: demoWorkspace({ introsSeen }) });
    const enter = async (name: RegExp) => {
      const button = page.getByRole('button', { name }).first();
      await expect(button).toBeVisible();
      for (let i = 0; i < 40 && !(await button.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press('Tab');
      await expect(button).toBeFocused();
      await page.keyboard.press('Enter');
    };
    // the hall leads to the journey map, and the map to the first level
    await enter(/^旅程图/);
    await expect(page.getByTestId('atlas-page')).toBeVisible();
    await enter(/^进这一站/);
    await expect(page.getByTestId('level-page')).toHaveAttribute('data-lesson', 'D01');
    // the primary actions are reachable by Tab and show a visible focus ring
    const submit = page.getByTestId('submit-grade-btn');
    for (let i = 0; i < 40 && !(await submit.evaluate((el) => el === document.activeElement)); i += 1) {
      await page.keyboard.press('Tab');
    }
    await expect(submit).toBeFocused();
    const outline = await submit.evaluate((el) => getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).boxShadow);
    expect(outline).not.toBe('none none');
  });
});
