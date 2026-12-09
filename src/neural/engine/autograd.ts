/**
 * Pure TypeScript scalar reverse-mode Autograd engine, finite-difference
 * numerical gradient checker, and trainable 2-layer MLP with per-edge
 * gradient snapshots for backprop visualization.
 */

import {
  applyActivation,
  createRng,
  sigmoid as scalarSigmoid,
  type ActivationName,
} from './tensor.ts';

export type ValueOp =
  | 'leaf'
  | 'add'
  | 'sub'
  | 'mul'
  | 'neg'
  | 'pow'
  | 'exp'
  | 'log'
  | 'relu'
  | 'sigmoid'
  | 'tanh';

let nextValueCounter = 1;

export function resetValueIdCounter(): void {
  nextValueCounter = 1;
}

export class Value {
  readonly id: string;
  readonly label: string;
  readonly data: number;
  grad: number;
  readonly op: ValueOp;
  readonly parents: readonly Value[];
  private readonly backwardFn: () => void;

  constructor(
    data: number,
    options?: {
      readonly label?: string;
      readonly op?: ValueOp;
      readonly parents?: readonly Value[];
      readonly backwardFn?: () => void;
      readonly id?: string;
    }
  ) {
    this.id = options?.id ?? `v${nextValueCounter++}`;
    this.label = options?.label ?? '';
    this.data = data;
    this.grad = 0;
    this.op = options?.op ?? 'leaf';
    this.parents = options?.parents ?? [];
    this.backwardFn = options?.backwardFn ?? (() => {});
  }

  private static wrap(other: Value | number): Value {
    return other instanceof Value ? other : new Value(other, { label: String(other), op: 'leaf' });
  }

  add(other: Value | number, label?: string): Value {
    const rhs = Value.wrap(other);
    const out = new Value(this.data + rhs.data, {
      label: label ?? '+',
      op: 'add',
      parents: [this, rhs],
      backwardFn: () => {
        this.grad += out.grad;
        rhs.grad += out.grad;
      },
    });
    return out;
  }

  sub(other: Value | number, label?: string): Value {
    const rhs = Value.wrap(other);
    const out = new Value(this.data - rhs.data, {
      label: label ?? '-',
      op: 'sub',
      parents: [this, rhs],
      backwardFn: () => {
        this.grad += out.grad;
        rhs.grad -= out.grad;
      },
    });
    return out;
  }

  mul(other: Value | number, label?: string): Value {
    const rhs = Value.wrap(other);
    const out = new Value(this.data * rhs.data, {
      label: label ?? '*',
      op: 'mul',
      parents: [this, rhs],
      backwardFn: () => {
        this.grad += rhs.data * out.grad;
        rhs.grad += this.data * out.grad;
      },
    });
    return out;
  }

  neg(label?: string): Value {
    const out = new Value(-this.data, {
      label: label ?? 'neg',
      op: 'neg',
      parents: [this],
      backwardFn: () => {
        this.grad -= out.grad;
      },
    });
    return out;
  }

  pow(exponent: number, label?: string): Value {
    const out = new Value(Math.pow(this.data, exponent), {
      label: label ?? `^${exponent}`,
      op: 'pow',
      parents: [this],
      backwardFn: () => {
        this.grad += exponent * Math.pow(this.data, exponent - 1) * out.grad;
      },
    });
    return out;
  }

  exp(label?: string): Value {
    const e = Math.exp(this.data);
    const out = new Value(e, {
      label: label ?? 'exp',
      op: 'exp',
      parents: [this],
      backwardFn: () => {
        this.grad += e * out.grad;
      },
    });
    return out;
  }

  log(label?: string): Value {
    if (this.data <= 0) {
      throw new RangeError(`Value.log requires positive data, got ${this.data}`);
    }
    const out = new Value(Math.log(this.data), {
      label: label ?? 'log',
      op: 'log',
      parents: [this],
      backwardFn: () => {
        this.grad += (1 / this.data) * out.grad;
      },
    });
    return out;
  }

  relu(label?: string): Value {
    const val = this.data > 0 ? this.data : 0;
    const out = new Value(val, {
      label: label ?? 'relu',
      op: 'relu',
      parents: [this],
      backwardFn: () => {
        this.grad += (this.data > 0 ? 1 : 0) * out.grad;
      },
    });
    return out;
  }

  sigmoid(label?: string): Value {
    const s = scalarSigmoid(this.data);
    const out = new Value(s, {
      label: label ?? 'sigmoid',
      op: 'sigmoid',
      parents: [this],
      backwardFn: () => {
        this.grad += s * (1 - s) * out.grad;
      },
    });
    return out;
  }

  tanh(label?: string): Value {
    const t = Math.tanh(this.data);
    const out = new Value(t, {
      label: label ?? 'tanh',
      op: 'tanh',
      parents: [this],
      backwardFn: () => {
        this.grad += (1 - t * t) * out.grad;
      },
    });
    return out;
  }

  /**
   * Executes reverse-mode automatic differentiation from this node
   * in reverse topological order. Returns the topological node order.
   */
  backward(): Value[] {
    const topo: Value[] = [];
    const visited = new Set<Value>();

    const buildTopo = (node: Value) => {
      if (visited.has(node)) return;
      visited.add(node);
      for (const parent of node.parents) {
        buildTopo(parent);
      }
      topo.push(node);
    };

    buildTopo(this);

    for (const node of topo) {
      node.grad = 0;
    }
    this.grad = 1;

    for (let i = topo.length - 1; i >= 0; i -= 1) {
      topo[i].backwardFn();
    }

    return topo;
  }
}

export interface FiniteDiffEntry {
  readonly index: number;
  readonly label: string;
  readonly analytic: number;
  readonly numeric: number;
  readonly absError: number;
  readonly passed: boolean;
}

export interface FiniteDiffReport {
  readonly h: number;
  readonly tolerance: number;
  readonly maxError: number;
  readonly passed: boolean;
  readonly entries: readonly FiniteDiffEntry[];
}

/**
 * Centered finite-difference gradient checker:
 *   numeric_i = (f(x + h e_i) - f(x - h e_i)) / (2h)
 * Verifies |analytic - numeric| < tolerance (default h=1e-5, tolerance=1e-4).
 */
export function finiteDiffCheck(
  fn: (inputs: Value[]) => Value,
  inputValues: readonly number[],
  options?: {
    readonly h?: number;
    readonly tolerance?: number;
    readonly labels?: readonly string[];
  }
): FiniteDiffReport {
  const h = options?.h ?? 1e-5;
  const tolerance = options?.tolerance ?? 1e-4;
  const labels = options?.labels;

  const baseNodes = inputValues.map(
    (v, idx) => new Value(v, { label: labels?.[idx] ?? `x${idx}` })
  );
  const out = fn(baseNodes);
  out.backward();

  const entries: FiniteDiffEntry[] = [];
  let maxError = 0;

  for (let i = 0; i < inputValues.length; i += 1) {
    const plusValues = inputValues.slice();
    plusValues[i] += h;
    const fPlus = fn(plusValues.map((v) => new Value(v))).data;

    const minusValues = inputValues.slice();
    minusValues[i] -= h;
    const fMinus = fn(minusValues.map((v) => new Value(v))).data;

    const numeric = (fPlus - fMinus) / (2 * h);
    const analytic = baseNodes[i].grad;
    const absError = Math.abs(analytic - numeric);
    if (absError > maxError) {
      maxError = absError;
    }
    entries.push({
      index: i,
      label: labels?.[i] ?? `x${i}`,
      analytic,
      numeric,
      absError,
      passed: absError < tolerance,
    });
  }

  return {
    h,
    tolerance,
    maxError,
    passed: entries.every((e) => e.passed),
    entries,
  };
}

/* ============================================================================
 * Real Trainable 2-Layer MLP over Value Autograd
 * ============================================================================ */

export type SmoothHiddenActivation = Exclude<ActivationName, 'step'>;

export interface MlpDatasetPoint {
  readonly input: readonly [number, number];
  readonly target: 0 | 1;
  readonly label?: string;
}

export interface MlpParams {
  /** Shape: [hiddenDim][inputDim] */
  readonly wIn: readonly (readonly number[])[];
  /** Shape: [hiddenDim] */
  readonly bHidden: readonly number[];
  /** Shape: [hiddenDim] */
  readonly wOut: readonly number[];
  readonly bOut: number;
}

export interface EdgeGradSnapshot {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly layer: 'input-hidden' | 'hidden-output';
  readonly weight: number;
  readonly grad: number;
}

export interface BiasGradSnapshot {
  readonly nodeId: string;
  readonly bias: number;
  readonly grad: number;
}

export interface MlpForwardSample {
  readonly input: readonly [number, number];
  readonly target: 0 | 1;
  readonly hiddenPre: readonly number[];
  readonly hiddenAct: readonly number[];
  readonly outputPre: number;
  readonly prediction: number;
  readonly predictedClass: 0 | 1;
  readonly sampleLoss: number;
}

export interface MlpStepSnapshot {
  readonly step: number;
  readonly loss: number;
  readonly accuracy: number;
  readonly correctCount: number;
  readonly totalCount: number;
  readonly edges: readonly EdgeGradSnapshot[];
  readonly biases: readonly BiasGradSnapshot[];
  readonly samples: readonly MlpForwardSample[];
  readonly maxAbsGrad: number;
}

export function edgeKey(from: string, to: string): string {
  return `${from}->${to}`;
}

export function initMlpParams(inputDim: number, hiddenDim: number, seed = 42): MlpParams {
  const rng = createRng(seed);
  // Scaled for [0, 1]^2 inputs so initial hidden units span the nonlinear regime cleanly
  const scaleIn = Math.sqrt(2 / (inputDim + hiddenDim)) * 2.4;
  const scaleOut = Math.sqrt(2 / (hiddenDim + 1)) * 1.6;

  const wIn: number[][] = Array.from({ length: hiddenDim }, () =>
    Array.from({ length: inputDim }, () => (rng() * 2 - 1) * scaleIn)
  );
  // Center initial hidden hyperplanes near the [0, 1]^2 data center (0.5, 0.5)
  const bHidden: number[] = wIn.map((row) => {
    const rowSum = row.reduce((a, b) => a + b, 0);
    return -0.5 * rowSum + (rng() * 2 - 1) * 0.35;
  });
  const wOut: number[] = Array.from({ length: hiddenDim }, () => (rng() * 2 - 1) * scaleOut);
  const bOut = (rng() * 2 - 1) * 0.2;

  return { wIn, bHidden, wOut, bOut };
}

export function cloneMlpParams(params: MlpParams): MlpParams {
  return {
    wIn: params.wIn.map((row) => row.slice()),
    bHidden: params.bHidden.slice(),
    wOut: params.wOut.slice(),
    bOut: params.bOut,
  };
}

function applyValueActivation(node: Value, activation: SmoothHiddenActivation, label: string): Value {
  switch (activation) {
    case 'sigmoid':
      return node.sigmoid(label);
    case 'tanh':
      return node.tanh(label);
    case 'relu':
      return node.relu(label);
  }
}

/**
 * Pure numerical forward pass for a single 2D input point (exact match to Value graph).
 */
export function evaluateMlpPoint(
  params: MlpParams,
  input: readonly [number, number],
  hiddenActivation: SmoothHiddenActivation,
  edgeMask?: ReadonlySet<string>
): { hiddenPre: number[]; hiddenAct: number[]; outputPre: number; prediction: number } {
  const hiddenDim = params.wIn.length;
  const hiddenPre = new Array<number>(hiddenDim);
  const hiddenAct = new Array<number>(hiddenDim);

  for (let h = 0; h < hiddenDim; h += 1) {
    let z = params.bHidden[h];
    for (let i = 0; i < input.length; i += 1) {
      const k = edgeKey(`x${i}`, `h${h}`);
      if (!edgeMask || edgeMask.has(k)) {
        z += params.wIn[h][i] * input[i];
      }
    }
    hiddenPre[h] = z;
    hiddenAct[h] = applyActivation(hiddenActivation, z);
  }

  let outPre = params.bOut;
  for (let h = 0; h < hiddenDim; h += 1) {
    const k = edgeKey(`h${h}`, 'y0');
    if (!edgeMask || edgeMask.has(k)) {
      outPre += params.wOut[h] * hiddenAct[h];
    }
  }
  const prediction = scalarSigmoid(outPre);
  return { hiddenPre, hiddenAct, outputPre: outPre, prediction };
}

export function evaluateMlp(
  params: MlpParams,
  dataset: readonly MlpDatasetPoint[],
  hiddenActivation: SmoothHiddenActivation,
  edgeMask?: ReadonlySet<string>
): {
  loss: number;
  accuracy: number;
  correctCount: number;
  totalCount: number;
  samples: MlpForwardSample[];
} {
  let lossSum = 0;
  let correctCount = 0;
  const samples: MlpForwardSample[] = [];

  for (const pt of dataset) {
    const { hiddenPre, hiddenAct, outputPre, prediction } = evaluateMlpPoint(
      params,
      pt.input,
      hiddenActivation,
      edgeMask
    );
    const diff = prediction - pt.target;
    const sampleLoss = diff * diff;
    lossSum += sampleLoss;
    const predictedClass: 0 | 1 = prediction >= 0.5 ? 1 : 0;
    if (predictedClass === pt.target) {
      correctCount += 1;
    }
    samples.push({
      input: pt.input,
      target: pt.target,
      hiddenPre,
      hiddenAct,
      outputPre,
      prediction,
      predictedClass,
      sampleLoss,
    });
  }

  const totalCount = dataset.length;
  return {
    loss: totalCount > 0 ? lossSum / totalCount : 0,
    accuracy: totalCount > 0 ? correctCount / totalCount : 0,
    correctCount,
    totalCount,
    samples,
  };
}

/**
 * Runs one real Autograd forward + backward pass over the full dataset,
 * returning per-edge gradients and SGD-updated parameters.
 */
export function stepMlpTraining(
  params: MlpParams,
  dataset: readonly MlpDatasetPoint[],
  options: {
    readonly hiddenActivation: SmoothHiddenActivation;
    readonly learningRate: number;
    readonly stepIndex: number;
    readonly edgeMask?: ReadonlySet<string>;
  }
): { nextParams: MlpParams; snapshot: MlpStepSnapshot } {
  const { hiddenActivation, learningRate, stepIndex, edgeMask } = options;
  const hiddenDim = params.wIn.length;
  const inputDim = params.wIn[0]?.length ?? 2;

  const wInNodes: Value[][] = params.wIn.map((row, h) =>
    row.map((w, i) => new Value(w, { label: `w_x${i}_h${h}` }))
  );
  const bHiddenNodes: Value[] = params.bHidden.map(
    (b, h) => new Value(b, { label: `b_h${h}` })
  );
  const wOutNodes: Value[] = params.wOut.map(
    (w, h) => new Value(w, { label: `w_h${h}_y0` })
  );
  const bOutNode = new Value(params.bOut, { label: 'b_y0' });

  let totalLossNode: Value | null = null;
  let correctCount = 0;
  const samples: MlpForwardSample[] = [];

  for (const pt of dataset) {
    const xNodes = pt.input.map((v, i) => new Value(v, { label: `x${i}` }));
    const hiddenPre: number[] = [];
    const hiddenActNodes: Value[] = [];

    for (let h = 0; h < hiddenDim; h += 1) {
      let acc: Value = bHiddenNodes[h];
      for (let i = 0; i < inputDim; i += 1) {
        const key = edgeKey(`x${i}`, `h${h}`);
        if (!edgeMask || edgeMask.has(key)) {
          acc = acc.add(wInNodes[h][i].mul(xNodes[i]));
        }
      }
      hiddenPre.push(acc.data);
      hiddenActNodes.push(applyValueActivation(acc, hiddenActivation, `a_h${h}`));
    }

    let outAcc: Value = bOutNode;
    for (let h = 0; h < hiddenDim; h += 1) {
      const key = edgeKey(`h${h}`, 'y0');
      if (!edgeMask || edgeMask.has(key)) {
        outAcc = outAcc.add(wOutNodes[h].mul(hiddenActNodes[h]));
      }
    }

    const predNode = outAcc.sigmoid('y_hat');
    const diff = predNode.sub(pt.target);
    const sampleLossNode = diff.pow(2, 'mse');
    totalLossNode = totalLossNode ? totalLossNode.add(sampleLossNode) : sampleLossNode;

    const predictedClass: 0 | 1 = predNode.data >= 0.5 ? 1 : 0;
    if (predictedClass === pt.target) {
      correctCount += 1;
    }
    samples.push({
      input: pt.input,
      target: pt.target,
      hiddenPre,
      hiddenAct: hiddenActNodes.map((n) => n.data),
      outputPre: outAcc.data,
      prediction: predNode.data,
      predictedClass,
      sampleLoss: sampleLossNode.data,
    });
  }

  const invN = dataset.length > 0 ? 1 / dataset.length : 1;
  const meanLossNode = totalLossNode ? totalLossNode.mul(invN, 'mean_mse') : new Value(0);
  meanLossNode.backward();

  const edges: EdgeGradSnapshot[] = [];
  let maxAbsGrad = 0;

  for (let h = 0; h < hiddenDim; h += 1) {
    for (let i = 0; i < inputDim; i += 1) {
      const key = edgeKey(`x${i}`, `h${h}`);
      const active = !edgeMask || edgeMask.has(key);
      const grad = active ? wInNodes[h][i].grad : 0;
      if (Math.abs(grad) > maxAbsGrad) maxAbsGrad = Math.abs(grad);
      edges.push({
        id: key,
        from: `x${i}`,
        to: `h${h}`,
        layer: 'input-hidden',
        weight: active ? params.wIn[h][i] : 0,
        grad,
      });
    }
  }

  for (let h = 0; h < hiddenDim; h += 1) {
    const key = edgeKey(`h${h}`, 'y0');
    const active = !edgeMask || edgeMask.has(key);
    const grad = active ? wOutNodes[h].grad : 0;
    if (Math.abs(grad) > maxAbsGrad) maxAbsGrad = Math.abs(grad);
    edges.push({
      id: key,
      from: `h${h}`,
      to: 'y0',
      layer: 'hidden-output',
      weight: active ? params.wOut[h] : 0,
      grad,
    });
  }

  const biases: BiasGradSnapshot[] = [
    ...bHiddenNodes.map((node, h) => {
      if (Math.abs(node.grad) > maxAbsGrad) maxAbsGrad = Math.abs(node.grad);
      return { nodeId: `h${h}`, bias: node.data, grad: node.grad };
    }),
    { nodeId: 'y0', bias: bOutNode.data, grad: bOutNode.grad },
  ];
  if (Math.abs(bOutNode.grad) > maxAbsGrad) maxAbsGrad = Math.abs(bOutNode.grad);

  const nextWIn = wInNodes.map((row, h) =>
    row.map((node, i) => {
      const active = !edgeMask || edgeMask.has(edgeKey(`x${i}`, `h${h}`));
      return active ? node.data - learningRate * node.grad : node.data;
    })
  );
  const nextBHidden = bHiddenNodes.map((node) => node.data - learningRate * node.grad);
  const nextWOut = wOutNodes.map((node, h) => {
    const active = !edgeMask || edgeMask.has(edgeKey(`h${h}`, 'y0'));
    return active ? node.data - learningRate * node.grad : node.data;
  });
  const nextBOut = bOutNode.data - learningRate * bOutNode.grad;

  return {
    nextParams: {
      wIn: nextWIn,
      bHidden: nextBHidden,
      wOut: nextWOut,
      bOut: nextBOut,
    },
    snapshot: {
      step: stepIndex,
      loss: meanLossNode.data,
      accuracy: dataset.length > 0 ? correctCount / dataset.length : 0,
      correctCount,
      totalCount: dataset.length,
      edges,
      biases,
      samples,
      maxAbsGrad,
    },
  };
}

/**
 * Runs real finite-difference verification over every scalar parameter
 * of a 2-layer MLP against Value.backward().
 */
export function finiteDiffCheckMlp(
  params: MlpParams,
  dataset: readonly MlpDatasetPoint[],
  hiddenActivation: SmoothHiddenActivation,
  options?: { readonly h?: number; readonly tolerance?: number }
): FiniteDiffReport {
  const hiddenDim = params.wIn.length;
  const inputDim = params.wIn[0]?.length ?? 2;

  const flat: number[] = [];
  const labels: string[] = [];

  for (let h = 0; h < hiddenDim; h += 1) {
    for (let i = 0; i < inputDim; i += 1) {
      flat.push(params.wIn[h][i]);
      labels.push(`w_x${i}_h${h}`);
    }
  }
  for (let h = 0; h < hiddenDim; h += 1) {
    flat.push(params.bHidden[h]);
    labels.push(`b_h${h}`);
  }
  for (let h = 0; h < hiddenDim; h += 1) {
    flat.push(params.wOut[h]);
    labels.push(`w_h${h}_y0`);
  }
  flat.push(params.bOut);
  labels.push('b_y0');

  return finiteDiffCheck(
    (vars) => {
      let cursor = 0;
      const wInNodes: Value[][] = [];
      for (let h = 0; h < hiddenDim; h += 1) {
        const row: Value[] = [];
        for (let i = 0; i < inputDim; i += 1) {
          row.push(vars[cursor++]);
        }
        wInNodes.push(row);
      }
      const bHiddenNodes: Value[] = [];
      for (let h = 0; h < hiddenDim; h += 1) {
        bHiddenNodes.push(vars[cursor++]);
      }
      const wOutNodes: Value[] = [];
      for (let h = 0; h < hiddenDim; h += 1) {
        wOutNodes.push(vars[cursor++]);
      }
      const bOutNode = vars[cursor++];

      let totalLoss: Value | null = null;
      for (const pt of dataset) {
        const hiddenAct: Value[] = [];
        for (let h = 0; h < hiddenDim; h += 1) {
          let acc = bHiddenNodes[h];
          for (let i = 0; i < inputDim; i += 1) {
            acc = acc.add(wInNodes[h][i].mul(pt.input[i]));
          }
          hiddenAct.push(applyValueActivation(acc, hiddenActivation, `h${h}`));
        }
        let outAcc = bOutNode;
        for (let h = 0; h < hiddenDim; h += 1) {
          outAcc = outAcc.add(wOutNodes[h].mul(hiddenAct[h]));
        }
        const pred = outAcc.sigmoid('y');
        const lossPt = pred.sub(pt.target).pow(2);
        totalLoss = totalLoss ? totalLoss.add(lossPt) : lossPt;
      }
      return totalLoss ? totalLoss.mul(1 / dataset.length) : new Value(0);
    },
    flat,
    {
      h: options?.h ?? 1e-5,
      tolerance: options?.tolerance ?? 1e-4,
      labels,
    }
  );
}
