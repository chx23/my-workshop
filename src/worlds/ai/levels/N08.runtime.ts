import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { MINI_GPT_PROMPTS } from '../engine/datasets.ts';
import { MINI_GPT_CONFIG, MINI_GPT_VOCAB, generateNextToken, tokenize, type MiniGptForwardResult } from '../engine/miniTransformer.ts';
import { createRng } from '../engine/tensor.ts';
import { gradeFromChecks, isIntIn, isNumIn, isRecord, neuralChecks, oneOf, scriptBuilder, snap } from './common.ts';
import { createN08InitialState, drawableSettings, getN08AttributionOracle, gradeN08, leavesChoice, type DrawSettings, type N08State } from './neuralLevels.ts';

/**
 * N08 迷你 GPT: run the real 2-layer Transformer one token at a time. Generate with temperature
 * near 0 (always the top bar) and with a hot temperature (the bars flatten, several survive
 * Top-K), produce at least two tokens, and read which prompt word the last token attends to.
 */

export const TEMP_RANGE = [0, 2] as const;
export const TOPK_OPTIONS: readonly number[] = [1, 3, 5, 8];
export const TOPP_OPTIONS: readonly number[] = [0.8, 0.9, 0.95, 1];
/** Openings unlike anything the small model was fed. It still answers, and the answer means nothing. */
export const ODD_PROMPTS: readonly { readonly id: string; readonly prompt: string }[] = [
  { id: 'odd-memory', prompt: '内存 解决 递归' },
  { id: 'odd-stack', prompt: '栈 是 注意力' },
  { id: 'odd-loop', prompt: '循环 防止 显存 为' },
];
export const PROMPT_IDS: readonly string[] = [...MINI_GPT_PROMPTS, ...ODD_PROMPTS].map((p) => p.id);
export const isOdd = (id: string): boolean => ODD_PROMPTS.some((p) => p.id === id);
export const N08_ROUNDS = ['取下一个词', '它在看谁'] as const;

export interface GenStep {
  readonly t: number;
  readonly k: number;
  readonly p: number;
  /** The word was taken by hand: its token id. Absent when the machine drew it. */
  readonly w?: number;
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
  /** Take one of the words still standing, instead of letting the machine draw. */
  | { readonly type: 'take'; readonly token: number }
  | { readonly type: 'resetGeneration' }
  | { readonly type: 'inspect'; readonly layer: 0 | 1; readonly head: 0 | 1 }
  | { readonly type: 'attribute'; readonly token: string };

export function promptText(id: string): string {
  return [...MINI_GPT_PROMPTS, ...ODD_PROMPTS].find((p) => p.id === id)?.prompt ?? MINI_GPT_PROMPTS[0].prompt;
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
    if (!isRecord(r) || !isNumIn(r.t, TEMP_RANGE[0], TEMP_RANGE[1]) || !oneOf(r.k, TOPK_OPTIONS) || !oneOf(r.p, TOPP_OPTIONS) || !(r.w === undefined || isIntIn(r.w, 0, MINI_GPT_VOCAB.length - 1))) return base;
    const before = s.generatedIds.length;
    s = extend({ ...s, temperature: r.t, topK: r.k, topP: r.p }, r.w);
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

/**
 * The forward pass for the next token under the current settings. The dice depend on the place and on how
 * often the words were taken off again: a new try can come out differently, and a draft still replays.
 */
export function nextForward(s: N08LevelState): MiniGptForwardResult {
  const pos = s.generatedIds.length - promptIds(s).length;
  const tries = s.log.filter((x) => x === null).length;
  return generateNextToken(s.generatedIds, { temperature: s.temperature, topK: s.topK, topP: s.topP, rng: createRng(s.seed + pos + 97 * tries) });
}

/** One word longer: the drawn one, or the one in the player's hand if it is still among the candidates. */
function extend(s: N08LevelState, taken?: number): N08LevelState {
  if (s.generatedIds.length >= MINI_GPT_CONFIG.maxSeqLen || s.log.length >= MAX_LOG) return s;
  const res = nextForward(s);
  if (taken !== undefined && !res.sample.keptIndices.includes(taken)) return s;
  const id = taken ?? res.nextTokenId;
  const nextToken = MINI_GPT_VOCAB[id];
  const ctx = s.generatedIds.slice();
  const step: GenStep = { t: s.temperature, k: s.topK, p: s.topP, ...(taken === undefined ? {} : { w: taken }) };
  const next: N08LevelState = { ...s, generatedIds: [...ctx, id], steps: [...s.steps, step], log: [...s.log, step] };
  if (s.temperature <= 0.05) {
    return { ...next, greedyRecord: { temperature: s.temperature, promptIds: ctx, nextToken, topProb: res.probs[id], entropy: res.sample.entropy } };
  }
  if (s.temperature >= 1.1) {
    // a later word with a single candidate does not undo a draw that had a choice
    const had = s.highTempRecord;
    if (had && had.keptCount >= 2 && had.entropy > 0.25 && !leavesChoice(res.sample)) return next;
    return {
      ...next,
      highTempRecord: { temperature: s.temperature, topK: s.topK, topP: s.topP, promptIds: ctx, nextToken, keptCount: res.sample.keptIndices.length, entropy: res.sample.entropy },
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
      return extend(s);
    case 'take':
      return isIntIn(a.token, 0, MINI_GPT_VOCAB.length - 1) ? extend(s, a.token) : s;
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

/**
 * The valve is open and still only one word stands at the end of the opening: the settings that would
 * leave a choice, or null when only another opening does. Undefined when nothing is wrong.
 */
export function stuckAt(s: N08LevelState): DrawSettings | null | undefined {
  if (s.temperature < 1.1 || s.generatedIds.length !== promptIds(s).length || leavesChoice(nextForward(s).sample)) return undefined;
  return drawableSettings(promptIds(s), s);
}

export function gradeN08Level(s: N08LevelState): GradeResult {
  const g = gradeN08(s);
  return gradeFromChecks(neuralChecks(g), [0, 0, 0, 1], { metrics: [{ label: '生成', value: `${g.metrics?.generatedCount ?? 0} 个词` }] });
}

export function autoSolveN08(start: N08LevelState): TimedAction<N08Action>[] {
  const b = scriptBuilder(start, reduceN08, 1.2);
  b.push({ type: 'selectRound', index: 0 }, 600, `「${b.state.promptText}」后面接什么？每根管子是一个候选词，越高越可能。`);
  const demo = { temperature: 1.3, topK: 5 };
  const draws = (id: string, topP: number) => leavesChoice(generateNextToken(tokenize(promptText(id)).tokenIds, { ...demo, topP, rng: createRng(b.state.seed) }).sample);
  const usual = createN08InitialState().topP;
  if (!draws(b.state.promptId, b.state.topP) && !draws(b.state.promptId, usual)) b.push({ type: 'setPrompt', id: PROMPT_IDS[0] }, 1500, `这句开头它太有把握，温度拧高也只剩一个词可抽。换回「${promptText(PROMPT_IDS[0])}」。`);
  if (!draws(b.state.promptId, b.state.topP)) b.push({ type: 'setTopP', value: usual }, 900, `Top-P 放回 ${usual}：别把矮管子全挡掉。`);
  if (b.state.generatedIds.length !== promptIds(b.state).length) b.push({ type: 'resetGeneration' }, 600, '先把接上的词拿掉。');
  b.push({ type: 'setTemperature', value: demo.temperature }, 1100, '先把温度拧到 1.3：高管子矮下去，矮管子长起来。');
  b.push({ type: 'setTopK', value: demo.topK }, 1000, 'Top-K 取 5：只留最高的 5 根。');
  b.push({ type: 'generate' }, 1700, `让机器按高低抽一个，这次抽到「${nextForward(b.state).nextToken}」。温度高，同一句话可能接出不同的词。`);
  b.push({ type: 'resetGeneration' }, 1400, '拿掉重来，这次不抽。');
  b.push({ type: 'setTemperature', value: 0 }, 1000, '温度拧到 0：只剩最高的一根，叫贪心。');
  const sure = nextForward(b.state);
  b.push({ type: 'generate' }, 1500, `取下「${sure.nextToken}」。温度 0 只留最高的一根，所以是 ${(sure.sample.scaledProbs[sure.nextTokenId] * 100).toFixed(0)}%。`);
  b.push({ type: 'generate' }, 1600, `接到句尾，概率重新算，下一个是「${nextForward(b.state).nextToken}」。一个一个往后接，就是大模型说话的办法。`);
  b.push({ type: 'selectRound', index: 1 }, 1100, '最后看看：说到这句话的最后一个词时，它在看谁。');
  b.push({ type: 'inspect', layer: 1, head: 0 }, 1200, '选第 2 层、第 1 个头。');
  const o = getN08AttributionOracle(promptIds(b.state), 1, 0);
  b.push({ type: 'attribute', token: o.topToken }, 1500, `最粗的线连到「${o.topToken}」，占 ${(o.topWeight * 100).toFixed(0)}%。`);
  return b.actions;
}
