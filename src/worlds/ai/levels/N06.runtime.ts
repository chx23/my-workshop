import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { multiHeadSelfAttention, upperTriangleAttentionSum, type MultiHeadAttentionSnapshot } from '../engine/attention.ts';
import { ATTENTION_SCENARIOS, type AttentionScenarioId } from '../engine/datasets.ts';
import { gradeFromChecks, isBool, isIntIn, isRecord, neuralChecks, oneOf, scriptBuilder } from './common.ts';
import { createN06InitialState, gradeN06, type N06State } from './neuralLevels.ts';

/**
 * N06 自注意力: light beams run from the query token to every key token, as bright as the
 * attention weight. Close the causal mask so no beam reaches the future, then find the head
 * that ties the pronoun 「它」 to the word it refers to.
 */

export const SCENARIO_IDS: readonly AttentionScenarioId[] = ['cpu-alu', 'neuron-weight', 'model-token'];

export type N06Action =
  | { readonly type: 'setScenario'; readonly id: AttentionScenarioId }
  | { readonly type: 'toggleMask' }
  | { readonly type: 'setHead'; readonly head: 0 | 1 }
  | { readonly type: 'setQuery'; readonly index: number }
  | { readonly type: 'answerHead'; readonly head: 0 | 1 }
  | { readonly type: 'answerTarget'; readonly index: number };

const isHead = (v: unknown): v is 0 | 1 => v === 0 || v === 1;

export function createN06State(draft?: unknown): N06State {
  const base = createN06InitialState();
  if (!isRecord(draft)) return base;
  if (
    !oneOf(draft.scenarioId, SCENARIO_IDS) ||
    !isBool(draft.causalMask) ||
    !isHead(draft.selectedHead) ||
    !isIntIn(draft.selectedQueryIdx, 0, 5) ||
    !(draft.identifiedCorefHead === null || isHead(draft.identifiedCorefHead)) ||
    !(draft.identifiedAntecedentIdx === null || isIntIn(draft.identifiedAntecedentIdx, 0, 5))
  ) {
    return base;
  }
  return {
    scenarioId: draft.scenarioId,
    causalMask: draft.causalMask,
    selectedHead: draft.selectedHead,
    selectedQueryIdx: draft.selectedQueryIdx,
    identifiedCorefHead: draft.identifiedCorefHead,
    identifiedAntecedentIdx: draft.identifiedAntecedentIdx,
  };
}

export function serializeN06(s: N06State): unknown {
  return { ...s };
}

export function attentionOf(s: N06State): MultiHeadAttentionSnapshot {
  const sc = ATTENTION_SCENARIOS[s.scenarioId];
  return multiHeadSelfAttention(sc.embeddings, sc.weights, 2, s.causalMask);
}

export function futureLeak(s: N06State): number {
  const att = attentionOf(s);
  return Math.max(upperTriangleAttentionSum(att.weights[0]), upperTriangleAttentionSum(att.weights[1]));
}

export function reduceN06(s: N06State, a: N06Action): N06State {
  switch (a.type) {
    case 'setScenario':
      return oneOf(a.id, SCENARIO_IDS) ? { ...s, scenarioId: a.id, identifiedCorefHead: null, identifiedAntecedentIdx: null } : s;
    case 'toggleMask':
      return { ...s, causalMask: !s.causalMask };
    case 'setHead':
      return isHead(a.head) ? { ...s, selectedHead: a.head } : s;
    case 'setQuery':
      return isIntIn(a.index, 0, ATTENTION_SCENARIOS[s.scenarioId].tokens.length - 1) ? { ...s, selectedQueryIdx: a.index } : s;
    case 'answerHead':
      return isHead(a.head) ? { ...s, identifiedCorefHead: a.head } : s;
    case 'answerTarget':
      return isIntIn(a.index, 0, ATTENTION_SCENARIOS[s.scenarioId].tokens.length - 1) ? { ...s, identifiedAntecedentIdx: a.index } : s;
    default:
      return s;
  }
}

export function gradeN06Level(s: N06State): GradeResult {
  return gradeFromChecks(neuralChecks(gradeN06(s)), [0, 1, 1]);
}

export function autoSolveN06(start: N06State): TimedAction<N06Action>[] {
  const b = scriptBuilder(start, reduceN06, 1.45);
  const sc = ATTENTION_SCENARIOS[b.state.scenarioId];
  const p = sc.pronounIndex;
  if (b.state.causalMask) b.push({ type: 'toggleMask' }, 700, '先打开遮罩前的样子看看。');
  b.push({ type: 'setQuery', index: 0 }, 900, `选第一个词「${sc.tokens[0]}」当查询：没有遮罩时，它的光束也打到了后面还没出现的词。`);
  b.push({ type: 'toggleMask' }, 1600, '打开因果遮罩：每个词只能看自己和前面的词，往后的光束全部熄灭。');
  b.push({ type: 'setQuery', index: p }, 1500, `切到代词「${sc.tokens[p]}」：它能看见前面 ${p + 1} 个词。`);
  const att = attentionOf(b.state);
  const heads: (0 | 1)[] = [0, 1];
  for (const h of heads) {
    const row = att.weights[h][p];
    const top = row.indexOf(Math.max(...row));
    b.push({ type: 'setHead', head: h }, 1500, `第 ${h + 1} 个头：最亮的光束打到「${sc.tokens[top]}」，权重 ${(row[top] * 100).toFixed(0)}%。`);
  }
  const coref: 0 | 1 = att.weights[0][p][sc.antecedentIndex] >= att.weights[1][p][sc.antecedentIndex] ? 0 : 1;
  const row = att.weights[coref][p];
  const top = row.indexOf(Math.max(...row));
  b.push({ type: 'setHead', head: coref }, 1300, `回到第 ${coref + 1} 个头：它在找「${sc.tokens[p]}」指的是谁。`);
  b.push({ type: 'answerHead', head: coref }, 1300, `指代头是第 ${coref + 1} 个头。`);
  b.push({ type: 'answerTarget', index: top }, 1400, `「${sc.tokens[p]}」指的是「${sc.tokens[top]}」：Q 和 K 的点积最大，Softmax 后权重最高。`);
  return b.actions;
}
