#!/usr/bin/env node
// Dev-only label fit probe: node scripts/label-fit-probe.mjs <devUrl> <outDir> [WxH ...] [route ...]
// Needs the Vite dev server (the stage exposes window.__stage only in dev builds).
// For every visible 3D label it casts a ray through the label centre. When the ray lands on a
// mesh, it projects that mesh's bounds to the screen and reports labels wider than what they sit on.
// Also reports labels whose glyphs are under 12 px. Writes <outDir>/label-fit.json and prints a summary.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , base = 'http://127.0.0.1:5180', out = 'output/label-fit', ...rest] = process.argv;
const sizes = rest.filter((a) => /^\d+x\d+$/.test(a)).map((a) => a.split('x').map(Number));
const picked = rest.filter((a) => !/^\d+x\d+$/.test(a));
const levels = readdirSync('src/worlds').flatMap((w) => {
  try {
    return readdirSync(`src/worlds/${w}/levels`).filter((f) => f.endsWith('.level.tsx')).map((f) => `w/${w}/${f.replace('.level.tsx', '')}`);
  } catch {
    return [];
  }
});
const worlds = [...new Set(levels.map((r) => r.split('/').slice(0, 2).join('/')))];
const routes = picked.length ? picked : ['', 'atlas', ...worlds, ...levels];
const viewports = sizes.length ? sizes : [[1280, 800], [1920, 1080]];
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const report = [];
for (const [width, height] of viewports) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  // Seed before every load: the app writes its own save back on unload, so edits made later do not stick.
  const ids = levels.map((r) => r.split('/')[2]);
  await ctx.addInitScript((lessonIds) => {
    const introsSeen = Object.fromEntries(lessonIds.map((i) => [i, true]));
    localStorage.setItem('cs-workshop:workspace:v2', JSON.stringify({ version: 2, updatedAt: '2026-12-01T00:00:00.000Z', unlockMode: 'demo', quality: 'high', introsSeen, activeLessons: {}, completions: {}, drafts: {} }));
    localStorage.setItem('cs-workshop:prefs:v1', JSON.stringify({ sound: false, guide: { welcome: true, home: true, world: true, level: true } }));
  }, ids);
  const page = await ctx.newPage();
  for (const r of routes) {
    await page.goto(`${base}/?quality=high&r=${encodeURIComponent(r)}#/${r}`);
    await page.waitForTimeout(5200);
    await page.locator('[data-testid=skip-intro-btn]').click({ timeout: 300 }).catch(() => undefined);
    await page.waitForTimeout(400);
    const found = await page.evaluate(() => {
      const st = window.__stage;
      if (!st) return { error: 'no __stage (not a dev build?)' };
      const { scene, camera, canvas, Raycaster, Box3, Vector2, Vector3, Matrix4 } = st;
      const cr = canvas.getBoundingClientRect();
      const ray = new Raycaster();
      const corners = Array.from({ length: 8 }, () => new Vector3());
      const box = new Box3();
      const m = new Matrix4();
      const screenWidth = (b) => {
        const { min, max } = b;
        let lo = Infinity;
        let hi = -Infinity;
        [min.x, max.x].forEach((x, i) =>
          [min.y, max.y].forEach((y, j) =>
            [min.z, max.z].forEach((z, k) => {
              const p = corners[i * 4 + j * 2 + k].set(x, y, z).project(camera);
              const sx = (p.x * 0.5 + 0.5) * cr.width;
              lo = Math.min(lo, sx);
              hi = Math.max(hi, sx);
            })
          )
        );
        return hi - lo;
      };
      const issues = [];
      const tiny = [];
      let labels = 0;
      for (const el of document.querySelectorAll('.s-label')) {
        const holder = el.parentElement;
        if (!holder || getComputedStyle(holder).visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2) continue;
        labels += 1;
        const text = el.textContent.trim().slice(0, 40);
        for (const t of el.querySelectorAll('*')) {
          if (t.childNodes.length && [...t.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(t).fontSize) < 11.95)
            tiny.push({ text, size: getComputedStyle(t).fontSize });
        }
        if (parseFloat(getComputedStyle(el).fontSize) < 11.95 && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) tiny.push({ text, size: getComputedStyle(el).fontSize });
        const cx = r.left + r.width / 2 - cr.left;
        const cy = r.top + r.height / 2 - cr.top;
        ray.setFromCamera(new Vector2((cx / cr.width) * 2 - 1, -(cy / cr.height) * 2 + 1), camera);
        const hits = ray.intersectObjects(scene.children, true);
        for (const h of hits) {
          const o = h.object;
          if (!o.isMesh || !o.visible || !o.geometry) continue;
          if (o.material && (Array.isArray(o.material) ? o.material[0] : o.material).opacity < 0.2) continue;
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          box.copy(o.geometry.boundingBox);
          if (o.isInstancedMesh && h.instanceId !== undefined) {
            o.getMatrixAt(h.instanceId, m);
            box.applyMatrix4(m);
          }
          box.applyMatrix4(o.matrixWorld);
          const w = screenWidth(box);
          if (w < 14) continue; // a wire, pin or edge passing behind the label, not what it sits on
          if (w > cr.width * 0.45) break; // floor, backdrop or a whole machine: the label floats over it
          // Printed straight onto the object (no pill of its own) means it must fit inside it.
          const bg = getComputedStyle(el).backgroundColor;
          const printed = bg === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(bg);
          if (r.width > w + 3) issues.push({ text, label: Math.round(r.width), object: Math.round(w), ratio: +(r.width / w).toFixed(2), printed, cls: el.className.replace(/\s+/g, ' ') });
          break;
        }
      }
      return { labels, issues, tiny };
    });
    report.push({ viewport: `${width}x${height}`, route: r || 'home', ...found });
    const n = found.issues?.length ?? 0;
    if (n || found.tiny?.length || found.error) console.log(`${width}x${height} ${r || 'home'}: labels ${found.labels} wider-than-object ${n} tiny ${found.tiny?.length ?? 0} ${found.error ?? ''}`);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/label-fit.json`, JSON.stringify(report, null, 2));
const all = report.flatMap((p) => (p.issues ?? []).map((i) => ({ ...i, page: `${p.viewport} ${p.route}` })));
console.log(`pages ${report.length}, labels ${report.reduce((s, p) => s + (p.labels ?? 0), 0)}, wider-than-object ${all.length} (printed on the object ${all.filter((i) => i.printed).length}), tiny ${report.reduce((s, p) => s + (p.tiny?.length ?? 0), 0)}`);
