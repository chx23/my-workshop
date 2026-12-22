/**
 * Engine-backed graders and oracles shared by the N01–N08 level runtimes: state schemas of
 * each experiment, graders that recompute everything with the real engine, and reference
 * solutions used by the unit tests.
 */

import {
  feedForwardNetwork,
  multiHeadSelfAttention,
  preLnTransformerBlock,
  upperTriangleAttentionSum,
  type TransformerBlockWeights,
} from '../engine/attention.ts';
import {
  cloneMlpParams,
  edgeKey,
  evaluateMlp,
  initMlpParams,
  stepMlpTraining,
  type MlpDatasetPoint,
  type MlpParams,
  type MlpStepSnapshot,
  type SmoothHiddenActivation,
} from '../engine/autograd.ts';
import {
  ATTENTION_SCENARIOS,
  LOGIC_GATE_DATASETS,
  type AttentionScenarioId,
  type LogicGateId,
} from '../engine/datasets.ts';
import {
  MINI_GPT_CONFIG,
  MINI_GPT_VOCAB,
  MINI_GPT_WEIGHTS,
  TOKEN_TO_ID,
  forwardMiniGpt,
  generateNextToken,
  tokenize,
} from '../engine/miniTransformer.ts';
import {
  addVec,
  applyActivation,
  applyActivationDeriv,
  cosineSimilarity,
  createRng,
  layerNorm,
  reluDeriv,
  sigmoid,
  sigmoidDeriv,
  sinusoidalPositionalEncoding,
  step,
  stepDeriv,
  vecNorm,
  type ActivationName,
} from '../engine/tensor.ts';

export interface CheckItem {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface GradeResult {
  readonly passed: boolean;
  readonly score: number;
  readonly summary: string;
  readonly checks: readonly CheckItem[];
  readonly metrics?: Readonly<Record<string, number | string>>;
}

/* ============================================================================
 * N01: M-P Neuron & Logic Gates
 * ============================================================================ */

export interface MpNeuronParams {
  readonly w1: number;
  readonly w2: number;
  readonly b: number;
}

export interface N01State {
  readonly activeGate: LogicGateId;
  readonly params: Readonly<Record<LogicGateId, MpNeuronParams>>;
  readonly xorTested: boolean;
}

export interface GateEvalRow {
  readonly x1: number;
  readonly x2: number;
  readonly z: number;
  readonly predicted: 0 | 1;
  readonly target: 0 | 1;
  readonly correct: boolean;
}

export interface GateEvalResult {
  readonly gate: LogicGateId;
  readonly rows: readonly GateEvalRow[];
  readonly correctCount: number;
  readonly totalCount: number;
  readonly passed: boolean;
}

export function evaluateMpGate(gate: LogicGateId, p: MpNeuronParams): GateEvalResult {
  const ds = LOGIC_GATE_DATASETS[gate];
  const rows: GateEvalRow[] = ds.points.map((pt) => {
    const [x1, x2] = pt.input;
    const z = p.w1 * x1 + p.w2 * x2 + p.b;
    const predicted = step(z) as 0 | 1;
    const correct = predicted === pt.target;
    return { x1, x2, z, predicted, target: pt.target, correct };
  });
  const correctCount = rows.filter((r) => r.correct).length;
  return {
    gate,
    rows,
    correctCount,
    totalCount: rows.length,
    passed: correctCount === rows.length,
  };
}

/**
 * Exhaustive numerical search proving a single linear hyperplane cannot classify
 * all 4 XOR points (returns best achievable accuracy <= 3/4 and witness params).
 */
export function proveXorLinearInseparability(): {
  readonly maxAchievable: number;
  readonly total: number;
  readonly witnessParams: MpNeuronParams;
  readonly algebraicProof: string;
} {
  let bestCount = 0;
  let witness: MpNeuronParams = { w1: 1, w2: 1, b: -0.5 };
  for (let w1 = -2; w1 <= 2; w1 += 0.5) {
    for (let w2 = -2; w2 <= 2; w2 += 0.5) {
      for (let b = -2.5; b <= 2.5; b += 0.5) {
        const res = evaluateMpGate('XOR', { w1, w2, b });
        if (res.correctCount > bestCount) {
          bestCount = res.correctCount;
          witness = { w1, w2, b };
        }
      }
    }
  }
  return {
    maxAchievable: bestCount,
    total: 4,
    witnessParams: witness,
    algebraicProof:
      '反证法：若存在单条直线满足 XOR，则需 b < 0 (0,0)、w₁+b ≥ 0 (1,0)、w₂+b ≥ 0 (0,1)、w₁+w₂+b < 0 (1,1)。将中间两式相加得 w₁+w₂+2b ≥ 0，与首尾两式相加 w₁+w₂+2b < 0 矛盾！',
  };
}

export function createN01InitialState(): N01State {
  return {
    activeGate: 'AND',
    params: {
      AND: { w1: 0.4, w2: 0.4, b: 0.2 },
      OR: { w1: 0.3, w2: -0.2, b: -0.6 },
      NAND: { w1: 0.5, w2: 0.5, b: -0.5 },
      XOR: { w1: 1.0, w2: 1.0, b: -0.5 },
    },
    xorTested: false,
  };
}

export function createN01ReferenceSolution(): N01State {
  return {
    activeGate: 'AND',
    params: {
      AND: { w1: 1.0, w2: 1.0, b: -1.5 },
      OR: { w1: 1.0, w2: 1.0, b: -0.5 },
      NAND: { w1: -1.0, w2: -1.0, b: 1.5 },
      XOR: { w1: 1.0, w2: 1.0, b: -0.5 },
    },
    xorTested: true,
  };
}

export function gradeN01(state: N01State): GradeResult {
  const andRes = evaluateMpGate('AND', state.params.AND);
  const orRes = evaluateMpGate('OR', state.params.OR);
  const nandRes = evaluateMpGate('NAND', state.params.NAND);
  const xorRes = evaluateMpGate('XOR', state.params.XOR);

  const checks: CheckItem[] = [
    {
      id: 'n01-and',
      label: '与门：真值表 4 行全对',
      passed: andRes.passed,
      detail: `${andRes.correctCount}/4 行正确（w₁ = ${state.params.AND.w1.toFixed(1)}, w₂ = ${state.params.AND.w2.toFixed(1)}，偏置 ${state.params.AND.b.toFixed(1)}）`,
    },
    {
      id: 'n01-or',
      label: '或门：真值表 4 行全对',
      passed: orRes.passed,
      detail: `${orRes.correctCount}/4 行正确（w₁ = ${state.params.OR.w1.toFixed(1)}, w₂ = ${state.params.OR.w2.toFixed(1)}，偏置 ${state.params.OR.b.toFixed(1)}）`,
    },
    {
      id: 'n01-nand',
      label: '与非门：真值表 4 行全对',
      passed: nandRes.passed,
      detail: `${nandRes.correctCount}/4 行正确（w₁ = ${state.params.NAND.w1.toFixed(1)}, w₂ = ${state.params.NAND.w2.toFixed(1)}，偏置 ${state.params.NAND.b.toFixed(1)}）`,
    },
    {
      id: 'n01-xor',
      label: '异或：让机器把权重全试一遍',
      passed: state.xorTested && xorRes.correctCount <= 3,
      detail: state.xorTested
        ? `当前这组参数分对 ${xorRes.correctCount}/4，换哪组都到不了 4/4：一条直线分不开`
        : '翻到异或那张牌，点「让机器全试一遍」',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? '一个神经元能做与、或、与非，做不了异或'
      : `对了 ${passedCount}/${checks.length} 项`,
    checks,
  };
}

/* ============================================================================
 * N02: Activation Functions Lab
 * ============================================================================ */

export interface N02State {
  readonly visibleActivations: Readonly<Record<ActivationName, boolean>>;
  readonly probeX: number;
  readonly probeObservedSaturation: boolean;
  readonly saturatedFn: ActivationName | '';
  readonly zeroGradientFn: ActivationName | '';
  readonly nonSaturatingPosFn: ActivationName | '';
}

export function createN02InitialState(): N02State {
  return {
    visibleActivations: { step: true, sigmoid: true, tanh: true, relu: true },
    probeX: 0.5,
    probeObservedSaturation: false,
    saturatedFn: '',
    zeroGradientFn: '',
    nonSaturatingPosFn: '',
  };
}

export function createN02ReferenceSolution(): N02State {
  return {
    visibleActivations: { step: true, sigmoid: true, tanh: true, relu: true },
    probeX: 5.0,
    probeObservedSaturation: true,
    saturatedFn: 'sigmoid',
    zeroGradientFn: 'step',
    nonSaturatingPosFn: 'relu',
  };
}

export function gradeN02(state: N02State): GradeResult {
  const probeAtSat = state.probeObservedSaturation || Math.abs(state.probeX) >= 4.5;

  // Verify answers mathematically via real activation & derivative functions
  const satPassed =
    state.saturatedFn !== '' &&
    applyActivation(state.saturatedFn, -5) > 0 &&
    applyActivation(state.saturatedFn, 5) < 1 &&
    applyActivationDeriv(state.saturatedFn, 5) > 0 &&
    applyActivationDeriv(state.saturatedFn, 5) < 0.01;

  const zeroGradPassed =
    state.zeroGradientFn !== '' &&
    applyActivationDeriv(state.zeroGradientFn, -2) === 0 &&
    applyActivationDeriv(state.zeroGradientFn, 0.5) === 0 &&
    applyActivationDeriv(state.zeroGradientFn, 2) === 0 &&
    stepDeriv(0.5) === 0;

  const reluLikePassed =
    state.nonSaturatingPosFn !== '' &&
    applyActivationDeriv(state.nonSaturatingPosFn, 5) === 1 &&
    applyActivationDeriv(state.nonSaturatingPosFn, 0.5) === 1 &&
    applyActivationDeriv(state.nonSaturatingPosFn, -2) === 0 &&
    reluDeriv(5) === 1;

  const checks: CheckItem[] = [
    {
      id: 'n02-probe',
      label: '把滚珠推到任意一头（离原点至少 4.5）',
      passed: probeAtSat,
      detail: probeAtSat
        ? `在 x = 5 处 Sigmoid 的导数只有 ${sigmoidDeriv(5).toFixed(4)}，ReLU 的导数是 ${reluDeriv(5).toFixed(0)}`
        : `滚珠在 x = ${state.probeX.toFixed(1)}，往左或往右再推远一点`,
    },
    {
      id: 'n02-sat',
      label: '0 到 1、慢慢变平的函数',
      passed: satPassed,
      detail: satPassed
        ? `Sigmoid(5) = ${sigmoid(5).toFixed(4)}，导数 ${sigmoidDeriv(5).toFixed(4)}，几乎为 0`
        : '找输出在 0 到 1 之间、两头慢慢变平的那条曲线',
    },
    {
      id: 'n02-step',
      label: '处处没有坡的函数',
      passed: zeroGradPassed,
      detail: zeroGradPassed
        ? '阶跃函数除原点外全是平台，坡（导数）是 0'
        : '找那条只有两级台阶的曲线',
    },
    {
      id: 'n02-relu',
      label: '右边坡总是 1 的函数',
      passed: reluLikePassed,
      detail: reluLikePassed
        ? 'ReLU 在 x > 0 时坡一直是 1，x < 0 时是 0'
        : '找正半轴是一条斜线、负半轴贴着 0 的曲线',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? '四种激活函数的形状和导数都认对了'
      : `对了 ${passedCount}/${checks.length} 项`,
    checks,
  };
}

/* ============================================================================
 * N03: MLP Conquers XOR (React Flow Node Wiring + Real Forward Evaluation)
 * ============================================================================ */

export interface SimpleEdge {
  readonly source: string;
  readonly target: string;
}

export interface N03State {
  readonly edges: readonly SimpleEdge[];
  readonly hiddenActivation: SmoothHiddenActivation;
  readonly params: MlpParams;
}

export const N03_CANONICAL_EDGES: readonly SimpleEdge[] = [
  { source: 'x0', target: 'h0' },
  { source: 'x1', target: 'h0' },
  { source: 'x0', target: 'h1' },
  { source: 'x1', target: 'h1' },
  { source: 'h0', target: 'y0' },
  { source: 'h1', target: 'y0' },
];

export function buildEdgeSet(edges: readonly SimpleEdge[]): Set<string> {
  return new Set(edges.map((e) => edgeKey(e.source, e.target)));
}

export function createN03InitialState(): N03State {
  // Starts with incomplete wiring (missing h1->y0 and x1->h1) and untuned weights
  return {
    edges: [
      { source: 'x0', target: 'h0' },
      { source: 'x1', target: 'h0' },
      { source: 'x0', target: 'h1' },
      { source: 'h0', target: 'y0' },
    ],
    hiddenActivation: 'sigmoid',
    params: {
      wIn: [
        [2.0, 2.0],
        [-2.0, -2.0],
      ],
      bHidden: [-1.0, 2.5],
      wOut: [1.5, 1.5],
      bOut: -2.0,
    },
  };
}

export function createN03ReferenceSolution(): N03State {
  // Canonical pedagogical XOR = AND(OR(x0, x1), NAND(x0, x1))
  return {
    edges: N03_CANONICAL_EDGES.map((e) => ({ ...e })),
    hiddenActivation: 'sigmoid',
    params: {
      wIn: [
        [8.0, 8.0],   // h0 ≈ OR(x0, x1)
        [-8.0, -8.0], // h1 ≈ NAND(x0, x1)
      ],
      bHidden: [-3.5, 12.0],
      wOut: [9.0, 9.0], // y0 ≈ AND(h0, h1)
      bOut: -13.5,
    },
  };
}

export function gradeN03(state: N03State): GradeResult {
  const edgeSet = buildEdgeSet(state.edges);
  const xorPoints = LOGIC_GATE_DATASETS.XOR.points;

  const h0Wired = edgeSet.has('x0->h0') && edgeSet.has('x1->h0') && edgeSet.has('h0->y0');
  const h1Wired = edgeSet.has('x0->h1') && edgeSet.has('x1->h1') && edgeSet.has('h1->y0');
  const hasDirectShortcut = edgeSet.has('x0->y0') || edgeSet.has('x1->y0');
  const topologyValid = h0Wired && h1Wired && !hasDirectShortcut;

  const evalRes = evaluateMlp(state.params, xorPoints, state.hiddenActivation, edgeSet);
  const accuracyPassed = evalRes.correctCount === 4;
  const lossPassed = Number.isFinite(evalRes.loss) && evalRes.loss < 0.05;

  const checks: CheckItem[] = [
    {
      id: 'n03-topology',
      label: '2 → 2 → 1 的 6 条连线都接上',
      passed: topologyValid,
      detail: topologyValid
        ? 'x₁、x₂ 都连到 h₁、h₂，h₁、h₂ 都连到 y'
        : `${h0Wired ? '' : 'h₁ 还缺连线；'}${h1Wired ? '' : 'h₂ 还缺连线'}`,
    },
    {
      id: 'n03-acc',
      label: '异或 4 个点全分对',
      passed: accuracyPassed,
      detail: `分对 ${evalRes.correctCount}/4`,
    },
    {
      id: 'n03-loss',
      label: '均方误差小于 0.05',
      passed: lossPassed,
      detail: `均方误差 ${evalRes.loss.toFixed(4)}`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? `两层网络分开了异或（均方误差 ${evalRes.loss.toFixed(4)}）`
      : `对了 ${passedCount}/${checks.length} 项`,
    checks,
    metrics: {
      loss: Number(evalRes.loss.toFixed(6)),
      accuracy: evalRes.accuracy,
    },
  };
}

/* ============================================================================
 * N04: Loss, Backpropagation & Gradient Descent (Real Autograd Training)
 * ============================================================================ */

export interface LossHistoryPoint {
  readonly step: number;
  readonly loss: number;
  readonly accuracy: number;
}

export interface N04State {
  readonly hiddenDim: number;
  readonly activation: SmoothHiddenActivation;
  readonly learningRate: number;
  readonly seed: number;
  readonly stepBudget: number;
  readonly targetLoss: number;
  readonly step: number;
  readonly params: MlpParams;
  readonly lossHistory: readonly LossHistoryPoint[];
  readonly lastSnapshot: MlpStepSnapshot | null;
}

export const N04_STEP_BUDGET = 300;
export const N04_TARGET_LOSS = 0.05;

export function runMlpAutogradTraining(
  startParams: MlpParams,
  dataset: readonly MlpDatasetPoint[],
  options: {
    readonly hiddenActivation: SmoothHiddenActivation;
    readonly learningRate: number;
    readonly steps: number;
    readonly startStep?: number;
    readonly stopAtLoss?: number;
    readonly edgeMask?: ReadonlySet<string>;
  }
): {
  readonly params: MlpParams;
  readonly finalStep: number;
  readonly history: LossHistoryPoint[];
  readonly lastSnapshot: MlpStepSnapshot | null;
} {
  let params = cloneMlpParams(startParams);
  let stepIdx = options.startStep ?? 0;
  const history: LossHistoryPoint[] = [];
  let lastSnapshot: MlpStepSnapshot | null = null;

  const safeSteps = Math.max(0, Math.min(options.steps, 600));
  for (let i = 0; i < safeSteps; i += 1) {
    stepIdx += 1;
    const res = stepMlpTraining(params, dataset, {
      hiddenActivation: options.hiddenActivation,
      learningRate: options.learningRate,
      stepIndex: stepIdx,
      edgeMask: options.edgeMask,
    });
    params = res.nextParams;
    lastSnapshot = res.snapshot;
    history.push({
      step: stepIdx,
      loss: res.snapshot.loss,
      accuracy: res.snapshot.accuracy,
    });
    if (
      options.stopAtLoss !== undefined &&
      res.snapshot.loss < options.stopAtLoss &&
      res.snapshot.accuracy === 1
    ) {
      break;
    }
  }

  return { params, finalStep: stepIdx, history, lastSnapshot };
}

export function createN04InitialState(seed = 42): N04State {
  const params = initMlpParams(2, 4, seed);
  const initialEval = evaluateMlp(params, LOGIC_GATE_DATASETS.XOR.points, 'tanh');
  return {
    hiddenDim: 4,
    activation: 'tanh',
    learningRate: 0.02, // intentionally low initial LR to prompt experimentation
    seed,
    stepBudget: N04_STEP_BUDGET,
    targetLoss: N04_TARGET_LOSS,
    step: 0,
    params,
    lossHistory: [{ step: 0, loss: initialEval.loss, accuracy: initialEval.accuracy }],
    lastSnapshot: null,
  };
}

export function createN04ReferenceSolution(): N04State {
  const seed = 42;
  const initialParams = initMlpParams(2, 4, seed);
  const initialEval = evaluateMlp(initialParams, LOGIC_GATE_DATASETS.XOR.points, 'tanh');
  const trained = runMlpAutogradTraining(initialParams, LOGIC_GATE_DATASETS.XOR.points, {
    hiddenActivation: 'tanh',
    learningRate: 1.0,
    steps: N04_STEP_BUDGET,
    startStep: 0,
    stopAtLoss: 0.02,
  });
  return {
    hiddenDim: 4,
    activation: 'tanh',
    learningRate: 1.0,
    seed,
    stepBudget: N04_STEP_BUDGET,
    targetLoss: N04_TARGET_LOSS,
    step: trained.finalStep,
    params: trained.params,
    lossHistory: [
      { step: 0, loss: initialEval.loss, accuracy: initialEval.accuracy },
      ...trained.history,
    ],
    lastSnapshot: trained.lastSnapshot,
  };
}

export function gradeN04(state: N04State): GradeResult {
  const xorPoints = LOGIC_GATE_DATASETS.XOR.points;
  const evalRes = evaluateMlp(state.params, xorPoints, state.activation);

  const finiteParams =
    state.params.wIn.every((row) => row.every((v) => Number.isFinite(v))) &&
    state.params.bHidden.every((v) => Number.isFinite(v)) &&
    state.params.wOut.every((v) => Number.isFinite(v)) &&
    Number.isFinite(state.params.bOut);

  const ranAutograd = state.step > 0 && state.lastSnapshot !== null;
  const withinBudget = state.step > 0 && state.step <= state.stepBudget;
  const converged = finiteParams && evalRes.loss < state.targetLoss;
  const accurate = evalRes.correctCount === 4;

  const checks: CheckItem[] = [
    {
      id: 'n04-budget',
      label: `用反向传播训练，不超过 ${state.stepBudget} 步`,
      passed: ranAutograd && withinBudget,
      detail: ranAutograd
        ? `训练了 ${state.step} / ${state.stepBudget} 步`
        : '还没训练',
    },
    {
      id: 'n04-loss',
      label: `网络的均方误差小于 ${state.targetLoss}`,
      passed: converged,
      detail: `重新计算的均方误差 ${evalRes.loss.toFixed(4)}`,
    },
    {
      id: 'n04-acc',
      label: '网络把异或 4 个点全分对',
      passed: accurate,
      detail: `分对 ${evalRes.correctCount}/4`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? `${state.step} 步训练后均方误差 ${evalRes.loss.toFixed(4)}`
      : `对了 ${passedCount}/${checks.length} 项`,
    checks,
    metrics: {
      step: state.step,
      loss: Number(evalRes.loss.toFixed(6)),
      accuracy: evalRes.accuracy,
    },
  };
}

/* ============================================================================
 * N05: Tokenization, Embedding & Positional Encoding
 * ============================================================================ */

export interface N05State {
  readonly inputText: string;
  readonly selectedTokenId: number;
  readonly compareTokenId: number;
  readonly enablePositionalEncoding: boolean;
  readonly peVerified: boolean;
  readonly matchCpuChoice: string;
  readonly matchAttnChoice: string;
}

export const N05_CPU_CANDIDATES = ['ALU', '注意力', '递归', '消失'] as const;
export const N05_ATTN_CANDIDATES = ['Transformer', 'NAND', '栈', '汇编'] as const;

export function evaluatePeDifferentiation(token = '神经元'): {
  readonly cosWithoutPe: number;
  readonly cosWithPe: number;
  readonly vectorPos0: readonly number[];
  readonly vectorPos4: readonly number[];
} {
  const id = TOKEN_TO_ID.get(token) ?? 29;
  const emb = MINI_GPT_WEIGHTS.tokenEmbedding[id];
  const pe0 = sinusoidalPositionalEncoding(0, MINI_GPT_CONFIG.dModel);
  const pe4 = sinusoidalPositionalEncoding(4, MINI_GPT_CONFIG.dModel);
  const v0 = addVec(emb, pe0);
  const v4 = addVec(emb, pe4);
  return {
    cosWithoutPe: cosineSimilarity(emb, emb),
    cosWithPe: cosineSimilarity(v0, v4),
    vectorPos0: v0,
    vectorPos4: v4,
  };
}

function closestCandidateByRealEmbedding(queryToken: string, candidates: readonly string[]): {
  readonly bestToken: string;
  readonly bestSim: number;
} {
  const qId = TOKEN_TO_ID.get(queryToken) ?? 3;
  const qVec = MINI_GPT_WEIGHTS.tokenEmbedding[qId];
  let bestToken = candidates[0];
  let bestSim = -Infinity;
  for (const cand of candidates) {
    const cId = TOKEN_TO_ID.get(cand);
    if (cId === undefined) continue;
    const sim = cosineSimilarity(qVec, MINI_GPT_WEIGHTS.tokenEmbedding[cId]);
    if (sim > bestSim) {
      bestSim = sim;
      bestToken = cand;
    }
  }
  return { bestToken, bestSim };
}

export function createN05InitialState(): N05State {
  return {
    inputText: 'CPU 包含 ALU 与 内存',
    selectedTokenId: TOKEN_TO_ID.get('CPU') ?? 3,
    compareTokenId: TOKEN_TO_ID.get('ALU') ?? 4,
    enablePositionalEncoding: false,
    peVerified: false,
    matchCpuChoice: '',
    matchAttnChoice: '',
  };
}

export function createN05ReferenceSolution(): N05State {
  const bestCpu = closestCandidateByRealEmbedding('CPU', N05_CPU_CANDIDATES).bestToken;
  const bestAttn = closestCandidateByRealEmbedding('注意力', N05_ATTN_CANDIDATES).bestToken;
  return {
    inputText: 'Transformer 通过 注意力 预测 下一个 Token',
    selectedTokenId: TOKEN_TO_ID.get('CPU') ?? 3,
    compareTokenId: TOKEN_TO_ID.get('ALU') ?? 4,
    enablePositionalEncoding: true,
    peVerified: true,
    matchCpuChoice: bestCpu,
    matchAttnChoice: bestAttn,
  };
}

export function gradeN05(state: N05State): GradeResult {
  const cpuOracle = closestCandidateByRealEmbedding('CPU', N05_CPU_CANDIDATES);
  const attnOracle = closestCandidateByRealEmbedding('注意力', N05_ATTN_CANDIDATES);
  const peStats = evaluatePeDifferentiation('神经元');

  const cpuPassed = state.matchCpuChoice === cpuOracle.bestToken;
  const attnPassed = state.matchAttnChoice === attnOracle.bestToken;
  const peMathDistinct = peStats.cosWithoutPe > 0.9999 && peStats.cosWithPe < 0.85;
  const pePassed = state.enablePositionalEncoding && state.peVerified && peMathDistinct;

  const checks: CheckItem[] = [
    {
      id: 'n05-cpu',
      label: '离「CPU」最近的词',
      passed: cpuPassed,
      detail: cpuPassed
        ? `「${cpuOracle.bestToken}」，余弦相似度 ${cpuOracle.bestSim.toFixed(2)}`
        : '点几颗珠子，看哪个词和「CPU」挨得最近',
    },
    {
      id: 'n05-attn',
      label: '离「注意力」最近的词',
      passed: attnPassed,
      detail: attnPassed
        ? `「${attnOracle.bestToken}」，余弦相似度 ${attnOracle.bestSim.toFixed(2)}`
        : '点几颗珠子，看哪个词和「注意力」挨得最近',
    },
    {
      id: 'n05-pe',
      label: '加上位置，同一个词坐两个座位就不一样',
      passed: pePassed,
      detail: pePassed
        ? `不加位置，坐第 1 个和坐第 5 个像 ${peStats.cosWithoutPe.toFixed(2)}；加上以后只像 ${peStats.cosWithPe.toFixed(2)}`
        : '扳下「加上位置」，再点「比一比两个座位」',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? '词向量和位置编码都看明白了'
      : `对了 ${passedCount}/${checks.length} 项`,
    checks,
    metrics: {
      cosWithoutPe: Number(peStats.cosWithoutPe.toFixed(4)),
      cosWithPe: Number(peStats.cosWithPe.toFixed(4)),
    },
  };
}

/* ============================================================================
 * N06: Self-Attention Workshop (Q / K / V, Causal Mask, Dual-Head Disambiguation)
 * ============================================================================ */

export interface N06State {
  readonly scenarioId: AttentionScenarioId;
  readonly causalMask: boolean;
  readonly selectedHead: 0 | 1;
  readonly selectedQueryIdx: number;
  readonly identifiedCorefHead: 0 | 1 | null;
  readonly identifiedAntecedentIdx: number | null;
}

export function createN06InitialState(): N06State {
  return {
    scenarioId: 'cpu-alu',
    causalMask: false, // starts OFF so user sees future leakage first!
    selectedHead: 0,
    selectedQueryIdx: 3, // pronoun "它"
    identifiedCorefHead: null,
    identifiedAntecedentIdx: null,
  };
}

export function createN06ReferenceSolution(): N06State {
  return {
    scenarioId: 'cpu-alu',
    causalMask: true,
    selectedHead: 0,
    selectedQueryIdx: 3,
    identifiedCorefHead: 0,
    identifiedAntecedentIdx: 0,
  };
}

export function gradeN06(state: N06State): GradeResult {
  const scenario = ATTENTION_SCENARIOS[state.scenarioId];
  const mha = multiHeadSelfAttention(scenario.embeddings, scenario.weights, 2, state.causalMask);

  // Check strict upper-triangle zeroing and row sums across BOTH heads
  let maxUpperWeight = 0;
  let maxRowSumErr = 0;
  for (let h = 0; h < 2; h += 1) {
    const W = mha.weights[h];
    const upper = upperTriangleAttentionSum(W);
    if (upper > maxUpperWeight) maxUpperWeight = upper;
    for (const row of W) {
      const sum = row.reduce((a, b) => a + b, 0);
      const err = Math.abs(sum - 1);
      if (err > maxRowSumErr) maxRowSumErr = err;
    }
  }

  const maskPassed = state.causalMask && maxUpperWeight === 0 && maxRowSumErr < 1e-6;

  // Dynamically determine which head gives highest attention from pronoun to antecedent
  const pIdx = scenario.pronounIndex;
  const aIdx = scenario.antecedentIndex;
  const head0AntecedentWeight = mha.weights[0][pIdx][aIdx];
  const head1AntecedentWeight = mha.weights[1][pIdx][aIdx];
  const trueCorefHead: 0 | 1 = head0AntecedentWeight >= head1AntecedentWeight ? 0 : 1;

  const headPassed =
    state.identifiedCorefHead === trueCorefHead &&
    mha.weights[trueCorefHead][pIdx][aIdx] > 0.5;

  // Verify peak attended token in the true coref head
  const corefRow = mha.weights[trueCorefHead][pIdx];
  let truePeakIdx = 0;
  for (let j = 1; j < corefRow.length; j += 1) {
    if (corefRow[j] > corefRow[truePeakIdx]) {
      truePeakIdx = j;
    }
  }
  const antecedentPassed = state.identifiedAntecedentIdx === truePeakIdx;

  const checks: CheckItem[] = [
    {
      id: 'n06-mask',
      label: '合上挡板，没有线连到后面的词',
      passed: maskPassed,
      detail: maskPassed
        ? '两个头分给后面的权重都是 0，每个词分出去的加起来仍是 1'
        : state.causalMask
          ? `还有 ${maxUpperWeight.toFixed(3)} 的权重分给了后面`
          : `挡板没合上：有 ${maxUpperWeight.toFixed(2)} 的权重偷看了后面的词`,
    },
    {
      id: 'n06-head',
      label: `找出把「${scenario.tokens[pIdx]}」连到它所指的词的那个头`,
      passed: headPassed,
      detail: headPassed
        ? `第 ${trueCorefHead + 1} 个头给「${scenario.tokens[aIdx]}」的权重 ${(mha.weights[trueCorefHead][pIdx][aIdx] * 100).toFixed(1)}%（对比另一头 ${(mha.weights[1 - trueCorefHead][pIdx][aIdx] * 100).toFixed(1)}%）`
        : '换两个头，比一比「它」最粗的线连到哪里',
    },
    {
      id: 'n06-target',
      label: `「${scenario.tokens[pIdx]}」指的是哪个词`,
      passed: antecedentPassed,
      detail: antecedentPassed
        ? `「${scenario.tokens[truePeakIdx]}」，权重 ${(corefRow[truePeakIdx] * 100).toFixed(0)}%`
        : `换到找「${scenario.tokens[pIdx]}」是谁的那个头，看最粗的线连到哪个词`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? '挡板合对了，「它」是谁也找对了'
      : `对了 ${passedCount}/${checks.length} 项`,
    checks,
    metrics: {
      upperTriangleSum: Number(maxUpperWeight.toFixed(6)),
      corefWeight: Number(mha.weights[trueCorefHead][pIdx][aIdx].toFixed(4)),
    },
  };
}

/* ============================================================================
 * N07: Transformer Block Assembly (Topology + Real Numerical Equivalence)
 * ============================================================================ */

export type BlockNodeId =
  | 'input'
  | 'ln1'
  | 'mha'
  | 'add1'
  | 'ln2'
  | 'ffn'
  | 'add2'
  | 'output';

export const BLOCK_NODE_IDS: readonly BlockNodeId[] = [
  'input',
  'ln1',
  'mha',
  'add1',
  'ln2',
  'ffn',
  'add2',
  'output',
];

export const BLOCK_ZH: Readonly<Record<BlockNodeId, string>> = {
  input: '输入',
  ln1: '层归一化 1',
  mha: '多头注意力',
  add1: '相加 1',
  ln2: '层归一化 2',
  ffn: '前馈网络',
  add2: '相加 2',
  output: '输出',
};

export const N07_CANONICAL_EDGES: readonly SimpleEdge[] = [
  { source: 'input', target: 'ln1' },
  { source: 'ln1', target: 'mha' },
  { source: 'input', target: 'add1' }, // Residual skip 1
  { source: 'mha', target: 'add1' },
  { source: 'add1', target: 'ln2' },
  { source: 'ln2', target: 'ffn' },
  { source: 'add1', target: 'add2' }, // Residual skip 2
  { source: 'ffn', target: 'add2' },
  { source: 'add2', target: 'output' },
];

export interface N07State {
  readonly edges: readonly SimpleEdge[];
  readonly ablationChecked: boolean;
}

export interface BlockGraphExecutionResult {
  readonly topologyValid: boolean;
  readonly hasResidual1: boolean;
  readonly hasResidual2: boolean;
  readonly hasCycle: boolean;
  readonly errors: readonly string[];
  readonly userOutput: number[][] | null;
  readonly refOutput: number[][];
  readonly maxAbsDiff: number;
}

/** Deterministic 4x16 test sequence tensor from real embeddings + PE. */
export function getN07TestInput(): number[][] {
  const sampleIds = [0, 43, 47, 42]; // <BOS> Transformer 通过 注意力
  return sampleIds.map((id, pos) =>
    addVec(
      MINI_GPT_WEIGHTS.tokenEmbedding[id],
      sinusoidalPositionalEncoding(pos, MINI_GPT_CONFIG.dModel)
    )
  );
}

/**
 * Topologically validates AND numerically executes a user-wired Transformer Block graph
 * against the real Pre-LN Layer 0 block weights.
 */
export function executeTransformerBlockGraph(
  edges: readonly SimpleEdge[],
  inputX: readonly (readonly number[])[] = getN07TestInput(),
  blockWeights: TransformerBlockWeights = MINI_GPT_WEIGHTS.layers[0]
): BlockGraphExecutionResult {
  const refSnapshot = preLnTransformerBlock(inputX, blockWeights, {
    causalMask: true,
    useResidual1: true,
    useResidual2: true,
  });
  const refOutput = refSnapshot.output;

  const validNodeSet = new Set<string>(BLOCK_NODE_IDS);
  const incoming = new Map<BlockNodeId, BlockNodeId[]>();
  const outgoing = new Map<BlockNodeId, BlockNodeId[]>();
  for (const id of BLOCK_NODE_IDS) {
    incoming.set(id, []);
    outgoing.set(id, []);
  }

  const errors: string[] = [];
  const seenEdges = new Set<string>();

  for (const e of edges) {
    if (!validNodeSet.has(e.source) || !validNodeSet.has(e.target)) {
      errors.push(`未知模块端点：${e.source} → ${e.target}`);
      continue;
    }
    if (e.source === e.target) {
      errors.push(`不允许自环连接：${e.source} → ${e.target}`);
      continue;
    }
    const key = edgeKey(e.source, e.target);
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);
    outgoing.get(e.source as BlockNodeId)!.push(e.target as BlockNodeId);
    incoming.get(e.target as BlockNodeId)!.push(e.source as BlockNodeId);
  }

  // Kahn's topological sort
  const inDegree = new Map<BlockNodeId, number>();
  for (const id of BLOCK_NODE_IDS) {
    inDegree.set(id, incoming.get(id)!.length);
  }
  const queue: BlockNodeId[] = BLOCK_NODE_IDS.filter((id) => inDegree.get(id) === 0);
  const topo: BlockNodeId[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    topo.push(cur);
    for (const nxt of outgoing.get(cur)!) {
      const nextDeg = inDegree.get(nxt)! - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }

  const hasCycle = topo.length !== BLOCK_NODE_IDS.length;
  if (hasCycle) {
    errors.push('连线绕成了圈：数据只能从下往上走一遍。');
  }

  const hasResidual1 = seenEdges.has('input->add1');
  const hasResidual2 = seenEdges.has('add1->add2');

  // Check required structural constraints
  const requiredSingles: Array<[BlockNodeId, BlockNodeId, string]> = [
    ['input', 'ln1', '输入 → 层归一化 1'],
    ['ln1', 'mha', '层归一化 1 → 多头注意力'],
    ['mha', 'add1', '多头注意力 → 相加 1'],
    ['add1', 'ln2', '相加 1 → 层归一化 2'],
    ['ln2', 'ffn', '层归一化 2 → 前馈网络'],
    ['ffn', 'add2', '前馈网络 → 相加 2'],
    ['add2', 'output', '相加 2 → 输出'],
  ];
  for (const [src, dst, desc] of requiredSingles) {
    if (!seenEdges.has(edgeKey(src, dst))) {
      errors.push(`缺主干连线：${desc}`);
    }
  }
  if (!hasResidual1) {
    errors.push('缺第 1 条残差旁路：输入 → 相加 1');
  }
  if (!hasResidual2) {
    errors.push('缺第 2 条残差旁路：相加 1 → 相加 2');
  }

  // Reject spurious extra edges that distort canonical semantics
  const canonicalSet = buildEdgeSet(N07_CANONICAL_EDGES);
  for (const key of seenEdges) {
    if (!canonicalSet.has(key)) {
      errors.push(`多了一条线：${key.split('->').map((id) => BLOCK_ZH[id as BlockNodeId] ?? id).join(' → ')}`);
    }
  }

  if (hasCycle) {
    return {
      topologyValid: false,
      hasResidual1,
      hasResidual2,
      hasCycle: true,
      errors,
      userOutput: null,
      refOutput,
      maxAbsDiff: Infinity,
    };
  }

  // Execute actual tensor math along the user's wired DAG!
  const tensors = new Map<BlockNodeId, number[][]>();
  const sumIncoming = (nodeId: BlockNodeId): number[][] | null => {
    const parents = incoming.get(nodeId)!;
    const available = parents
      .map((p) => tensors.get(p))
      .filter((t): t is number[][] => t !== undefined);
    if (available.length === 0) return null;
    let acc = available[0].map((row) => row.slice());
    for (let k = 1; k < available.length; k += 1) {
      acc = acc.map((row, t) => addVec(row, available[k][t]));
    }
    return acc;
  };

  for (const nodeId of topo) {
    switch (nodeId) {
      case 'input':
        tensors.set('input', inputX.map((row) => row.slice()));
        break;
      case 'ln1': {
        const x = sumIncoming('ln1');
        if (x) {
          tensors.set(
            'ln1',
            x.map((row) => layerNorm(row, blockWeights.ln1Gamma, blockWeights.ln1Beta))
          );
        }
        break;
      }
      case 'mha': {
        const x = sumIncoming('mha');
        if (x) {
          const mha = multiHeadSelfAttention(x, blockWeights.attention, blockWeights.numHeads, true);
          tensors.set('mha', mha.output);
        }
        break;
      }
      case 'add1': {
        const x = sumIncoming('add1');
        if (x) tensors.set('add1', x);
        break;
      }
      case 'ln2': {
        const x = sumIncoming('ln2');
        if (x) {
          tensors.set(
            'ln2',
            x.map((row) => layerNorm(row, blockWeights.ln2Gamma, blockWeights.ln2Beta))
          );
        }
        break;
      }
      case 'ffn': {
        const x = sumIncoming('ffn');
        if (x) {
          tensors.set('ffn', feedForwardNetwork(x, blockWeights.ffn).output);
        }
        break;
      }
      case 'add2': {
        const x = sumIncoming('add2');
        if (x) tensors.set('add2', x);
        break;
      }
      case 'output': {
        const x = sumIncoming('output');
        if (x) tensors.set('output', x);
        break;
      }
    }
  }

  const userOutput = tensors.get('output') ?? null;
  let maxAbsDiff = Infinity;
  if (userOutput && userOutput.length === refOutput.length) {
    maxAbsDiff = 0;
    for (let t = 0; t < refOutput.length; t += 1) {
      for (let d = 0; d < refOutput[t].length; d += 1) {
        const diff = Math.abs(userOutput[t][d] - refOutput[t][d]);
        if (diff > maxAbsDiff) maxAbsDiff = diff;
      }
    }
  }

  return {
    topologyValid: errors.length === 0,
    hasResidual1,
    hasResidual2,
    hasCycle: false,
    errors,
    userOutput,
    refOutput,
    maxAbsDiff,
  };
}

export interface ResidualAblationStep {
  readonly layerDepth: number;
  readonly withResCosToInput: number;
  readonly withoutResCosToInput: number;
  readonly withResNorm: number;
  readonly withoutResNorm: number;
}

/**
 * Real numerical ablation stacking 6 Pre-LN blocks WITH vs WITHOUT residual skip connections,
 * quantifying representation retention (Ch10 p117 ResNet).
 */
export function runResidualAblation(depth = 6): ResidualAblationStep[] {
  const inputX = getN07TestInput();
  const blockW = MINI_GPT_WEIGHTS.layers[0];
  let hWith = inputX;
  let hWithout = inputX;
  const targetIdx = inputX.length - 1;
  const origVec = inputX[targetIdx];

  const steps: ResidualAblationStep[] = [];
  for (let layer = 1; layer <= depth; layer += 1) {
    hWith = preLnTransformerBlock(hWith, blockW, {
      causalMask: true,
      useResidual1: true,
      useResidual2: true,
    }).output;
    hWithout = preLnTransformerBlock(hWithout, blockW, {
      causalMask: true,
      useResidual1: false,
      useResidual2: false,
    }).output;

    steps.push({
      layerDepth: layer,
      withResCosToInput: cosineSimilarity(origVec, hWith[targetIdx]),
      withoutResCosToInput: cosineSimilarity(origVec, hWithout[targetIdx]),
      withResNorm: vecNorm(hWith[targetIdx]),
      withoutResNorm: vecNorm(hWithout[targetIdx]),
    });
  }
  return steps;
}

/** How much like itself a word still is after six layers, with the bypasses and without. */
export function leftAfterSix(): { readonly with: string; readonly without: string } {
  const last = runResidualAblation(6)[5];
  return { with: last.withResCosToInput.toFixed(2), without: Math.abs(last.withoutResCosToInput).toFixed(2) };
}

export function createN07InitialState(): N07State {
  // Starts with main trunk wired EXCEPT both ResNet skip connections and ffn->add2
  return {
    edges: [
      { source: 'input', target: 'ln1' },
      { source: 'ln1', target: 'mha' },
      { source: 'mha', target: 'add1' },
      { source: 'add1', target: 'ln2' },
      { source: 'ln2', target: 'ffn' },
      { source: 'add2', target: 'output' },
    ],
    ablationChecked: false,
  };
}

export function createN07ReferenceSolution(): N07State {
  return {
    edges: N07_CANONICAL_EDGES.map((e) => ({ ...e })),
    ablationChecked: true,
  };
}

export function gradeN07(state: N07State): GradeResult {
  const exec = executeTransformerBlockGraph(state.edges);
  const numericalPassed = Number.isFinite(exec.maxAbsDiff) && exec.maxAbsDiff < 1e-5;
  const left = leftAfterSix();

  const checks: CheckItem[] = [
    {
      id: 'n07-topology',
      label: '连线组成一层完整的 Transformer',
      passed: exec.topologyValid,
      detail: exec.topologyValid
        ? '9 条连线都在，没有多余的线'
        : exec.errors[0] ?? '拓扑连接尚未完成',
    },
    {
      id: 'n07-residual',
      label: '两条残差旁路都接上',
      passed: exec.hasResidual1 && exec.hasResidual2,
      detail:
        exec.hasResidual1 && exec.hasResidual2
          ? '输入 → 相加 1、相加 1 → 相加 2 都在'
          : `${exec.hasResidual1 ? '' : '缺输入 → 相加 1；'}${exec.hasResidual2 ? '' : '缺相加 1 → 相加 2'}`,
    },
    {
      id: 'n07-equiv',
      label: '算出的结果和真实的层一致（误差小于 0.00001）',
      passed: numericalPassed,
      detail: Number.isFinite(exec.maxAbsDiff)
        ? `最大误差 ${exec.maxAbsDiff.toExponential(1)}`
        : '连线还不完整，算不出输出',
    },
    {
      id: 'n07-ablation',
      label: '比较有无残差的深层网络',
      passed: state.ablationChecked,
      detail: state.ablationChecked
        ? `叠六层以后，有旁路和原来的词还像 ${left.with}，没旁路只剩 ${left.without}`
        : '点「叠起来量」',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? '这一层装对了'
      : `对了 ${passedCount}/${checks.length} 项`,
    checks,
    metrics: {
      maxAbsDiff: Number.isFinite(exec.maxAbsDiff) ? exec.maxAbsDiff : -1,
    },
  };
}

/* ============================================================================
 * N08: Mini-GPT Autoregressive Inference Lab
 * ============================================================================ */

export interface GreedyExperimentRecord {
  readonly temperature: number;
  readonly promptIds: readonly number[];
  readonly nextToken: string;
  readonly topProb: number;
  readonly entropy: number;
}

export interface HighTempExperimentRecord {
  readonly temperature: number;
  readonly topK: number;
  readonly topP: number;
  readonly promptIds: readonly number[];
  readonly nextToken: string;
  readonly keptCount: number;
  readonly entropy: number;
}

export interface N08State {
  readonly promptText: string;
  readonly generatedIds: readonly number[];
  readonly temperature: number;
  readonly topK: number;
  readonly topP: number;
  readonly seed: number;
  readonly inspectLayer: 0 | 1;
  readonly inspectHead: 0 | 1;
  readonly greedyRecord: GreedyExperimentRecord | null;
  readonly highTempRecord: HighTempExperimentRecord | null;
  readonly attributionChoice: string;
}

export const N08_DEFAULT_PROMPT = 'Transformer 通过 注意力 预测';

export function getN08AttributionOracle(
  promptIds: readonly number[],
  layer: 0 | 1,
  head: 0 | 1
): {
  readonly queryToken: string;
  readonly topToken: string;
  readonly topIndex: number;
  readonly topWeight: number;
  readonly weightsRow: readonly number[];
  readonly tokens: readonly string[];
} {
  const fwd = forwardMiniGpt(promptIds);
  const lastIdx = fwd.tokens.length - 1;
  const weightsRow = fwd.layerAttentions[layer][head][lastIdx];
  let bestIdx = 0;
  for (let j = 1; j < weightsRow.length; j += 1) {
    if (weightsRow[j] > weightsRow[bestIdx]) {
      bestIdx = j;
    }
  }
  return {
    queryToken: fwd.tokens[lastIdx],
    topToken: fwd.tokens[bestIdx],
    topIndex: bestIdx,
    topWeight: weightsRow[bestIdx],
    weightsRow,
    tokens: fwd.tokens,
  };
}

export function createN08InitialState(): N08State {
  const tok = tokenize(N08_DEFAULT_PROMPT);
  return {
    promptText: N08_DEFAULT_PROMPT,
    generatedIds: tok.tokenIds.slice(),
    temperature: 0.7,
    topK: 5,
    topP: 0.9,
    seed: 42,
    inspectLayer: 1,
    inspectHead: 0,
    greedyRecord: null,
    highTempRecord: null,
    attributionChoice: '',
  };
}

export function createN08ReferenceSolution(): N08State {
  const promptIds = tokenize(N08_DEFAULT_PROMPT).tokenIds;
  const greedyRun = generateNextToken(promptIds, {
    temperature: 0.0,
    topK: 5,
    topP: 0.9,
    rng: createRng(42),
  });
  const highTempRun = generateNextToken(promptIds, {
    temperature: 1.3,
    topK: 6,
    topP: 0.95,
    rng: createRng(42),
  });

  // Autoregressively generate 2 tokens using real forwardMiniGpt
  const seq = promptIds.slice();
  for (let i = 0; i < 2; i += 1) {
    const stepRes = generateNextToken(seq, {
      temperature: 0.0,
      rng: createRng(42 + i),
    });
    seq.push(stepRes.nextTokenId);
  }

  const oracle = getN08AttributionOracle(promptIds, 1, 0);

  return {
    promptText: N08_DEFAULT_PROMPT,
    generatedIds: seq,
    temperature: 1.3,
    topK: 6,
    topP: 0.95,
    seed: 42,
    inspectLayer: 1,
    inspectHead: 0,
    greedyRecord: {
      temperature: 0.0,
      promptIds,
      nextToken: greedyRun.nextToken,
      topProb: greedyRun.probs[greedyRun.nextTokenId],
      entropy: greedyRun.sample.entropy,
    },
    highTempRecord: {
      temperature: 1.3,
      topK: 6,
      topP: 0.95,
      promptIds,
      nextToken: highTempRun.nextToken,
      keptCount: highTempRun.sample.keptIndices.length,
      entropy: highTempRun.sample.entropy,
    },
    attributionChoice: oracle.topToken,
  };
}

/** A draw is a draw only when two words are really in the running. */
export function leavesChoice(sample: { readonly keptIndices: readonly number[]; readonly entropy: number }): boolean {
  return sample.keptIndices.length >= 2 && sample.entropy > 0.25;
}

export interface DrawSettings {
  readonly temperature: number;
  readonly topK: number;
  readonly topP: number;
}

/**
 * The hot setting nearest to the present one that leaves something to draw after `ids`: first a hotter
 * valve, then more pipes. Null when Top-P cuts everything but one word at any of them.
 */
export function drawableSettings(ids: readonly number[], now: DrawSettings): DrawSettings | null {
  for (const topK of [now.topK, ...[3, 5, 8].filter((k) => k > now.topK)]) {
    for (const temperature of [Math.max(1.1, now.temperature), 2]) {
      const s = { temperature, topK, topP: now.topP };
      if (leavesChoice(generateNextToken(ids, { ...s, rng: createRng(42) }).sample)) return s;
    }
  }
  return null;
}

/** What to change when one word was all there was to draw. Some openings the model is simply too sure about. */
export function howToDraw(opening: readonly number[], now: DrawSettings): string {
  const s = drawableSettings(opening, now);
  const plain = `换回「${N08_DEFAULT_PROMPT}」这句开头`;
  if (!s) return `${plain}再试。`;
  const turn = [s.temperature > now.temperature ? `温度拧到 ${s.temperature}` : '', s.topK > now.topK ? `留最高 ${s.topK} 根` : ''].filter(Boolean);
  return turn.length ? `从开头起，${turn.join('、')}再试；或者${plain}。` : '拿掉重来，从开头起再抽一次。';
}

export function gradeN08(state: N08State): GradeResult {
  const promptTok = tokenize(state.promptText);
  const promptIds = promptTok.tokenIds;

  // Verify greedy experiment against real forwardMiniGpt
  let greedyPassed = false;
  let greedyDetail = '把温度拧到 0，点「让它抽」';
  if (state.greedyRecord && state.greedyRecord.temperature <= 0.05) {
    const verifyGreedy = generateNextToken(state.greedyRecord.promptIds, { temperature: 0.0 });
    greedyPassed =
      state.greedyRecord.nextToken === verifyGreedy.nextToken &&
      state.greedyRecord.entropy === 0;
    greedyDetail = greedyPassed
      ? `温度 ${state.greedyRecord.temperature.toFixed(2)} 时总是选最高的「${verifyGreedy.nextToken}」，没有随机性`
      : '记录和模型重新算的结果对不上，再抽一次';
  }

  // Verify high-temperature sampling experiment against real forwardMiniGpt
  let highTempPassed = false;
  let highTempDetail = '把温度拧到 1.1 以上，点「让它抽」';
  if (state.highTempRecord && state.highTempRecord.temperature >= 1.1) {
    const verifyHigh = generateNextToken(state.highTempRecord.promptIds, {
      temperature: state.highTempRecord.temperature,
      topK: state.highTempRecord.topK,
      topP: state.highTempRecord.topP,
      rng: createRng(state.seed),
    });
    highTempPassed = leavesChoice(verifyHigh.sample);
    highTempDetail = highTempPassed
      ? `温度 ${state.highTempRecord.temperature.toFixed(2)} 时有 ${verifyHigh.sample.keptIndices.length} 个词可抽，熵 ${verifyHigh.sample.entropy.toFixed(2)} 比特`
      : `那一步只剩一个词可抽。${howToDraw(promptIds, state.highTempRecord)}`;
  }

  // Verify autoregressive generation length >= prompt + 2
  const generatedCount = Math.max(0, state.generatedIds.length - promptIds.length);
  const validIds = state.generatedIds.every(
    (id) => Number.isInteger(id) && id >= 0 && id < MINI_GPT_VOCAB.length
  );
  const genPassed = validIds && generatedCount >= 2;

  // Verify real attention attribution on current prompt + selected Layer/Head
  const oracle = getN08AttributionOracle(promptIds, state.inspectLayer, state.inspectHead);
  const attrPassed = state.attributionChoice === oracle.topToken;

  const checks: CheckItem[] = [
    {
      id: 'n08-greedy',
      label: '温度拧到 0，接一个词（贪心）',
      passed: greedyPassed,
      detail: greedyDetail,
    },
    {
      id: 'n08-hightemp',
      label: '温度拧到 1.1 以上，接一个词（抽样）',
      passed: highTempPassed,
      detail: highTempDetail,
    },
    {
      id: 'n08-generate',
      label: '在开头后面至少接 2 个词',
      passed: genPassed,
      detail: genPassed
        ? `接了 ${generatedCount} 个词`
        : `只接了 ${generatedCount} 个，再点「让它抽」`,
    },
    {
      id: 'n08-attr',
      label: `第 ${state.inspectLayer + 1} 层第 ${state.inspectHead + 1} 个头里，「${oracle.queryToken}」最关注的词`,
      passed: attrPassed,
      detail: attrPassed
        ? `「${oracle.topToken}」，权重 ${(oracle.topWeight * 100).toFixed(0)}%`
        : '看句子上面最粗的线连到哪个词',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? '续写和注意力都看明白了'
      : `对了 ${passedCount}/${checks.length} 项`,
    checks,
    metrics: {
      generatedCount,
      topAttnToken: oracle.topToken,
    },
  };
}
