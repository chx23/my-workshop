/**
 * Real Scaled Dot-Product Attention, Multi-Head Self-Attention,
 * and Pre-LN Transformer Block forward computation with full intermediate snapshots.
 */

import {
  addVec,
  layerNorm,
  matmul,
  matvec,
  relu,
  softmax,
  transpose,
  type Matrix,
  type Vector,
} from './tensor.ts';

export interface SingleHeadAttentionSnapshot {
  readonly Q: number[][];
  readonly K: number[][];
  readonly V: number[][];
  readonly dK: number;
  readonly scale: number;
  readonly causalMask: boolean;
  readonly rawScores: number[][];
  readonly scaledScores: number[][];
  readonly maskedScores: number[][];
  readonly weights: number[][];
  readonly output: number[][];
}

export interface MultiHeadAttentionWeights {
  /** All projection matrices have shape [dModel][dModel] (row-vector convention: X * W). */
  readonly wQ: Matrix;
  readonly wK: Matrix;
  readonly wV: Matrix;
  readonly wO: Matrix;
  readonly bQ?: Vector;
  readonly bK?: Vector;
  readonly bV?: Vector;
  readonly bO?: Vector;
}

export interface MultiHeadAttentionSnapshot {
  readonly numHeads: number;
  readonly dModel: number;
  readonly dHead: number;
  readonly causalMask: boolean;
  readonly Q: number[][];
  readonly K: number[][];
  readonly V: number[][];
  readonly heads: readonly SingleHeadAttentionSnapshot[];
  readonly rawScores: number[][][];
  readonly scaledScores: number[][][];
  readonly maskedScores: number[][][];
  readonly weights: number[][][];
  readonly headOutputs: number[][][];
  readonly concat: number[][];
  readonly output: number[][];
}

export interface FfnWeights {
  /** w1 has shape [dFF][dModel], b1 has shape [dFF] */
  readonly w1: Matrix;
  readonly b1: Vector;
  /** w2 has shape [dModel][dFF], b2 has shape [dModel] */
  readonly w2: Matrix;
  readonly b2: Vector;
}

export interface TransformerBlockWeights {
  readonly numHeads: number;
  readonly ln1Gamma: Vector;
  readonly ln1Beta: Vector;
  readonly attention: MultiHeadAttentionWeights;
  readonly ln2Gamma: Vector;
  readonly ln2Beta: Vector;
  readonly ffn: FfnWeights;
}

export interface TransformerBlockSnapshot {
  readonly input: number[][];
  readonly ln1Out: number[][];
  readonly attention: MultiHeadAttentionSnapshot;
  readonly afterAttn: number[][];
  readonly ln2Out: number[][];
  readonly ffnHidden: number[][];
  readonly ffnOut: number[][];
  readonly output: number[][];
}

function addBiasRows(mat: number[][], bias?: Vector): number[][] {
  if (!bias) return mat;
  return mat.map((row) => addVec(row, bias));
}

function cloneMatrix(m: Matrix): number[][] {
  return m.map((row) => row.slice());
}

/**
 * Computes Attn(Q, K, V) = softmax((Q K^T) / sqrt(d_k) + M_causal) V
 * with strict 0 in all upper-triangular entries (j > i) when causalMask === true.
 */
export function scaledDotProductAttention(
  Q: Matrix,
  K: Matrix,
  V: Matrix,
  causalMask = false
): SingleHeadAttentionSnapshot {
  const seqLen = Q.length;
  if (seqLen === 0) {
    return {
      Q: [],
      K: [],
      V: [],
      dK: 0,
      scale: 1,
      causalMask,
      rawScores: [],
      scaledScores: [],
      maskedScores: [],
      weights: [],
      output: [],
    };
  }
  if (K.length !== seqLen || V.length !== seqLen) {
    throw new RangeError(
      `scaledDotProductAttention sequence length mismatch: Q=${seqLen}, K=${K.length}, V=${V.length}`
    );
  }
  const dK = Q[0].length;
  if (dK === 0 || K[0].length !== dK) {
    throw new RangeError(`scaledDotProductAttention dK mismatch: Q=${dK}, K=${K[0].length}`);
  }

  const scale = 1 / Math.sqrt(dK);
  const rawScores = matmul(Q, transpose(K));
  const scaledScores = rawScores.map((row) => row.map((v) => v * scale));
  const maskedScores = scaledScores.map((row, i) =>
    row.map((v, j) => (causalMask && j > i ? -Infinity : v))
  );
  const weights = maskedScores.map((row, i) => {
    const probs = softmax(row, 1.0);
    if (causalMask) {
      for (let j = i + 1; j < probs.length; j += 1) {
        probs[j] = 0;
      }
    }
    return probs;
  });
  const output = matmul(weights, V);

  return {
    Q: cloneMatrix(Q),
    K: cloneMatrix(K),
    V: cloneMatrix(V),
    dK,
    scale,
    causalMask,
    rawScores,
    scaledScores,
    maskedScores,
    weights,
    output,
  };
}

/**
 * Multi-Head Self-Attention with full per-head intermediate snapshots.
 */
export function multiHeadSelfAttention(
  X: Matrix,
  weights: MultiHeadAttentionWeights,
  numHeads: number,
  causalMask = false
): MultiHeadAttentionSnapshot {
  const seqLen = X.length;
  if (seqLen === 0) {
    return {
      numHeads,
      dModel: 0,
      dHead: 0,
      causalMask,
      Q: [],
      K: [],
      V: [],
      heads: [],
      rawScores: [],
      scaledScores: [],
      maskedScores: [],
      weights: [],
      headOutputs: [],
      concat: [],
      output: [],
    };
  }

  const dModel = X[0].length;
  if (!Number.isInteger(numHeads) || numHeads <= 0 || dModel % numHeads !== 0) {
    throw new RangeError(`dModel (${dModel}) must be divisible by numHeads (${numHeads})`);
  }
  const dHead = dModel / numHeads;

  const Q = addBiasRows(matmul(X, weights.wQ), weights.bQ);
  const K = addBiasRows(matmul(X, weights.wK), weights.bK);
  const V = addBiasRows(matmul(X, weights.wV), weights.bV);

  const heads: SingleHeadAttentionSnapshot[] = [];
  for (let h = 0; h < numHeads; h += 1) {
    const start = h * dHead;
    const end = start + dHead;
    const qHead = Q.map((row) => row.slice(start, end));
    const kHead = K.map((row) => row.slice(start, end));
    const vHead = V.map((row) => row.slice(start, end));
    heads.push(scaledDotProductAttention(qHead, kHead, vHead, causalMask));
  }

  const concat: number[][] = Array.from({ length: seqLen }, (_, t) => {
    const row = new Array<number>(dModel);
    for (let h = 0; h < numHeads; h += 1) {
      const headRow = heads[h].output[t];
      for (let d = 0; d < dHead; d += 1) {
        row[h * dHead + d] = headRow[d];
      }
    }
    return row;
  });

  const output = addBiasRows(matmul(concat, weights.wO), weights.bO);

  return {
    numHeads,
    dModel,
    dHead,
    causalMask,
    Q,
    K,
    V,
    heads,
    rawScores: heads.map((h) => h.rawScores),
    scaledScores: heads.map((h) => h.scaledScores),
    maskedScores: heads.map((h) => h.maskedScores),
    weights: heads.map((h) => h.weights),
    headOutputs: heads.map((h) => h.output),
    concat,
    output,
  };
}

/**
 * Position-wise Feed-Forward Network: FFN(x) = W2 * ReLU(W1 * x + b1) + b2
 */
export function feedForwardNetwork(
  X: Matrix,
  ffn: FfnWeights
): { hidden: number[][]; output: number[][] } {
  const hidden: number[][] = [];
  const output: number[][] = [];
  for (let t = 0; t < X.length; t += 1) {
    const pre = addVec(matvec(ffn.w1, X[t]), ffn.b1);
    const act = pre.map((v) => relu(v));
    const out = addVec(matvec(ffn.w2, act), ffn.b2);
    hidden.push(act);
    output.push(out);
  }
  return { hidden, output };
}

/**
 * Pre-LN Transformer Block:
 *   a  = MultiHeadAttention(LayerNorm(h))
 *   h1 = h + a               (residual 1)
 *   f  = FFN(LayerNorm(h1))
 *   h2 = h1 + f              (residual 2)
 */
export function preLnTransformerBlock(
  X: Matrix,
  blockWeights: TransformerBlockWeights,
  options?: {
    readonly causalMask?: boolean;
    readonly useResidual1?: boolean;
    readonly useResidual2?: boolean;
  }
): TransformerBlockSnapshot {
  const causalMask = options?.causalMask ?? true;
  const useResidual1 = options?.useResidual1 ?? true;
  const useResidual2 = options?.useResidual2 ?? true;

  const input = cloneMatrix(X);
  const ln1Out = input.map((row) =>
    layerNorm(row, blockWeights.ln1Gamma, blockWeights.ln1Beta)
  );
  const attention = multiHeadSelfAttention(
    ln1Out,
    blockWeights.attention,
    blockWeights.numHeads,
    causalMask
  );
  const afterAttn = attention.output.map((row, t) =>
    useResidual1 ? addVec(input[t], row) : row.slice()
  );

  const ln2Out = afterAttn.map((row) =>
    layerNorm(row, blockWeights.ln2Gamma, blockWeights.ln2Beta)
  );
  const { hidden: ffnHidden, output: ffnOut } = feedForwardNetwork(ln2Out, blockWeights.ffn);
  const output = ffnOut.map((row, t) =>
    useResidual2 ? addVec(afterAttn[t], row) : row.slice()
  );

  return {
    input,
    ln1Out,
    attention,
    afterAttn,
    ln2Out,
    ffnHidden,
    ffnOut,
    output,
  };
}

/**
 * Computes the sum of all strictly upper-triangular attention weights (j > i).
 * Strictly 0 under causalMask = true.
 */
export function upperTriangleAttentionSum(weights: Matrix): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i += 1) {
    const row = weights[i];
    for (let j = i + 1; j < row.length; j += 1) {
      sum += row[j];
    }
  }
  return sum;
}
