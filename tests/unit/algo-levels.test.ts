import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { levels } from '../../src/worlds/algo/index.ts';
import { ALGO_LESSONS } from '../../src/worlds/algo/meta.ts';

const REGISTERED = ALGO_LESSONS.filter((l) => levels[l.id]);

async function load(id: string): Promise<LevelModule> {
  return levels[id]();
}

describe('algo world registry', () => {
  it('every registered module matches its lesson and has a complete brief', async () => {
    for (const lesson of REGISTERED) {
      const mod = await load(lesson.id);
      expect(mod.id).toBe(lesson.id);
      expect(mod.brief.hints).toHaveLength(3);
      expect(mod.brief.goal.length).toBeGreaterThan(8);
      expect(mod.brief.takeaway.length).toBeGreaterThan(8);
    }
  });
});

describe.each(REGISTERED.filter((l) => l.kind === 'lesson').map((l) => l.id))('level %s', (id) => {
  it('fails from the starter state', async () => {
    const mod = await load(id);
    const g = await mod.grade(mod.createInitialState());
    expect(g.passed).toBe(false);
    expect(g.checks.some((c) => !c.passed)).toBe(true);
  });

  it('passes after its own auto-solve script, which runs 15–40 s at 1×', async () => {
    const mod = await load(id);
    const g = await gradeAutoSolve(mod);
    expect(g.checks.filter((c) => !c.passed)).toEqual([]);
    expect(g.passed).toBe(true);
    expect(g.stars).toBe(3);
    const steps = mod.autoSolve(mod.createInitialState());
    const ms = steps.reduce((t, s) => t + s.delayMs, 0);
    expect(ms).toBeGreaterThanOrEqual(15000);
    expect(ms).toBeLessThanOrEqual(40000);
    expect(steps.every((s) => typeof s.caption === 'string' && s.caption.length > 0)).toBe(true);
  });

  it('round-trips drafts and falls back on garbage', async () => {
    const mod = await load(id);
    const fresh = mod.createInitialState();
    const solved = applyActions(mod, fresh, mod.autoSolve(fresh));
    if (mod.serializeDraft) {
      const draft = JSON.parse(JSON.stringify(mod.serializeDraft(solved)));
      const restored = mod.createInitialState(draft);
      expect(mod.serializeDraft(restored)).toEqual(mod.serializeDraft(solved));
      expect((await mod.grade(restored)).passed).toBe(true);
    }
    for (const bad of [null, 42, 'x', { quiz: 7, picks: 'no' }, []]) expect(mod.createInitialState(bad)).toEqual(fresh);
  });
});
