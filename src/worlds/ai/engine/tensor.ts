/**
 * Pure TypeScript tensor, activation, normalization, positional encoding,
 * and deterministic sampling primitives for the Neural Track.
 */

export type Vector = readonly number[];
export type Matrix = readonly (readonly number[])[];
export type ActivationName = 'step' | 'sigmoid' | 'tanh' | 'relu';

/**
 * Deterministic Mulberry32 PRNG returning floats in [0, 1).
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dot(a: Vector, b: Vector): number {
  if (a.length !== b.length) {
    throw new RangeError(`dot dimension mismatch: ${a.length} vs ${b.length}`);
  }
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
}

export function addVec(a: Vector, b: Vector): number[] {
  if (a.length !== b.length) {
    throw new RangeError(`addVec dimension mismatch: ${a.length} vs ${b.length}`);
  }
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i += 1) {
    out[i] = a[i] + b[i];
  }
  return out;
}

export function subVec(a: Vector, b: Vector): number[] {
  if (a.length !== b.length) {
    throw new RangeError(`subVec dimension mismatch: ${a.length} vs ${b.length}`);
  }
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i += 1) {
    out[i] = a[i] - b[i];
  }
  return out;
}

export function scaleVec(v: Vector, scalar: number): number[] {
  const out = new Array<number>(v.length);
  for (let i = 0; i < v.length; i += 1) {
    out[i] = v[i] * scalar;
  }
  return out;
}

export function vecNorm(v: Vector): number {
  let sumSq = 0;
  for (let i = 0; i < v.length; i += 1) {
    sumSq += v[i] * v[i];
  }
  return Math.sqrt(sumSq);
}

export function cosineSimilarity(a: Vector, b: Vector): number {
  if (a.length !== b.length) {
    throw new RangeError(`cosineSimilarity dimension mismatch: ${a.length} vs ${b.length}`);
  }
  const normA = vecNorm(a);
  const normB = vecNorm(b);
  if (normA === 0 || normB === 0) {
    return 0;
  }
  return dot(a, b) / (normA * normB);
}

/**
 * Matrix-vector product M * v where M is (rows x cols) and v is (cols).
 */
export function matvec(matrix: Matrix, vec: Vector): number[] {
  const rows = matrix.length;
  const out = new Array<number>(rows);
  for (let r = 0; r < rows; r += 1) {
    const row = matrix[r];
    if (row.length !== vec.length) {
      throw new RangeError(`matvec dimension mismatch at row ${r}: ${row.length} vs ${vec.length}`);
    }
    let acc = 0;
    for (let c = 0; c < vec.length; c += 1) {
      acc += row[c] * vec[c];
    }
    out[r] = acc;
  }
  return out;
}

/**
 * Row-vector times matrix product v * M where v is (inDim) and M is (inDim x outDim).
 */
export function vecmat(vec: Vector, matrix: Matrix): number[] {
  if (matrix.length !== vec.length) {
    throw new RangeError(`vecmat dimension mismatch: ${vec.length} vs ${matrix.length}`);
  }
  if (matrix.length === 0) {
    return [];
  }
  const outDim = matrix[0].length;
  const out = new Array<number>(outDim).fill(0);
  for (let i = 0; i < vec.length; i += 1) {
    const v = vec[i];
    const row = matrix[i];
    if (row.length !== outDim) {
      throw new RangeError(`vecmat ragged matrix at row ${i}`);
    }
    for (let j = 0; j < outDim; j += 1) {
      out[j] += v * row[j];
    }
  }
  return out;
}

/**
 * Matrix multiplication A (m x k) * B (k x n) -> (m x n).
 */
export function matmul(a: Matrix, b: Matrix): number[][] {
  const m = a.length;
  if (m === 0) return [];
  const k = a[0].length;
  if (b.length !== k) {
    throw new RangeError(`matmul dimension mismatch: (${m}x${k}) * (${b.length}x?)`);
  }
  if (k === 0) {
    return Array.from({ length: m }, () => []);
  }
  const n = b[0].length;
  const out: number[][] = Array.from({ length: m }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < m; i += 1) {
    const rowA = a[i];
    if (rowA.length !== k) {
      throw new RangeError(`matmul ragged left matrix at row ${i}`);
    }
    const rowOut = out[i];
    for (let p = 0; p < k; p += 1) {
      const aVal = rowA[p];
      const rowB = b[p];
      if (rowB.length !== n) {
        throw new RangeError(`matmul ragged right matrix at row ${p}`);
      }
      for (let j = 0; j < n; j += 1) {
        rowOut[j] += aVal * rowB[j];
      }
    }
  }
  return out;
}

export function transpose(matrix: Matrix): number[][] {
  const rows = matrix.length;
  if (rows === 0) return [];
  const cols = matrix[0].length;
  const out: number[][] = Array.from({ length: cols }, () => new Array<number>(rows));
  for (let r = 0; r < rows; r += 1) {
    if (matrix[r].length !== cols) {
      throw new RangeError(`transpose ragged matrix at row ${r}`);
    }
    for (let c = 0; c < cols; c += 1) {
      out[c][r] = matrix[r][c];
    }
  }
  return out;
}

/**
 * Numerically stable Softmax with temperature scaling.
 * Entries equal to -Infinity are mapped strictly to 0.
 */
export function softmax(logits: Vector, temperature = 1.0): number[] {
  if (logits.length === 0) return [];
  if (!Number.isFinite(temperature) || temperature <= 0) {
    throw new RangeError(`softmax temperature must be finite and > 0, got ${temperature}`);
  }

  let maxScaled = -Infinity;
  const scaled = new Array<number>(logits.length);
  for (let i = 0; i < logits.length; i += 1) {
    const raw = logits[i];
    const s = raw === -Infinity ? -Infinity : raw / temperature;
    scaled[i] = s;
    if (s > maxScaled) {
      maxScaled = s;
    }
  }

  if (maxScaled === -Infinity) {
    throw new RangeError('softmax received all -Infinity logits');
  }

  const exps = new Array<number>(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i += 1) {
    const s = scaled[i];
    const e = s === -Infinity ? 0 : Math.exp(s - maxScaled);
    exps[i] = e;
    sum += e;
  }

  const probs = new Array<number>(logits.length);
  for (let i = 0; i < logits.length; i += 1) {
    probs[i] = exps[i] === 0 ? 0 : exps[i] / sum;
  }
  return probs;
}

/**
 * Layer Normalization: y_i = gamma_i * (x_i - mean) / sqrt(var + eps) + beta_i
 */
export function layerNorm(
  x: Vector,
  gamma?: Vector,
  beta?: Vector,
  eps = 1e-5
): number[] {
  const n = x.length;
  if (n === 0) return [];
  if (gamma && gamma.length !== n) {
    throw new RangeError(`layerNorm gamma length mismatch: ${gamma.length} vs ${n}`);
  }
  if (beta && beta.length !== n) {
    throw new RangeError(`layerNorm beta length mismatch: ${beta.length} vs ${n}`);
  }

  let mean = 0;
  for (let i = 0; i < n; i += 1) {
    mean += x[i];
  }
  mean /= n;

  let variance = 0;
  for (let i = 0; i < n; i += 1) {
    const diff = x[i] - mean;
    variance += diff * diff;
  }
  variance /= n;

  const invStd = 1 / Math.sqrt(variance + eps);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    const normalized = (x[i] - mean) * invStd;
    const g = gamma ? gamma[i] : 1;
    const b = beta ? beta[i] : 0;
    out[i] = normalized * g + b;
  }
  return out;
}

export function step(x: number): number {
  return x >= 0 ? 1 : 0;
}

export function stepDeriv(_x: number): number {
  return 0;
}

export function sigmoid(x: number): number {
  if (x >= 0) {
    return 1 / (1 + Math.exp(-x));
  }
  const ex = Math.exp(x);
  return ex / (1 + ex);
}

export function sigmoidDeriv(x: number): number {
  const s = sigmoid(x);
  return s * (1 - s);
}

export function tanh(x: number): number {
  return Math.tanh(x);
}

export function tanhDeriv(x: number): number {
  const t = Math.tanh(x);
  return 1 - t * t;
}

export function relu(x: number): number {
  return x > 0 ? x : 0;
}

export function reluDeriv(x: number): number {
  return x > 0 ? 1 : 0;
}

export function applyActivation(name: ActivationName, x: number): number {
  switch (name) {
    case 'step':
      return step(x);
    case 'sigmoid':
      return sigmoid(x);
    case 'tanh':
      return tanh(x);
    case 'relu':
      return relu(x);
  }
}

export function applyActivationDeriv(name: ActivationName, x: number): number {
  switch (name) {
    case 'step':
      return stepDeriv(x);
    case 'sigmoid':
      return sigmoidDeriv(x);
    case 'tanh':
      return tanhDeriv(x);
    case 'relu':
      return reluDeriv(x);
  }
}

/**
 * Transformer sinusoidal positional encoding:
 * PE(pos, 2i)   = sin(pos / 10000^(2i / dModel))
 * PE(pos, 2i+1) = cos(pos / 10000^(2i / dModel))
 */
export function sinusoidalPositionalEncoding(pos: number, dModel: number): number[] {
  if (!Number.isInteger(dModel) || dModel <= 0) {
    throw new RangeError(`dModel must be a positive integer, got ${dModel}`);
  }
  const pe = new Array<number>(dModel);
  for (let dim = 0; dim < dModel; dim += 1) {
    const pairIndex = Math.floor(dim / 2);
    const denom = Math.pow(10000, (2 * pairIndex) / dModel);
    const angle = pos / denom;
    pe[dim] = dim % 2 === 0 ? Math.sin(angle) : Math.cos(angle);
  }
  return pe;
}

export function shannonEntropy(probs: Vector): number {
  let entropy = 0;
  for (let i = 0; i < probs.length; i += 1) {
    const p = probs[i];
    if (p > 1e-12) {
      entropy -= p * Math.log2(p);
    }
  }
  return entropy;
}

export interface SampleOptions {
  readonly temperature: number;
  readonly topK?: number;
  readonly topP?: number;
  readonly rng?: () => number;
}

export interface SampleResult {
  readonly tokenId: number;
  readonly mode: 'greedy' | 'sampled';
  readonly rawProbs: readonly number[];
  readonly scaledProbs: readonly number[];
  readonly filteredProbs: readonly number[];
  readonly keptIndices: readonly number[];
  readonly entropy: number;
}

/**
 * Deterministic token sampler supporting greedy argmax (temperature <= 0.05),
 * temperature scaling, Top-K truncation, and Top-P nucleus filtering.
 */
export function sampleFromLogits(logits: Vector, options: SampleOptions): SampleResult {
  if (logits.length === 0) {
    throw new RangeError('sampleFromLogits requires non-empty logits');
  }
  const rawProbs = softmax(logits, 1.0);
  const { temperature, topK, topP } = options;

  if (temperature <= 0.05) {
    let bestIdx = 0;
    let bestVal = logits[0];
    for (let i = 1; i < logits.length; i += 1) {
      if (logits[i] > bestVal) {
        bestVal = logits[i];
        bestIdx = i;
      }
    }
    const filteredProbs = new Array<number>(logits.length).fill(0);
    filteredProbs[bestIdx] = 1;
    return {
      tokenId: bestIdx,
      mode: 'greedy',
      rawProbs,
      scaledProbs: filteredProbs.slice(),
      filteredProbs,
      keptIndices: [bestIdx],
      entropy: 0,
    };
  }

  const scaledProbs = softmax(logits, temperature);
  const ranked = scaledProbs
    .map((prob, index) => ({ prob, index }))
    .sort((a, b) => (b.prob !== a.prob ? b.prob - a.prob : a.index - b.index));

  const effectiveK =
    topK !== undefined && Number.isFinite(topK) && topK > 0
      ? Math.min(ranked.length, Math.max(1, Math.floor(topK)))
      : ranked.length;

  const afterTopK = ranked.slice(0, effectiveK);
  const topKSum = afterTopK.reduce((acc, item) => acc + item.prob, 0);
  const normTopK = afterTopK.map((item) => ({
    index: item.index,
    prob: topKSum > 0 ? item.prob / topKSum : 1 / afterTopK.length,
  }));

  const effectiveP =
    topP !== undefined && Number.isFinite(topP) && topP > 0 && topP < 1 ? topP : 1;

  const kept: Array<{ index: number; prob: number }> = [];
  let cumulative = 0;
  for (let i = 0; i < normTopK.length; i += 1) {
    const item = normTopK[i];
    kept.push(item);
    cumulative += item.prob;
    if (cumulative >= effectiveP) {
      break;
    }
  }

  const keptSum = kept.reduce((acc, item) => acc + item.prob, 0);
  const filteredProbs = new Array<number>(logits.length).fill(0);
  for (const item of kept) {
    filteredProbs[item.index] = keptSum > 0 ? item.prob / keptSum : 1 / kept.length;
  }

  const rng = options.rng ?? createRng(42);
  const u = rng();
  let acc = 0;
  let chosen = kept[kept.length - 1].index;
  for (const item of kept) {
    acc += filteredProbs[item.index];
    if (u <= acc) {
      chosen = item.index;
      break;
    }
  }

  return {
    tokenId: chosen,
    mode: 'sampled',
    rawProbs,
    scaledProbs,
    filteredProbs,
    keptIndices: kept.map((item) => item.index),
    entropy: shannonEntropy(filteredProbs),
  };
}
