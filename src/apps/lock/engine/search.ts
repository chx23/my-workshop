import { bitsOf, gcd, publicOf, sum, weigh, type LockKey } from './knapsack.ts';

export interface Search {
  readonly tries: number;
  /** Message numbers that weigh the same as what was overheard, in the order they were found. */
  readonly hits: readonly number[];
}

/**
 * The eavesdropper's way: every message there is, in counting order, each one weighed. A branch of
 * the count shares its first weights, so one try costs about two additions.
 */
export function tryAll(weights: readonly number[], goal: number): Search {
  const n = weights.length;
  if (n > 26) throw new RangeError('more than 26 weights take too long to try');
  let tries = 0;
  const hits: number[] = [];
  const walk = (i: number, load: number, v: number) => {
    if (i === n) {
      tries += 1;
      if (load === goal) hits.push(v);
      return;
    }
    walk(i + 1, load, v * 2);
    walk(i + 1, load + weights[i], v * 2 + 1);
  };
  walk(0, 0, 0);
  return { tries, hits };
}

/** A sound key of any size, from a seed: each weight a little heavier than all before it. */
export function makeKey(n: number, seed: number): LockKey {
  let s = seed >>> 0 || 1;
  const dice = (top: number) => {
    s = Math.imul(s, 48271) % 2147483647;
    if (s < 0) s += 2147483647;
    return s % top;
  };
  const weights: number[] = [];
  for (let i = 0; i < n; i += 1) weights.push(sum(weights) + 1 + dice(3));
  // at least 3: below that there is no multiplier but 1
  const modulus = Math.max(3, sum(weights) + 1 + dice(sum(weights)));
  // stay below 2^53 when a weight meets the multiplier
  let multiplier = 2 + dice(Math.min(modulus - 2, 2 ** 24));
  while (gcd(multiplier, modulus) !== 1) multiplier = multiplier + 1 < modulus ? multiplier + 1 : 2;
  return { weights, modulus, multiplier };
}

export interface Pace {
  readonly n: number;
  readonly tries: number;
  readonly ms: number;
  readonly found: number;
}
/** Breaks one lock of `n` weights for real and times it. */
export function timeSearch(n: number, clock: () => number): Pace {
  const outside = publicOf(makeKey(n, 20260 + n));
  const secret = bitsOf(Math.floor(2 ** n * 0.7315), n);
  const goal = weigh(outside, secret);
  const start = clock();
  const { tries, hits } = tryAll(outside, goal);
  return { n, tries, ms: Math.max(clock() - start, 0.01), found: hits.length };
}

export const waysOf = (n: number) => 2 ** n;
/** Seconds to try everything at a given number of tries per second: arithmetic, not a measurement. */
export const secondsFor = (n: number, perSecond: number) => waysOf(n) / perSecond;
export const perSecond = (p: Pace) => (p.tries / p.ms) * 1000;
/** Chap11, page 46: a computer that does one million steps a second. */
export const LECTURE_SPEED = 1e6;

export const YEAR = 365 * 86_400;
/** About 13.8 thousand million years. */
export const UNIVERSE = 13.8e9 * YEAR;
/** The marks on the ruler of the guess. */
export const MARKS = [1, 60, 3600, 86_400, YEAR, 100 * YEAR, 1e6 * YEAR, UNIVERSE, 1000 * UNIVERSE] as const;
export const MARK_NAME = ['1 秒', '1 分钟', '1 小时', '1 天', '1 年', '100 年', '100 万年', '宇宙年龄', '千倍宇宙年龄'] as const;
/** 'you guessed' before a mark: a space only between a character and a figure. */
export const sayGuess = (mark: number) => `猜${/^\d/.test(MARK_NAME[mark]) ? ' ' : ''}${MARK_NAME[mark]}`;
/** The machine in the room goes through its patterns slowly enough to be watched. A guess needs to know that. */
export const SLOWED = '画面放慢了，真的电脑一秒能试几千万种';
/** Where a span of time lies on the ruler, in marks, between two marks by its logarithm. */
export function rulerAt(seconds: number): number {
  if (seconds <= MARKS[0]) return 0;
  const i = MARKS.findIndex((m) => seconds <= m);
  if (i < 0) return MARKS.length - 1;
  return i - 1 + Math.log(seconds / MARKS[i - 1]) / Math.log(MARKS[i] / MARKS[i - 1]);
}

const short = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? String(Math.round(v)) : String(Number(v.toFixed(1))));
/** A span of time as one would say it. */
export function sayTime(seconds: number): string {
  if (seconds < 1) return `${Number(seconds.toPrecision(2))} 秒`;
  if (seconds < 60) return `${short(seconds)} 秒`;
  if (seconds < 3600) return `${short(seconds / 60)} 分钟`;
  if (seconds < 86_400) return `${short(seconds / 3600)} 小时`;
  if (seconds < YEAR) return `${short(seconds / 86_400)} 天`;
  const years = seconds / YEAR;
  if (years < 1e4) return `${short(years)} 年`;
  if (years < 1e8) return `${short(years / 1e4)} 万年`;
  if (years < 1e12) return `${short(years / 1e8)} 亿年`;
  return `${short(years / 1e12)} 万亿年`;
}
