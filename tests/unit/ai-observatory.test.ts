import { describe, expect, it } from 'vitest';
import { fits } from '../../src/platform/relics.ts';
import { evaluateMlp, initMlpParams } from '../../src/worlds/ai/engine/autograd.ts';
import { BLOCK_ORDER, traceBlock } from '../../src/worlds/ai/engine/blockTrace.ts';
import { LOGIC_GATE_DATASETS } from '../../src/worlds/ai/engine/datasets.ts';
import { BOWL_MIN, BOWL_START, descentTrail, lineLoss } from '../../src/worlds/ai/engine/descent.ts';
import { MINI_GPT_VOCAB, MINI_GPT_WEIGHTS, forwardMiniGpt, tokenize } from '../../src/worlds/ai/engine/miniTransformer.ts';
import { continueWithout, parameterCount } from '../../src/worlds/ai/engine/occlusion.ts';
import { BIASES, biasedEstimate, runBiasedSearch } from '../../src/worlds/ai/engine/search/estimate.ts';
import { recommendedMove } from '../../src/worlds/ai/engine/search/mcts.ts';
import { COURSE_START, manhattan } from '../../src/worlds/ai/engine/search/puzzle.ts';
import { runSearch } from '../../src/worlds/ai/engine/search/treeSearch.ts';
import { autoSolveI01, createI01State, reduceI01 } from '../../src/worlds/ai/levels/I01.runtime.ts';
import { HEURISTICS, I02_GUESSES, I02_PUZZLE, MODES, THRIFTY, autoSolveI02, createI02State, fewest, reduceI02, runConfig, seenFewest, serializeI02, type I02Action } from '../../src/worlds/ai/levels/I02.runtime.ts';
import { DOUBTED, ITERATION_OPTIONS, blocksAfter, createI03State, mctsRun, reduceI03, seenEnough, serializeI03 } from '../../src/worlds/ai/levels/I03.runtime.ts';
import { B_RANGE, W_RANGE, createN01State, reduceN01, serializeN01 } from '../../src/worlds/ai/levels/N01.runtime.ts';
import { FOLDS, createN02State, foldSeparates, reduceN02, serializeN02 } from '../../src/worlds/ai/levels/N02.runtime.ts';
import { createN03State, reduceN03, serializeN03 } from '../../src/worlds/ai/levels/N03.runtime.ts';
import { LR_RANGE, MAX_TRAIL, autoSolveN04, createN04State, reduceN04, serializeN04 } from '../../src/worlds/ai/levels/N04.runtime.ts';
import { THREAD, createN06State, meddled, reduceN06, serializeN06, threadNext } from '../../src/worlds/ai/levels/N06.runtime.ts';
import N07 from '../../src/worlds/ai/levels/N07.level.tsx';
import { LEFT_AFTER_SIX, createN07State, gradeN07Level, reduceN07, serializeN07 } from '../../src/worlds/ai/levels/N07.runtime.ts';
import { ODD_PROMPTS, PROMPT_IDS, TOPK_OPTIONS, TOPP_OPTIONS, autoSolveN08, createN08State, gradeN08Level, nextForward, promptIds, promptText, reduceN08, serializeN08, stuckAt, type N08Action, type N08LevelState } from '../../src/worlds/ai/levels/N08.runtime.ts';
import { N07_CANONICAL_EDGES, drawableSettings, executeTransformerBlockGraph, getN07TestInput, getN08AttributionOracle, howToDraw, runResidualAblation } from '../../src/worlds/ai/levels/neuralLevels.ts';
import { fanAngles } from '../../src/worlds/ai/scenes/garden/fan.ts';
import { spread } from '../../src/worlds/ai/scenes/garden/plant.ts';
import { treeRelic } from '../../src/worlds/ai/scenes/garden/relic.ts';
import { treeRoute } from '../../src/worlds/ai/scenes/garden/useWalk.ts';
import { backward } from '../../src/worlds/ai/scenes/marble/backward.ts';
import { RIM_LOSS, heightAt, landing, levelPoint, rollAt } from '../../src/worlds/ai/scenes/marble/basin.ts';
import { SETTINGS, paramsNear, poseOf } from '../../src/worlds/ai/scenes/marble/pose.ts';
import { netRelic } from '../../src/worlds/ai/scenes/marble/relic.ts';
import { climb, hookAt } from '../../src/worlds/ai/scenes/observatory/climb.ts';
import { seatsOf, trolleyWidth } from '../../src/worlds/ai/scenes/tower/layout.ts';
import { PIPES, pipesOf } from '../../src/worlds/ai/scenes/tower/organ.ts';
import { sentenceRelic } from '../../src/worlds/ai/scenes/tower/relic.ts';

const play = <S, A>(s: S, reduce: (s: S, a: A) => S, script: readonly { readonly action: A }[]): S => script.reduce((x, t) => reduce(x, t.action), s);

describe('从拼图到棋局', () => {
  it('a wrong estimate still finds a way, a longer one', () => {
    const honest = runBiasedSearch(I02_PUZZLE, 'astar', 'manhattan', 'honest');
    const triple = runBiasedSearch(I02_PUZZLE, 'astar', 'manhattan', 'triple');
    const astray = runBiasedSearch(I02_PUZZLE, 'astar', 'manhattan', 'astray');
    const blind = runSearch(I02_PUZZLE, 'bfs');
    expect(honest.path).toEqual(runSearch(I02_PUZZLE, 'astar', { heuristic: 'manhattan' }).path);
    expect(honest.path.length).toBe(blind.path.length);
    expect(honest.order.length).toBeLessThan(blind.order.length / 20);
    expect(triple.path.length).toBeGreaterThan(honest.path.length);
    expect(astray.order.length).toBeGreaterThan(blind.order.length);
    expect(biasedEstimate('manhattan', COURSE_START, 'triple')).toBe(3 * manhattan(COURSE_START));
  });

  it('keeps the chosen estimate in the draft, and reads an unknown or missing one as honest', () => {
    let s = reduceI02(createI02State(), { type: 'setHeuristic', heuristic: 'manhattan' });
    s = reduceI02(s, { type: 'setBias', bias: 'triple' });
    s = reduceI02(s, { type: 'run' });
    expect(serializeI02(createI02State(JSON.parse(JSON.stringify(serializeI02(s)))))).toEqual(serializeI02(s));
    expect(createI02State({ ...(serializeI02(s) as object), bias: 'magic' })).toEqual({ ...s, bias: 'honest' });
    // drafts written before estimates could be bent carry no `bias`
    const { bias: _, ...old } = serializeI02(s) as Record<string, unknown>;
    expect(createI02State(old)).toEqual({ ...s, bias: 'honest' });
  });

  it('asks how few positions a guided search needs, and tells once that search has been run', () => {
    // the answer is the engine's: no estimate, order or bend finds the goal with fewer
    const all = HEURISTICS.filter((h) => h !== 'none').flatMap((heuristic) => MODES.flatMap((mode) => BIASES.map((bias) => runConfig({ heuristic, mode, bias }))));
    const best = Math.min(...all.filter((r) => r.goalId !== null).map((r) => r.order.length));
    expect(runConfig(THRIFTY).order.length).toBe(best);
    expect(fewest()).toBe(best >= 100 ? 'hundreds' : best >= 20 ? 'tens' : 'teens');

    const go = (s: ReturnType<typeof createI02State>, ...actions: I02Action[]) => actions.reduce(reduceI02, s);
    let s = go(createI02State(), { type: 'setGuess', guess: 'tens' }, { type: 'run' });
    expect(seenFewest(s)).toBeNull();
    s = go(s, { type: 'setHeuristic', heuristic: 'manhattan' }, { type: 'setMode', mode: 'greedy' }, { type: 'run' });
    expect(seenFewest(s)).toBeNull();
    s = go(s, { type: 'setMode', mode: 'astar' }, { type: 'run' });
    expect(seenFewest(s)).toBe(fewest());
    expect(s.guess).toBe('tens');

    expect(createI02State(JSON.parse(JSON.stringify(serializeI02(s))))).toEqual(s);
    expect(createI02State({ ...(serializeI02(s) as object), guess: 'lots' })).toEqual({ ...s, guess: null });
    // drafts written before the question was asked carry no `guess`; everything else in them is kept
    const { guess: _, ...old } = serializeI02(s) as Record<string, unknown>;
    expect(createI02State(old)).toEqual({ ...s, guess: null });
    // the demo guesses what it then shows
    const shown = autoSolveI02(createI02State());
    const said = shown.find((t) => t.action.type === 'setGuess')!;
    expect(said.action).toEqual({ type: 'setGuess', guess: fewest() });
    expect(said.caption).toContain(I02_GUESSES.find((g) => g.value === fewest())!.label);
  });

  it('asks whether a hundred games are enough, and lets the sampling answer', () => {
    let s = reduceI03(createI03State(), { type: 'setGuess', guess: 'enough' });
    s = reduceI03(s, { type: 'runIterations', iterations: 300 });
    expect(seenEnough(s)).toBeNull();
    s = reduceI03(s, { type: 'runIterations', iterations: DOUBTED });
    expect(seenEnough(s)).toBe(blocksAfter(DOUBTED) ? 'enough' : 'short');
    expect(ITERATION_OPTIONS.map(blocksAfter)).toContain(true);
    expect(ITERATION_OPTIONS.map(blocksAfter)).toContain(false);
    expect(createI03State(JSON.parse(JSON.stringify(serializeI03(s))))).toEqual(s);
    const { guess: _, ...old } = serializeI03(s) as Record<string, unknown>;
    expect(createI03State(old)).toEqual({ ...s, guess: null });
  });

  it('gives every node of the fan its own place, children under their parent', () => {
    const { nodes } = runSearch(COURSE_START, 'bfs');
    const angles = fanAngles(nodes);
    expect(angles.every((a) => a >= 0 && a <= 1)).toBe(true);
    const deep = Math.max(...nodes.map((n) => n.depth));
    for (let d = 1; d <= deep; d += 1) {
      const row = nodes.flatMap((n, i) => (n.depth === d ? [angles[i]] : []));
      expect(new Set(row.map((a) => a.toFixed(6))).size).toBe(row.length);
    }
  });

  it('spreads crowded nodes without changing their order', () => {
    const nodes = [{ depth: 0 }, { depth: 1 }, { depth: 1 }, { depth: 1 }];
    const out = spread(nodes, [0.5, 0.5, 0.501, 0.502], () => 2, 0.6);
    expect(out[1]).toBeLessThan(out[2]);
    expect(out[2]).toBeLessThan(out[3]);
    expect((out[2] - out[1]) * 2 * Math.PI * 0.9).toBeGreaterThanOrEqual(0.6 - 1e-9);
  });

  it('walks between two positions over their common ancestor, one move at a time', () => {
    const { nodes } = runSearch(COURSE_START, 'bfs');
    const parents = nodes.map((n) => n.parent);
    const way = treeRoute(parents, 40, 57);
    expect([way[0], way[way.length - 1]]).toEqual([40, 57]);
    for (let i = 1; i < way.length; i += 1) expect(parents[way[i]] === way[i - 1] || parents[way[i - 1]] === way[i]).toBe(true);
  });

  it('hands over the tree of the last search, else the sampled one, else the blind one', () => {
    const a = play(createI01State(), reduceI01, autoSolveI01(createI01State()));
    const b = play(createI02State(), reduceI02, autoSolveI02(createI02State()));
    const c = reduceI03(reduceI03(createI03State(), { type: 'selectRound', index: 1 }), { type: 'runIterations', iterations: 300 });
    const guided = treeRelic([a, b, c])!;
    const sampled = treeRelic([undefined, undefined, c])!;
    const blind = treeRelic([a, undefined, undefined])!;
    for (const r of [guided, sampled, blind]) expect(fits('I01', r.kind, r.data)).toBe(true);
    // the slate counts the nodes it is given; the caption must say the same number
    expect(guided.caption).toContain(`翻看 ${(guided.data as { parents: number[] }).parents.length} 个局面，展开 16 个，走 11 步`);
    expect(blind.caption).toContain('翻看 99 个局面，展开 58 个，走 5 步');
    expect(sampled.caption).toContain('300 局');
    expect(treeRelic([createI01State(), createI02State(), createI03State()])).toBeNull();
  });

  it('marks the recommended move as the first step of the sampled tree', () => {
    for (const n of ITERATION_OPTIONS) {
      const t = mctsRun(n);
      const c = reduceI03(reduceI03(createI03State(), { type: 'selectRound', index: 1 }), { type: 'runIterations', iterations: n });
      const { path } = treeRelic([undefined, undefined, c])!.data as { path: number[] };
      expect(t.nodes[path[1]].visits).toBe(Math.max(...t.nodes[0].children.map((k) => t.nodes[k].visits)));
      if (n >= 300) expect(t.nodes[path[1]].move).toBe(recommendedMove(t));
    }
  });
});

describe('从一个神经元到一张网', () => {
  it('turns every dial setting into a pane and back into the same line', () => {
    let n = 0;
    for (let w1 = W_RANGE[0]; w1 <= W_RANGE[1]; w1 += 0.5)
      for (let w2 = W_RANGE[0]; w2 <= W_RANGE[1]; w2 += 0.5)
        for (let b = B_RANGE[0]; b <= B_RANGE[1]; b += 0.5) {
          n += 1;
          const pose = poseOf({ w1, w2, b });
          if (!pose) continue;
          const back = poseOf(paramsNear(pose))!;
          expect(Math.abs(Math.sin((back.turn - pose.turn) / 2))).toBeLessThan(1e-6);
          expect(back.off).toBeCloseTo(pose.off, 6);
        }
    expect(n).toBe(SETTINGS);
  });

  it('no pane separates xor, and the pane keeps to the dials', () => {
    const s = reduceN01(createN01State(), { type: 'setPane', gate: 'AND', params: { w1: 1, w2: 1, b: -1.5 } });
    expect(s.params.AND).toEqual({ w1: 1, w2: 1, b: -1.5 });
    expect(createN01State(serializeN01(s))).toEqual(s);
    const off = reduceN01(s, { type: 'setPane', gate: 'AND', params: { w1: 9, w2: 1, b: -1.5 } });
    expect(off.params.AND.w1).toBeLessThanOrEqual(W_RANGE[1]);
  });

  it('two flat layers stay flat; each real template lets one cut separate xor', () => {
    expect(foldSeparates('none')).toBe(false);
    expect(FOLDS.filter(foldSeparates)).toContain('relu');
    const s = reduceN02(createN02State(), { type: 'mount', fold: 'relu' });
    expect(s.fold).toBe('relu');
    expect(createN02State(serializeN02(s))).toEqual(s);
  });

  it('remembers guesses in drafts', () => {
    const a = reduceN03(createN03State(), { type: 'setGuess', guess: 'enough' });
    expect(createN03State(serializeN03(a)).guess).toBe('enough');
    const b = reduceN04(createN04State(), { type: 'setGuess', guess: 'out' });
    expect(createN04State(serializeN04(b)).guess).toBe('out');
    const c = reduceN07(createN07State(), { type: 'setGuess', guess: 'with' });
    expect(createN07State(serializeN07(c)).guess).toBe('with');
    expect(createN07State({ ...(serializeN07(c) as object), guess: 'maybe' }).guess).toBeNull();
  });

  it('carves the basin from the loss itself', () => {
    for (const a of [0, 0.7, 2, 4.4]) expect(lineLoss(levelPoint(a, 5))).toBeCloseTo(5, 9);
    expect(heightAt(BOWL_MIN)).toBeLessThan(heightAt(BOWL_START));
    expect(lineLoss(BOWL_START)).toBeLessThan(RIM_LOSS);
  });

  it('keeps the ball on the stone while it is inside and throws it out when it diverges', () => {
    const calm = descentTrail(new Array(5).fill(0.4));
    calm.slice(1).forEach((p, i) => {
      const mid = rollAt(calm[i], p, 0.5);
      const q = { w: (calm[i].w + p.w) / 2, b: (calm[i].b + p.b) / 2 };
      expect(mid[1]).toBeCloseTo(heightAt(q), 9);
    });
    const wild = descentTrail(new Array(12).fill(0.7));
    const end = landing(wild[wild.length - 1]);
    expect(end[1]).toBe(0);
    expect(Math.hypot(end[0], end[2])).toBeLessThan(12);
    // the longest trail a player can make, at the largest rate
    const far = descentTrail(new Array(MAX_TRAIL).fill(LR_RANGE[1])).map(landing);
    expect(far.every((q) => q.every(Number.isFinite) && Math.hypot(q[0], q[2]) < 12)).toBe(true);
    // both ends of a flight are where the ball really is
    const [from, to] = [wild[0], wild[1]];
    expect(rollAt(from, to, 0)).toEqual(landing(from));
    rollAt(from, to, 1).forEach((v, i) => expect(v).toBeCloseTo(landing(to)[i], 9));
  });

  it('shares out the real gradient, layer by layer', () => {
    const p = initMlpParams(2, 4, 5);
    const back = backward(p, 0);
    for (const layer of ['input-hidden', 'hidden-output']) {
      const row = back.edges.filter((e) => e.layer === layer);
      expect(row.reduce((s, e) => s + e.share, 0)).toBeCloseTo(1, 9);
    }
    expect(back.blame.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 9);
    expect(back.loss).toBeCloseTo(evaluateMlp(p, LOGIC_GATE_DATASETS.XOR.points, 'tanh').loss, 9);
    // a nudge along one wire changes the loss by as much as its gradient says
    const e = back.edges.find((x) => x.to === 'h1' && x.from === 'x0')!;
    const h = 1e-5;
    const moved = { ...p, wIn: p.wIn.map((r, k) => (k === 1 ? [r[0] + h, r[1]] : r)) };
    const slope = (evaluateMlp(moved, LOGIC_GATE_DATASETS.XOR.points, 'tanh').loss - back.loss) / h;
    expect(slope).toBeCloseTo(e.grad, 3);
  });

  it('hands over the network the player trained', () => {
    const s = play(createN04State(), reduceN04, autoSolveN04(createN04State()));
    const r = netRelic([undefined, undefined, undefined, s])!;
    expect(fits('N01', r.kind, r.data)).toBe(true);
    const d = r.data as { layers: number[]; weights: number[]; right: number };
    expect(d.weights).toHaveLength((d.layers[0] + 1) * d.layers[1] + (d.layers[1] + 1) * d.layers[2]);
    expect(d.right).toBe(4);
    expect(netRelic([undefined, undefined, undefined, createN04State()])).toBeNull();
  });
});

describe('hanging a tag on something upright', () => {
  const eye = [2, 10, 16] as const;
  const face = -3.4;
  /** A point far along the ray through `p`, as a pointer over the bench plane reports it. */
  const beyond = (p: readonly [number, number, number]) => eye.map((v, i) => v + (p[i] - v) * 1.7) as [number, number, number];

  it('keeps the hand under the pointer: on the bench before the rack, up its front beyond it', () => {
    const onBench = climb(eye, beyond([1, 0.2, 2]), 0.2, face);
    [1, 0.2, 2].forEach((v, i) => expect(onBench[i]).toBeCloseTo(v, 9));
    const onFront = climb(eye, beyond([-3.35, 2.4, face]), 0.2, face);
    [-3.35, 2.4, face].forEach((v, i) => expect(onFront[i]).toBeCloseTo(v, 9));
    // no jump where the bench ends and the climb begins
    const near = climb(eye, beyond([0, 0.2, face + 1e-6]), 0.2, face);
    const past = climb(eye, beyond([0, 0.2 + 1e-6, face]), 0.2, face);
    near.forEach((v, i) => expect(past[i]).toBeCloseTo(v, 4));
  });

  it('takes the thing in front of the hand, and none from far away or between the ends', () => {
    const xs = [-6.5, -3.35, -0.2, 2.95];
    expect(xs.map((x) => hookAt([x + 0.6, 2, face], xs, face, 2.4))).toEqual([0, 1, 2, 3]);
    expect(hookAt([-3.35, 0.2, face + 2], xs, face, 2.4)).toBe(1);
    expect(hookAt([-3.35, 0.2, face + 3], xs, face, 2.4)).toBe(-1);
    expect(hookAt([9, 2, face], xs, face, 2.4)).toBe(-1);
  });
});

describe('一句话怎样被续写', () => {
  it('traces a layer station by station to the output of the real layer', () => {
    const input = getN07TestInput();
    const t = traceBlock(N07_CANONICAL_EDGES, input, MINI_GPT_WEIGHTS.layers[0]);
    const real = executeTransformerBlockGraph(N07_CANONICAL_EDGES);
    expect(BLOCK_ORDER.every((id) => t[id] !== null)).toBe(true);
    t.output!.forEach((row, i) => row.forEach((v, k) => expect(v).toBeCloseTo(real.userOutput![i][k], 9)));
    const cut = traceBlock(N07_CANONICAL_EDGES.filter((e) => e.target !== 'ln1'), input, MINI_GPT_WEIGHTS.layers[0]);
    expect(cut.ln1).toBeNull();
    expect(cut.mha).toBeNull();
    expect(cut.output).not.toBeNull();
  });

  it('is the ordinary model while nothing is covered, and another one when something is', () => {
    const ids = tokenize(THREAD.join(' ')).tokenIds;
    const real = forwardMiniGpt(ids);
    const same = continueWithout(ids);
    same.ranked.slice(0, 10).forEach((r) => expect(r.prob).toBeCloseTo(real.probs[MINI_GPT_VOCAB.indexOf(r.token)], 9));
    expect(same.from).toBe(ids.length - 1);
    const blind = continueWithout(ids, new Set([1]));
    expect(blind.attention.every((l) => l.every((h) => h.every((row, q) => q === 1 || row[1] === 0)))).toBe(true);
    expect(blind.ranked[0].token).not.toBe(same.ranked[0].token);
    // with the last word covered the model goes on from the one before, as if it had never been said
    const early = continueWithout(ids, new Set([ids.length - 1]));
    const short = continueWithout(ids.slice(0, -1));
    expect(early.from).toBe(ids.length - 2);
    expect(early.ranked[0].token).toBe(short.ranked[0].token);
    expect(early.ranked[0].prob).toBeCloseTo(short.ranked[0].prob, 9);
    expect(parameterCount()).toBe(6464);
  });

  it('swaps, covers and tidies the sentence, and keeps the mess in the draft', () => {
    let s = reduceN06(createN06State(), { type: 'swapWords', a: 0, b: 3 });
    expect(s.order.map((i) => THREAD[i])).toEqual(['预测', '通过', '注意力', 'Transformer']);
    s = reduceN06(s, { type: 'coverWord', seat: 1 });
    expect(createN06State(JSON.parse(JSON.stringify(serializeN06(s))))).toEqual(s);
    expect(threadNext(s).ranked[0].token).not.toBe(threadNext(createN06State()).ranked[0].token);
    s = reduceN06(s, { type: 'tidyWords' });
    expect([s.order, s.covered]).toEqual([[0, 1, 2, 3], null]);
    expect(createN06State({ ...(serializeN06(s) as object), order: [0, 0, 1, 2] }).order).toEqual([0, 1, 2, 3]);
  });

  it('says whether the next word changed by comparing the words, not by whether anything was touched', () => {
    const base = createN06State();
    expect(meddled(base).effect).toBe('none');
    const top = (order: readonly number[]) => {
      const { probs } = forwardMiniGpt(tokenize(order.map((i) => THREAD[i]).join(' ')).tokenIds);
      return MINI_GPT_VOCAB[probs.indexOf(Math.max(...probs))];
    };
    const was = top([0, 1, 2, 3]);
    const seen = new Set<string>();
    for (let a = 0; a < THREAD.length; a += 1) {
      for (let b = a + 1; b < THREAD.length; b += 1) {
        const s = reduceN06(base, { type: 'swapWords', a, b });
        const m = meddled(s);
        expect(m.effect, `${a} ${b}`).toBe(top(s.order) === was ? 'same' : 'changed');
        expect([m.now.token, m.was.token]).toEqual([top(s.order), was]);
        seen.add(m.effect);
      }
    }
    expect([...seen].sort()).toEqual(['changed', 'same']);

    // one word can be covered without harm, another cannot
    const cover = (seat: number) => meddled(reduceN06(base, { type: 'coverWord', seat }));
    expect(cover(1).effect).toBe('same');
    expect(cover(1).now.token).toBe(was);
    expect(cover(1).now.prob).not.toBeCloseTo(cover(1).was.prob, 3);
    expect(cover(0).effect).toBe('changed');
    expect(cover(0).now.token).not.toBe(was);
    expect(meddled(reduceN06(reduceN06(base, { type: 'coverWord', seat: 0 }), { type: 'tidyWords' })).effect).toBe('none');
  });

  it('quotes what six layers leave of a word straight from the engine', () => {
    const last = runResidualAblation(6)[5];
    expect(LEFT_AFTER_SIX).toEqual({ with: last.withResCosToInput.toFixed(2), without: Math.abs(last.withoutResCosToInput).toFixed(2) });
    for (const n of Object.values(LEFT_AFTER_SIX)) expect(N07.brief.contrast!.here).toContain(n);
    const check = gradeN07Level(reduceN07(createN07State(), { type: 'runAblation' })).checks.find((c) => c.passed && c.detail?.includes('六层'))!;
    for (const n of Object.values(LEFT_AFTER_SIX)) expect(check.detail).toContain(n);
    expect(Number(LEFT_AFTER_SIX.with)).toBeGreaterThan(Number(LEFT_AFTER_SIX.without) + 0.2);
  });

  it('lets the hand take a standing pipe only, and replays it from the draft', () => {
    const hot = reduceN08(reduceN08(createN08State(), { type: 'setTemperature', value: 1.6 }), { type: 'setTopP', value: 1 });
    const pipes = pipesOf(hot);
    const second = pipes.filter((p) => p.kept)[1];
    const dull = pipes.find((p) => !p.kept)!;
    expect(reduceN08(hot, { type: 'take', token: dull.id })).toBe(hot);
    const s = reduceN08(hot, { type: 'take', token: second.id });
    expect(s.generatedIds[s.generatedIds.length - 1]).toBe(second.id);
    expect(createN08State(JSON.parse(JSON.stringify(serializeN08(s))))).toEqual(s);
    // a draft that claims a word the settings had cut is not believed
    const lie = JSON.parse(JSON.stringify(serializeN08(s)).replaceAll(`"w":${second.id}`, `"w":${dull.id}`));
    expect(createN08State(lie)).toEqual(createN08State());
  });

  it('can be passed by hand alone', () => {
    const at = (s: N08LevelState, value: number): N08LevelState => reduceN08(s, { type: 'setTemperature', value });
    const take = (s: N08LevelState): N08LevelState => reduceN08(s, { type: 'take', token: pipesOf(s).find((p) => p.kept)!.id });
    let s = take(at(createN08State(), 1.5));
    s = reduceN08(s, { type: 'resetGeneration' });
    s = take(take(at(s, 0)));
    expect(gradeN08Level(s).passed).toBe(false);
    s = play(s, reduceN08, autoSolveN08(s).filter((t) => ['inspect', 'attribute'].includes((t.action as N08Action).type)));
    expect(gradeN08Level(s).passed).toBe(true);
  });

  describe.each(PROMPT_IDS.map((id) => [promptText(id), id] as const))('opening 「%s」', (_, id) => {
    const steps = (s: N08LevelState, ...actions: N08Action[]) => actions.reduce(reduceN08, s);
    const open = (...actions: N08Action[]) => steps(createN08State(), { type: 'setPrompt', id }, ...actions);
    // everything else the act asks for, on this same sentence
    const finish = (s: N08LevelState) =>
      steps(s, { type: 'resetGeneration' }, { type: 'setTemperature', value: 0 }, { type: 'generate' }, { type: 'generate' }, { type: 'attribute', token: getN08AttributionOracle(promptIds(s), s.inspectLayer, s.inspectHead).topToken });

    it('can be passed: as it is, by the advice, or by going back to the usual sentence', () => {
      for (const topP of TOPP_OPTIONS) {
        for (const topK of TOPK_OPTIONS) {
          const hot = open({ type: 'setTopP', value: topP }, { type: 'setTopK', value: topK }, { type: 'setTemperature', value: 1.3 });
          const drawn = reduceN08(hot, { type: 'generate' });
          const advice = stuckAt(hot);
          if (advice === undefined) {
            expect(gradeN08Level(finish(drawn)).passed).toBe(true);
            continue;
          }
          // nothing to draw: the grade says so, and says what to do about it
          const check = gradeN08Level(finish(drawn)).checks[1];
          expect(check.passed).toBe(false);
          expect(check.detail).toContain(howToDraw(promptIds(hot), hot));
          expect(check.detail).toContain(`「${promptText(PROMPT_IDS[0])}」`);
          if (advice) {
            const turned = steps(drawn, { type: 'resetGeneration' }, { type: 'setTemperature', value: advice.temperature }, { type: 'setTopK', value: advice.topK }, { type: 'generate' });
            expect(gradeN08Level(finish(turned)).passed).toBe(true);
          }
        }
      }
    });

    it('is a place the demo can start from', () => {
      for (const topP of TOPP_OPTIONS) {
        const s = open({ type: 'setTopP', value: topP }, { type: 'setTopK', value: 1 }, { type: 'setTemperature', value: 1.6 }, { type: 'generate' });
        const script = autoSolveN08(s);
        const g = gradeN08Level(play(s, reduceN08, script));
        expect(g.passed, JSON.stringify(g.checks)).toBe(true);
        expect(script.some((t) => t.caption?.includes('温度 0 只留最高的一根，所以是 100%'))).toBe(true);
        expect(script.reduce((n, t) => n + t.delayMs, 0)).toBeLessThanOrEqual(40_000);
      }
    });
  });

  it('the usual sentence always leaves a way to draw, whatever Top-K and Top-P are', () => {
    const ids = promptIds(createN08State());
    for (const topP of TOPP_OPTIONS) for (const topK of TOPK_OPTIONS) expect(drawableSettings(ids, { temperature: 1.1, topK, topP })).not.toBeNull();
  });

  it('a second hot word that leaves no choice does not undo the first one', () => {
    const at = reduceN08(createN08State(), { type: 'setTemperature', value: 1.3 });
    const one = reduceN08(at, { type: 'generate' });
    const two = reduceN08(one, { type: 'generate' });
    expect(nextForward(one).sample.keptIndices).toHaveLength(1);
    expect(two.highTempRecord).toEqual(one.highTempRecord);
    expect(gradeN08Level(two).checks[1].passed).toBe(true);
    expect(createN08State(JSON.parse(JSON.stringify(serializeN08(two))))).toEqual(two);
  });

  it('keeps the pipes in place while the valve turns: only heights change', () => {
    const at = (value: number) => pipesOf(reduceN08(createN08State(), { type: 'setTemperature', value }));
    const [cold, warm, hot] = [at(0), at(0.7), at(2)];
    expect(cold.map((p) => p.id)).toEqual(hot.map((p) => p.id));
    expect(cold).toHaveLength(PIPES);
    expect(cold[0].prob).toBeCloseTo(1, 6);
    expect(warm[0].prob).toBeGreaterThan(hot[0].prob);
    expect(hot[4].prob).toBeGreaterThan(warm[4].prob);
    const f = nextForward(reduceN08(createN08State(), { type: 'setTemperature', value: 2 }));
    hot.forEach((p) => expect(p.prob).toBe(f.sample.scaledProbs[p.id]));
  });

  it('opens with sentences the model never read too', () => {
    for (const o of ODD_PROMPTS) {
      const s = reduceN08(createN08State(), { type: 'setPrompt', id: o.id });
      expect(promptIds(s)).toHaveLength(o.prompt.split(' ').length + 1);
      expect(createN08State(serializeN08(s))).toEqual(s);
    }
  });

  it('seats the words side by side', () => {
    const seats = seatsOf(['Transformer', '通过', '注意力', '预测', '下一个']);
    for (let i = 1; i < seats.length; i += 1) expect(seats[i].x - seats[i].w / 2 - (seats[i - 1].x + seats[i - 1].w / 2)).toBeCloseTo(0.16, 9);
    expect(seats[0].x - seats[0].w / 2 + trolleyWidth(seats) / 2).toBeCloseTo(0, 9);
  });

  it('hands over the sentence as it was left, without the marks', () => {
    const s = play(createN08State(), reduceN08, autoSolveN08(createN08State()));
    const r = sentenceRelic([undefined, undefined, undefined, s])!;
    expect(fits('N05', r.kind, r.data)).toBe(true);
    const d = r.data as { words: string[]; added: number };
    expect(d.words.slice(0, 4)).toEqual([...THREAD]);
    expect(d.words).toHaveLength(4 + d.added);
    expect(d.words.some((w) => w.startsWith('<'))).toBe(false);
    expect(sentenceRelic([undefined, undefined, undefined, createN08State()])).toBeNull();
  });
});
