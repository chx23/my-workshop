import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { edgeKey } from '../engine/autograd.ts';
import { gradeFromChecks, isBool, isRecord, listOf, neuralChecks, scriptBuilder } from './common.ts';
import { BLOCK_ZH, N07_CANONICAL_EDGES, createN07InitialState, gradeN07, runResidualAblation, type BlockNodeId, type N07State, type SimpleEdge } from './neuralLevels.ts';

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

export type N07Action = { readonly type: 'toggleEdge'; readonly source: string; readonly target: string } | { readonly type: 'runAblation' };

const CAND_KEYS = new Set(N07_CANDIDATES.map((e) => edgeKey(e.source, e.target)));
const isCand = (v: unknown): v is SimpleEdge => isRecord(v) && typeof v.source === 'string' && typeof v.target === 'string' && CAND_KEYS.has(edgeKey(v.source, v.target));

export function createN07State(draft?: unknown): N07State {
  const base = createN07InitialState();
  if (!isRecord(draft)) return base;
  const edges = listOf(draft.edges, N07_CANDIDATES.length, isCand);
  if (!edges || !isBool(draft.ablationChecked) || new Set(edges.map((e) => edgeKey(e.source, e.target))).size !== edges.length) return base;
  return { edges: edges.map((e) => ({ source: e.source, target: e.target })), ablationChecked: draft.ablationChecked };
}

export function serializeN07(s: N07State): unknown {
  return { edges: s.edges, ablationChecked: s.ablationChecked };
}

export function hasEdge(s: N07State, e: SimpleEdge): boolean {
  return s.edges.some((x) => x.source === e.source && x.target === e.target);
}

export function reduceN07(s: N07State, a: N07Action): N07State {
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

export function autoSolveN07(start: N07State): TimedAction<N07Action>[] {
  const b = scriptBuilder(start, reduceN07, 1.6);
  for (const e of N07_CANDIDATES.slice(N07_CANONICAL_EDGES.length)) {
    if (hasEdge(b.state, e)) b.push({ type: 'toggleEdge', ...e }, 1000, `拆掉 ${BLOCK_ZH[e.source as BlockNodeId]} → ${BLOCK_ZH[e.target as BlockNodeId]}：真实的层里没有这条线。`);
  }
  const why = (e: SimpleEdge) =>
    e.source === 'input' && e.target === 'add1'
      ? '第 1 条残差旁路：输入绕过注意力，直接加到注意力的输出上。'
      : e.source === 'add1' && e.target === 'add2'
        ? '第 2 条残差旁路：相加 1 的结果绕过前馈网络，加到它的输出上。'
        : `接上主干 ${BLOCK_ZH[e.source as BlockNodeId]} → ${BLOCK_ZH[e.target as BlockNodeId]}。`;
  const shortcut = N07_CANDIDATES[N07_CANONICAL_EDGES.length];
  if (!hasEdge(b.state, shortcut)) {
    b.push({ type: 'toggleEdge', ...shortcut }, 1400, '试着把输入直接接进注意力，跳过层归一化……');
    b.push({ type: 'toggleEdge', ...shortcut }, 1600, '拆掉：这一层先做层归一化再进注意力，少了它算出来就和真实的层对不上。');
  }
  for (const e of N07_CANONICAL_EDGES) {
    if (!hasEdge(b.state, e)) b.push({ type: 'toggleEdge', ...e }, 1800, why(e));
  }
  const abl = runResidualAblation();
  const last = abl[abl.length - 1];
  b.push({ type: 'runAblation' }, 2000, `把这一层叠 ${abl.length} 次比一比：有残差时最后一个词和输入的余弦相似度还有 ${last.withResCosToInput.toFixed(2)}，没有残差只剩 ${last.withoutResCosToInput.toFixed(2)}。`);
  return b.actions;
}
