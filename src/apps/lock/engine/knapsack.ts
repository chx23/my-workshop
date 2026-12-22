import { gcd as gcdBig, modInverse } from '../../../worlds/theory/engine/rsa.ts';

/** Which weights go on the pan, first weight first. */
export type Bits = readonly number[];
/** Private weights, and the multiplier that hides them. The weights that hang outside follow from these. */
export interface LockKey {
  readonly weights: readonly number[];
  readonly modulus: number;
  readonly multiplier: number;
}

/** Chap11, page 55: 2 5 8 17, m = 37, x = 25. The lecture gives y = 3 for the way back. */
export const LECTURE_KEY: LockKey = { weights: [2, 5, 8, 17], modulus: 37, multiplier: 25 };
/** Chap11, page 53: ten weights and one message. */
export const LECTURE_BAG = { weights: [191, 691, 573, 337, 365, 730, 651, 493, 177, 354], bits: [1, 0, 0, 1, 1, 0, 0, 0, 0, 1] } as const;

export const sum = (list: readonly number[]) => list.reduce((s, v) => s + v, 0);
export const gcd = (a: number, b: number) => Number(gcdBig(BigInt(a), BigInt(b)));
export const weigh = (weights: readonly number[], bits: Bits) => weights.reduce((s, w, i) => s + (bits[i] ? w : 0), 0);
/** Message number `v` as `n` bits, highest first. */
export const bitsOf = (v: number, n: number): number[] => Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (n - 1 - i)) % 2);
export const sameBits = (a: Bits, b: Bits) => a.length === b.length && a.every((v, i) => v === b[i]);
export const show = (bits: Bits) => bits.join('');

export const publicOf = ({ weights, modulus, multiplier }: LockKey): number[] => weights.map((w) => (w * multiplier) % modulus);
/** What the private dial multiplies by. Null when the multiplier shares a factor with the modulus. */
export function inverseOf({ modulus, multiplier }: LockKey): number | null {
  const y = modInverse(BigInt(multiplier), BigInt(modulus));
  return y === null ? null : Number(y);
}
/** Turns a number from outside into the load the private weights can read. */
export function turnBack(key: LockKey, total: number): number | null {
  const y = inverseOf(key);
  return y === null ? null : (total * y) % key.modulus;
}

/** Place of the first weight that is not heavier than all before it together, or −1. */
export function slipIn(weights: readonly number[]): number {
  let before = 0;
  return weights.findIndex((w) => {
    const bad = w <= before;
    before += w;
    return bad;
  });
}
export const isGrowing = (weights: readonly number[]) => slipIn(weights) < 0;

/** Heaviest first; of two equal ones the later. */
export const heaviestFirst = (weights: readonly number[]) => weights.map((_, i) => i).sort((a, b) => weights[b] - weights[a] || b - a);

export interface Greedy {
  readonly bits: readonly number[];
  /** What no weight could make up. */
  readonly left: number;
}
/** The rule behind the door: from the heaviest down, a weight stays if it fits. One look each. */
export function takeOff(weights: readonly number[], load: number): Greedy {
  const bits = weights.map(() => 0);
  let left = load;
  for (const i of heaviestFirst(weights)) if (weights[i] <= left) {
    bits[i] = 1;
    left -= weights[i];
  }
  return { bits, left };
}

export function unlock(key: LockKey, total: number): Greedy | null {
  const load = turnBack(key, total);
  return load === null ? null : takeOff(key.weights, load);
}

/** The first message that does not come back as it was sent. */
export function firstWrong(key: LockKey): { readonly sent: Bits; readonly total: number; readonly load: number; readonly read: Bits } | null {
  const outside = publicOf(key), n = key.weights.length;
  for (let v = 0; v < 2 ** n; v += 1) {
    const sent = bitsOf(v, n), total = weigh(outside, sent), load = turnBack(key, total);
    if (load === null) return null;
    const read = takeOff(key.weights, load).bits;
    if (!sameBits(sent, read)) return { sent, total, load, read };
  }
  return null;
}

export interface Clash {
  readonly a: Bits;
  readonly b: Bits;
  readonly total: number;
}
/** Two messages of the same weight. They share no weight: whatever both hold can be taken off both pans. */
export function clashIn(weights: readonly number[]): Clash | null {
  const n = weights.length;
  const seen = new Map<number, number[]>();
  let best: (Clash & { cost: number }) | null = null;
  for (let v = 0; v < 2 ** n; v += 1) {
    const bits = bitsOf(v, n), total = weigh(weights, bits);
    for (const u of seen.get(total) ?? []) {
      if (u & v) continue;
      const other = bitsOf(u, n);
      // an empty pan against a weight of nothing is a poorer show than two loaded pans
      const cost = sum(bits) + sum(other) + (u && v ? 0 : 100);
      if (!best || cost < best.cost) best = { a: other, b: bits, total, cost };
    }
    seen.set(total, [...(seen.get(total) ?? []), v]);
  }
  return best && { a: best.a, b: best.b, total: best.total };
}

/**
 * What goes wrong when multiplier and modulus share a factor. There is always something: two
 * messages weigh the same; or the dial, which then only stops at multiples of that factor, can
 * never reach a private weight; or at the very least two of its marks have become one.
 */
export type Fault =
  | (Clash & { readonly kind: 'clash'; readonly factor: number })
  | { readonly kind: 'unreachable'; readonly factor: number; readonly index: number; readonly bits: Bits }
  | { readonly kind: 'marks'; readonly factor: number; readonly marks: readonly [number, number] };
export function faultOf(key: LockKey): Fault | null {
  const factor = gcd(key.multiplier, key.modulus);
  if (factor === 1) return null;
  const clash = clashIn(publicOf(key));
  if (clash) return { ...clash, kind: 'clash', factor };
  const index = key.weights.findIndex((w) => w % factor);
  if (index >= 0) return { kind: 'unreachable', factor, index, bits: key.weights.map((_, i) => (i === index ? 1 : 0)) };
  return { kind: 'marks', factor, marks: [0, key.modulus / factor] };
}
