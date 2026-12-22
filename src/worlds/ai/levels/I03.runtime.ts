import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import {
  bestUcbChild,
  mctsBackprop,
  mctsExpand,
  mctsSelect,
  mctsSimulate,
  recommendedMove,
  runMcts,
  ucb1,
  type MctsPhase,
  type MctsState,
} from '../engine/search/mcts.ts';
import { CELL_NAMES, bestMoves, parseTtt } from '../engine/search/tictactoe.ts';
import { gradeFromChecks, isIntIn, isRecord, listOf, oneOf, scriptBuilder } from './common.ts';

/**
 * I03 博弈树与蒙特卡洛: drive three MCTS iterations by hand (selection by UCB1, expansion,
 * random playout, backpropagation) on a tree the engine has already grown a little, then pick
 * how many iterations MCTS needs before its favourite move is the forced block.
 */

/** O to move; X threatens the middle column, so the only non-losing move is 下中 (cell 7). */
export const I03_POSITION = parseTtt('OX./.X./...');
export const I03_SEED = 8;
export const PREGROWN = 12;
export const MANUAL_ITERATIONS = 3;
export const ITERATION_OPTIONS: readonly number[] = [10, 30, 100, 300, 1000];
export const I03_ROUNDS = ['亲手跑四步', '模拟多少次才靠谱'] as const;
export const PHASE_ZH: Readonly<Record<MctsPhase, string>> = { select: '选择', expand: '扩展', simulate: '模拟', backprop: '回溯' };

export type ManualStep = { readonly t: 'select'; readonly child: number } | { readonly t: 'expand' } | { readonly t: 'simulate' } | { readonly t: 'backprop' };

/** Asked before the machine plays by itself: is this many games enough to see the threat? Not graded. */
export const DOUBTED = 100;
export type I03Guess = 'enough' | 'short';
export const I03_GUESSES: readonly { readonly value: I03Guess; readonly label: string }[] = [
  { value: 'enough', label: '够' },
  { value: 'short', label: '不够' },
];
const isGuess = (v: unknown): v is I03Guess => v === 'enough' || v === 'short';

export interface I03State {
  readonly round: number;
  readonly log: readonly ManualStep[];
  /** Selections the player tried that were not the UCB1 maximum. */
  readonly misses: number;
  readonly lastMiss: number | null;
  /** Iteration counts run in round 2, oldest first. */
  readonly runs: readonly number[];
  readonly guess: I03Guess | null;
}

export type I03Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'select'; readonly child: number }
  | { readonly type: 'expand' }
  | { readonly type: 'simulate' }
  | { readonly type: 'backprop' }
  | { readonly type: 'setGuess'; readonly guess: I03Guess }
  | { readonly type: 'runIterations'; readonly iterations: number };

const isStep = (v: unknown): v is ManualStep =>
  isRecord(v) && (v.t === 'expand' || v.t === 'simulate' || v.t === 'backprop' || (v.t === 'select' && isIntIn(v.child, 0, 999)));

let pregrownCache: MctsState | null = null;
export function pregrown(): MctsState {
  pregrownCache ??= runMcts(I03_POSITION, I03_SEED, PREGROWN);
  return pregrownCache;
}

function applyStep(t: MctsState, step: ManualStep): MctsState | null {
  switch (step.t) {
    case 'select':
      return step.child === bestUcbChild(t) ? mctsSelect(t, step.child) : null;
    case 'expand':
      return mctsExpand(t);
    case 'simulate':
      return mctsSimulate(t);
    case 'backprop':
      return mctsBackprop(t);
  }
}

/** Replays the hand log on the pre-grown tree; null if any step is illegal or not UCB1-best. */
export function replayLog(log: readonly ManualStep[]): MctsState | null {
  let t: MctsState | null = pregrown();
  for (const step of log) {
    t = applyStep(t, step);
    if (!t) return null;
  }
  return t;
}

export function manualIterations(t: MctsState): number {
  return t.iteration - PREGROWN;
}

export function createI03State(draft?: unknown): I03State {
  const base: I03State = { round: 0, log: [], misses: 0, lastMiss: null, runs: [], guess: null };
  if (!isRecord(draft)) return base;
  const log = listOf(draft.log, 80, isStep);
  const runs = listOf(draft.runs, 8, (v): v is number => oneOf(v, ITERATION_OPTIONS));
  if (!isIntIn(draft.round, 0, 1) || !log || !runs || !isIntIn(draft.misses, 0, 999) || !replayLog(log)) return base;
  return { ...base, round: draft.round, log, runs, misses: draft.misses, guess: isGuess(draft.guess) ? draft.guess : null };
}

export function serializeI03(s: I03State): unknown {
  return { round: s.round, log: s.log, misses: s.misses, runs: s.runs, guess: s.guess };
}

export function reduceI03(s: I03State, a: I03Action): I03State {
  if (a.type === 'selectRound') return isIntIn(a.index, 0, 1) ? { ...s, round: a.index } : s;
  if (a.type === 'runIterations') return oneOf(a.iterations, ITERATION_OPTIONS) ? { ...s, runs: [...s.runs, a.iterations].slice(-8) } : s;
  if (a.type === 'setGuess') return isGuess(a.guess) ? { ...s, guess: a.guess } : s;
  const tree = replayLog(s.log);
  if (!tree || manualIterations(tree) >= MANUAL_ITERATIONS) return s;
  const step: ManualStep = a.type === 'select' ? { t: 'select', child: a.child } : { t: a.type };
  if (step.t === 'select' && tree.phase === 'select' && tree.nodes[tree.cursor].children.includes(step.child) && step.child !== bestUcbChild(tree)) {
    return { ...s, misses: s.misses + 1, lastMiss: step.child };
  }
  const next = applyStep(tree, step);
  return next ? { ...s, log: [...s.log, step], lastMiss: null } : s;
}

const sampled = new Map<number, MctsState>();

/** The seed is fixed, so a count of games always grows the same tree: the strip, the vine and the grade share it. */
export function mctsRun(iterations: number): MctsState {
  let t = sampled.get(iterations);
  if (!t) sampled.set(iterations, (t = runMcts(I03_POSITION, I03_SEED, iterations)));
  return t;
}

/** Whether the machine blocks X after that many games. */
export function blocksAfter(iterations: number): boolean {
  const move = recommendedMove(mctsRun(iterations));
  return move !== null && bestMoves(I03_POSITION).includes(move);
}

/** The answer to the question, once the player has let it play that many games. */
export function seenEnough(s: I03State): I03Guess | null {
  return s.runs.includes(DOUBTED) ? (blocksAfter(DOUBTED) ? 'enough' : 'short') : null;
}

export function gradeI03(s: I03State): GradeResult {
  const checks: GradeCheck[] = [];
  const tree = replayLog(s.log);
  const done = tree ? manualIterations(tree) : 0;
  checks.push({
    label: `亲手完成 ${MANUAL_ITERATIONS} 轮「选择、扩展、模拟、回溯」`,
    passed: tree !== null && done >= MANUAL_ITERATIONS,
    detail: !tree ? '记录和引擎重放对不上，点「重来」' : done >= MANUAL_ITERATIONS ? `根节点访问次数从 ${PREGROWN} 涨到 ${tree.nodes[0].visits}` : `完成了 ${done} 轮，当前在「${PHASE_ZH[tree.phase]}」`,
  });
  const best = bestMoves(I03_POSITION);
  const last = s.runs.length ? s.runs[s.runs.length - 1] : null;
  if (last === null) {
    checks.push({ label: 'MCTS 推荐的落子是唯一不输的那步', passed: false, detail: '选一个局数让它自己下' });
  } else {
    const move = recommendedMove(mctsRun(last));
    const passed = move !== null && best.includes(move);
    checks.push({
      label: 'MCTS 推荐的落子是唯一不输的那步',
      passed,
      detail: passed
        ? `下了 ${last} 局，下得最多的是${CELL_NAMES[move]}，正好堵住 X`
        : `下了 ${last} 局，它推荐${move === null ? '—' : CELL_NAMES[move]}，可 X 下一步就在中线连成三个：局数太少，估计还不准`,
    });
  }
  const stars = checks.every((c) => c.passed) ? (s.misses === 0 ? 1 : 0) + (last !== null && last <= 300 ? 1 : 0) + 1 : undefined;
  return gradeFromChecks(checks, [0, 1], { stars, metrics: last !== null ? [{ label: '模拟次数', value: String(last) }, { label: '选错', value: String(s.misses) }] : undefined });
}

export function ucbCaption(t: MctsState, child: number): string {
  const parent = t.nodes[t.cursor];
  const c = t.nodes[child];
  return `选 UCB 最大的孩子${CELL_NAMES[c.move ?? 0]}：胜率 ${c.wins}/${c.visits} 加探索项，UCB = ${ucb1(parent.visits, c).toFixed(2)}。`;
}

export function autoSolveI03(start: I03State): TimedAction<I03Action>[] {
  const b = scriptBuilder(start, reduceI03);
  b.push({ type: 'selectRound', index: 0 }, 600, `树已经先跑了 ${PREGROWN} 轮，O 的 6 种走法都试过两次。接下来亲手跑 ${MANUAL_ITERATIONS} 轮。`);
  for (let guard = 0; guard < 40; guard += 1) {
    const t = replayLog(b.state.log);
    if (!t || manualIterations(t) >= MANUAL_ITERATIONS) break;
    if (t.phase === 'select') b.push({ type: 'select', child: bestUcbChild(t) as number }, 1300, ucbCaption(t, bestUcbChild(t) as number));
    else if (t.phase === 'expand') b.push({ type: 'expand' }, 1100, '扩展：这里还有没试过的走法，随机挑一个长出新节点。');
    else if (t.phase === 'simulate') b.push({ type: 'simulate' }, 1100, '模拟：从新节点开始双方随机落子，一直下到分出胜负。');
    else b.push({ type: 'backprop' }, 1100, '回溯：沿刚才的路径往上，每个节点访问次数加 1，赢了的一方再加分。');
  }
  b.push({ type: 'selectRound', index: 1 }, 900, '现在让它自己跑。先只下 10 局。');
  const guess = I03_GUESSES.find((g) => g.value === (blocksAfter(DOUBTED) ? 'enough' : 'short'))!;
  b.push({ type: 'setGuess', guess: guess.value }, 1300, `先猜：下 ${DOUBTED} 局${guess.label}。`);
  b.push({ type: 'runIterations', iterations: 10 }, 1100, `下了 10 局，它推荐${CELL_NAMES[recommendedMove(mctsRun(10)) ?? 0]}，没堵住 X 的中线。`);
  b.push({ type: 'runIterations', iterations: 100 }, 2400, `下到 100 局还是推荐${CELL_NAMES[recommendedMove(mctsRun(100)) ?? 0]}：随机对局太少，胜率估不准。`);
  b.push({ type: 'runIterations', iterations: 300 }, 2400, '下到 300 局，走得最多的变成下中，正好堵住。');
  return b.actions;
}
