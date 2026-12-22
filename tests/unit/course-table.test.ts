import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APPS } from '../../src/platform/apps.ts';
import { LESSON_BY_ID } from '../../src/platform/catalog.ts';
import { journeyChapters } from '../../src/platform/journeys.ts';

const doc = readFileSync(new URL('../../docs/v7-course.md', import.meta.url), 'utf8');
const rows = [...doc.matchAll(/^\| ([A-Z]+\d\d) \|(.*)\|$/gm)].map((m) => [m[1], ...m[2].split('|').map((c) => c.trim())]);
const pages = (ref: string) => ref.match(/Ch\d+ p[\d–, ]*\d/g) ?? [];

describe('the course table keeps up with the site', () => {
  it('has one full row for each checkpoint, in the order of the journey', () => {
    expect(rows.map((r) => r[0])).toEqual(journeyChapters.flatMap((c) => c.stepIds));
    for (const r of rows) {
      expect(r, r[0]).toHaveLength(6);
      expect(r.every(Boolean), r[0]).toBe(true);
      expect(r[4], r[0]).toMatch(/^(课程|迁移|拓展) · /);
    }
  });

  it('names the pages the levels name', () => {
    for (const [id, , , , , ref] of rows) {
      expect(pages(LESSON_BY_ID[id].courseRef).length, id).toBeGreaterThan(0);
      for (const p of pages(LESSON_BY_ID[id].courseRef)) expect(ref, id).toContain(p);
      // what the level marks as beyond the course is marked so here too
      if (LESSON_BY_ID[id].courseRef.startsWith('拓展 ·')) expect(rows.find((r) => r[0] === id)![4], id).toMatch(/^拓展/);
    }
  });

  it('has a section with its pages for each application', () => {
    for (const app of APPS) {
      expect(doc, app.id).toContain(`### 应用　${app.title}\n`);
      expect(doc, app.id).toContain(`依据：${app.courseRef}。`);
    }
  });
});
