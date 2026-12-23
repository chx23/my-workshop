import { describe, expect, it } from 'vitest';
import { APPS } from '../../src/platform/apps.ts';
import { chapters } from '../../src/platform/chapters.ts';
import type { CompletionRecord } from '../../src/platform/contracts.ts';
import { emptyJourney } from '../../src/platform/journey.ts';
import { directory, OPEN_SIEVE, type Sieve } from '../../src/platform/map/directory.ts';

const stations = chapters.filter((c) => c.story);
const rec = (lessonId: string, origin: 'user' | 'auto'): CompletionRecord => ({ lessonId, completedAt: '2026-12-10T00:00:00.000Z', origin, hintsUsed: 0 });
const ids = (sieve: Partial<Sieve>, records: Record<string, CompletionRecord> = {}) => directory(records, emptyJourney, { ...OPEN_SIEVE, ...sieve }).flatMap((s) => s.entries.map((e) => e.id));

describe('the quick directory', () => {
  it('lists every chapter and every application once', () => {
    const all = ids({});
    expect(all).toHaveLength(stations.length + APPS.length);
    expect(new Set(all).size).toBe(all.length);
  });
  it('finds a chapter by an act inside it, by its number and by its words', () => {
    expect(ids({ text: 'd02' })).toEqual(['D01']);
    expect(ids({ text: '  补码 ' })).toContain('D01');
    expect(ids({ text: '机械臂' })).toContain('arm');
    expect(ids({ text: '没有这一关' })).toEqual([]);
  });
  it('thins by world and by state', () => {
    expect(ids({ world: 'bits' })).toEqual(stations.filter((c) => c.world === 'bits').map((c) => c.id));
    const [first, second] = stations;
    const records = Object.fromEntries([...first.stepIds.map((id) => [id, rec(id, 'user')]), ...second.stepIds.map((id) => [id, rec(id, 'auto')])]);
    expect(ids({ state: 'own' }, records)).toEqual([first.id]);
    expect(ids({ state: 'seen' }, records)).toEqual([second.id]);
    expect(ids({ state: 'dark' }, records)).not.toContain(first.id);
  });
});
