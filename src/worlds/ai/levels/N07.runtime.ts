import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { edgeKey } from '../engine/autograd.ts';
import { gradeFromChecks, isBool, isRecord, listOf, neuralChecks, oneOf, scriptBuilder } from './common.ts';
import { BLOCK_ZH, N07_CANONICAL_EDGES, createN07InitialState, gradeN07, leftAfterSix, type BlockNodeId, type N07State, type SimpleEdge } from './neuralLevels.ts';

/**
 * N07 Transformer 层: the block is a tower of plates (input, layer norm, attention, add, layer
 * norm, feed-forward, add, output). Wire the missing main-line link and the two residual
 * bypasses so the tower computes exactly the engine's block, then compare deep stacks with and
 * without residuals.
 */

/** Every link the panel offers: the nine real ones plus three tempting shortcuts. */
export const N07_CANDIDATES: readonly SimpleEdge[] = [
  ...N07_CANONICAL_EDGES,
  { source: 'input', target: 'mha' },
  { source: 'ln1', target: 'add1' },
  { source: 'mha', target: 'output' },
];

export { BLOCK_ZH };

export function isResidual(e: SimpleEdge): boolean {
  return (e.source === 'input' && e.target === 'add1') || (e.source === 'add1' && e.target === 'add2');
}

/** Asked before the comparison: which pile still has a trace of the word after six layers? Not graded. */
export type N07Guess = 'with' | 'without';
export const LEFT_AFTER_SIX = leftAfterSix();
export const N07_GUESSES: readonly { readonly value: N07Guess; readonly label: string }[] = [
  { value: 'with', label: '有旁路' },
  { value: 'without', label: '没旁路' },
];
export interface N07LevelState extends N07State {
  readonly guess: N07Guess | null;
}

export type N07Action = { readonly type: 'setGuess'; readonly guess: N07Guess } | { readonly type: 'toggleEdge'; readonly source: string; readonly target: string } | { readonly type: 'runAblation' };

const CAND_KEYS = new Set(N07_CANDIDATES.map((e) => edgeKey(e.source, e.target)));
const isCand = (v: unknown): v is SimpleEdge => isRecord(v) && typeof v.source === 'string' && typeof v.target === 'string' && CAND_KEYS.has(edgeKey(v.source, v.target));

export function createN07State(draft?: unknown): N07LevelState {
  const base: N07LevelState = { ...createN07InitialState(), guess: null };
  if (!isRecord(draft)) return base;
  const edges = listOf(draft.edges, N07_CANDIDATES.length, isCand);
  if (!edges || !isBool(draft.ablationChecked) || new Set(edges.map((e) => edgeKey(e.source, e.target))).size !== edges.length) return base;
  return { edges: edges.map((e) => ({ source: e.source, target: e.target })), ablationChecked: draft.ablationChecked, guess: oneOf(draft.guess, ['with', 'without'] as const) ? draft.guess : null };
}

export function serializeN07(s: N07LevelState): unknown {
  return { edges: s.edges, ablationChecked: s.ablationChecked, guess: s.guess };
}

export function hasEdge(s: N07State, e: SimpleEdge): boolean {
  return s.edges.some((x) => x.source === e.source && x.target === e.target);
}

export function reduceN07(s: N07LevelState, a: N07Action): N07LevelState {
  if (a.type === 'setGuess') return oneOf(a.guess, ['with', 'without'] as const) ? { ...s, guess: a.guess } : s;
  if (a.type === 'runAblation') return { ...s, ablationChecked: true };
  if (a.type !== 'toggleEdge' || !CAND_KEYS.has(edgeKey(a.source, a.target))) return s;
  const e = { source: a.source, target: a.target };
  return { ...s, edges: hasEdge(s, e) ? s.edges.filter((x) => !(x.source === e.source && x.target === e.target)) : [...s.edges, e] };
}

export function gradeN07Level(s: N07State): GradeResult {
  const g = gradeN07(s);
  const diff = Number(g.metrics?.maxAbsDiff ?? -1);
  return gradeFromChecks(neuralChecks(g), [0, 0, 0, 1], diff >= 0 ? { metrics: [{ label: '与引擎最大误差', value: diff.toExponential(1) }] } : {});
}

export function autoSolveN07(start: N07LevelState): TimedAction<N07Action>[] {
  const b = scriptBuilder(start, reduceN07, 1.6);
  for (const e of N07_CANDIDATES.slice(N07_CANONICAL_EDGES.length)) {
    if (hasEdge(b.state, e)) b.push({ type: 'toggleEdge', ...e }, 1000, `拆掉${BLOCK_ZH[e.source as BlockNodeId]}到${BLOCK_ZH[e.target as BlockNodeId]}的线：真正的层里没有它。`);
  }
  const why = (e: SimpleEdge) =>
    e.source === 'input' && e.target === 'add1'
      ? '第一条旁路：原来的词绕过注意力，直接加到后面。'
      : e.source === 'add1' && e.target === 'add2'
        ? '第二条旁路：绕过前馈网络，再加一次。这两条就叫残差连接。'
        : `把${BLOCK_ZH[e.source as BlockNodeId]}接到${BLOCK_ZH[e.target as BlockNodeId]}。`;
  const shortcut = N07_CANDIDATES[N07_CANONICAL_EDGES.length];
  if (!hasEdge(b.state, shortcut)) {
    b.push({ type: 'toggleEdge', ...shortcut }, 1400, '试试把输入直接接进注意力，跳过层归一化。');
    b.push({ type: 'toggleEdge', ...shortcut }, 1600, '拆掉：先归一化再进注意力，乱接一根，出来的数就对不上了。');
  }
  for (const e of N07_CANONICAL_EDGES) {
    if (!hasEdge(b.state, e)) b.push({ type: 'toggleEdge', ...e }, 1800, why(e));
  }
  b.push({ type: 'setGuess', guess: 'with' }, 1100, '先猜：叠六层以后，有旁路的那摞还留着一点原来的词。');
  b.push({ type: 'runAblation' }, 2000, `叠起来量：有旁路，和原来的词还像 ${LEFT_AFTER_SIX.with}；没有旁路，只剩 ${LEFT_AFTER_SIX.without}。`);
  return b.actions;
}
