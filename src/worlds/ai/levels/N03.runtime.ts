import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { edgeKey, type MlpParams } from '../engine/autograd.ts';
import { gradeFromChecks, isRecord, listOf, neuralChecks, oneOf, scriptBuilder } from './common.ts';
import { N03_CANONICAL_EDGES, buildEdgeSet, createN03InitialState, gradeN03, type N03State, type SimpleEdge } from './neuralLevels.ts';

/**
 * N03 多层感知机: wire a 2-2-1 network and give each hidden neuron a job (one straight cut),
 * then let the output neuron combine the two cuts; the decision surface bends around XOR.
 */

export type HiddenRole = 'OR' | 'AND' | 'NAND' | 'NOR';
export type OutputRole = 'AND' | 'OR';
export const HIDDEN_ROLES: readonly HiddenRole[] = ['OR', 'AND', 'NAND', 'NOR'];
export const OUTPUT_ROLES: readonly OutputRole[] = ['AND', 'OR'];
export const ROLE_ZH: Readonly<Record<HiddenRole, string>> = { OR: '或', AND: '与', NAND: '与非', NOR: '或非' };

/** Weights of each role: large enough that the sigmoid is almost a step. */
export const HIDDEN_WEIGHTS: Readonly<Record<HiddenRole, { w: [number, number]; b: number }>> = {
  OR: { w: [8, 8], b: -3.5 },
  AND: { w: [8, 8], b: -12 },
  NAND: { w: [-8, -8], b: 12 },
  NOR: { w: [-8, -8], b: 3.5 },
};
export const OUTPUT_WEIGHTS: Readonly<Record<OutputRole, { w: [number, number]; b: number }>> = {
  AND: { w: [9, 9], b: -13.5 },
  OR: { w: [9, 9], b: -4.5 },
};

export interface N03LevelState {
  readonly edges: readonly SimpleEdge[];
  readonly hidden: readonly [HiddenRole, HiddenRole];
  readonly output: OutputRole;
  /** Asked before anything is wired: are two cuts enough? Not graded. */
  readonly guess: N03Guess | null;
}

export type N03Guess = 'enough' | 'short';
export const N03_GUESSES: readonly { readonly value: N03Guess; readonly label: string }[] = [
  { value: 'enough', label: '够' },
  { value: 'short', label: '不够' },
];

export type N03Action =
  | { readonly type: 'setGuess'; readonly guess: N03Guess }
  | { readonly type: 'toggleEdge'; readonly source: string; readonly target: string }
  | { readonly type: 'setHidden'; readonly index: 0 | 1; readonly role: HiddenRole }
  | { readonly type: 'setOutput'; readonly role: OutputRole };

const CANON = buildEdgeSet(N03_CANONICAL_EDGES);
const isEdge = (v: unknown): v is SimpleEdge => isRecord(v) && typeof v.source === 'string' && typeof v.target === 'string' && CANON.has(edgeKey(v.source, v.target));

export function createN03State(draft?: unknown): N03LevelState {
  const base: N03LevelState = { edges: createN03InitialState().edges, hidden: ['OR', 'OR'], output: 'OR', guess: null };
  if (!isRecord(draft)) return base;
  const edges = listOf(draft.edges, 6, isEdge);
  const h = draft.hidden;
  if (!edges || !Array.isArray(h) || h.length !== 2 || !oneOf(h[0], HIDDEN_ROLES) || !oneOf(h[1], HIDDEN_ROLES) || !oneOf(draft.output, OUTPUT_ROLES)) return base;
  if (new Set(edges.map((e) => edgeKey(e.source, e.target))).size !== edges.length) return base;
  return { edges: edges.map((e) => ({ source: e.source, target: e.target })), hidden: [h[0], h[1]], output: draft.output, guess: oneOf(draft.guess, ['enough', 'short'] as const) ? draft.guess : null };
}

export function serializeN03(s: N03LevelState): unknown {
  return { edges: s.edges, hidden: s.hidden, output: s.output, guess: s.guess };
}

export function n03Params(s: N03LevelState): MlpParams {
  const h0 = HIDDEN_WEIGHTS[s.hidden[0]];
  const h1 = HIDDEN_WEIGHTS[s.hidden[1]];
  const out = OUTPUT_WEIGHTS[s.output];
  return { wIn: [h0.w, h1.w], bHidden: [h0.b, h1.b], wOut: out.w, bOut: out.b };
}

export function toLegacyN03(s: N03LevelState): N03State {
  return { edges: s.edges, hiddenActivation: 'sigmoid', params: n03Params(s) };
}

export function edgeMask(s: N03LevelState): Set<string> {
  return buildEdgeSet(s.edges);
}

export function reduceN03(s: N03LevelState, a: N03Action): N03LevelState {
  switch (a.type) {
    case 'toggleEdge': {
      const key = edgeKey(a.source, a.target);
      if (!CANON.has(key)) return s;
      const has = s.edges.some((e) => edgeKey(e.source, e.target) === key);
      return { ...s, edges: has ? s.edges.filter((e) => edgeKey(e.source, e.target) !== key) : [...s.edges, { source: a.source, target: a.target }] };
    }
    case 'setHidden': {
      if ((a.index !== 0 && a.index !== 1) || !oneOf(a.role, HIDDEN_ROLES)) return s;
      const hidden: [HiddenRole, HiddenRole] = [s.hidden[0], s.hidden[1]];
      hidden[a.index] = a.role;
      return { ...s, hidden };
    }
    case 'setGuess':
      return oneOf(a.guess, ['enough', 'short'] as const) ? { ...s, guess: a.guess } : s;
    case 'setOutput':
      return oneOf(a.role, OUTPUT_ROLES) ? { ...s, output: a.role } : s;
    default:
      return s;
  }
}

export function gradeN03Level(s: N03LevelState): GradeResult {
  const g = gradeN03(toLegacyN03(s));
  return gradeFromChecks(neuralChecks(g), [0, 1, 1], { metrics: [{ label: '均方误差', value: Number(g.metrics?.loss ?? 0).toFixed(4) }] });
}

export function autoSolveN03(start: N03LevelState): TimedAction<N03Action>[] {
  const b = scriptBuilder(start, reduceN03, 1.4);
  const nodeZh = (id: string) => ({ x0: 'x₁', x1: 'x₂', h0: '第一刀', h1: '第二刀', y0: '合起来' })[id] ?? id;
  b.push({ type: 'setGuess', guess: 'enough' }, 1200, '先猜：两刀够用。');
  for (const e of N03_CANONICAL_EDGES) {
    if (!edgeMask(b.state).has(edgeKey(e.source, e.target))) {
      b.push({ type: 'toggleEdge', source: e.source, target: e.target }, 1300, `把 ${nodeZh(e.source)} 接到${nodeZh(e.target)}：没接上，那个神经元就听不见它。`);
    }
  }
  b.push({ type: 'setHidden', index: 0, role: 'OR' }, 1700, '第一刀选「或」：有一个亮就行，把两个都不亮的那颗切出去。');
  b.push({ type: 'setHidden', index: 1, role: 'NAND' }, 1900, '第二刀选「与非」：把两个都亮的那颗切出去。');
  b.push({ type: 'setOutput', role: 'OR' }, 1700, '合起来先用「或」：有一刀说亮就算亮，四颗球全抬起来了，不对。');
  b.push({ type: 'setOutput', role: 'AND' }, 2000, '改成「与」：两刀都说亮才算，只剩两颗金球在脊上，这就是异或。');
  b.push({ type: 'setHidden', index: 0, role: 'OR' }, 1800, '两块直的玻璃夹出一条带子，正好圈住一刀分不出的那两颗。');
  return b.actions;
}
