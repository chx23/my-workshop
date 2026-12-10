import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { levels } from '../../src/worlds/theory/index.ts';
import { THEORY_LESSONS } from '../../src/worlds/theory/meta.ts';
import T01 from '../../src/worlds/theory/levels/T01.level.tsx';
import { checkDesign, createT01State, gradeT01, invertTape, reduceT01, type T01Action, type T01State } from '../../src/worlds/theory/levels/T01.runtime.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LESSON_MODULES: [string, LevelModule<any, any>][] = [['T01', T01]];

function fold<S, A>(m: Pick<LevelModule<S, A>, 'reduce'>, s: S, actions: readonly A[]): S {
  return actions.reduce((acc, a) => m.reduce(acc, a), s);
}

describe('theory world level contract', () => {
  it('every lesson in meta has a registered loader that resolves to a module with the same id', async () => {
    for (const lesson of THEORY_LESSONS) {
      const loader = levels[lesson.id];
      expect(loader, lesson.id).toBeTypeOf('function');
      if (!loader) continue;
      const mod = await loader();
      expect(mod.id).toBe(lesson.id);
    }
  });

  for (const [id, mod] of LESSON_MODULES) {
    describe(id, () => {
      it('auto-solve reaches a state the real engine grades as passed', async () => {
        const g = await gradeAutoSolve(mod);
        expect(g.passed, JSON.stringify(g.checks)).toBe(true);
      });

      it('the initial state does not pass', async () => {
        const g = await mod.grade(mod.createInitialState());
        expect(g.passed).toBe(false);
        expect(g.checks.some((c) => !c.passed)).toBe(true);
      });

      it('demo lasts 15–40 s at 1x and every step has a caption', () => {
        const steps = mod.autoSolve(mod.createInitialState());
        const total = steps.reduce((s, a) => s + a.delayMs, 0);
        expect(total).toBeGreaterThanOrEqual(15_000);
        expect(total).toBeLessThanOrEqual(40_000);
        for (const st of steps) expect(st.caption && st.caption.length > 0).toBe(true);
      });

      it('auto-solve also finishes from the solved state and from a half-done state', async () => {
        const fresh = mod.createInitialState();
        const steps = mod.autoSolve(fresh);
        const half = applyActions(mod, fresh, steps.slice(0, Math.floor(steps.length / 2)));
        const fromHalf = applyActions(mod, half, mod.autoSolve(half));
        expect((await mod.grade(fromHalf)).passed).toBe(true);
        const done = applyActions(mod, fresh, steps);
        const again = applyActions(mod, done, mod.autoSolve(done));
        expect((await mod.grade(again)).passed).toBe(true);
      });

      it('drafts round-trip through JSON and junk drafts fall back to the initial state', async () => {
        const fresh = mod.createInitialState();
        const solved = applyActions(mod, fresh, mod.autoSolve(fresh));
        const draft = JSON.parse(JSON.stringify(mod.serializeDraft!(solved)));
        const back = mod.createInitialState(draft);
        expect((await mod.grade(back)).passed).toBe(true);
        for (const junk of [null, 42, 'x', { round: 99 }, { answers: 'no' }, []]) {
          expect(mod.serializeDraft!(mod.createInitialState(junk))).toEqual(mod.serializeDraft!(fresh));
        }
      });
    });
  }
});

describe('T01 Turing machine', () => {
  const solution: T01Action[] = [
    { type: 'addState', name: 'flip' },
    { type: 'addState', name: 'BACK' },
    { type: 'setRule', state: 'START', read: '*', write: '*', move: 'L', next: 'FLIP' },
    { type: 'setRule', state: 'FLIP', read: '0', write: '1', move: 'L', next: 'FLIP' },
    { type: 'setRule', state: 'FLIP', read: '1', write: '0', move: 'L', next: 'FLIP' },
    { type: 'setRule', state: 'FLIP', read: '*', write: '*', move: 'R', next: 'BACK' },
    { type: 'setRule', state: 'BACK', read: '0', write: '0', move: 'R', next: 'BACK' },
    { type: 'setRule', state: 'BACK', read: '1', write: '1', move: 'R', next: 'BACK' },
  ];

  it('state names are normalised; invalid names, duplicates and unknown targets are ignored', () => {
    let s = fold(T01, createT01State(), solution);
    expect(s.table.states).toEqual(['START', 'FLIP', 'BACK']);
    expect(reduceT01(s, { type: 'addState', name: 'halt' })).toBe(s);
    expect(reduceT01(s, { type: 'addState', name: '9X' })).toBe(s);
    expect(reduceT01(s, { type: 'setRule', state: 'NOPE', read: '0', write: '1', move: 'L', next: 'HALT' })).toBe(s);
    expect(reduceT01(s, { type: 'setRule', state: 'FLIP', read: '0', write: '7', move: 'L', next: 'HALT' })).toBe(s);
    s = reduceT01(s, { type: 'removeState', name: 'START' });
    expect(s.table.states).toContain('START');
  });

  it('grading runs the table: without the final BACK/* rule the machine gets stuck on every tape', () => {
    const s = fold(T01, createT01State(), solution);
    const c = checkDesign(s.table, '*1011*');
    expect(c.passed).toBe(false);
    expect(c.detail).toContain('卡住');
    expect(c.detail).toContain('BACK');
  });

  it('a machine that flips but halts on the left * fails only the head-position part', () => {
    const s = fold(T01, createT01State(), [...solution.slice(0, 5), { type: 'setRule', state: 'FLIP', read: '*', write: '*', move: 'N', next: 'HALT' }]);
    const c = checkDesign(s.table, '*10*');
    expect(c.passed).toBe(false);
    expect(c.detail).toContain('读写头');
  });

  it('the full table passes every public and hidden tape; removing a state drops its rules', () => {
    let s: T01State = fold(T01, createT01State(), [...solution, { type: 'setRule', state: 'BACK', read: '*', write: '*', move: 'N', next: 'HALT' }]);
    const g = gradeT01({ ...s, predictions: ['*110*', '*1000*'] });
    expect(g.passed, JSON.stringify(g.checks)).toBe(true);
    expect(g.stars).toBe(3);
    s = reduceT01(s, { type: 'removeState', name: 'BACK' });
    expect(s.table.rules.some((r) => r.state === 'BACK' || r.next === 'BACK')).toBe(false);
  });

  it('predictions are checked against the engine run, not a stored string', () => {
    const s = fold(T01, createT01State(), [
      { type: 'predict', index: 0, text: '*110*' },
      { type: 'predict', index: 1, text: '*000* junk' },
    ]);
    expect(s.predictions[1]).toBe('*000*');
    const g = gradeT01(s);
    expect(g.checks[0].passed).toBe(true);
    expect(g.checks[1].passed).toBe(false);
  });

  it('stepping walks the textbook trace and stops at HALT', () => {
    let s = createT01State();
    for (let i = 0; i < 10; i += 1) s = reduceT01(s, { type: 'step' });
    expect(s.trace.step).toBe(5);
    s = reduceT01(s, { type: 'back' });
    expect(s.trace.step).toBe(4);
    expect(invertTape('*1011*')).toBe('*0100*');
  });
});
