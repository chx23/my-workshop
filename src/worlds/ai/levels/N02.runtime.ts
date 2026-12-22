import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { applyActivation, applyActivationDeriv, type ActivationName } from '../engine/tensor.ts';
import { fmt, gradeFromChecks, isBool, isNumIn, isRecord, neuralChecks, oneOf, scriptBuilder, snap } from './common.ts';
import { createN02InitialState, gradeN02, type N02State } from './neuralLevels.ts';

/** N02 激活函数: slide a probe along four activation ribbons and their derivatives. */

export const ACTIVATIONS: readonly ActivationName[] = ['step', 'sigmoid', 'tanh', 'relu'];
export const ACT_ZH: Readonly<Record<ActivationName, string>> = { step: '阶跃', sigmoid: 'Sigmoid', tanh: 'Tanh', relu: 'ReLU' };
export const PROBE_RANGE = [-6, 6] as const;
export const SATURATION_X = 4.5;

export type N02Question = 'saturatedFn' | 'zeroGradientFn' | 'nonSaturatingPosFn';
export const N02_QUESTIONS: readonly { readonly key: N02Question; readonly text: string }[] = [
  { key: 'saturatedFn', text: '输出夹在 0 和 1 之间、x 一大导数就几乎为 0 的是' },
  { key: 'zeroGradientFn', text: '除了原点，导数处处是 0、没法用梯度下降训练的是' },
  { key: 'nonSaturatingPosFn', text: '正半轴导数一直是 1、不会饱和的是' },
];

export type N02Action =
  | { readonly type: 'setProbe'; readonly x: number }
  | { readonly type: 'toggleVisible'; readonly fn: ActivationName }
  | { readonly type: 'mount'; readonly fold: Fold }
  | { readonly type: 'answer'; readonly question: N02Question; readonly fn: ActivationName };

/** What is laid between the two layers of the folding table; `none` means nothing at all. */
export type Fold = ActivationName | 'none';
export const FOLDS: readonly Fold[] = ['none', ...ACTIVATIONS];
export interface N02LevelState extends N02State {
  readonly fold: Fold;
}

const isAnswer = (v: unknown): v is ActivationName | '' => v === '' || oneOf(v, ACTIVATIONS);

export function createN02State(draft?: unknown): N02LevelState {
  const base: N02LevelState = { ...createN02InitialState(), fold: 'none' };
  if (!isRecord(draft) || !isRecord(draft.visibleActivations)) return base;
  const vis = draft.visibleActivations;
  if (
    !ACTIVATIONS.every((f) => isBool(vis[f])) ||
    !isNumIn(draft.probeX, PROBE_RANGE[0], PROBE_RANGE[1]) ||
    !isBool(draft.probeObservedSaturation) ||
    !N02_QUESTIONS.every((q) => isAnswer(draft[q.key]))
  ) {
    return base;
  }
  return {
    visibleActivations: Object.fromEntries(ACTIVATIONS.map((f) => [f, vis[f] as boolean])) as Record<ActivationName, boolean>,
    probeX: draft.probeX,
    probeObservedSaturation: draft.probeObservedSaturation,
    saturatedFn: draft.saturatedFn as ActivationName | '',
    zeroGradientFn: draft.zeroGradientFn as ActivationName | '',
    nonSaturatingPosFn: draft.nonSaturatingPosFn as ActivationName | '',
    fold: oneOf(draft.fold, FOLDS) ? draft.fold : 'none',
  };
}

export function serializeN02(s: N02State): unknown {
  return { ...s };
}

export function reduceN02(s: N02LevelState, a: N02Action): N02LevelState {
  switch (a.type) {
    case 'setProbe': {
      if (!Number.isFinite(a.x)) return s;
      const x = snap(Math.max(PROBE_RANGE[0], Math.min(PROBE_RANGE[1], a.x)), 0.25);
      return { ...s, probeX: x, probeObservedSaturation: s.probeObservedSaturation || Math.abs(x) >= SATURATION_X };
    }
    case 'toggleVisible':
      return oneOf(a.fn, ACTIVATIONS) ? { ...s, visibleActivations: { ...s.visibleActivations, [a.fn]: !s.visibleActivations[a.fn] } } : s;
    case 'mount':
      return oneOf(a.fold, FOLDS) ? { ...s, fold: a.fold } : s;
    case 'answer':
      return oneOf(a.fn, ACTIVATIONS) && N02_QUESTIONS.some((q) => q.key === a.question) ? { ...s, [a.question]: a.fn } : s;
    default:
      return s;
  }
}

export function gradeN02Level(s: N02State): GradeResult {
  return gradeFromChecks(neuralChecks(gradeN02(s)), [0, 1, 1, 1]);
}

/**
 * Two neurons on the same four points, one asking for "at least one", one for "not both", and their
 * answers added up. Without a bend in between the sum of two planes is a plane again.
 */
export function foldSum(fold: Fold, x1: number, x2: number): number {
  const f = (z: number) => (fold === 'none' ? z : applyActivation(fold, z));
  return f(3 * (x1 + x2 - 0.5)) + f(3 * (1.5 - x1 - x2));
}

/** Whether one level cut keeps (0,1) and (1,0) on one side and the other two on the other. */
export function foldSeparates(fold: Fold): boolean {
  const odd = [foldSum(fold, 0, 1), foldSum(fold, 1, 0)];
  const even = [foldSum(fold, 0, 0), foldSum(fold, 1, 1)];
  return Math.min(...odd) > Math.max(...even) + 1e-6 || Math.max(...odd) < Math.min(...even) - 1e-6;
}

export function probeReadout(fn: ActivationName, x: number): string {
  return `${ACT_ZH[fn]}(${fmt(x, 1)}) = ${fmt(applyActivation(fn, x), 3)}，导数 ${fmt(applyActivationDeriv(fn, x), 3)}`;
}

export function autoSolveN02(start: N02LevelState): TimedAction<N02Action>[] {
  const b = scriptBuilder(start, reduceN02, 1.7);
  for (const fn of ACTIVATIONS) if (!b.state.visibleActivations[fn]) b.push({ type: 'toggleVisible', fn }, 500, `把 ${ACT_ZH[fn]} 也显示出来。`);
  b.push({ type: 'setProbe', x: 0 }, 900, `滚珠放在原点：${probeReadout('sigmoid', 0)}，坡最陡。`);
  b.push({ type: 'setProbe', x: 2 }, 1500, `往右挪到 2：${probeReadout('sigmoid', 2)}，开始变平。`);
  b.push({ type: 'setProbe', x: 5 }, 1600, `挪到 5：${probeReadout('sigmoid', 5)}，几乎平了；ReLU 的导数还是 1。`);
  b.push({ type: 'setProbe', x: -3 }, 1600, `负半轴 −3：${probeReadout('relu', -3)}，ReLU 在这里完全不传梯度。`);
  if (b.state.fold !== 'none') b.push({ type: 'mount', fold: 'none' }, 500, '先把模板取下来。');
  b.push({ type: 'mount', fold: 'relu' }, 1700, '两层神经元中间垫上 ReLU，板子就折出一道沟：对角的两颗球掉进沟里，能分开了。');
  b.push({ type: 'answer', question: 'saturatedFn', fn: 'sigmoid' }, 1500, 'Sigmoid 输出在 0 和 1 之间，两头慢慢变平：这叫饱和。');
  b.push({ type: 'answer', question: 'zeroGradientFn', fn: 'step' }, 1400, '阶跃函数除了原点全是平台，导数是 0，误差信号传不回去。');
  b.push({ type: 'answer', question: 'nonSaturatingPosFn', fn: 'relu' }, 1400, 'ReLU 正半轴是一条斜率为 1 的直线，导数一直是 1。');
  return b.actions;
}
