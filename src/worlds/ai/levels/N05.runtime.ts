import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { MINI_GPT_VOCAB, MINI_GPT_WEIGHTS, TOKEN_TO_ID } from '../engine/miniTransformer.ts';
import { cosineSimilarity } from '../engine/tensor.ts';
import { gradeFromChecks, isBool, isIntIn, isRecord, neuralChecks, oneOf, scriptBuilder } from './common.ts';
import { N05_ATTN_CANDIDATES, N05_CPU_CANDIDATES, evaluatePeDifferentiation, gradeN05, type N05State } from './neuralLevels.ts';

/**
 * N05 词向量与位置: every token is a star; find the nearest neighbour of 「CPU」 and 「注意力」
 * among four candidates, then add positional encoding and watch one word split into two stars.
 */

export const N05_QUESTIONS = [
  { key: 'cpu', query: 'CPU', candidates: N05_CPU_CANDIDATES },
  { key: 'attn', query: '注意力', candidates: N05_ATTN_CANDIDATES },
] as const;
export type N05Question = (typeof N05_QUESTIONS)[number]['key'];
export const PE_TOKEN = '神经元';
export const N05_ROUNDS = ['找近义词', '位置编码'] as const;

export interface N05LevelState {
  readonly round: number;
  readonly selected: number | null;
  readonly matchCpu: string;
  readonly matchAttn: string;
  readonly pe: boolean;
  readonly peVerified: boolean;
}

export type N05Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'selectToken'; readonly id: number }
  | { readonly type: 'answer'; readonly question: N05Question; readonly token: string }
  | { readonly type: 'togglePe' }
  | { readonly type: 'comparePositions' };

export function createN05State(draft?: unknown): N05LevelState {
  const base: N05LevelState = { round: 0, selected: null, matchCpu: '', matchAttn: '', pe: false, peVerified: false };
  if (!isRecord(draft)) return base;
  const okMatch = (v: unknown, c: readonly string[]) => v === '' || oneOf(v, c);
  if (
    !isIntIn(draft.round, 0, 1) ||
    !(draft.selected === null || isIntIn(draft.selected, 3, MINI_GPT_VOCAB.length - 1)) ||
    !okMatch(draft.matchCpu, N05_CPU_CANDIDATES) ||
    !okMatch(draft.matchAttn, N05_ATTN_CANDIDATES) ||
    !isBool(draft.pe) ||
    !isBool(draft.peVerified)
  ) {
    return base;
  }
  return { round: draft.round, selected: draft.selected, matchCpu: draft.matchCpu as string, matchAttn: draft.matchAttn as string, pe: draft.pe, peVerified: draft.peVerified && draft.pe };
}

export function serializeN05(s: N05LevelState): unknown {
  return { ...s };
}

export function cosToken(a: string, b: string): number {
  const ia = TOKEN_TO_ID.get(a);
  const ib = TOKEN_TO_ID.get(b);
  if (ia === undefined || ib === undefined) return NaN;
  return cosineSimilarity(MINI_GPT_WEIGHTS.tokenEmbedding[ia], MINI_GPT_WEIGHTS.tokenEmbedding[ib]);
}

export function reduceN05(s: N05LevelState, a: N05Action): N05LevelState {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, 1) ? { ...s, round: a.index } : s;
    case 'selectToken':
      return isIntIn(a.id, 3, MINI_GPT_VOCAB.length - 1) ? { ...s, selected: a.id } : s;
    case 'answer': {
      const q = N05_QUESTIONS.find((x) => x.key === a.question);
      if (!q || !oneOf(a.token, q.candidates as readonly string[])) return s;
      return q.key === 'cpu' ? { ...s, matchCpu: a.token } : { ...s, matchAttn: a.token };
    }
    case 'togglePe':
      return { ...s, pe: !s.pe, peVerified: false };
    case 'comparePositions':
      return s.pe ? { ...s, peVerified: true } : s;
    default:
      return s;
  }
}

export function toLegacyN05(s: N05LevelState): N05State {
  return {
    inputText: '',
    selectedTokenId: s.selected ?? (TOKEN_TO_ID.get('CPU') as number),
    compareTokenId: TOKEN_TO_ID.get('ALU') as number,
    enablePositionalEncoding: s.pe,
    peVerified: s.peVerified,
    matchCpuChoice: s.matchCpu,
    matchAttnChoice: s.matchAttn,
  };
}

export function gradeN05Level(s: N05LevelState): GradeResult {
  return gradeFromChecks(neuralChecks(gradeN05(toLegacyN05(s))), [0, 0, 1]);
}

export function autoSolveN05(start: N05LevelState): TimedAction<N05Action>[] {
  const b = scriptBuilder(start, reduceN05, 1.2);
  b.push({ type: 'selectRound', index: 0 }, 600, '每个词是 16 个数，这里压成三个方向，挂成一颗珠子。');
  for (const q of N05_QUESTIONS) {
    b.push({ type: 'selectToken', id: TOKEN_TO_ID.get(q.query) as number }, 1200, `先点「${q.query}」，看它周围是谁。`);
    const ranked = [...q.candidates].sort((x, y) => cosToken(q.query, y) - cosToken(q.query, x));
    for (const c of [...q.candidates].reverse().slice(0, 2)) {
      b.push({ type: 'selectToken', id: TOKEN_TO_ID.get(c) as number }, 1100, `「${c}」和它的余弦相似度 ${cosToken(q.query, c).toFixed(2)}。`);
    }
    b.push({ type: 'answer', question: q.key, token: ranked[0] }, 1300, `最近的是「${ranked[0]}」，余弦相似度 ${cosToken(q.query, ranked[0]).toFixed(2)}：意思相近，向量方向也相近。`);
  }
  const pe = evaluatePeDifferentiation(PE_TOKEN);
  b.push({ type: 'selectRound', index: 1 }, 1100, `同一个词「${PE_TOKEN}」，坐第 1 个和坐第 5 个，不加位置时两串数一模一样。`);
  if (!b.state.pe) b.push({ type: 'togglePe' }, 1300, '叠加正弦位置编码：每个位置加上一组不同频率的正弦、余弦值。');
  b.push({ type: 'comparePositions' }, 1500, `两个座位分开了：余弦相似度从 ${pe.cosWithoutPe.toFixed(2)} 降到 ${pe.cosWithPe.toFixed(2)}，模型能分出词坐第几个。`);
  return b.actions;
}
