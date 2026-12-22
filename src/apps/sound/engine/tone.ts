/** Pitches: what a comb that is too coarse makes of them, and how to measure what is really there. */

/** The pitch heard after measuring `hz` at `rate` looks per second. */
export function foldedHz(hz: number, rate: number): number {
  const r = hz % rate;
  return Math.min(r, rate - r);
}

export const sine = (hz: number, rate: number, count: number, level = 1) => Float32Array.from({ length: count }, (_, i) => level * Math.sin((2 * Math.PI * hz * i) / rate));

const TAPS = 24;
/**
 * The smooth curve through equally spaced samples: the usual sum of sinc pulses, cut off with a
 * window. No pitch above half the sample rate can come out of it.
 */
export function smooth(samples: ArrayLike<number>, rate: number, outRate: number): Float32Array {
  const g = common(rate, outRate), up = rate / g, phases = outRate / g;
  // output samples fall on a few positions between two input samples, over and over: weigh each once
  const weights = new Float32Array(phases * 2 * TAPS);
  for (let p = 0; p < phases; p += 1) for (let j = 0; j < 2 * TAPS; j += 1) {
    const d = p / phases + TAPS - 1 - j, c = Math.cos((Math.PI * d) / (2 * TAPS));
    weights[p * 2 * TAPS + j] = p ? (Math.sin(Math.PI * d) / (Math.PI * d)) * c * c : d ? 0 : 1;
  }
  const n = Math.floor((samples.length * outRate) / rate), out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const at = i * up, p = at % phases, k0 = (at - p) / phases;
    if (!p) {
      out[i] = samples[k0];
      continue;
    }
    const first = k0 - TAPS + 1, row = p * 2 * TAPS;
    let sum = 0;
    for (let j = Math.max(0, -first), end = Math.min(2 * TAPS, samples.length - first); j < end; j += 1) sum += samples[first + j] * weights[row + j];
    out[i] = sum;
  }
  return out;
}
const common = (a: number, b: number): number => (b ? common(b, a % b) : a);

/** Strength of every pitch from 0 to half the rate; `size` is a power of two. */
export function spectrum(samples: ArrayLike<number>, size: number, from = 0): Float32Array {
  const re = new Float64Array(size), im = new Float64Array(size);
  let sum = 0;
  for (let i = 0; i < size; i += 1) sum += samples[from + i] ?? 0;
  for (let i = 0, j = 0; i < size; i += 1) {
    re[j] = ((samples[from + i] ?? 0) - sum / size) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
    let bit = size >> 1;
    while (j & bit) (j ^= bit), (bit >>= 1);
    j ^= bit;
  }
  for (let len = 2; len <= size; len *= 2) {
    const half = len / 2;
    for (let k = 0; k < half; k += 1) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len);
      for (let i = k; i < size; i += len) {
        const j = i + half;
        const a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c;
        re[j] = re[i] - a;
        im[j] = im[i] - b;
        re[i] += a;
        im[i] += b;
      }
    }
  }
  return Float32Array.from({ length: size / 2 }, (_, i) => (4 * Math.hypot(re[i], im[i])) / size);
}

/** The strongest pitch in a recording. 0: there is none. */
export function strongestHz(samples: ArrayLike<number>, rate: number): number {
  const size = 2 ** Math.min(15, Math.floor(Math.log2(samples.length)));
  const s = spectrum(samples, size);
  let at = 1;
  for (let i = 2; i < s.length - 1; i += 1) if (s[i] > s[at]) at = i;
  if (s[at] < 1e-3) return 0;
  // the true peak lies between two bins
  const [a, b, c] = [s[at - 1], s[at], s[at + 1]].map((v) => Math.log(v + 1e-12));
  return ((at + (0.5 * (a - c)) / (a - 2 * b + c)) * rate) / size;
}

/* ---------------- the experiment ---------------- */

export const FORK_HZ = 3000;
/** Looks per second on offer. The guess is about the third one. */
export const ALIAS_RATES = [3250, 3500, 4000, 4500, 5000, 5500, 7000, 8000, 12_000] as const;
export const ASKED_RATE = 4000;
/** Bars of the glockenspiel: every pitch that can come out. */
export const BAR_HZ = [250, 500, 1000, 1500, 2000, 2500, 3000] as const;
