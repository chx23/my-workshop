import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { levels } from '../../src/worlds/theory/index.ts';
import { THEORY_LESSONS } from '../../src/worlds/theory/meta.ts';
import T01 from '../../src/worlds/theory/levels/T01.level.tsx';
import T02 from '../../src/worlds/theory/levels/T02.level.tsx';
import { T02_TASKS, checkCase, createT02State, gradeT02, reduceT02 } from '../../src/worlds/theory/levels/T02.runtime.ts';
import { BB_COPY, BB_MULTIPLY } from '../../src/worlds/theory/engine/barebones.ts';
import T03 from '../../src/worlds/theory/levels/T03.level.tsx';
import { createT03State, diagonalFor, gradeT03, reduceT03, type T03Action } from '../../src/worlds/theory/levels/T03.runtime.ts';
import { DECIDERS } from '../../src/worlds/theory/engine/halting.ts';
import T04 from '../../src/worlds/theory/levels/T04.level.tsx';
import { Q1_CHOICES, createT04State, gradeT04, reduceT04, timeBucket } from '../../src/worlds/theory/levels/T04.runtime.ts';
import T05 from '../../src/worlds/theory/levels/T05.level.tsx';
import { createT05State, gradeT05, outgrownT05, reduceT05, replyCipher, serializeT05 } from '../../src/worlds/theory/levels/T05.runtime.ts';
import STHEORY from '../../src/worlds/theory/levels/S-THEORY.level.tsx';
import { cleanTape, createSandboxState, gradeSandbox, reduceSandbox, sandboxRun, serializeSandbox } from '../../src/worlds/theory/levels/STHEORY.runtime.ts';
import { tapeToString } from '../../src/worlds/theory/engine/turing.ts';
import { checkDesign, createT01State, gradeT01, invertTape, reduceT01, type T01Action, type T01State } from '../../src/worlds/theory/levels/T01.runtime.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LESSON_MODULES: [string, LevelModule<any, any>][] = [
  ['T01', T01],
  ['T02', T02],
  ['T03', T03],
  ['T04', T04],
  ['T05', T05],
];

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

describe('T02 Bare Bones', () => {
  it('grades by running the program on public and hidden inputs', () => {
    let s = createT02State();
    s = reduceT02(s, { type: 'edit', task: 0, source: BB_COPY });
    s = reduceT02(s, { type: 'edit', task: 1, source: BB_MULTIPLY });
    const g = gradeT02(s);
    expect(g.passed, JSON.stringify(g.checks)).toBe(true);
    expect(g.checks).toHaveLength(T02_TASKS[0].publicCases.length + T02_TASKS[0].hiddenCases.length + T02_TASKS[1].publicCases.length + T02_TASKS[1].hiddenCases.length);
  });

  it('a destructive copy (the textbook transfer loop) fails because X ends at 0', () => {
    const c = checkCase(T02_TASKS[0], 'clear Y;\nwhile X not 0 do;\n  incr Y;\n  decr X;\nend;', { init: { X: 3, Y: 5 } });
    expect(c.passed).toBe(false);
    expect(c.detail).toContain('X 从 3 变成了 0');
  });

  it('forgetting to clear Z fails a case where Z starts non-zero; syntax errors carry the line', () => {
    const noClear = BB_MULTIPLY.replace('clear Z;\n', '');
    expect(checkCase(T02_TASKS[1], noClear, { init: { X: 2, Y: 3, Z: 4 } }).detail).toContain('应当是 2 × 3 = 6');
    expect(checkCase(T02_TASKS[1], 'clear Z;\nwhile X not 0 do;\n', { init: { X: 1, Y: 1, Z: 0 } }).detail).toContain('第 2 行');
    expect(checkCase(T02_TASKS[1], 'incr X;\nwhile X not 0 do;\nincr Z;\nend;', { init: { X: 1, Y: 1, Z: 0 } }).detail).toContain('还没停');
  });

  it('stepping follows the trace and clamps at the end; editing resets the step', () => {
    let s = reduceT02(createT02State(), { type: 'edit', task: 0, source: BB_COPY });
    for (let i = 0; i < 500; i += 1) s = reduceT02(s, { type: 'step' });
    const end = s.step;
    expect(end).toBeGreaterThan(10);
    expect(reduceT02(s, { type: 'step' })).toBe(s);
    s = reduceT02(s, { type: 'edit', task: 0, source: BB_COPY + '\n' });
    expect(s.step).toBe(0);
  });
});

describe('T03 halting problem', () => {
  const round = (id: string, says: 0 | 1, actual: 0 | 1): T03Action[] => [
    { type: 'pick', index: DECIDERS.findIndex((d) => d.id === id) },
    { type: 'build' },
    { type: 'says', value: says },
    { type: 'actual', value: actual },
    { type: 'run' },
  ];

  it('answers are graded against the engine: wrong says/actual fail with the engine reason', () => {
    const d = diagonalFor(DECIDERS.find((x) => x.id === 'simulate')!);
    const wrong = (1 - d.says) as 0 | 1;
    const s = fold(T03, createT03State(), round('simulate', wrong, 1));
    const g = gradeT03(s);
    const c = g.checks.find((x) => x.label.includes('试跑派'))!;
    expect(c.passed).toBe(false);
    expect(c.detail).toContain('预算');
  });

  it('cannot answer before building, cannot run before answering, answers lock after running until retry', () => {
    let s = createT03State();
    expect(reduceT03(s, { type: 'says', value: 1 })).toBe(s);
    s = reduceT03(s, { type: 'build' });
    expect(reduceT03(s, { type: 'run' })).toBe(s);
    s = fold(T03, s, [{ type: 'says', value: 1 }, { type: 'actual', value: 0 }, { type: 'run' }]);
    expect(reduceT03(s, { type: 'says', value: 0 })).toBe(s);
    s = reduceT03(s, { type: 'retry' });
    expect(s.verdicts.optimist).toEqual({ built: true, says: null, actual: null, ran: false });
  });

  it('three trivial deciders are not enough: one must be right on all samples', () => {
    let s = createT03State();
    for (const id of ['optimist', 'pessimist', 'nowhile']) {
      const d = diagonalFor(DECIDERS.find((x) => x.id === id)!);
      s = fold(T03, s, round(id, d.says, d.actual.verdict === 'halts' ? 1 : 0));
    }
    s = reduceT03(s, { type: 'conclude', id: 'impossible' });
    const g = gradeT03(s);
    expect(g.checks.find((c) => c.label.startsWith('至少'))!.passed).toBe(true);
    expect(g.checks.find((c) => c.label.includes('样例全对'))!.passed).toBe(false);
    expect(g.passed).toBe(false);
  });
});

describe('T04 traveling salesman', () => {
  it('a complete but longer tour fails with the brute-force count; the shortest passes', () => {
    let s = fold(T04, createT04State(), [{ type: 'visit', city: 2 }, { type: 'visit', city: 1 }, { type: 'visit', city: 3 }]);
    let g = gradeT04(s);
    expect(g.checks[0].passed).toBe(false);
    expect(g.checks[0].detail).toContain('19');
    expect(g.checks[0].detail).toContain('3 条');
    s = fold(T04, s, [{ type: 'clearPath' }, { type: 'visit', city: 3 }, { type: 'visit', city: 2 }, { type: 'visit', city: 1 }]);
    g = gradeT04(s);
    expect(g.checks[0].passed, g.checks[0].detail).toBe(true); // the reverse of A-B-C-D is the same tour
  });

  it('visits ignore repeats and out-of-range cities; undo pops one city', () => {
    let s = reduceT04(createT04State(), { type: 'visit', city: 1 });
    expect(reduceT04(s, { type: 'visit', city: 1 })).toBe(s);
    expect(reduceT04(s, { type: 'visit', city: 9 })).toBe(s);
    s = reduceT04(s, { type: 'undo' });
    expect(s.paths[0]).toEqual([0]);
  });

  it('growth answers come from (n−1)!/2: n = 15 is about 10^10, n = 20 takes years at 10^9 per second', () => {
    expect(Q1_CHOICES.indexOf(10)).toBeGreaterThanOrEqual(0);
    const s = fold(T04, createT04State(), [{ type: 'q1', index: Q1_CHOICES.indexOf(10) }, { type: 'q2', index: 2 }]);
    const g = gradeT04(s);
    expect(g.checks[2].passed).toBe(true);
    expect(g.checks[3].passed).toBe(true);
    expect(timeBucket(30)).toBe(0);
    expect(timeBucket(1e12)).toBe(3);
    const wrong = gradeT04(reduceT04(s, { type: 'q1', index: Q1_CHOICES.indexOf(13) }));
    expect(wrong.checks[2].passed).toBe(false);
  });
});

describe('T05 RSA', () => {
  const keyed = (e: number, d: string) =>
    fold(T05, createT05State(), [
      { type: 'field', field: 'n', text: '95' },
      { type: 'field', field: 'phi', text: '72' },
      { type: 'pickE', e },
      { type: 'field', field: 'd', text: d },
    ]);

  it('an e that shares a factor with φ fails and leaves no reply to decrypt', () => {
    const s = keyed(6, '12');
    const g = gradeT05(s);
    expect(g.checks[2].passed).toBe(false);
    expect(g.checks[2].detail).toContain('gcd(6, 72) = 6');
    expect(replyCipher(s)).toBeNull();
  });

  it('the ring computes 72^5 mod 95 with multiply and square steps, as the engine does', () => {
    let s = reduceT05(keyed(5, '29'), { type: 'tab', tab: 'enc' });
    for (const a of ['mul', 'square', 'square', 'mul'] as const) s = reduceT05(s, { type: a });
    expect(s.ring.k).toBe(5);
    expect(s.ring.value).toBe(Number((72n ** 5n) % 95n));
    s = reduceT05(s, { type: 'commit' });
    expect(gradeT05(s).checks[4].passed).toBe(true);
  });

  it('e = 11 works too: the reply and the required d follow the chosen key', () => {
    const s = keyed(11, '59');
    const g = gradeT05(s);
    expect(g.checks[3].passed, g.checks[3].detail).toBe(true); // 11 × 59 = 649 = 9 × 72 + 1
    expect(replyCipher(s)).toEqual([89, 79].map((m) => Number(BigInt(m) ** 11n % 95n)));
    expect(gradeT05(keyed(11, '29')).checks[3].passed).toBe(false);
  });

  it('work left on the dial of 91 cells the level had before starts afresh, other work is kept', () => {
    const old = { tab: 'enc', n: '91', phi: '72', e: 5, d: '29', enc: [11, null], dec: [null, null] };
    expect(createT05State(old)).toEqual(createT05State());
    expect(outgrownT05(old)).toMatch(/95 格/);
    // 91 typed on the new dial is just a wrong guess, and stays
    const typed = reduceT05(createT05State(), { type: 'field', field: 'n', text: '91' });
    const kept = JSON.parse(JSON.stringify(serializeT05(typed)));
    expect(outgrownT05(kept)).toBeNull();
    expect(createT05State(kept).n).toBe('91');
    expect(createT05State({ ...old, n: '95', enc: [2, null] })).toMatchObject({ tab: 'enc', n: '95', e: 5, d: '29', enc: [2, null] });
  });

  it('decrypting with the wrong exponent is caught', () => {
    let s = reduceT05(keyed(5, '29'), { type: 'tab', tab: 'dec' });
    s = reduceT05(s, { type: 'mul' });
    s = reduceT05(s, { type: 'commit' });
    expect(gradeT05(s).checks[6].passed).toBe(false);
  });
});

describe('S-THEORY sandbox', () => {
  it('has no auto-solve and grading always passes', () => {
    expect(STHEORY.autoSolve(createSandboxState())).toEqual([]);
    expect(gradeSandbox().passed).toBe(true);
    expect(STHEORY.grade).toBe(gradeSandbox);
  });

  it('the add-one preset (wildcard rule spelled out per symbol) adds one, as the engine machine does', () => {
    const s = reduceSandbox(createSandboxState(), { type: 'preset', preset: 'addOne' });
    let run = sandboxRun(s);
    expect(run.stop).toBe('halt');
    expect(tapeToString(run.final.tape)).toBe('*1100*');
    const over = reduceSandbox(s, { type: 'tape', text: '*11*' });
    run = sandboxRun(reduceSandbox(over, { type: 'head', head: 3 }));
    expect(tapeToString(run.final.tape)).toBe('*100*');
  });

  it('the empty table gets stuck at once; tape edits are cleaned and rewind the run', () => {
    let s = reduceSandbox(createSandboxState(), { type: 'preset', preset: 'empty' });
    expect(sandboxRun(s).stop).toBe('stuck');
    s = reduceSandbox(reduceSandbox(createSandboxState(), { type: 'toEnd' }), { type: 'tape', text: '*1 x?2*' });
    expect(s.tape).toBe('*1_X*');
    expect(s.step).toBe(0);
    expect(cleanTape('')).toBe('');
    expect(reduceSandbox(s, { type: 'tape', text: '???' })).toBe(s);
  });

  it('drafts round-trip and junk drafts fall back to the preset', () => {
    const s = reduceSandbox(reduceSandbox(createSandboxState(), { type: 'preset', preset: 'invert' }), { type: 'head', head: 2 });
    const back = createSandboxState(JSON.parse(JSON.stringify(serializeSandbox(s))));
    expect(back.tape).toBe(s.tape);
    expect(back.head).toBe(2);
    expect(back.table.rules.length).toBe(s.table.rules.length);
    expect(createSandboxState({ tape: 42 }).tape).toBe('*1011*');
    expect(createSandboxState({ tape: '*1*', head: 99 }).head).toBe(2);
  });
});
