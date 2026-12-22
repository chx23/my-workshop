import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { simulate } from '../../src/worlds/os/engine/scheduler.ts';
import { levels } from '../../src/worlds/os/index.ts';
import { OS_LESSONS } from '../../src/worlds/os/meta.ts';
import O01 from '../../src/worlds/os/levels/O01.level.tsx';
import { createO01State, gradeO01, reduceO01 } from '../../src/worlds/os/levels/O01.runtime.ts';
import O02 from '../../src/worlds/os/levels/O02.level.tsx';
import { createO02State, gradeO02, reduceO02 } from '../../src/worlds/os/levels/O02.runtime.ts';
import O03 from '../../src/worlds/os/levels/O03.level.tsx';
import { createO03State, gradeO03, reduceO03, tuneVerdict } from '../../src/worlds/os/levels/O03.runtime.ts';
import O04 from '../../src/worlds/os/levels/O04.level.tsx';
import { createO04State, gradeO04, loadOf, parseAnswer, raceOf, reduceO04, RUSH_LOAD, serializeO04, winners, WORKLOADS } from '../../src/worlds/os/levels/O04.runtime.ts';
import O05 from '../../src/worlds/os/levels/O05.level.tsx';
import { autoSolveO05, CLASH, createO05State, gradeO05, planVerdict, reduceO05, runOf } from '../../src/worlds/os/levels/O05.runtime.ts';
import O06 from '../../src/worlds/os/levels/O06.level.tsx';
import { createO06State, gradeO06, producerHeld, reduceO06, START_CFG, verdictOf } from '../../src/worlds/os/levels/O06.runtime.ts';
import O07 from '../../src/worlds/os/levels/O07.level.tsx';
import { createO07State, gradeO07, reduceO07, strategyVerdict } from '../../src/worlds/os/levels/O07.runtime.ts';
import SOS from '../../src/worlds/os/levels/S-OS.level.tsx';
import { createSOSState, reduceSOS, simOf, specsOf } from '../../src/worlds/os/levels/SOS.runtime.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LESSON_MODULES: [string, LevelModule<any, any>][] = [
  ['O01', O01],
  ['O02', O02],
  ['O03', O03],
  ['O04', O04],
  ['O05', O05],
  ['O06', O06],
  ['O07', O07],
];

function fold<S, A>(reduce: (s: S, a: A) => S, s: S, actions: A[]): S {
  return actions.reduce(reduce, s);
}

describe('os world level contract', () => {
  it('every lesson and the sandbox in meta has a registered loader that resolves to a module with the same id', async () => {
    for (const id of [...OS_LESSONS.map((l) => l.id), 'S-OS']) {
      const loader = levels[id];
      expect(loader, id).toBeTypeOf('function');
      if (!loader) continue;
      expect((await loader()).id).toBe(id);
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
        expect((await mod.grade(applyActions(mod, half, mod.autoSolve(half)))).passed).toBe(true);
        const done = applyActions(mod, fresh, steps);
        expect((await mod.grade(applyActions(mod, done, mod.autoSolve(done)))).passed).toBe(true);
      });

      it('drafts round-trip through JSON and junk drafts fall back to the initial state', async () => {
        const fresh = mod.createInitialState();
        const solved = applyActions(mod, fresh, mod.autoSolve(fresh));
        const back = mod.createInitialState(JSON.parse(JSON.stringify(mod.serializeDraft!(solved))));
        expect((await mod.grade(back)).passed).toBe(true);
        for (const junk of [null, 42, 'x', { round: 99 }, { answers: 'no' }, []]) {
          expect(mod.serializeDraft!(mod.createInitialState(junk))).toEqual(mod.serializeDraft!(fresh));
        }
      });
    });
  }
});

describe('O01 boot', () => {
  it('the first fetch must come from ROM and the boot must actually run the kernel', () => {
    let s = reduceO01(createO01State(), { type: 'pick', region: 'disk' });
    expect(gradeO01(s).checks[0].passed).toBe(false);
    s = reduceO01(s, { type: 'pick', region: 'rom' });
    expect(gradeO01(s).checks[0].passed).toBe(true);
    // Loading the boot record (sector 0) is not the kernel.
    s = fold(reduceO01, s, [{ type: 'selectRound', index: 1 }, { type: 'boot' }]);
    expect(gradeO01(s).checks[1].passed).toBe(false);
    expect(reduceO01(s, { type: 'set', field: 'loadAddr', value: 0x123 })).toBe(s);
  });
});

describe('O02 scheduler drill', () => {
  it('illegal moves are rejected and counted, the log only keeps legal ones', () => {
    const s0 = createO02State();
    const s1 = reduceO02(s0, { type: 'move', pid: 'P1', to: 'terminated' });
    expect(s1.log.length).toBe(0);
    expect(s1.rejects).toBe(1);
    expect(s1.lastError).toBeTruthy();
    expect(gradeO02(s1).passed).toBe(false);
    const s2 = reduceO02(s0, { type: 'moveSelected', to: 'ready' });
    expect(s2.lastError).toContain('先点一个进程');
  });
});

describe('O03 utilisation', () => {
  it('slots tolerate rounding, picks are checked against the simulation, the tuner against the scheduler', () => {
    let s = fold(reduceO03, createO03State(), [{ type: 'setSlots', text: '20' }, { type: 'commitSlots' }]);
    expect(gradeO03(s).checks[0].passed).toBe(true);
    s = fold(reduceO03, s, [{ type: 'pick', round: 1, id: 'a' }, { type: 'pick', round: 2, id: 'c' }]);
    expect(gradeO03(s).checks[1].passed).toBe(false);
    expect(gradeO03(s).checks[2].passed).toBe(true);
    expect(tuneVerdict(20).okU).toBe(false);
    expect(tuneVerdict(45).okU && tuneVerdict(45).okGap).toBe(true);
    expect(tuneVerdict(55).okGap).toBe(false);
  });
});

describe('O04 scheduler race', () => {
  it('winners come from the scheduler, not from a table', () => {
    expect(winners(WORKLOADS[0])).toEqual(['sjf']);
    expect(winners(WORKLOADS[1])).toEqual(['rr']);
    expect(parseAnswer('28/4')).toBe(7);
    expect(parseAnswer(' 7.0 ')).toBe(7);
    expect(parseAnswer('七')).toBeNull();
    let s = fold(reduceO04, createO04State(), [{ type: 'pick', policy: 'fcfs' }, { type: 'race' }]);
    expect(s.first[0]).toBe('fcfs');
    s = fold(reduceO04, s, [{ type: 'pick', policy: 'sjf' }, { type: 'race' }]);
    expect(s.first[0]).toBe('fcfs');
    expect(gradeO04(s).checks[0].passed).toBe(true);
    // A race without a prediction does nothing.
    const r = reduceO04(reduceO04(s, { type: 'selectRound', index: 1 }), { type: 'race' });
    expect(r.raced[1]).toBe(false);
  });
});

describe('O04 a long job in front', () => {
  it('ruins first come first served, hardly touches shortest first, and never reaches the grade or the draft', () => {
    const third = reduceO04(createO04State(), { type: 'selectRound', index: 2 });
    // no peeking before the question is answered
    expect(reduceO04(third, { type: 'rush', on: true })).toBe(third);
    const raced = fold(reduceO04, third, [{ type: 'setAnswer', text: '7' }, { type: 'race' }]);
    const rushed = reduceO04(raced, { type: 'rush', on: true });
    expect(loadOf(rushed)).toBe(RUSH_LOAD);
    expect(rushed.raceTick).toBe(raced.raceTick + 1);
    const [before, after] = [raceOf(WORKLOADS[2]), raceOf(RUSH_LOAD)];
    expect([before.fcfs.avgWaiting, after.fcfs.avgWaiting]).toEqual([10.25, 20.75]);
    expect([before.sjf.avgWaiting, after.sjf.avgWaiting]).toEqual([7, 7.75]);
    // the three wires over each shaft hold three waiting jobs
    expect(RUSH_LOAD.procs).toHaveLength(4);
    expect(gradeO04(rushed)).toEqual(gradeO04(raced));
    expect(serializeO04(rushed)).toEqual(serializeO04(raced));
    const late = { type: 'inspect', policy: 'fcfs', time: 30 } as const;
    expect(reduceO04(rushed, late).inspect?.time).toBe(30);
    expect(reduceO04(raced, late).inspect).toBeUndefined();
    expect(loadOf(reduceO04(rushed, { type: 'rush', on: false }))).toBe(WORKLOADS[2]);
    expect(loadOf(reduceO04(rushed, { type: 'selectRound', index: 0 }))).toBe(WORKLOADS[0]);
  });
});

describe('O05 bread', () => {
  it('the demonstration buys twice by the slip the slides describe: both look before either leaves a note', () => {
    let s = createO05State();
    const played = autoSolveO05(s).filter((x) => x.action.type === 'step').slice(0, CLASH.length);
    expect(played.map((x) => (x.action as { proc: number }).proc)).toEqual([...CLASH]);
    s = reduceO05(s, { type: 'selectRound', index: 0 });
    CLASH.forEach((proc, k) => {
      s = reduceO05(s, { type: 'step', proc });
      const { vars } = runOf(s.schedule).final;
      // four looks, nobody has left a note or bought anything yet
      if (k < 4) expect(vars).toMatchObject({ bread: 0, note: 0 });
    });
    expect(runOf(s.schedule).final.vars.bread).toBe(2);
    expect(gradeO05(s).checks[0].passed).toBe(true);
  });

  it('impossible steps are refused, and every fix is judged by exhaustive search', () => {
    let s = fold(reduceO05, reduceO05(createO05State(), { type: 'selectRound', index: 0 }), [0, 0, 0, 0, 0].map((proc) => ({ type: 'step' as const, proc })));
    expect(s.schedule.length).toBe(5);
    expect(reduceO05(s, { type: 'step', proc: 0 })).toBe(s);
    expect(gradeO05(s).checks[0].detail).toContain('两人还没都做完');
    expect(planVerdict(2).ok).toBe(false);
    expect(planVerdict(3).bad?.bread).toBe(0);
    expect(planVerdict(4).ok).toBe(true);
    expect(planVerdict(5).ok).toBe(true);
    s = fold(reduceO05, s, [{ type: 'choosePlan', plan: 3 }, { type: 'choosePlan', plan: 5 }]);
    expect(s.firstPlan).toBe(3);
    expect(gradeO05(s).checks[1].passed).toBe(true);
  });
});

describe('O06 semaphores', () => {
  it('producer alone fills the buffer then blocks; wrong configs fail for the right reason', () => {
    let s = createO06State();
    for (let k = 0; k < 40; k += 1) s = reduceO06(s, { type: 'step', proc: 0 });
    expect(producerHeld(s.schedule)).toBe(true);
    expect(verdictOf(START_CFG).kind).toBe('deadlock');
    expect(verdictOf({ ...START_CFG, producerOrder: 'emptyFirst', full: 1 }).kind).toBe('violation');
    expect(verdictOf({ ...START_CFG, producerOrder: 'emptyFirst', mutex: 2 }).kind).toBe('violation');
    expect(verdictOf({ ...START_CFG, producerOrder: 'emptyFirst', empty: 2 }).kind).toBe('small');
    expect(verdictOf({ ...START_CFG, producerOrder: 'emptyFirst' }).ok).toBe(true);
    s = fold(reduceO06, s, [{ type: 'check' }, { type: 'check' }]);
    expect(s.misses).toBe(1);
    s = fold(reduceO06, s, [{ type: 'setOrder', order: 'emptyFirst' }, { type: 'check' }]);
    expect(s.misses).toBe(1);
    expect(gradeO06(s).passed).toBe(true);
    expect(gradeO06(s).stars).toBe(2);
    expect(reduceO06(s, { type: 'setSem', field: 'empty', value: 9 })).toBe(s);
  });
});

describe('O07 dining philosophers', () => {
  it('left-first deadlocks, right-first only mirrors the ring, ordered and waiter are safe', () => {
    const s = fold(reduceO07, createO07State(), [0, 1, 2, 3, 4].map((proc) => ({ type: 'step' as const, proc })));
    const g = gradeO07(s);
    expect(g.checks[0].passed).toBe(true);
    expect(g.checks[0].detail).toContain('P0 → 叉1');
    expect(strategyVerdict('rightFirst').ok).toBe(false);
    expect(strategyVerdict('ordered').ok).toBe(true);
    expect(strategyVerdict('waiter').ok).toBe(true);
    // Round 1 needs a strategy before anyone can move; switching strategy resets the trial.
    let t = reduceO07(s, { type: 'selectRound', index: 1 });
    expect(reduceO07(t, { type: 'step', proc: 0 })).toBe(t);
    t = fold(reduceO07, t, [{ type: 'chooseStrategy', strategy: 'rightFirst' }, { type: 'step', proc: 0 }]);
    expect(t.trial).toEqual([0]);
    t = reduceO07(t, { type: 'chooseStrategy', strategy: 'waiter' });
    expect(t.trial).toEqual([]);
    expect(t.firstStrategy).toBe('rightFirst');
    expect(gradeO07(t).passed).toBe(true);
    expect(gradeO07(t).stars).toBe(2);
  });
});

describe('S-OS sandbox', () => {
  it('always passes, has no auto-solve, clamps edits and matches the engine', async () => {
    expect(SOS.autoSolve(SOS.createInitialState())).toEqual([]);
    expect((await SOS.grade(SOS.createInitialState())).passed).toBe(true);
    let s = createSOSState();
    s = reduceSOS(s, { type: 'setField', index: 0, field: 'cpu1', value: 99 });
    expect(s.procs[0].cpu1).toBe(20);
    s = reduceSOS(s, { type: 'setField', index: 1, field: 'io', value: 0 });
    expect(specsOf(s)[1].bursts).toEqual([2]);
    // a disk read is always followed by a run, whichever field is filled in first
    const reads = reduceSOS(s, { type: 'setField', index: 0, field: 'io', value: 3 });
    expect(specsOf(reads)[0].bursts).toEqual([20, 3, 1]);
    s = fold(reduceSOS, s, [{ type: 'setPolicy', policy: 'sjf' }, { type: 'setSwitch', value: 1 }]);
    expect(simOf(s).avgWaiting).toBe(simulate(specsOf(s), { kind: 'sjf' }, { switchCost: 1 }).avgWaiting);
    for (let k = 0; k < 8; k += 1) s = reduceSOS(s, { type: 'addProc' });
    expect(s.procs.length).toBe(5);
    const back = createSOSState(JSON.parse(JSON.stringify(SOS.serializeDraft!(s))));
    expect(back.procs).toEqual(s.procs);
    for (const junk of [null, 42, 'x', { round: 99 }, { procs: [] }, []]) expect(createSOSState(junk).procs.length).toBe(4);
  });
});
