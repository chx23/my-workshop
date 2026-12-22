/** Measuring a curve: how often, on how many steps, and what that costs. */

/** Nearest step of a two's complement number with this many bits. ±1 is full scale. */
export function codeOf(height: number, bits: number): number {
  const half = 2 ** (bits - 1);
  return Math.max(-half, Math.min(half - 1, Math.round(height * half)));
}
export const heightOf = (code: number, bits: number) => code / 2 ** (bits - 1);

export const bytesOf = (rate: number, bits: number, channels: number, seconds: number) => (rate * bits * channels * seconds) / 8;

/** `teeth` equally spaced looks at a curve, each one a whole number. */
export function comb(curve: ArrayLike<number>, teeth: number, bits: number): Int16Array {
  const step = curve.length / teeth;
  return Int16Array.from({ length: teeth }, (_, i) => codeOf(curve[Math.round(i * step)], bits));
}

/** Signal power over the power of what was added to it, in decibels. */
export function snrDb(clean: ArrayLike<number>, got: ArrayLike<number>): number {
  let s = 0, n = 0;
  for (let i = 0; i < clean.length; i += 1) {
    s += clean[i] ** 2;
    n += (got[i] - clean[i]) ** 2;
  }
  return 10 * Math.log10(s / n);
}
export function rms(x: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < x.length; i += 1) s += x[i] ** 2;
  return Math.sqrt(s / x.length);
}

/** Textbook figure for a full-scale sine: 6.02 dB per bit and 1.76 dB. */
export const formulaDb = (bits: number) => 20 * Math.log10(2) * bits + 10 * Math.log10(1.5);

export const TEST_HZ = 391;
const TEST_RATE = 48_000;
const TEST_SECONDS = 1;
export interface NoiseReading {
  readonly bits: number;
  readonly clean: Float32Array;
  readonly got: Float32Array;
  readonly error: Float32Array;
  readonly db: number;
  /** Size of the error, full scale = 1. */
  readonly noise: number;
}
const readings = new Map<number, NoiseReading>();
/** A sine as large as the scale allows, measured with this many bits. */
export function noiseAt(bits: number): NoiseReading {
  let r = readings.get(bits);
  if (r) return r;
  const n = TEST_RATE * TEST_SECONDS;
  // just short of the top step's edge, so nothing is cut off
  const top = 1 - 0.5 / 2 ** (bits - 1);
  const clean = Float32Array.from({ length: n }, (_, i) => top * Math.sin((2 * Math.PI * TEST_HZ * i) / TEST_RATE));
  const got = clean.map((v) => heightOf(codeOf(v, bits), bits));
  const error = got.map((v, i) => v - clean[i]);
  r = { bits, clean, got, error, db: snrDb(clean, got), noise: rms(error) };
  readings.set(bits, r);
  return r;
}
