import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { MINI_GPT_PROMPTS } from '../engine/datasets.ts';
import { MINI_GPT_CONFIG, MINI_GPT_VOCAB, generateNextToken, tokenize, type MiniGptForwardResult } from '../engine/miniTransformer.ts';
import { createRng } from '../engine/tensor.ts';
import { gradeFromChecks, isIntIn, isNumIn, isRecord, neuralChecks, oneOf, scriptBuilder, snap } from './common.ts';
import { createN08InitialState, getN08AttributionOracle, gradeN08, type N08State } from './neuralLevels.ts';

/**
 * N08 迷你 GPT: run the real 2-layer Transformer one token at a time. Generate with temperature
 * near 0 (always the top bar) and with a hot temperature (the bars flatten, several survive
 * Top-K), produce at least two tokens, and read which prompt word the last token attends to.
 */

export const TEMP_RANGE = [0, 2] as const;
export const TOPK_OPTIONS: readonly number[] = [1, 3, 5, 8];
export const TOPP_OPTIONS: readonly number[] = [0.8, 0.9, 0.95, 1];
export const PROMPT_IDS: readonly string[] = MINI_GPT_PROMPTS.map((p) => p.id);
export const N08_ROUNDS = ['逐词生成', '看它在看谁'] as const;

export interface GenStep {
  readonly t: number;
  readonly k: number;
  readonly p: number;
}

export interface N08LevelState extends N08State {
  readonly round: number;
  readonly promptId: string;
  /** Settings used for each generated token, in order (kept so drafts can replay generation). */
  readonly steps: readonly GenStep[];
  /** Every generate (its settings) and clear (null) since the prompt was chosen; drafts replay it. */
  readonly log: readonly (GenStep | null)[];
}

const MAX_LOG = 64;

export type N08Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'setPrompt'; readonly id: string }
  | { readonly type: 'setTemperature'; readonly value: number }
  | { readonly type: 'setTopK'; readonly value: number }
  | { readonly type: 'setTopP'; readonly value: number }
  | { readonly type: 'generate' }
  | { readonly type: 'resetGeneration' }
  | { readonly type: 'inspect'; readonly layer: 0 | 1; readonly head: 0 | 1 }
  | { readonly type: 'attribute'; readonly token: string };

export function promptText(id: string): string {
  return MINI_GPT_PROMPTS.find((p) => p.id === id)?.prompt ?? MINI_GPT_PROMPTS[0].prompt;
}

export function promptIds(s: N08State): number[] {
  return tokenize(s.promptText).tokenIds.slice();
}

function fresh(promptId: string): N08LevelState {
  const base = createN08InitialState();
  const text = promptText(promptId);
  return { ...base, promptText: text, generatedIds: tokenize(text).tokenIds, round: 0, promptId, steps: [], log: [] };
}

const isBit = (v: unknown): v is 0 | 1 => v === 0 || v === 1;

export function createN08State(draft?: unknown): N08LevelState {
  const base = fresh(PROMPT_IDS[0]);
  if (!isRecord(draft) || !oneOf(draft.promptId, PROMPT_IDS)) return base;
  const start = fresh(draft.promptId);
  const gen = draft.generatedIds;
  const prompt = start.generatedIds;
  if (
    !isIntIn(draft.round, 0, 1) ||
    !isNumIn(draft.temperature, TEMP_RANGE[0], TEMP_RANGE[1]) ||
    !oneOf(draft.topK, TOPK_OPTIONS) ||
    !oneOf(draft.topP, TOPP_OPTIONS) ||
    !isBit(draft.inspectLayer) ||
    !isBit(draft.inspectHead) ||
    typeof draft.attributionChoice !== 'string' ||
    !Array.isArray(gen) ||
    gen.length > MINI_GPT_CONFIG.maxSeqLen ||
    gen.length < prompt.length ||
    !gen.every((v, i) => isIntIn(v, 0, MINI_GPT_VOCAB.length - 1) && (i >= prompt.length || v === prompt[i]))
  ) {
    return base;
  }
  // Experiment records are rebuilt by replaying every generate and clear, never trusted from the draft.
  let s: N08LevelState = { ...start, round: draft.round };
  const log = Array.isArray(draft.log) ? draft.log : [];
  if (log.length > MAX_LOG) return base;
  for (const r of log) {
    if (r === null) {
      s = reduceN08(s, { type: 'resetGeneration' });
      continue;
    }
    if (!isRecord(r) || !isNumIn(r.t, TEMP_RANGE[0], TEMP_RANGE[1]) || !oneOf(r.k, TOPK_OPTIONS) || !oneOf(r.p, TOPP_OPTIONS)) return base;
    const before = s.generatedIds.length;
    s = generate({ ...s, temperature: r.t, topK: r.k, topP: r.p });
    if (s.generatedIds.length === before) return base;
  }
  if (s.generatedIds.join(',') !== gen.join(',')) return base;
  return { ...s, temperature: draft.temperature, topK: draft.topK, topP: draft.topP, inspectLayer: draft.inspectLayer, inspectHead: draft.inspectHead, attributionChoice: draft.attributionChoice };
}

export function serializeN08(s: N08LevelState): unknown {
  return {
    round: s.round,
    promptId: s.promptId,
    temperature: s.temperature,
    topK: s.topK,
    topP: s.topP,
    inspectLayer: s.inspectLayer,
    inspectHead: s.inspectHead,
    attributionChoice: s.attributionChoice,
    generatedIds: s.generatedIds,
    log: s.log,
  };
}

/** The forward pass for the next token under the current settings (deterministic per position). */
export function nextForward(s: N08State): MiniGptForwardResult {
  const pos = s.generatedIds.length - promptIds(s).length;
  return generateNextToken(s.generatedIds, { temperature: s.temperature, topK: s.topK, topP: s.topP, rng: createRng(s.seed + pos) });
}

function generate(s: N08LevelState): N08LevelState {
  if (s.generatedIds.length >= MINI_GPT_CONFIG.maxSeqLen || s.log.length >= MAX_LOG) return s;
  const res = nextForward(s);
  const ctx = s.generatedIds.slice();
  const next: N08LevelState = { ...s, generatedIds: [...ctx, res.nextTokenId], steps: [...s.steps, { t: s.temperature, k: s.topK, p: s.topP }], log: [...s.log, { t: s.temperature, k: s.topK, p: s.topP }] };
  if (s.temperature <= 0.05) {
    return { ...next, greedyRecord: { temperature: s.temperature, promptIds: ctx, nextToken: res.nextToken, topProb: res.probs[res.nextTokenId], entropy: res.sample.entropy } };
  }
  if (s.temperature >= 1.1) {
    return {
      ...next,
      highTempRecord: { temperature: s.temperature, topK: s.topK, topP: s.topP, promptIds: ctx, nextToken: res.nextToken, keptCount: res.sample.keptIndices.length, entropy: res.sample.entropy },
    };
  }
  return next;
}

export function reduceN08(s: N08LevelState, a: N08Action): N08LevelState {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, 1) ? { ...s, round: a.index } : s;
    case 'setPrompt':
      return oneOf(a.id, PROMPT_IDS) ? { ...fresh(a.id), round: s.round, temperature: s.temperature, topK: s.topK, topP: s.topP } : s;
    case 'setTemperature': {
      const v = snap(a.value, 0.05);
      return isNumIn(v, TEMP_RANGE[0], TEMP_RANGE[1]) ? { ...s, temperature: v } : s;
    }
    case 'setTopK':
      return oneOf(a.value, TOPK_OPTIONS) ? { ...s, topK: a.value } : s;
    case 'setTopP':
      return oneOf(a.value, TOPP_OPTIONS) ? { ...s, topP: a.value } : s;
    case 'generate':
      return generate(s);
    case 'resetGeneration':
      return s.steps.length === 0 || s.log.length >= MAX_LOG ? s : { ...s, generatedIds: promptIds(s), steps: [], log: [...s.log, null] };
    case 'inspect':
      return isBit(a.layer) && isBit(a.head) ? { ...s, inspectLayer: a.layer, inspectHead: a.head, attributionChoice: '' } : s;
    case 'attribute':
      return MINI_GPT_VOCAB.includes(a.token) ? { ...s, attributionChoice: a.token } : s;
    default:
      return s;
  }
}

export function gradeN08Level(s: N08LevelState): GradeResult {
  const g = gradeN08(s);
  return gradeFromChecks(neuralChecks(g), [0, 0, 0, 1], { metrics: [{ label: '生成', value: `${g.metrics?.generatedCount ?? 0} 个词` }] });
}

export function autoSolveN08(start: N08LevelState): TimedAction<N08Action>[] {
  const b = scriptBuilder(start, reduceN08, 1.2);
  b.push({ type: 'selectRound', index: 0 }, 600, `提示词「${b.state.promptText}」从底下升进两层 Transformer，顶上的柱子是下一个词的概率。`);
  if (b.state.generatedIds.length !== promptIds(b.state).length) b.push({ type: 'resetGeneration' }, 600, '先清掉已经生成的词。');
  b.push({ type: 'setTemperature', value: 1.3 }, 1100, '先把温度调到 1.3：概率被摊平，矮柱子也有机会。');
  b.push({ type: 'setTopK', value: 5 }, 1000, 'Top-K = 5：只在最高的 5 根柱子里抽。');
  b.push({ type: 'generate' }, 1700, `按概率抽一个：这次抽到「${nextForward(b.state).nextToken}」。温度高时，同样的输入可能抽到不同的词。`);
  b.push({ type: 'resetGeneration' }, 1400, '清掉重来，这次不抽签。');
  b.push({ type: 'setTemperature', value: 0 }, 1000, '温度调到 0：永远挑最高的那根柱子，叫贪心。');
  b.push({ type: 'generate' }, 1500, `生成一个词：「${nextForward(b.state).nextToken}」，概率 ${(nextForward(b.state).probs[nextForward(b.state).nextTokenId] * 100).toFixed(0)}%。`);
  b.push({ type: 'generate' }, 1600, `把它接到句尾再算一遍，下一个是「${nextForward(b.state).nextToken}」。一个词一个词往后接，这就是自回归。`);
  b.push({ type: 'selectRound', index: 1 }, 1100, '最后看注意力：第 2 层第 1 个头里，提示词最后一个词在看谁。');
  b.push({ type: 'inspect', layer: 1, head: 0 }, 1200, '选第 2 层、第 1 个头。');
  const o = getN08AttributionOracle(promptIds(b.state), 1, 0);
  b.push({ type: 'attribute', token: o.topToken }, 1500, `最粗的光束指向「${o.topToken}」，权重 ${(o.topWeight * 100).toFixed(0)}%。`);
  return b.actions;
}
