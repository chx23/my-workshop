import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import type { LogicGateId } from '../engine/datasets.ts';
import { gradeFromChecks, isIntIn, isNumIn, isRecord, isBool, neuralChecks, oneOf, scriptBuilder, snap } from './common.ts';
import { createN01InitialState, evaluateMpGate, gradeN01, proveXorLinearInseparability, type MpNeuronParams, type N01State } from './neuralLevels.ts';

/** N01 M-P 神经元: tune weights and threshold for AND / OR / NAND, then see why XOR fails. */

export const N01_GATES: readonly LogicGateId[] = ['AND', 'OR', 'NAND', 'XOR'];
export const N01_GATE_ZH: Readonly<Record<LogicGateId, string>> = { AND: '与 AND', OR: '或 OR', NAND: '与非 NAND', XOR: '异或 XOR' };
export const W_RANGE = [-2, 2] as const;
export const B_RANGE = [-2.5, 2.5] as const;
export const PARAM_STEP = 0.5;
export type ParamKey = keyof MpNeuronParams;

export interface N01LevelState extends N01State {
  /** The player's answer to "at most how many XOR points can one neuron get right?". */
  readonly xorGuess: number | null;
}

export type N01Action =
  | { readonly type: 'setGate'; readonly gate: LogicGateId }
  | { readonly type: 'setParam'; readonly gate: LogicGateId; readonly key: ParamKey; readonly value: number }
  /** The pane was moved by hand: all three numbers follow it. */
  | { readonly type: 'setPane'; readonly gate: LogicGateId; readonly params: MpNeuronParams }
  | { readonly type: 'setXorGuess'; readonly value: number }
  | { readonly type: 'testXor' };

const inRange = (key: ParamKey, v: unknown): v is number => (key === 'b' ? isNumIn(v, B_RANGE[0], B_RANGE[1]) : isNumIn(v, W_RANGE[0], W_RANGE[1]));
const isParams = (v: unknown): v is MpNeuronParams => isRecord(v) && inRange('w1', v.w1) && inRange('w2', v.w2) && inRange('b', v.b);

export function createN01State(draft?: unknown): N01LevelState {
  const base: N01LevelState = { ...createN01InitialState(), xorGuess: null };
  if (!isRecord(draft) || !isRecord(draft.params)) return base;
  const p = draft.params;
  if (!oneOf(draft.activeGate, N01_GATES) || !N01_GATES.every((g) => isParams(p[g])) || !isBool(draft.xorTested) || !(draft.xorGuess === null || isIntIn(draft.xorGuess, 0, 4))) return base;
  const params = Object.fromEntries(N01_GATES.map((g) => [g, { w1: (p[g] as MpNeuronParams).w1, w2: (p[g] as MpNeuronParams).w2, b: (p[g] as MpNeuronParams).b }])) as Record<LogicGateId, MpNeuronParams>;
  return { activeGate: draft.activeGate, params, xorTested: draft.xorTested, xorGuess: draft.xorGuess };
}

export function serializeN01(s: N01LevelState): unknown {
  return { activeGate: s.activeGate, params: s.params, xorTested: s.xorTested, xorGuess: s.xorGuess };
}

export function reduceN01(s: N01LevelState, a: N01Action): N01LevelState {
  switch (a.type) {
    case 'setGate':
      return oneOf(a.gate, N01_GATES) ? { ...s, activeGate: a.gate } : s;
    case 'setParam': {
      if (!oneOf(a.gate, N01_GATES) || !oneOf(a.key, ['w1', 'w2', 'b'] as const) || !Number.isFinite(a.value)) return s;
      const value = snap(a.value, PARAM_STEP);
      if (!inRange(a.key, value)) return s;
      return { ...s, params: { ...s.params, [a.gate]: { ...s.params[a.gate], [a.key]: value } } };
    }
    case 'setPane': {
      if (!oneOf(a.gate, N01_GATES) || !isParams(a.params)) return s;
      const { w1, w2, b } = a.params;
      return { ...s, params: { ...s.params, [a.gate]: { w1: snap(w1, PARAM_STEP), w2: snap(w2, PARAM_STEP), b: snap(b, PARAM_STEP) } } };
    }
    case 'setXorGuess':
      return isIntIn(a.value, 0, 4) ? { ...s, xorGuess: a.value } : s;
    case 'testXor':
      return { ...s, xorTested: true, activeGate: 'XOR' };
    default:
      return s;
  }
}

export function gradeN01Level(s: N01LevelState): GradeResult {
  const proof = proveXorLinearInseparability();
  const checks = neuralChecks(gradeN01(s));
  checks.push({
    label: '单个神经元在异或上最多分对几个点',
    passed: s.xorGuess === proof.maxAchievable,
    detail: s.xorGuess === null ? '还没回答' : s.xorGuess === proof.maxAchievable ? `${proof.maxAchievable} 个：一条直线总会切错一个角` : `答了 ${s.xorGuess}；把所有权重组合都试一遍，最好也只有 ${s.xorTested ? proof.maxAchievable : '?'} 个`,
  });
  return gradeFromChecks(checks, [0, 1, 2, 3, 3]);
}

/** Reference weights the demo dials in (each on the 0.5 slider grid). */
export const N01_SOLUTION: Readonly<Record<Exclude<LogicGateId, 'XOR'>, MpNeuronParams>> = {
  AND: { w1: 1, w2: 1, b: -1.5 },
  OR: { w1: 1, w2: 1, b: -0.5 },
  NAND: { w1: -1, w2: -1, b: 1.5 },
};

export function autoSolveN01(start: N01LevelState): TimedAction<N01Action>[] {
  const b = scriptBuilder(start, reduceN01);
  const why: Record<string, string> = {
    AND: '与：两个都亮才答 1。w₁ = w₂ = 1，偏置 −1.5，只有 1 + 1 − 1.5 大于 0。',
    OR: '或：有一个亮就够。玻璃退到左下角，偏置 −0.5。',
    NAND: '与非：把「与」整个翻过来，三个数都变号：−1、−1、1.5。',
  };
  for (const gate of ['AND', 'OR', 'NAND'] as const) {
    b.push({ type: 'setGate', gate }, 900, why[gate]);
    const want = N01_SOLUTION[gate];
    for (const key of ['w1', 'w2', 'b'] as const) {
      if (b.state.params[gate][key] !== want[key]) b.push({ type: 'setParam', gate, key, value: want[key] }, 800, `${key === 'b' ? '偏置' : key === 'w1' ? 'w₁' : 'w₂'} 调到 ${want[key]}。`);
    }
  }
  b.push({ type: 'setGate', gate: 'XOR' }, 1300, '异或：两颗金球在对角上，两颗蓝球在另一条对角上。');
  const tries: MpNeuronParams[] = [
    { w1: 1, w2: 1, b: -0.5 },
    { w1: 1, w2: -1, b: -0.5 },
  ];
  for (const t of tries) {
    for (const key of ['w1', 'w2', 'b'] as const) {
      if (b.state.params.XOR[key] !== t[key]) b.push({ type: 'setParam', gate: 'XOR', key, value: t[key] }, 700, `试试 ${key === 'b' ? '偏置' : key} = ${t[key]}。`);
    }
    const r = evaluateMpGate('XOR', b.state.params.XOR);
    b.push({ type: 'setGate', gate: 'XOR' }, 1100, `这一刀分对 ${r.correctCount} 颗，总有一颗站错边。`);
  }
  b.push({ type: 'setXorGuess', value: 3 }, 1200, '猜：一块直的玻璃最多分对 3 颗。');
  b.push({ type: 'testXor' }, 1300, `让机器把所有摆法都试一遍：最好也只有 ${proveXorLinearInseparability().maxAchievable} / 4。`);
  return b.actions;
}
