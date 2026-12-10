import { collect, eventsOf, type StepEvent } from './steps.ts';

/**
 * Insertion sort exactly as the course pseudocode (slides Ch4 p.71):
 *
 *   i ← 1
 *   while i < length(A)
 *     j ← i
 *     while j > 0 and A[j-1] > A[j]
 *       swap A[j] and A[j-1]
 *       j ← j - 1
 *     i ← i + 1
 *
 * A comparison is one evaluation of `A[j-1] > A[j]` (it is skipped when j reaches 0, as the
 * `and` short-circuits). With this count the best case is n−1 and the worst n(n−1)/2, the
 * numbers on slide p.96. Pass i (1-based) ends with the first i+1 entries sorted.
 */

export interface SortResult {
  readonly sorted: readonly number[];
  readonly comparisons: number;
  readonly swaps: number;
  /** passes[k] = the array after pass k+1. */
  readonly passes: readonly (readonly number[])[];
}

export function* insertionSort(input: readonly number[]): Generator<StepEvent, SortResult, void> {
  const a = [...input];
  let comparisons = 0;
  let swaps = 0;
  const passes: number[][] = [];
  for (let i = 1; i < a.length; i += 1) {
    const picked = a[i];
    let j = i;
    while (j > 0) {
      comparisons += 1;
      const swap = a[j - 1] > a[j];
      yield { kind: 'compare', j, swap, comparisons, note: swap ? `${a[j - 1]} 比 ${a[j]} 大，${a[j - 1]} 往后挪一格` : `${a[j - 1]} 不比 ${a[j]} 大，停下` };
      if (!swap) break;
      [a[j - 1], a[j]] = [a[j], a[j - 1]];
      swaps += 1;
      yield { kind: 'swap', i: j - 1, j, array: [...a], note: `交换第 ${j} 和第 ${j + 1} 格` };
      j -= 1;
    }
    passes.push([...a]);
    yield { kind: 'pass', pass: i, picked, insertAt: j, array: [...a], comparisons, swaps, note: `第 ${i} 趟：${picked} 插到第 ${j + 1} 格，前 ${i + 1} 个已经有序` };
  }
  return { sorted: a, comparisons, swaps, passes };
}

export function insertionTrace(input: readonly number[]) {
  return collect(insertionSort(input));
}

/** Insert positions (0-based) of every pass, read off the same stream the replay uses. */
export function insertPositions(input: readonly number[]): number[] {
  return eventsOf(insertionTrace(input).events, 'pass').map((p) => p.insertAt);
}

/**
 * Applies one pass by hand: takes A[pass] out and inserts it at `at` within the sorted prefix
 * [0, pass]. Returns null if `at` is outside the prefix.
 */
export function insertByHand(a: readonly number[], pass: number, at: number): number[] | null {
  if (pass < 1 || pass >= a.length || at < 0 || at > pass) return null;
  const out = [...a];
  const [v] = out.splice(pass, 1);
  out.splice(at, 0, v);
  return out;
}

export const insertionBest = (n: number) => Math.max(0, n - 1);
export const insertionWorst = (n: number) => (n * (n - 1)) / 2;
