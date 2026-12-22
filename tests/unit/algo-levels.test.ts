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

describe('sandbox S-ALGO', () => {
  it('starts ungraded, passes once a run is replayed to the end, and its demo reaches that point', async () => {
    const mod = await load('S-ALGO');
    expect((await mod.grade(mod.createInitialState())).passed).toBe(false);
    expect((await gradeAutoSolve(mod)).passed).toBe(true);
  });

  it('searches the sorted data and sorts the raw data', async () => {
    const { inputOf, runOf } = await import('../../src/worlds/algo/levels/sandboxRuntime.ts');
    expect(inputOf({ algo: 'binary', text: '5 1 3' })).toEqual([1, 3, 5]);
    expect(inputOf({ algo: 'insertion', text: '5 1 3, x 2000' })).toEqual([5, 1, 3]);
    const run = runOf({ algo: 'binary', text: '5 1 3', target: 3 });
    expect(run.events.at(-1)?.kind).toBe('found');
  });
});

describe('player paths the demos do not take', () => {
  it('DS02: writing Bill before Carol loses David and Fred', async () => {
    const r = await import('../../src/worlds/algo/levels/listRuntime.ts');
    const { unreachable } = await import('../../src/worlds/algo/engine/linkedList.ts');
    let s = r.reduceList(r.createListState(), { type: 'answer', id: 'path', value: r.LIST_QUESTIONS[0].expected() });
    s = r.reduceList(r.reduceList(s, { type: 'commit', id: 'path' }), { type: 'write', address: 0x33, value: r.CAROL });
    const lost = unreachable(s.mem, r.NODE_ADDRESSES.filter((a) => a !== r.CAROL));
    expect(lost.sort()).toEqual([0x3c, 0x4a]);
    expect(r.gradeList(s).passed).toBe(false);
  });

  it('DS03: queue and stack buttons do nothing before the predictions are committed', async () => {
    const r = await import('../../src/worlds/algo/levels/queueRuntime.ts');
    const s0 = r.createQueueState();
    expect(r.reduceQueueLevel(s0, { type: 'dequeue' })).toBe(s0);
    expect(r.reduceQueueLevel(s0, { type: 'push' })).toBe(s0);
  });

  it('FS01: taking the larger record counts a mistake and does not advance', async () => {
    const r = await import('../../src/worlds/algo/levels/mergeRuntime.ts');
    let s = r.createMergeState();
    s = r.reduceMerge(s, { type: 'answer', id: 'comps', value: r.MERGE_QUESTIONS[0].expected() });
    s = r.reduceMerge(s, { type: 'commit', id: 'comps' });
    const wrong = r.mergeTakes()[0].from === 0 ? 1 : 0;
    const t = r.reduceMerge(s, { type: 'take', from: wrong });
    expect(t.takes).toEqual([]);
    expect(t.mistakes).toBe(1);
  });

  it('DS04: a misplaced node is reported by slot number', async () => {
    const r = await import('../../src/worlds/algo/levels/treeRuntime.ts');
    let s = r.createTreeState();
    s = r.reduceTree(s, { type: 'select', label: 'H' });
    s = r.reduceTree(s, { type: 'place', index: 13 });
    const g = r.gradeTree(s);
    expect(g.passed).toBe(false);
    expect(g.checks[0].passed).toBe(false);
  });

  it('FS02: 40 buckets bunch the multiples of 5, the prime 41 spreads them', async () => {
    const { collisionCount } = await import('../../src/worlds/algo/engine/hashing.ts');
    const { KEYS } = await import('../../src/worlds/algo/levels/hashRuntime.ts');
    expect(collisionCount(KEYS, 40)).toBe(3);
    expect(collisionCount(KEYS, 41)).toBe(1);
  });
});
