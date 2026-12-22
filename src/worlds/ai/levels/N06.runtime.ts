import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { multiHeadSelfAttention, upperTriangleAttentionSum, type MultiHeadAttentionSnapshot } from '../engine/attention.ts';
import { ATTENTION_SCENARIOS, type AttentionScenarioId } from '../engine/datasets.ts';
import { continueWithout, type Continuation } from '../engine/occlusion.ts';
import { tokenize } from '../engine/miniTransformer.ts';
import { gradeFromChecks, isBool, isIntIn, isRecord, neuralChecks, oneOf, scriptBuilder } from './common.ts';
import { createN06InitialState, gradeN06, type N06State } from './neuralLevels.ts';

/**
 * N06 自注意力: light beams run from the query token to every key token, as bright as the
 * attention weight. Close the causal mask so no beam reaches the future, then find the head
 * that ties the pronoun 「它」 to the word it refers to.
 */

export const SCENARIO_IDS: readonly AttentionScenarioId[] = ['cpu-alu', 'neuron-weight', 'model-token'];

/** The sentence that goes through all four rooms. In this one its words can be moved and covered. */
export const THREAD: readonly string[] = ['Transformer', '通过', '注意力', '预测'];
const THREAD_ORDER: readonly number[] = THREAD.map((_, i) => i);

export interface N06LevelState extends N06State {
  /** Which word of THREAD stands on each seat. Not graded. */
  readonly order: readonly number[];
  /** Seat under the felt cap, or null. Not graded. */
  readonly covered: number | null;
}

export type N06Action =
  | { readonly type: 'swapWords'; readonly a: number; readonly b: number }
  | { readonly type: 'coverWord'; readonly seat: number | null }
  | { readonly type: 'tidyWords' }
  | { readonly type: 'setScenario'; readonly id: AttentionScenarioId }
  | { readonly type: 'toggleMask' }
  | { readonly type: 'setHead'; readonly head: 0 | 1 }
  | { readonly type: 'setQuery'; readonly index: number }
  | { readonly type: 'answerHead'; readonly head: 0 | 1 }
  | { readonly type: 'answerTarget'; readonly index: number };

const isHead = (v: unknown): v is 0 | 1 => v === 0 || v === 1;

const isOrder = (v: unknown): v is number[] => Array.isArray(v) && v.length === THREAD.length && THREAD_ORDER.every((i) => v.includes(i));

/** What the small model says next, with the words as they stand and nobody looking under the cap. */
export function threadNext(s: N06LevelState): Continuation {
  const ids = tokenize(s.order.map((i) => THREAD[i]).join(' ')).tokenIds;
  // seat 0 of the model is its start mark
  return continueWithout(ids, new Set(s.covered === null ? [] : [s.covered + 1]));
}

/** Every reading of the untouched sentence is the same one. */
const UNTOUCHED = continueWithout(tokenize(THREAD.join(' ')).tokenIds, new Set());

/**
 * What meddling did to the next word: nothing was touched, the word is the same and only its share
 * moved, or another word took its place. `was` is the word the untouched sentence leads to.
 */
export function meddled(s: N06LevelState): { readonly effect: 'none' | 'same' | 'changed'; readonly now: Continuation['ranked'][number]; readonly was: Continuation['ranked'][number] } {
  const now = threadNext(s).ranked[0];
  const was = UNTOUCHED.ranked[0];
  const none = s.covered === null && s.order.every((v, i) => v === i);
  return { effect: none ? 'none' : now.token === was.token ? 'same' : 'changed', now, was };
}

export function createN06State(draft?: unknown): N06LevelState {
  const base: N06LevelState = { ...createN06InitialState(), order: THREAD_ORDER, covered: null };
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
    order: isOrder(draft.order) ? [...draft.order] : THREAD_ORDER,
    covered: isIntIn(draft.covered, 0, THREAD.length - 1) ? draft.covered : null,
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

export function reduceN06(s: N06LevelState, a: N06Action): N06LevelState {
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
    case 'swapWords': {
      if (!isIntIn(a.a, 0, THREAD.length - 1) || !isIntIn(a.b, 0, THREAD.length - 1) || a.a === a.b) return s;
      const order = [...s.order];
      [order[a.a], order[a.b]] = [order[a.b], order[a.a]];
      return { ...s, order };
    }
    case 'coverWord':
      return a.seat === null || isIntIn(a.seat, 0, THREAD.length - 1) ? { ...s, covered: a.seat } : s;
    case 'tidyWords':
      return { ...s, order: THREAD_ORDER, covered: null };
    default:
      return s;
  }
}

export function gradeN06Level(s: N06State): GradeResult {
  return gradeFromChecks(neuralChecks(gradeN06(s)), [0, 1, 1]);
}

export function autoSolveN06(start: N06LevelState): TimedAction<N06Action>[] {
  const b = scriptBuilder(start, reduceN06, 1.45);
  const sc = ATTENTION_SCENARIOS[b.state.scenarioId];
  const p = sc.pronounIndex;
  if (b.state.causalMask) b.push({ type: 'toggleMask' }, 700, '先把挡板拉开，看看没有它时的样子。');
  b.push({ type: 'setQuery', index: 0 }, 900, `点第一个词「${sc.tokens[0]}」：没有挡板，它连后面还没说出来的词都看到了。`);
  b.push({ type: 'toggleMask' }, 1600, '合上挡板：每个词只能看自己和前面的，往后的线全断了。');
  b.push({ type: 'setQuery', index: p }, 1500, `点「${sc.tokens[p]}」：连它自己在内，能看 ${p + 1} 个词。`);
  const att = attentionOf(b.state);
  const heads: (0 | 1)[] = [0, 1];
  for (const h of heads) {
    const row = att.weights[h][p];
    const top = row.indexOf(Math.max(...row));
    b.push({ type: 'setHead', head: h }, 1500, `第 ${h + 1} 个头：最粗的线连到「${sc.tokens[top]}」，占 ${(row[top] * 100).toFixed(0)}%。`);
  }
  const coref: 0 | 1 = att.weights[0][p][sc.antecedentIndex] >= att.weights[1][p][sc.antecedentIndex] ? 0 : 1;
  const row = att.weights[coref][p];
  const top = row.indexOf(Math.max(...row));
  b.push({ type: 'setHead', head: coref }, 1300, `回到第 ${coref + 1} 个头：它在找「${sc.tokens[p]}」指的是谁。`);
  b.push({ type: 'answerHead', head: coref }, 1300, `在找「它」是谁的，是第 ${coref + 1} 个头。`);
  b.push({ type: 'answerTarget', index: top }, 1400, `「${sc.tokens[p]}」指的是「${sc.tokens[top]}」：两个词的向量最对得上，分到的注意力就最多。`);
  return b.actions;
}
