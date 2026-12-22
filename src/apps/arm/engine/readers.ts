import data from './readers.json' with { type: 'json' };

/**
 * Three ways to read one digit from a 28×28 picture. The weights were trained by
 * `scripts/train/digits.py`; the numbers in `REPORT` were measured by the same script on the
 * 10 000 MNIST test pictures. Everything here is plain arithmetic, so every step can be shown.
 */
export type ReaderId = 'template' | 'small' | 'conv';
export const READER_IDS: readonly ReaderId[] = ['template', 'small', 'conv'];
export const READER_NAME: Readonly<Record<ReaderId, string>> = { template: '模板', small: '小网络', conv: '卷积网络' };
export const SIZE = 28;
export const PIXELS = SIZE * SIZE;

interface Packed {
  readonly scale: number;
  readonly data: string;
}
interface Tensor {
  readonly scale: number;
  /** The stored whole numbers, −127…127. */
  readonly q: Int8Array;
}

function unpack(t: Packed): Tensor {
  const text = atob(t.data);
  const q = new Int8Array(text.length);
  for (let i = 0; i < text.length; i += 1) q[i] = (text.charCodeAt(i) << 24) >> 24;
  return { scale: t.scale, q };
}

const w = data.weights;
const template = unpack(w.template.mean);
const small = { a: unpack(w.small['a.weight']), aBias: unpack(w.small['a.bias']), b: unpack(w.small['b.weight']), bBias: unpack(w.small['b.bias']) };
const conv = {
  a: unpack(w.conv['a.weight']), aBias: unpack(w.conv['a.bias']),
  b: unpack(w.conv['b.weight']), bBias: unpack(w.conv['b.bias']),
  c: unpack(w.conv['c.weight']), cBias: unpack(w.conv['c.bias']),
};
/** Weights of the small network's first layer, as stored: 24 pictures of 784 whole numbers. */
export const SMALL_FIRST: Tensor = small.a;

export const REPORT = data.report as {
  readonly seed: number;
  readonly test: number;
  readonly sha256: string;
  readonly accuracy: Readonly<Record<ReaderId, number>>;
  readonly digits1to8: Readonly<Record<ReaderId, number>>;
  readonly tilt: { readonly degrees: readonly number[] } & Readonly<Record<ReaderId, readonly number[]>>;
};

/** Multiply–adds one reader spends on one picture. */
export const READER_OPS: Readonly<Record<ReaderId, number>> = {
  template: PIXELS * 10,
  small: 24 * PIXELS + 10 * 24,
  conv: 8 * 14 * 14 * 25 + 16 * 7 * 7 * 8 * 25 + 10 * 784,
};

function dense(x: ArrayLike<number>, weight: Tensor, bias: Tensor | null, rows: number): Float32Array {
  const n = x.length;
  const out = new Float32Array(rows);
  for (let r = 0; r < rows; r += 1) {
    let s = 0;
    for (let i = 0; i < n; i += 1) s += x[i] * weight.q[r * n + i];
    out[r] = s * weight.scale + (bias ? bias.q[r] * bias.scale : 0);
  }
  return out;
}

function relu(x: Float32Array): Float32Array {
  for (let i = 0; i < x.length; i += 1) if (x[i] < 0) x[i] = 0;
  return x;
}

/** 5×5 windows, two pixels apart, with a blank border of two. */
function convolve(x: ArrayLike<number>, channels: number, size: number, weight: Tensor, bias: Tensor, kernels: number): Float32Array {
  const half = size / 2;
  const out = new Float32Array(kernels * half * half);
  for (let k = 0; k < kernels; k += 1) {
    for (let r = 0; r < half; r += 1) {
      for (let c = 0; c < half; c += 1) {
        let s = 0;
        for (let ch = 0; ch < channels; ch += 1) {
          for (let i = 0; i < 5; i += 1) {
            const y = r * 2 + i - 2;
            if (y < 0 || y >= size) continue;
            for (let j = 0; j < 5; j += 1) {
              const z = c * 2 + j - 2;
              if (z < 0 || z >= size) continue;
              s += x[(ch * size + y) * size + z] * weight.q[((k * channels + ch) * 5 + i) * 5 + j];
            }
          }
        }
        out[(k * half + r) * half + c] = s * weight.scale + bias.q[k] * bias.scale;
      }
    }
  }
  return relu(out);
}

export interface Reading {
  /** One score per digit 0–9. */
  readonly scores: Float32Array;
  /** Layers in between, for drawing: maps of `size`×`size`, one after another. */
  readonly layers: readonly { readonly maps: number; readonly size: number; readonly values: Float32Array }[];
}

/** `image`: 784 brightness values, 0…1, row by row. */
export function read(id: ReaderId, image: Float32Array): Reading {
  if (id === 'template') {
    let mean = 0;
    for (let i = 0; i < PIXELS; i += 1) mean += image[i];
    mean /= PIXELS;
    let norm = 0;
    for (let i = 0; i < PIXELS; i += 1) norm += (image[i] - mean) ** 2;
    norm = Math.max(1e-6, Math.sqrt(norm));
    return { scores: dense(image.map((v) => (v - mean) / norm), template, null, 10), layers: [] };
  }
  if (id === 'small') {
    const h = relu(dense(image, small.a, small.aBias, 24));
    return { scores: dense(h, small.b, small.bBias, 10), layers: [{ maps: 24, size: 1, values: h }] };
  }
  const a = convolve(image, 1, 28, conv.a, conv.aBias, 8);
  const b = convolve(a, 8, 14, conv.b, conv.bBias, 16);
  return {
    scores: dense(b, conv.c, conv.cBias, 10),
    layers: [
      { maps: 8, size: 14, values: a },
      { maps: 16, size: 7, values: b },
    ],
  };
}

/** Turns the scores of 1…8 into shares that add up to 1. A tile never shows 0 or 9. */
export function shares(id: ReaderId, scores: ArrayLike<number>): number[] {
  // template scores are cosines; the factor spreads them like the networks' scores
  const k = id === 'template' ? 24 : 1;
  let top = -Infinity;
  for (let d = 1; d <= 8; d += 1) top = Math.max(top, scores[d] * k);
  const e = Array.from({ length: 8 }, (_, i) => Math.exp(scores[i + 1] * k - top));
  const sum = e.reduce((s, v) => s + v, 0);
  return e.map((v) => v / sum);
}
