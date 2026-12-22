import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { evaluateMlp, initMlpParams, type MlpDatasetPoint, type MlpParams, type SmoothHiddenActivation } from '../engine/autograd.ts';
import { CIRCLE_DATASET, LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { isIntIn, isNumIn, isRecord, oneOf, snap } from './common.ts';
import { runMlpAutogradTraining } from './neuralLevels.ts';
import { createN08State, reduceN08, serializeN08, type N08Action, type N08LevelState } from './N08.runtime.ts';

/**
 * S-NEURAL 神经网络沙盒: no right answer. Tab 1 trains a real two-layer network (autograd) on XOR
 * or two rings with any hidden size, activation and learning rate; tab 2 samples from the mini GPT
 * with any prompt and sampling settings. Running either once completes the sandbox.
 */

export type DatasetId = 'XOR' | 'CIRCLE';
export const DATASET_IDS: readonly DatasetId[] = ['XOR', 'CIRCLE'];
export const DATASET_ZH: Readonly<Record<DatasetId, string>> = { XOR: '异或（4 个点）', CIRCLE: '内外两圈（16 个点）' };
export const HIDDEN_OPTIONS: readonly number[] = [2, 3, 4, 6, 8];
export const ACT_OPTIONS: readonly SmoothHiddenActivation[] = ['tanh', 'sigmoid', 'relu'];
export const LR_RANGE = [0.05, 5] as const;
export const CHUNKS: readonly number[] = [100, 500];
export const MAX_STEPS = 5000;
/** The loss curve keeps one point in so many steps. */
const EVERY = 20;
const MAX_HISTORY = 320;

export interface SandboxState {
  readonly tab: 0 | 1;
  readonly dataset: DatasetId;
  readonly hidden: number;
  readonly activation: SmoothHiddenActivation;
  readonly lr: number;
  readonly seed: number;
  readonly steps: number;
  readonly params: MlpParams;
  /** Loss after each training chunk, starting with the untrained loss. */
  readonly history: readonly { readonly step: number; readonly loss: number }[];
  /** Every training chunk since the last reset, so a draft can replay the weights exactly. */
  readonly chunks: readonly { readonly n: number; readonly lr: number }[];
  readonly gen: N08LevelState;
}

const GEN_ACTIONS = ['setPrompt', 'setTemperature', 'setTopK', 'setTopP', 'generate', 'resetGeneration'] as const;

export type SandboxAction =
  | { readonly type: 'tab'; readonly tab: 0 | 1 }
  | { readonly type: 'dataset'; readonly id: DatasetId }
  | { readonly type: 'hidden'; readonly n: number }
  | { readonly type: 'activation'; readonly name: SmoothHiddenActivation }
  | { readonly type: 'lr'; readonly value: number }
  | { readonly type: 'train'; readonly steps: number }
  | { readonly type: 'reinit' }
  | { readonly type: 'gen'; readonly action: N08Action };

export function datasetOf(id: DatasetId): readonly MlpDatasetPoint[] {
  return id === 'XOR' ? LOGIC_GATE_DATASETS.XOR.points : CIRCLE_DATASET;
}

export function evalNet(s: Pick<SandboxState, 'params' | 'dataset' | 'activation'>) {
  return evaluateMlp(s.params, datasetOf(s.dataset), s.activation);
}

function freshNet<S extends Pick<SandboxState, 'dataset' | 'hidden' | 'activation' | 'seed'>>(s: S) {
  const params = initMlpParams(2, s.hidden, s.seed);
  return { params, steps: 0, chunks: [] as SandboxState['chunks'], history: [{ step: 0, loss: evaluateMlp(params, datasetOf(s.dataset), s.activation).loss }] };
}

function base(): SandboxState {
  const cfg = { tab: 0 as const, dataset: 'XOR' as DatasetId, hidden: 3, activation: 'tanh' as SmoothHiddenActivation, lr: 1, seed: 42 };
  return { ...cfg, ...freshNet(cfg), gen: createN08State() };
}

function train(s: SandboxState, n: number): SandboxState {
  if (s.steps + n > MAX_STEPS) return s;
  const r = runMlpAutogradTraining(s.params, datasetOf(s.dataset), { hiddenActivation: s.activation, learningRate: s.lr, steps: n, startStep: s.steps });
  const last = r.history[r.history.length - 1];
  if (!last || !Number.isFinite(last.loss)) return s;
  // a step reports the loss it started from, which is the loss after the step before it
  const along = r.history.slice(1).map((h) => ({ step: h.step - 1, loss: h.loss })).filter((h) => h.step % EVERY === 0);
  const end = { step: r.finalStep, loss: evalNet({ ...s, params: r.params }).loss };
  return { ...s, params: r.params, steps: r.finalStep, chunks: [...s.chunks, { n, lr: s.lr }], history: [...s.history, ...along, end].slice(-MAX_HISTORY) };
}

export function reduceSandbox(s: SandboxState, a: SandboxAction): SandboxState {
  switch (a.type) {
    case 'tab':
      return a.tab === 0 || a.tab === 1 ? { ...s, tab: a.tab } : s;
    case 'dataset':
      return oneOf(a.id, DATASET_IDS) ? { ...s, dataset: a.id, ...freshNet({ ...s, dataset: a.id }) } : s;
    case 'hidden':
      return oneOf(a.n, HIDDEN_OPTIONS) ? { ...s, hidden: a.n, ...freshNet({ ...s, hidden: a.n }) } : s;
    case 'activation':
      return oneOf(a.name, ACT_OPTIONS) ? { ...s, activation: a.name, ...freshNet({ ...s, activation: a.name }) } : s;
    case 'lr': {
      const v = snap(a.value, 0.05);
      return isNumIn(v, LR_RANGE[0], LR_RANGE[1]) ? { ...s, lr: v } : s;
    }
    case 'train':
      return oneOf(a.steps, CHUNKS) ? train(s, a.steps) : s;
    case 'reinit': {
      const seed = s.seed + 1;
      return { ...s, seed, ...freshNet({ ...s, seed }) };
    }
    case 'gen':
      return isRecord(a.action) && oneOf(a.action.type, GEN_ACTIONS) ? { ...s, gen: reduceN08(s.gen, a.action) } : s;
    default:
      return s;
  }
}

/** Drafts keep the settings and the number of steps; the weights are rebuilt by replaying training. */
export function createSandboxState(draft?: unknown): SandboxState {
  const b = base();
  if (!isRecord(draft)) return b;
  if (
    !(draft.tab === 0 || draft.tab === 1) ||
    !oneOf(draft.dataset, DATASET_IDS) ||
    !oneOf(draft.hidden, HIDDEN_OPTIONS) ||
    !oneOf(draft.activation, ACT_OPTIONS) ||
    !isNumIn(draft.lr, LR_RANGE[0], LR_RANGE[1]) ||
    !isIntIn(draft.seed, 0, 1e6) ||
    !Array.isArray(draft.chunks) ||
    draft.chunks.length > MAX_STEPS / CHUNKS[0]
  ) {
    return b;
  }
  const cfg = { tab: draft.tab, dataset: draft.dataset, hidden: draft.hidden, activation: draft.activation, lr: draft.lr, seed: draft.seed } as const;
  let s: SandboxState = { ...b, ...cfg, ...freshNet(cfg), gen: createN08State(draft.gen) };
  for (const c of draft.chunks) {
    if (!isRecord(c) || !oneOf(c.n, CHUNKS) || !isNumIn(c.lr, LR_RANGE[0], LR_RANGE[1])) return b;
    s = train({ ...s, lr: c.lr }, c.n);
  }
  return { ...s, lr: cfg.lr };
}

export function serializeSandbox(s: SandboxState): unknown {
  return { tab: s.tab, dataset: s.dataset, hidden: s.hidden, activation: s.activation, lr: s.lr, seed: s.seed, chunks: s.chunks, gen: serializeN08(s.gen) };
}

export function generatedCount(s: SandboxState): number {
  return s.gen.log.filter((x) => x !== null).length;
}

export function gradeSandbox(s: SandboxState): GradeResult {
  const trained = s.steps > 0;
  const sampled = generatedCount(s) > 0;
  const passed = trained || sampled;
  const ev = evalNet(s);
  return {
    passed,
    summary: passed ? '沙盒没有标准答案：你已经动手跑过了。' : '沙盒没有标准答案：训练一次网络，或者让迷你 GPT 生成一个词就行。',
    checks: [
      { label: '训练过网络', passed: trained, detail: trained ? `训练了 ${s.steps} 步，损失 ${ev.loss.toFixed(3)}，分对 ${ev.correctCount}/${ev.totalCount}` : '还没有训练' },
      { label: '用迷你 GPT 生成过词', passed: sampled, detail: sampled ? `生成了 ${generatedCount(s)} 个词` : '还没有生成' },
    ],
  };
}

export function sandboxDemo(): TimedAction<SandboxAction>[] {
  return [];
}
