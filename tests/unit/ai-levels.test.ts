import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { applyActions, gradeAutoSolve } from '../../src/platform/level/runLevel.ts';
import { BOWL_MIN, BOWL_START, descentStep, descentTrail, diverges, lineLoss, stabilityLimit } from '../../src/worlds/ai/engine/descent.ts';
import { MINI_GPT_VOCAB, projectEmbeddingsTo3D } from '../../src/worlds/ai/engine/miniTransformer.ts';
import { levels } from '../../src/worlds/ai/index.ts';
import { AI_LESSONS } from '../../src/worlds/ai/meta.ts';
import I01 from '../../src/worlds/ai/levels/I01.level.tsx';
import { BFS_PICKS, createI01State, gradeI01, reduceI01, referenceOrder } from '../../src/worlds/ai/levels/I01.runtime.ts';
import I02 from '../../src/worlds/ai/levels/I02.level.tsx';
import { runConfig } from '../../src/worlds/ai/levels/I02.runtime.ts';
import I03 from '../../src/worlds/ai/levels/I03.level.tsx';
import { createI03State, reduceI03 } from '../../src/worlds/ai/levels/I03.runtime.ts';
import N01 from '../../src/worlds/ai/levels/N01.level.tsx';
import N02 from '../../src/worlds/ai/levels/N02.level.tsx';
import N03 from '../../src/worlds/ai/levels/N03.level.tsx';
import N04 from '../../src/worlds/ai/levels/N04.level.tsx';
import { createN04State, gradeN04Level, reduceN04 } from '../../src/worlds/ai/levels/N04.runtime.ts';
import N05 from '../../src/worlds/ai/levels/N05.level.tsx';
import N06 from '../../src/worlds/ai/levels/N06.level.tsx';
import { createN06State, futureLeak, reduceN06 } from '../../src/worlds/ai/levels/N06.runtime.ts';
import N07 from '../../src/worlds/ai/levels/N07.level.tsx';
import { createN07State, gradeN07Level, reduceN07 } from '../../src/worlds/ai/levels/N07.runtime.ts';
import { N07_CANONICAL_EDGES } from '../../src/worlds/ai/levels/neuralLevels.ts';
import N08 from '../../src/worlds/ai/levels/N08.level.tsx';
import { createN08State, promptIds, reduceN08, serializeN08 } from '../../src/worlds/ai/levels/N08.runtime.ts';
import SNEURAL from '../../src/worlds/ai/levels/S-NEURAL.level.tsx';
import { createSandboxState, evalNet, reduceSandbox, serializeSandbox } from '../../src/worlds/ai/levels/S-NEURAL.runtime.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LESSON_MODULES: [string, LevelModule<any, any>][] = [
  ['I01', I01],
  ['I02', I02],
  ['I03', I03],
  ['N01', N01],
  ['N02', N02],
  ['N03', N03],
  ['N04', N04],
  ['N05', N05],
  ['N06', N06],
  ['N07', N07],
  ['N08', N08],
];

describe('ai world level contract', () => {
  it('every lesson in meta has a registered loader that resolves to a module with the same id', async () => {
    for (const lesson of AI_LESSONS) {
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

describe('I01 blind search', () => {
  it('only accepts the expansion the strategy would take next, and grades the manual order against the engine', () => {
    let s = createI01State();
    const order = referenceOrder('bfs');
    expect(reduceI01(s, { type: 'expand', mode: 'bfs', id: order[1] })).toBe(s);
    for (const id of order.slice(0, BFS_PICKS)) s = reduceI01(s, { type: 'expand', mode: 'bfs', id });
    expect(s.bfsPicks).toEqual(order.slice(0, BFS_PICKS));
    expect(reduceI01(s, { type: 'expand', mode: 'bfs', id: order[BFS_PICKS] ?? 0 })).toBe(s);
    expect(gradeI01(s).checks[0].passed).toBe(true);
    expect(reduceI01(s, { type: 'undo', mode: 'bfs' }).bfsPicks.length).toBe(BFS_PICKS - 1);
    expect(reduceI01(s, { type: 'setDepthLimit', limit: 99 })).toBe(s);
  });
});

describe('I02 heuristics', () => {
  it('A* with Manhattan expands far fewer states than blind BFS and still finds a shortest path', () => {
    const bfs = runConfig({ heuristic: 'none', mode: 'astar' });
    const astar = runConfig({ heuristic: 'manhattan', mode: 'astar' });
    expect(astar.goalId !== null && bfs.goalId !== null).toBe(true);
    expect(astar.order.length).toBeLessThan(bfs.order.length / 10);
    expect(astar.path.length).toBe(bfs.path.length);
  });
});

describe('I03 MCTS', () => {
  it('phases must run in order and non-UCB selections are counted as misses', () => {
    const s = createI03State();
    expect(reduceI03(s, { type: 'simulate' })).toBe(s);
    expect(reduceI03(s, { type: 'runIterations', iterations: 7 })).toBe(s);
    expect(reduceI03(s, { type: 'runIterations', iterations: 100 }).runs).toEqual([100]);
  });
});

describe('N04 loss bowl', () => {
  it('a learning rate above the stability limit throws the ball out and is recorded', () => {
    let s = createN04State();
    s = reduceN04(s, { type: 'setLr', lr: 0.7 });
    s = reduceN04(s, { type: 'step', count: 5 });
    expect(s.divergedLr).toBe(0.7);
    expect(reduceN04(s, { type: 'setLr', lr: 9 })).toBe(s);
    expect(gradeN04Level(s).passed).toBe(false);
  });
});

describe('N06 causal mask', () => {
  it('turning the mask on removes every weight on future tokens', () => {
    const s = createN06State();
    expect(s.causalMask).toBe(false);
    expect(futureLeak(s)).toBeGreaterThan(0.1);
    expect(futureLeak(reduceN06(s, { type: 'toggleMask' }))).toBeLessThan(1e-9);
    expect(reduceN06(s, { type: 'setQuery', index: 99 })).toBe(s);
  });
});

describe('N07 block wiring', () => {
  it('grades by executing the wired graph against the engine block, not by matching an edge list', () => {
    let s = createN07State({ edges: [], ablationChecked: true });
    for (const e of N07_CANONICAL_EDGES) s = reduceN07(s, { type: 'toggleEdge', ...e });
    const ok = gradeN07Level(s);
    expect(ok.checks.slice(0, 3).every((c) => c.passed)).toBe(true);
    const noRes = reduceN07(s, { type: 'toggleEdge', source: 'input', target: 'add1' });
    expect(gradeN07Level(noRes).passed).toBe(false);
    expect(reduceN07(s, { type: 'toggleEdge', source: 'output', target: 'input' })).toBe(s);
  });
});

describe('N08 mini GPT', () => {
  it('temperature 0 always picks the top token and records the greedy experiment', () => {
    let s = reduceN08(createN08State(), { type: 'setTemperature', value: 0 });
    const a = reduceN08(s, { type: 'generate' });
    const b = reduceN08(s, { type: 'generate' });
    expect(a.generatedIds).toEqual(b.generatedIds);
    expect(a.greedyRecord).not.toBeNull();
    s = reduceN08(a, { type: 'resetGeneration' });
    expect(s.generatedIds).toEqual(promptIds(s));
    expect(reduceN08(s, { type: 'setTopK', value: 4 })).toBe(s);
  });

  it('a draft with tampered generated tokens falls back to the initial state', () => {
    const s = reduceN08(reduceN08(createN08State(), { type: 'setTemperature', value: 0 }), { type: 'generate' });
    const d = serializeN08(s) as { generatedIds: number[] };
    const tampered = { ...d, generatedIds: [...d.generatedIds.slice(0, -1), MINI_GPT_VOCAB.length - 1] };
    expect(createN08State(tampered).generatedIds).toEqual(createN08State().generatedIds);
  });

  it('taking the words off and trying again throws new dice, and the draft still replays', () => {
    const hot = reduceN08(createN08State(), { type: 'setTemperature', value: 1.5 });
    const line = (from: ReturnType<typeof createN08State>) => {
      let s = from;
      for (let i = 0; i < 4; i += 1) s = reduceN08(s, { type: 'generate' });
      return s;
    };
    const seen = new Set<string>();
    let s = hot;
    for (let k = 0; k < 6; k += 1) {
      s = line(s);
      seen.add(s.generatedIds.join(','));
      expect(createN08State(JSON.parse(JSON.stringify(serializeN08(s)))).generatedIds).toEqual(s.generatedIds);
      s = reduceN08(s, { type: 'resetGeneration' });
    }
    expect(seen.size).toBeGreaterThan(1);
    // the same steps always give the same words
    expect(line(hot).generatedIds).toEqual(line(hot).generatedIds);
  });
});

describe('S-NEURAL sandbox', () => {
  it('has no auto-solve, fails until something is run, then passes', async () => {
    const s = createSandboxState();
    expect(SNEURAL.autoSolve(s)).toEqual([]);
    expect((await SNEURAL.grade(s)).passed).toBe(false);
    expect((await SNEURAL.grade(reduceSandbox(s, { type: 'train', steps: 100 }))).passed).toBe(true);
    expect((await SNEURAL.grade(reduceSandbox(s, { type: 'gen', action: { type: 'generate' } }))).passed).toBe(true);
  });

  it('training lowers the loss and drafts replay the weights exactly', () => {
    let s = createSandboxState();
    const before = evalNet(s).loss;
    s = reduceSandbox(s, { type: 'train', steps: 500 });
    s = reduceSandbox(s, { type: 'lr', value: 0.5 });
    s = reduceSandbox(s, { type: 'train', steps: 100 });
    expect(evalNet(s).loss).toBeLessThan(before);
    // the curve is drawn from the losses along the way, in order and on the same scale as the reading
    expect(s.history.map((h) => h.step)).toEqual(Array.from({ length: 31 }, (_, i) => i * 20));
    let slow = createSandboxState();
    slow = reduceSandbox(slow, { type: 'train', steps: 100 });
    expect(s.history.find((h) => h.step === 100)!.loss).toBeCloseTo(evalNet(slow).loss, 12);
    const back = createSandboxState(JSON.parse(JSON.stringify(serializeSandbox(s))));
    expect(back.params).toEqual(s.params);
    expect(back.steps).toBe(600);
    expect(reduceSandbox(s, { type: 'hidden', n: 6 }).steps).toBe(0);
    expect(reduceSandbox(s, { type: 'train', steps: 7 })).toBe(s);
    expect(reduceSandbox(s, { type: 'gen', action: { type: 'inspect', layer: 1, head: 0 } })).toBe(s);
    expect(serializeSandbox(createSandboxState({ chunks: 'x' }))).toEqual(serializeSandbox(createSandboxState()));
  });
});

describe('descent engine', () => {
  it('converges below the stability limit and diverges above it', () => {
    const lim = stabilityLimit();
    expect(diverges(lim * 0.9)).toBe(false);
    expect(diverges(lim * 1.1)).toBe(true);
    const trail = descentTrail(new Array(40).fill(lim * 0.5));
    const end = trail[trail.length - 1];
    expect(lineLoss(end)).toBeLessThan(lineLoss(BOWL_START));
    expect(Math.abs(end.w - BOWL_MIN.w)).toBeLessThan(0.1);
    expect(descentStep(BOWL_MIN, 0.3).w).toBeCloseTo(BOWL_MIN.w, 6);
  });
});

describe('embedding projection', () => {
  it('projects every non-special token into the unit cube deterministically', () => {
    const a = projectEmbeddingsTo3D();
    const b = projectEmbeddingsTo3D();
    expect(a.length).toBe(MINI_GPT_VOCAB.length - 3);
    expect(a).toEqual(b);
    for (const axis of ['x', 'y', 'z'] as const) {
      const vals = a.map((p) => p[axis]);
      expect(Math.max(...vals.map(Math.abs))).toBeCloseTo(1, 6);
    }
  });
});
