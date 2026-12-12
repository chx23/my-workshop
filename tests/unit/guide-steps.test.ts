import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_ANCHORS, SPOTS, WELCOME } from '../../src/platform/guide/steps.ts';

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? sources(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

describe('first-run guide steps', () => {
  const pages = sources('src/platform').filter((p) => !p.includes('/guide/'));
  const markup = pages.map((p) => readFileSync(p, 'utf8')).join('\n');

  it('points every spotlight at a control that is marked in the page source', () => {
    const missing = ALL_ANCHORS.filter((a) => !markup.includes(`data-guide="${a}"`));
    expect(missing).toEqual([]);
  });

  it('marks no control that the guide never visits', () => {
    const marked = [...markup.matchAll(/data-guide="([a-z-]+)"/g)].map((m) => m[1]);
    expect(marked.filter((a) => !ALL_ANCHORS.includes(a))).toEqual([]);
  });

  it('keeps each tour short and each sentence readable', () => {
    expect(WELCOME).toHaveLength(3);
    expect(SPOTS.home.length).toBeLessThanOrEqual(5);
    expect(SPOTS.world.length).toBeLessThanOrEqual(5);
    expect(SPOTS.level.length).toBeLessThanOrEqual(5);
    for (const s of Object.values(SPOTS).flat()) {
      expect(s.body.length, s.anchor).toBeLessThanOrEqual(64);
      expect(s.body, s.anchor).not.toMatch(/ · /);
    }
    expect(new Set(ALL_ANCHORS).size).toBe(ALL_ANCHORS.length);
  });
});
