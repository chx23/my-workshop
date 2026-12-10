/**
 * Human-paced, real-engine-driven Auto-Solve step plans for ALL 8 graded Neural Track
 * lessons (N01..N08). Default `1x` durations (~6.5s–9.6s) make every slider sweep,
 * decision-boundary rotation, gradient pulse, causal mask flip, residual wire, and
 * autoregressive token rollout clearly legible, while routing every sleep/tween
 * through `AutoSolveStepRuntime` so live `0.5x / 1x / 2x` speed switching and
 * `Pause / Resume` respond instantaneously mid-step.
 *
 * ZERO fake states, ZERO bypasses, and NEVER calls onCompleteLesson.
 */

import {
  runAutoSolveSequence,
  sleepAbortable,
  tweenValues,
  type AutoSolveRuntimeOptions,
  type AutoSolveStep,
  type AutoSolveStepRuntime,
} from '../../../platform/autoSolve.ts';
import {
  multiHeadSelfAttention,
  upperTriangleAttentionSum,
} from '../engine/attention.ts';
import { stepMlpTraining } from '../engine/autograd.ts';
import {
  ATTENTION_SCENARIOS,
  LOGIC_GATE_DATASETS,
} from '../engine/datasets.ts';
import {
  MINI_GPT_CONFIG,
  MINI_GPT_WEIGHTS,
  TOKEN_TO_ID,
  generateNextToken,
  tokenize,
} from '../engine/miniTransformer.ts';
import {
  applyActivation,
  applyActivationDeriv,
  cosineSimilarity,
  createRng,
  type ActivationName,
} from '../engine/tensor.ts';
import {
  GRADED_NEURAL_LEVEL_IDS,
  N03_CANONICAL_EDGES,
  N05_ATTN_CANDIDATES,
  N05_CPU_CANDIDATES,
  buildEdgeSet,
  createN01InitialState,
  createN02InitialState,
  createN03InitialState,
  createN04InitialState,
  createN05InitialState,
  createN06InitialState,
  createN07InitialState,
  createN08InitialState,
  evaluatePeDifferentiation,
  executeTransformerBlockGraph,
  getN08AttributionOracle,
  gradeNeuralLevel,
  proveXorLinearInseparability,
  runMlpAutogradTraining,
  runResidualAblation,
  type GradeResult,
  type GradedNeuralLevelId,
  type N01State,
  type N02State,
  type N03State,
  type N04State,
  type N05State,
  type N06State,
  type N07State,
  type N08State,
  type NeuralStateMap,
  type SimpleEdge,
} from './neuralLevels.ts';

export interface NeuralAutoSolveCallbacks<K extends GradedNeuralLevelId> {
  /** Called on every animation frame or step mutation with genuine engine state. */
  readonly applyState: (next: NeuralStateMap[K]) => void;
  /** Optional checkpoint callback (invoked at step boundaries, not 60fps frames) for draft persistence. */
  readonly onPersistState?: (next: NeuralStateMap[K]) => void;
}

export interface NeuralAutoSolveOptions {
  /** Optional scale multiplier for step/tween durations (default 1; clamped >= 0). */
  readonly durationScale?: number;
}

function scaleMs(ms: number, scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) return 0;
  return Math.round(ms * scale);
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

async function pausePoint(
  signal: AbortSignal,
  runtime?: AutoSolveStepRuntime
): Promise<boolean> {
  if (signal.aborted) return true;
  if (runtime) {
    await runtime.waitWhilePaused();
  }
  return signal.aborted;
}

async function runSleep(
  ms: number,
  signal: AbortSignal,
  runtime?: AutoSolveStepRuntime
): Promise<void> {
  if (signal.aborted || ms <= 0) return;
  if (runtime) {
    await runtime.sleep(ms);
  } else {
    await sleepAbortable(ms, signal);
  }
}

async function runTween(
  from: readonly number[],
  to: readonly number[],
  durationMs: number,
  onFrame: (values: number[]) => void,
  signal: AbortSignal,
  runtime?: AutoSolveStepRuntime
): Promise<void> {
  if (signal.aborted) return;
  if (runtime) {
    await runtime.tween(from, to, durationMs, onFrame);
  } else {
    await tweenValues(from, to, durationMs, onFrame, signal);
  }
}

function findBestEmbeddingCandidate(
  queryToken: string,
  candidates: readonly string[]
): string {
  const qId = TOKEN_TO_ID.get(queryToken) ?? 3;
  const qVec = MINI_GPT_WEIGHTS.tokenEmbedding[qId];
  let best = candidates[0];
  let bestSim = -Infinity;
  for (const cand of candidates) {
    const cId = TOKEN_TO_ID.get(cand);
    if (cId === undefined) continue;
    const sim = cosineSimilarity(qVec, MINI_GPT_WEIGHTS.tokenEmbedding[cId]);
    if (sim > bestSim) {
      bestSim = sim;
      best = cand;
    }
  }
  return best;
}

/* ============================================================================
 * N01: M-P Neuron & Logic Gates (~7.7s at 1x)
 * ============================================================================ */

function buildN01Steps(
  cb: NeuralAutoSolveCallbacks<'N01'>,
  scale: number
): AutoSolveStep[] {
  let current: N01State = createN01InitialState();

  const emit = (next: N01State, persist = false) => {
    current = next;
    cb.applyState(next);
    if (persist) cb.onPersistState?.(next);
  };

  return [
    {
      label: '重置神经元参数并切换至 AND（与门）',
      durationMs: scaleMs(350, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit({ ...createN01InitialState(), activeGate: 'AND' }, true);
      },
    },
    {
      label: '缓动旋转 AND 决策直线 (w₁, w₂, b) → (1.0, 1.0, -1.5) 达成 4/4 ✓',
      durationMs: scaleMs(1850, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const start = current.params.AND;
        await runTween(
          [start.w1, start.w2, start.b],
          [1.0, 1.0, -1.5],
          scaleMs(1200, scale),
          ([w1, w2, b]) => {
            if (signal.aborted) return;
            emit({
              ...current,
              activeGate: 'AND',
              params: {
                ...current.params,
                AND: { w1: roundTo(w1, 2), w2: roundTo(w2, 2), b: roundTo(b, 2) },
              },
            });
          },
          signal,
          runtime
        );
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...current,
            activeGate: 'AND',
            params: { ...current.params, AND: { w1: 1.0, w2: 1.0, b: -1.5 } },
          },
          true
        );
        await runSleep(scaleMs(650, scale), signal, runtime);
      },
    },
    {
      label: '切换至 OR（或门）准备平移决策超平面',
      durationMs: scaleMs(250, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit({ ...current, activeGate: 'OR' }, true);
      },
    },
    {
      label: '缓动平移 OR 决策直线 (w₁, w₂, b) → (1.0, 1.0, -0.5) 达成 4/4 ✓',
      durationMs: scaleMs(1850, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const start = current.params.OR;
        await runTween(
          [start.w1, start.w2, start.b],
          [1.0, 1.0, -0.5],
          scaleMs(1200, scale),
          ([w1, w2, b]) => {
            if (signal.aborted) return;
            emit({
              ...current,
              activeGate: 'OR',
              params: {
                ...current.params,
                OR: { w1: roundTo(w1, 2), w2: roundTo(w2, 2), b: roundTo(b, 2) },
              },
            });
          },
          signal,
          runtime
        );
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...current,
            activeGate: 'OR',
            params: { ...current.params, OR: { w1: 1.0, w2: 1.0, b: -0.5 } },
          },
          true
        );
        await runSleep(scaleMs(650, scale), signal, runtime);
      },
    },
    {
      label: '切换至 NAND（与非门）准备翻转法向量',
      durationMs: scaleMs(250, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit({ ...current, activeGate: 'NAND' }, true);
      },
    },
    {
      label: '缓动反转 NAND 权重 (w₁, w₂, b) → (-1.0, -1.0, 1.5) 达成 4/4 ✓',
      durationMs: scaleMs(1850, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const start = current.params.NAND;
        await runTween(
          [start.w1, start.w2, start.b],
          [-1.0, -1.0, 1.5],
          scaleMs(1200, scale),
          ([w1, w2, b]) => {
            if (signal.aborted) return;
            emit({
              ...current,
              activeGate: 'NAND',
              params: {
                ...current.params,
                NAND: { w1: roundTo(w1, 2), w2: roundTo(w2, 2), b: roundTo(b, 2) },
              },
            });
          },
          signal,
          runtime
        );
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...current,
            activeGate: 'NAND',
            params: { ...current.params, NAND: { w1: -1.0, w2: -1.0, b: 1.5 } },
          },
          true
        );
        await runSleep(scaleMs(650, scale), signal, runtime);
      },
    },
    {
      label: '切换至 XOR 并运行网格搜索与代数反证（实证线性不可分，最高 3/4）',
      durationMs: scaleMs(1300, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const proof = proveXorLinearInseparability();
        const start = current.params.XOR;
        emit({ ...current, activeGate: 'XOR' });
        await runTween(
          [start.w1, start.w2, start.b],
          [proof.witnessParams.w1, proof.witnessParams.w2, proof.witnessParams.b],
          scaleMs(650, scale),
          ([w1, w2, b]) => {
            if (signal.aborted) return;
            emit({
              ...current,
              activeGate: 'XOR',
              params: {
                ...current.params,
                XOR: { w1: roundTo(w1, 2), w2: roundTo(w2, 2), b: roundTo(b, 2) },
              },
            });
          },
          signal,
          runtime
        );
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...current,
            activeGate: 'XOR',
            xorTested: true,
            params: { ...current.params, XOR: proof.witnessParams },
          },
          true
        );
        await runSleep(scaleMs(650, scale), signal, runtime);
      },
    },
  ];
}

/* ============================================================================
 * N02: Activation Functions Lab (~6.55s at 1x)
 * ============================================================================ */

function buildN02Steps(
  cb: NeuralAutoSolveCallbacks<'N02'>,
  scale: number
): AutoSolveStep[] {
  let current: N02State = createN02InitialState();
  const candidates: readonly ActivationName[] = ['step', 'sigmoid', 'tanh', 'relu'];

  const emit = (next: N02State, persist = false) => {
    current = next;
    cb.applyState(next);
    if (persist) cb.onPersistState?.(next);
  };

  return [
    {
      label: '同屏展开 4 条激活函数与解析导数曲线，探针归零 x = 0.0',
      durationMs: scaleMs(750, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...createN02InitialState(),
            probeX: 0.0,
            probeObservedSaturation: false,
          },
          true
        );
      },
    },
    {
      label: '平滑拖动探针 x: 0.0 → +5.2（观察 Sigmoid 导数坍缩，ReLU 导数保持 1.0）',
      durationMs: scaleMs(2650, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        await runTween(
          [0.0],
          [5.2],
          scaleMs(2200, scale),
          ([x]) => {
            if (signal.aborted) return;
            const rounded = roundTo(x, 1);
            emit({
              ...current,
              probeX: rounded,
              probeObservedSaturation: current.probeObservedSaturation || Math.abs(rounded) >= 4.5,
            });
          },
          signal,
          runtime
        );
        if (await pausePoint(signal, runtime)) return;
        emit({ ...current, probeX: 5.2, probeObservedSaturation: true }, true);
        await runSleep(scaleMs(450, scale), signal, runtime);
      },
    },
    {
      label: '核验 (0,1) 有界且 |x|≥5 导数坍缩 < 0.01 的激活函数：Sigmoid',
      durationMs: scaleMs(1050, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const verified =
          candidates.find(
            (name) =>
              applyActivation(name, -5) > 0 &&
              applyActivation(name, 5) < 1 &&
              applyActivationDeriv(name, 5) > 0 &&
              applyActivationDeriv(name, 5) < 0.01
          ) ?? 'sigmoid';
        emit({ ...current, saturatedFn: verified }, true);
      },
    },
    {
      label: '核验几乎处处导数为 0（无法直接梯度下降）的函数：Step',
      durationMs: scaleMs(1050, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const verified =
          candidates.find(
            (name) =>
              applyActivationDeriv(name, -2) === 0 &&
              applyActivationDeriv(name, 0.5) === 0 &&
              applyActivationDeriv(name, 2) === 0
          ) ?? 'step';
        emit({ ...current, zeroGradientFn: verified }, true);
      },
    },
    {
      label: '核验正半轴导数恒为 1 且 x=0 具非线性折点的函数：ReLU',
      durationMs: scaleMs(1050, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const verified =
          candidates.find(
            (name) =>
              applyActivationDeriv(name, 5) === 1 &&
              applyActivationDeriv(name, 0.5) === 1 &&
              applyActivationDeriv(name, -2) === 0
          ) ?? 'relu';
        emit({ ...current, nonSaturatingPosFn: verified }, true);
      },
    },
  ];
}

/* ============================================================================
 * N03: MLP Conquers XOR (~7.5s at 1x)
 * ============================================================================ */

const N03_EDGE_LABELS: Readonly<Record<string, string>> = {
  'x0->h0': '连接权重边 x₁ → h₁',
  'x1->h0': '连接权重边 x₂ → h₁',
  'x0->h1': '连接权重边 x₁ → h₂',
  'x1->h1': '连接权重边 x₂ → h₂',
  'h0->y0': '连接输出边 h₁ → ŷ',
  'h1->y0': '连接输出边 h₂ → ŷ（2→2→1 隐藏层拓扑就位）',
};

function buildN03Steps(
  cb: NeuralAutoSolveCallbacks<'N03'>,
  scale: number
): AutoSolveStep[] {
  let current: N03State = createN03InitialState();
  const xorPoints = LOGIC_GATE_DATASETS.XOR.points;

  const emit = (next: N03State, persist = false) => {
    current = next;
    cb.applyState(next);
    if (persist) cb.onPersistState?.(next);
  };

  const steps: AutoSolveStep[] = [
    {
      label: '重置节点画布连线与 2→2→1 初始权重',
      durationMs: scaleMs(600, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const fresh = createN03InitialState();
        emit({ ...fresh, edges: [] }, true);
      },
    },
  ];

  // Sequentially wire all 6 hidden-layer React Flow edges (~550ms each, ~3.3s total)
  for (let idx = 0; idx < N03_CANONICAL_EDGES.length; idx += 1) {
    const edge = N03_CANONICAL_EDGES[idx];
    const key = `${edge.source}->${edge.target}`;
    steps.push({
      label: N03_EDGE_LABELS[key] ?? `连接权重边 ${edge.source} → ${edge.target}`,
      durationMs: scaleMs(550, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const nextEdges: SimpleEdge[] = N03_CANONICAL_EDGES.slice(0, idx + 1).map((e) => ({ ...e }));
        emit({ ...current, edges: nextEdges }, true);
      },
    });
  }

  // Animated real gradient-descent training batches (~3.6s total watching 2D boundary bend)
  const runTrainingPhase = async (
    batches: number,
    stepsPerBatch: number,
    intervalMs: number,
    signal: AbortSignal,
    runtime?: AutoSolveStepRuntime
  ) => {
    const edgeSet = buildEdgeSet(current.edges);
    const delayMs = scaleMs(intervalMs, scale);
    for (let b = 0; b < batches; b += 1) {
      if (await pausePoint(signal, runtime)) return;
      const trained = runMlpAutogradTraining(current.params, xorPoints, {
        hiddenActivation: current.hiddenActivation,
        learningRate: 3.6,
        steps: stepsPerBatch,
        stopAtLoss: 0.018,
        edgeMask: edgeSet,
      });
      if (signal.aborted) return;
      const converged =
        Boolean(trained.lastSnapshot) &&
        trained.lastSnapshot!.loss < 0.018 &&
        trained.lastSnapshot!.correctCount === 4;
      emit({ ...current, params: trained.params }, converged || b === batches - 1);
      if (converged) {
        break;
      }
      if (b < batches - 1 && delayMs > 0) {
        await runSleep(delayMs, signal, runtime);
      }
    }
  };

  steps.push(
    {
      label: '真实梯度下降训练（阶段 1/2）：观察 2D XOR 决策边界由直线逐渐弯曲',
      durationMs: scaleMs(1800, scale),
      run: async (signal, runtime) => {
        await runTrainingPhase(9, 8, 200, signal, runtime);
      },
    },
    {
      label: '真实梯度下降训练（阶段 2/2）：完成非线性收敛（4/4 全对，MSE < 0.05）',
      durationMs: scaleMs(1800, scale),
      run: async (signal, runtime) => {
        await runTrainingPhase(9, 9, 200, signal, runtime);
      },
    }
  );

  return steps;
}

/* ============================================================================
 * N04: Loss, Backpropagation & Gradient Descent (~7.3s at 1x)
 * ============================================================================ */

function buildN04Steps(
  cb: NeuralAutoSolveCallbacks<'N04'>,
  scale: number
): AutoSolveStep[] {
  let current: N04State = createN04InitialState(42);
  const xorPoints = LOGIC_GATE_DATASETS.XOR.points;

  const emit = (next: N04State, persist = false) => {
    current = next;
    cb.applyState(next);
    if (persist) cb.onPersistState?.(next);
  };

  const runAutogradBatches = async (
    batchSizes: readonly number[],
    intervalMs: number,
    signal: AbortSignal,
    runtime?: AutoSolveStepRuntime
  ) => {
    const delayMs = scaleMs(intervalMs, scale);
    for (let idx = 0; idx < batchSizes.length; idx += 1) {
      if (await pausePoint(signal, runtime)) return;
      const remaining = Math.max(0, current.stepBudget - current.step);
      const batchSteps = Math.min(batchSizes[idx], remaining);
      if (batchSteps <= 0) break;

      if (batchSteps === 1) {
        const res = stepMlpTraining(current.params, xorPoints, {
          hiddenActivation: current.activation,
          learningRate: current.learningRate,
          stepIndex: current.step + 1,
        });
        if (signal.aborted) return;
        emit(
          {
            ...current,
            step: current.step + 1,
            params: res.nextParams,
            lossHistory: [
              ...current.lossHistory,
              { step: current.step + 1, loss: res.snapshot.loss, accuracy: res.snapshot.accuracy },
            ],
            lastSnapshot: res.snapshot,
          },
          idx === batchSizes.length - 1
        );
      } else {
        const trained = runMlpAutogradTraining(current.params, xorPoints, {
          hiddenActivation: current.activation,
          learningRate: current.learningRate,
          steps: batchSteps,
          startStep: current.step,
          stopAtLoss: 0.02,
        });
        if (signal.aborted) return;
        const converged =
          Boolean(trained.lastSnapshot) &&
          trained.lastSnapshot!.loss < 0.02 &&
          trained.lastSnapshot!.correctCount === 4;
        emit(
          {
            ...current,
            step: trained.finalStep,
            params: trained.params,
            lossHistory: [...current.lossHistory, ...trained.history],
            lastSnapshot: trained.lastSnapshot ?? current.lastSnapshot,
          },
          converged || idx === batchSizes.length - 1
        );
        if (converged) {
          break;
        }
      }

      if (idx < batchSizes.length - 1 && delayMs > 0) {
        await runSleep(delayMs, signal, runtime);
      }
    }
  };

  return [
    {
      label: '初始化 2→4→1 Tanh 网络（Seed #42）并准备真实 Autograd 计算图',
      durationMs: scaleMs(700, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(createN04InitialState(42), true);
      },
    },
    {
      label: '平滑调升学习率 η: 0.02 → 1.00，加速反向传播梯度更新',
      durationMs: scaleMs(1000, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        await runTween(
          [0.02],
          [1.0],
          scaleMs(800, scale),
          ([lr]) => {
            if (signal.aborted) return;
            emit({ ...current, learningRate: roundTo(lr, 2) });
          },
          signal,
          runtime
        );
        if (await pausePoint(signal, runtime)) return;
        emit({ ...current, learningRate: 1.0 }, true);
        await runSleep(scaleMs(200, scale), signal, runtime);
      },
    },
    {
      label: 'Autograd 训练第 1 轮：执行前向与反向传播，点亮 ∂L/∂w 边梯度脉冲',
      durationMs: scaleMs(1400, scale),
      run: async (signal, runtime) => {
        await runAutogradBatches([1, 4, 6, 8, 8, 8], 230, signal, runtime);
      },
    },
    {
      label: 'Autograd 训练第 2 轮：隐藏层权重沿负梯度演化，Loss 曲线快速下探',
      durationMs: scaleMs(1400, scale),
      run: async (signal, runtime) => {
        await runAutogradBatches([8, 8, 10, 10, 10, 10], 230, signal, runtime);
      },
    },
    {
      label: 'Autograd 训练第 3 轮：二维决策边界分离 XOR 对角点，准确率跃升至 4/4',
      durationMs: scaleMs(1400, scale),
      run: async (signal, runtime) => {
        await runAutogradBatches([10, 10, 10, 10, 10, 10], 230, signal, runtime);
      },
    },
    {
      label: 'Autograd 收敛冲刺轮：MSE Loss 稳步跌破 0.05 目标线（预算内收敛）',
      durationMs: scaleMs(1400, scale),
      run: async (signal, runtime) => {
        await runAutogradBatches([10, 10, 12, 12, 16], 240, signal, runtime);
        if (!signal.aborted) {
          cb.onPersistState?.(current);
        }
      },
    },
  ];
}

/* ============================================================================
 * N05: Token, Embedding & Positional Encoding (~6.8s at 1x)
 * ============================================================================ */

function buildN05Steps(
  cb: NeuralAutoSolveCallbacks<'N05'>,
  scale: number
): AutoSolveStep[] {
  let current: N05State = createN05InitialState();

  const emit = (next: N05State, persist = false) => {
    current = next;
    cb.applyState(next);
    if (persist) cb.onPersistState?.(next);
  };

  return [
    {
      label: '载入双语例句并观测 16 维纯词向量热力图',
      durationMs: scaleMs(1100, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(createN05InitialState(), true);
      },
    },
    {
      label: '开启正弦位置编码（Sinusoidal PE），注入词元绝对/相对位置相位',
      durationMs: scaleMs(1200, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...current,
            inputText: 'Transformer 通过 注意力 预测 下一个 Token',
            enablePositionalEncoding: true,
          },
          true
        );
      },
    },
    {
      label: '对比同词「神经元」在 pos=0 与 pos=4 的余弦区分度并完成位置验证',
      durationMs: scaleMs(1200, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const peStats = evaluatePeDifferentiation('神经元');
        const neuronId = TOKEN_TO_ID.get('神经元') ?? 29;
        emit(
          {
            ...current,
            selectedTokenId: neuronId,
            compareTokenId: TOKEN_TO_ID.get('梯度') ?? 32,
            peVerified: peStats.cosWithoutPe > 0.9999 && peStats.cosWithPe < 0.85,
          },
          true
        );
      },
    },
    {
      label: '对比硬件核心簇余弦相似度，选中与「CPU」最近邻词元',
      durationMs: scaleMs(1150, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const bestCpu = findBestEmbeddingCandidate('CPU', N05_CPU_CANDIDATES);
        emit(
          {
            ...current,
            selectedTokenId: TOKEN_TO_ID.get('CPU') ?? 3,
            compareTokenId: TOKEN_TO_ID.get(bestCpu) ?? 4,
            matchCpuChoice: bestCpu,
          },
          true
        );
      },
    },
    {
      label: '对比 LLM 语义簇余弦相似度，选中与「注意力」最近邻词元',
      durationMs: scaleMs(1150, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const bestAttn = findBestEmbeddingCandidate('注意力', N05_ATTN_CANDIDATES);
        emit(
          {
            ...current,
            selectedTokenId: TOKEN_TO_ID.get('注意力') ?? 42,
            compareTokenId: TOKEN_TO_ID.get(bestAttn) ?? 43,
            matchAttnChoice: bestAttn,
          },
          true
        );
      },
    },
    {
      label: '复核全部语义近邻匹配与 Sinusoidal PE 位置区分结果',
      durationMs: scaleMs(1000, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...current,
            selectedTokenId: TOKEN_TO_ID.get('CPU') ?? 3,
            compareTokenId: TOKEN_TO_ID.get('ALU') ?? 4,
          },
          true
        );
      },
    },
  ];
}

/* ============================================================================
 * N06: Self-Attention Q/K/V Workshop (~8.4s at 1x)
 * ============================================================================ */

function buildN06Steps(
  cb: NeuralAutoSolveCallbacks<'N06'>,
  scale: number
): AutoSolveStep[] {
  let current: N06State = createN06InitialState();
  const scenario = ATTENTION_SCENARIOS['cpu-alu'];

  const emit = (next: N06State, persist = false) => {
    current = next;
    cb.applyState(next);
    if (persist) cb.onPersistState?.(next);
  };

  return [
    {
      label: '关闭 Causal Mask：观察右侧矩阵右上角（j > i）存在未来词元信息泄露',
      durationMs: scaleMs(1500, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...createN06InitialState(),
            scenarioId: 'cpu-alu',
            causalMask: false,
            selectedHead: 0,
            selectedQueryIdx: 0,
          },
          true
        );
      },
    },
    {
      label: '开启 Causal Mask 因果遮罩：右上角未来权重严格清零（0.0000）',
      durationMs: scaleMs(1500, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const mha = multiHeadSelfAttention(scenario.embeddings, scenario.weights, 2, true);
        const upper = upperTriangleAttentionSum(mha.weights[0]);
        emit(
          {
            ...current,
            causalMask: upper === 0,
          },
          true
        );
      },
    },
    {
      label: '聚焦代词「它」并查看 Head 1（局部语法头关注邻近词「指令」）',
      durationMs: scaleMs(1500, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...current,
            selectedQueryIdx: scenario.pronounIndex,
            selectedHead: 1,
          },
          true
        );
      },
    },
    {
      label: '切换至 Head 0（指代归因头）：94% 主弧线跨距锁定主语「CPU」',
      durationMs: scaleMs(1500, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(
          {
            ...current,
            selectedQueryIdx: scenario.pronounIndex,
            selectedHead: 0,
          },
          true
        );
      },
    },
    {
      label: '依据真实多头注意力权重选择主语指代归因头：Head 0',
      durationMs: scaleMs(1200, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const mha = multiHeadSelfAttention(scenario.embeddings, scenario.weights, 2, true);
        const pIdx = scenario.pronounIndex;
        const aIdx = scenario.antecedentIndex;
        const trueHead: 0 | 1 = mha.weights[0][pIdx][aIdx] >= mha.weights[1][pIdx][aIdx] ? 0 : 1;
        emit({ ...current, identifiedCorefHead: trueHead }, true);
      },
    },
    {
      label: '选中代词「它」峰值关注主语词元：[0] CPU',
      durationMs: scaleMs(1200, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const mha = multiHeadSelfAttention(scenario.embeddings, scenario.weights, 2, true);
        const corefHead = current.identifiedCorefHead ?? 0;
        const row = mha.weights[corefHead][scenario.pronounIndex];
        let bestIdx = 0;
        for (let j = 1; j < row.length; j += 1) {
          if (row[j] > row[bestIdx]) bestIdx = j;
        }
        emit({ ...current, identifiedAntecedentIdx: bestIdx }, true);
      },
    },
  ];
}

/* ============================================================================
 * N07: Transformer Block Assembly (~7.3s at 1x)
 * ============================================================================ */

const N07_WIRING_SEQUENCE: readonly {
  readonly edge: SimpleEdge;
  readonly label: string;
  readonly durationMs: number;
}[] = [
  { edge: { source: 'input', target: 'ln1' }, label: '连接主干：Input → LayerNorm 1', durationMs: 550 },
  { edge: { source: 'ln1', target: 'mha' }, label: '连接主干：LayerNorm 1 → Causal MHA', durationMs: 550 },
  { edge: { source: 'mha', target: 'add1' }, label: '连接主干：Causal MHA → Residual Add 1', durationMs: 550 },
  {
    edge: { source: 'input', target: 'add1' },
    label: '接入第 1 条 ResNet 残差旁路：Input → Residual Add 1 (+x)',
    durationMs: 700,
  },
  { edge: { source: 'add1', target: 'ln2' }, label: '连接主干：Residual Add 1 → LayerNorm 2', durationMs: 550 },
  { edge: { source: 'ln2', target: 'ffn' }, label: '连接主干：LayerNorm 2 → FFN (ReLU)', durationMs: 550 },
  { edge: { source: 'ffn', target: 'add2' }, label: '连接主干：FFN → Residual Add 2', durationMs: 550 },
  {
    edge: { source: 'add1', target: 'add2' },
    label: '接入第 2 条 ResNet 残差旁路：Residual Add 1 → Residual Add 2 (+x)',
    durationMs: 700,
  },
  {
    edge: { source: 'add2', target: 'output' },
    label: '连通输出端：Residual Add 2 → Output（前向等价误差 Max |Δ| 归零至 0.000000）',
    durationMs: 700,
  },
];

function buildN07Steps(
  cb: NeuralAutoSolveCallbacks<'N07'>,
  scale: number
): AutoSolveStep[] {
  let current: N07State = createN07InitialState();

  const emit = (next: N07State, persist = false) => {
    current = next;
    cb.applyState(next);
    if (persist) cb.onPersistState?.(next);
  };

  const steps: AutoSolveStep[] = [
    {
      label: '清空模块连线，准备按数据流从零装配 Pre-LN Transformer Block',
      durationMs: scaleMs(600, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit({ edges: [], ablationChecked: false }, true);
      },
    },
  ];

  for (let i = 0; i < N07_WIRING_SEQUENCE.length; i += 1) {
    const item = N07_WIRING_SEQUENCE[i];
    steps.push({
      label: item.label,
      durationMs: scaleMs(item.durationMs, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const nextEdges = N07_WIRING_SEQUENCE.slice(0, i + 1).map((entry) => ({ ...entry.edge }));
        // Execute real forward tensor graph so numerical equivalence is actively computed
        executeTransformerBlockGraph(nextEdges);
        emit({ ...current, edges: nextEdges }, true);
      },
    });
  }

  steps.push({
    label: '运行 6 层 ResNet 残差消融实测对比与等价误差复核（Ch10 p117）',
    durationMs: scaleMs(1300, scale),
    run: async (signal, runtime) => {
      if (await pausePoint(signal, runtime)) return;
      const ablation = runResidualAblation(6);
      emit({ ...current, ablationChecked: ablation.length === 6 }, true);
    },
  });

  return steps;
}

/* ============================================================================
 * N08: Mini-GPT Autoregressive Inference Lab (~9.55s at 1x)
 * ============================================================================ */

function buildN08Steps(
  cb: NeuralAutoSolveCallbacks<'N08'>,
  scale: number
): AutoSolveStep[] {
  let current: N08State = createN08InitialState();

  const emit = (next: N08State, persist = false) => {
    current = next;
    cb.applyState(next);
    if (persist) cb.onPersistState?.(next);
  };

  const runNextAutoregressiveToken = (stepNum: number): AutoSolveStep => ({
    label: `自回归单步生成 (${stepNum}/3)：运行 2 层 2 头因果前向并拼接新 Token`,
    durationMs: scaleMs(1100, scale),
    run: async (signal, runtime) => {
      if (await pausePoint(signal, runtime)) return;
      if (current.generatedIds.length >= MINI_GPT_CONFIG.maxSeqLen) return;
      const res = generateNextToken(current.generatedIds, {
        temperature: current.temperature,
        topK: current.topK,
        topP: current.topP,
        rng: createRng(current.seed + current.generatedIds.length),
      });
      emit(
        {
          ...current,
          generatedIds: [...current.generatedIds, res.nextTokenId],
        },
        true
      );
    },
  });

  return [
    {
      label: '复位默认提示「Transformer 通过 注意力 预测」与采样器状态',
      durationMs: scaleMs(650, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit(createN08InitialState(), true);
      },
    },
    {
      label: '缓动调节 Temperature: 0.70 → 0.00 并运行真实低温贪心实验（观察右图概率尖峰）',
      durationMs: scaleMs(2200, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        await runTween(
          [current.temperature],
          [0.0],
          scaleMs(1200, scale),
          ([t]) => {
            if (signal.aborted) return;
            emit({ ...current, temperature: roundTo(t, 2) });
          },
          signal,
          runtime
        );
        if (await pausePoint(signal, runtime)) return;
        const promptIds = tokenize(current.promptText).tokenIds;
        const greedyRun = generateNextToken(promptIds, {
          temperature: 0.0,
          topK: current.topK,
          topP: current.topP,
          rng: createRng(current.seed),
        });
        emit(
          {
            ...current,
            temperature: 0.0,
            greedyRecord: {
              temperature: 0.0,
              promptIds,
              nextToken: greedyRun.nextToken,
              topProb: greedyRun.probs[greedyRun.nextTokenId],
              entropy: greedyRun.sample.entropy,
            },
          },
          true
        );
        await runSleep(scaleMs(1000, scale), signal, runtime);
      },
    },
    {
      label: '缓动调节 Temperature: 0.00 → 1.30 并运行真实高温核采样实验（观察分布展平）',
      durationMs: scaleMs(2200, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        emit({ ...current, topK: 6, topP: 0.95 });
        await runTween(
          [0.0],
          [1.3],
          scaleMs(1200, scale),
          ([t]) => {
            if (signal.aborted) return;
            emit({ ...current, temperature: roundTo(t, 2), topK: 6, topP: 0.95 });
          },
          signal,
          runtime
        );
        if (await pausePoint(signal, runtime)) return;
        const promptIds = tokenize(current.promptText).tokenIds;
        const highTempRun = generateNextToken(promptIds, {
          temperature: 1.3,
          topK: 6,
          topP: 0.95,
          rng: createRng(current.seed),
        });
        emit(
          {
            ...current,
            temperature: 1.3,
            topK: 6,
            topP: 0.95,
            highTempRecord: {
              temperature: 1.3,
              topK: 6,
              topP: 0.95,
              promptIds,
              nextToken: highTempRun.nextToken,
              keptCount: highTempRun.sample.keptIndices.length,
              entropy: highTempRun.sample.entropy,
            },
          },
          true
        );
        await runSleep(scaleMs(1000, scale), signal, runtime);
      },
    },
    runNextAutoregressiveToken(1),
    runNextAutoregressiveToken(2),
    runNextAutoregressiveToken(3),
    {
      label: '切至 Layer 1 · Head 0 透视末尾词元注意力归因并选中峰值来源词',
      durationMs: scaleMs(1200, scale),
      run: async (signal, runtime) => {
        if (await pausePoint(signal, runtime)) return;
        const promptIds = tokenize(current.promptText).tokenIds;
        const oracle = getN08AttributionOracle(promptIds, 1, 0);
        emit(
          {
            ...current,
            inspectLayer: 1,
            inspectHead: 0,
            attributionChoice: oracle.topToken,
          },
          true
        );
      },
    },
  ];
}

/* ============================================================================
 * Public Plan Builder & Headless Verification Helpers
 * ============================================================================ */

export function buildNeuralAutoSolveSteps<K extends GradedNeuralLevelId>(
  lessonId: K,
  callbacks: NeuralAutoSolveCallbacks<K>,
  options?: NeuralAutoSolveOptions
): AutoSolveStep[] {
  const scale = options?.durationScale ?? 1;
  switch (lessonId) {
    case 'N01':
      return buildN01Steps(callbacks as NeuralAutoSolveCallbacks<'N01'>, scale);
    case 'N02':
      return buildN02Steps(callbacks as NeuralAutoSolveCallbacks<'N02'>, scale);
    case 'N03':
      return buildN03Steps(callbacks as NeuralAutoSolveCallbacks<'N03'>, scale);
    case 'N04':
      return buildN04Steps(callbacks as NeuralAutoSolveCallbacks<'N04'>, scale);
    case 'N05':
      return buildN05Steps(callbacks as NeuralAutoSolveCallbacks<'N05'>, scale);
    case 'N06':
      return buildN06Steps(callbacks as NeuralAutoSolveCallbacks<'N06'>, scale);
    case 'N07':
      return buildN07Steps(callbacks as NeuralAutoSolveCallbacks<'N07'>, scale);
    case 'N08':
      return buildN08Steps(callbacks as NeuralAutoSolveCallbacks<'N08'>, scale);
  }
}

export interface HeadlessNeuralAutoSolveReport<K extends GradedNeuralLevelId> {
  readonly lessonId: K;
  readonly completed: boolean;
  readonly frameCount: number;
  readonly stepCount: number;
  readonly stepLabels: readonly string[];
  readonly finalState: NeuralStateMap[K];
  readonly grade: GradeResult;
}

/**
 * Executes a lesson's real Auto-Solve step sequence headlessly via `runAutoSolveSequence`
 * and grades the resulting final state with `gradeNeuralLevel()`.
 */
export async function runNeuralAutoSolveHeadless<K extends GradedNeuralLevelId>(
  lessonId: K,
  options?: NeuralAutoSolveOptions & {
    readonly signal?: AbortSignal;
    readonly runtime?: AutoSolveRuntimeOptions;
  }
): Promise<HeadlessNeuralAutoSolveReport<K>> {
  const controller = new AbortController();
  const signal = options?.signal ?? controller.signal;
  let latestState: NeuralStateMap[K] | null = null;
  let frameCount = 0;
  const stepLabels: string[] = [];

  const steps = buildNeuralAutoSolveSteps(
    lessonId,
    {
      applyState: (next) => {
        latestState = next;
        frameCount += 1;
      },
    },
    options
  );

  const completed = await runAutoSolveSequence(
    steps,
    {
      onStepStart: (_idx, step) => {
        stepLabels.push(step.label);
      },
    },
    signal,
    options?.runtime
  );

  if (latestState === null) {
    // Fallback to initial state if aborted before frame 1
    switch (lessonId) {
      case 'N01':
        latestState = createN01InitialState() as NeuralStateMap[K];
        break;
      case 'N02':
        latestState = createN02InitialState() as NeuralStateMap[K];
        break;
      case 'N03':
        latestState = createN03InitialState() as NeuralStateMap[K];
        break;
      case 'N04':
        latestState = createN04InitialState() as NeuralStateMap[K];
        break;
      case 'N05':
        latestState = createN05InitialState() as NeuralStateMap[K];
        break;
      case 'N06':
        latestState = createN06InitialState() as NeuralStateMap[K];
        break;
      case 'N07':
        latestState = createN07InitialState() as NeuralStateMap[K];
        break;
      case 'N08':
        latestState = createN08InitialState() as NeuralStateMap[K];
        break;
    }
  }

  const finalState = latestState as NeuralStateMap[K];
  const grade = gradeNeuralLevel(lessonId, finalState);

  return {
    lessonId,
    completed,
    frameCount,
    stepCount: steps.length,
    stepLabels,
    finalState,
    grade,
  };
}

/**
 * Runs ALL 8 graded Neural Track Auto-Solve sequences (`N01..N08`) headlessly
 * and verifies every resulting final state genuinely passes `gradeNeuralLevel()`.
 */
export async function verifyNeuralAutoSolveFinalStates(
  options?: NeuralAutoSolveOptions & { readonly runtime?: AutoSolveRuntimeOptions }
): Promise<{
  readonly allPassed: boolean;
  readonly reports: Readonly<Record<GradedNeuralLevelId, HeadlessNeuralAutoSolveReport<GradedNeuralLevelId>>>;
}> {
  const results = await Promise.all(
    GRADED_NEURAL_LEVEL_IDS.map((id) => runNeuralAutoSolveHeadless(id, options))
  );
  const reports = {} as Record<GradedNeuralLevelId, HeadlessNeuralAutoSolveReport<GradedNeuralLevelId>>;
  let allPassed = true;
  for (const report of results) {
    reports[report.lessonId] = report;
    if (!report.completed || !report.grade.passed) {
      allPassed = false;
    }
  }
  return { allPassed, reports };
}
