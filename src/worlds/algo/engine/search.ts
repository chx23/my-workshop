import { collect, type StepEvent } from './steps.ts';

/**
 * Searching a sorted list, exactly as the course slides do it (Brookshear Ch5 / slides Ch4).
 *
 * Sequential search (slide p.67): select the first entry as TestEntry; while TargetValue is
 * greater than TestEntry and entries remain, select the next one; finally test equality.
 * One "comparison" = one entry examined as TestEntry (the textbook's "number of searches").
 *
 * Binary search (slide p.87): pick the "middle" entry of the remaining portion. The slides'
 * figures (Search Bill / Search David) take entry ⌊L/2⌋ of a portion of length L, i.e. the
 * first entry of the second half when L is even. Each probe counts as one comparison.
 */

export interface SearchResult {
  readonly found: boolean;
  readonly index: number;
  readonly comparisons: number;
}

export function* sequentialSearch(list: readonly number[], target: number): Generator<StepEvent, SearchResult, void> {
  let i = 0;
  let comparisons = 0;
  while (i < list.length) {
    comparisons += 1;
    const entry = list[i];
    const outcome = target < entry ? 'lt' : target > entry ? 'gt' : 'eq';
    yield { kind: 'probe', index: i, lo: i, hi: list.length - 1, outcome, comparisons, note: `第 ${comparisons} 次：拿第 ${i + 1} 条（${entry}）和目标 ${target} 比` };
    if (outcome !== 'gt') break;
    i += 1;
  }
  if (i < list.length && list[i] === target) {
    yield { kind: 'found', index: i, comparisons, note: `找到了，一共看了 ${comparisons} 条` };
    return { found: true, index: i, comparisons };
  }
  yield { kind: 'missing', comparisons, note: `没有这条记录，看了 ${comparisons} 条后停下` };
  return { found: false, index: -1, comparisons };
}

/**
 * Looks at every entry in turn until the target turns up. Unlike the course's sequential search
 * it does not stop at the first larger entry, so it also works on a list that is not sorted.
 */
export function* scanAll(list: readonly number[], target: number): Generator<StepEvent, SearchResult, void> {
  for (let i = 0; i < list.length; i += 1) {
    const outcome = target < list[i] ? 'lt' : target > list[i] ? 'gt' : 'eq';
    yield { kind: 'probe', index: i, lo: i, hi: list.length - 1, outcome, comparisons: i + 1, note: `第 ${i + 1} 次：翻开第 ${i + 1} 张，${outcome === 'eq' ? '就是他' : '不是'}` };
    if (outcome === 'eq') {
      yield { kind: 'found', index: i, comparisons: i + 1, note: `找到了，一共翻了 ${i + 1} 张` };
      return { found: true, index: i, comparisons: i + 1 };
    }
  }
  yield { kind: 'missing', comparisons: list.length, note: `全部 ${list.length} 张都翻过了，没有这个人` };
  return { found: false, index: -1, comparisons: list.length };
}

/** Index of the course's "middle" entry of the inclusive portion [lo, hi]. */
export function middleOf(lo: number, hi: number): number {
  return lo + Math.floor((hi - lo + 1) / 2);
}

export function* binarySearch(list: readonly number[], target: number): Generator<StepEvent, SearchResult, void> {
  let lo = 0;
  let hi = list.length - 1;
  let comparisons = 0;
  while (lo <= hi) {
    const mid = middleOf(lo, hi);
    comparisons += 1;
    const entry = list[mid];
    const outcome = target < entry ? 'lt' : target > entry ? 'gt' : 'eq';
    const span = hi - lo + 1;
    yield {
      kind: 'probe',
      index: mid,
      lo,
      hi,
      outcome,
      comparisons,
      note:
        outcome === 'eq'
          ? `第 ${comparisons} 次：中间那条正是 ${target}`
          : `第 ${comparisons} 次：剩 ${span} 条，中间是 ${entry}，目标${outcome === 'lt' ? '更小，去前半段' : '更大，去后半段'}`,
    };
    if (outcome === 'eq') {
      yield { kind: 'found', index: mid, comparisons, note: `找到了，只比较了 ${comparisons} 次` };
      return { found: true, index: mid, comparisons };
    }
    if (outcome === 'lt') hi = mid - 1;
    else lo = mid + 1;
  }
  yield { kind: 'missing', comparisons, note: `剩下的部分空了：没有这条记录（比较了 ${comparisons} 次）` };
  return { found: false, index: -1, comparisons };
}

export function sequentialTrace(list: readonly number[], target: number) {
  return collect(sequentialSearch(list, target));
}

export function scanTrace(list: readonly number[], target: number) {
  return collect(scanAll(list, target));
}

export function binaryTrace(list: readonly number[], target: number) {
  return collect(binarySearch(list, target));
}

/**
 * Worst-case number of probes of the course binary search on n entries (successful or not).
 * After a probe the larger remaining portion has ⌊L/2⌋ entries, so W(0)=0, W(L)=1+W(⌊L/2⌋),
 * which is ⌊log₂ n⌋ + 1 for n ≥ 1.
 */
export function binaryWorstCase(n: number): number {
  let probes = 0;
  let len = Math.max(0, Math.floor(n));
  while (len > 0) {
    probes += 1;
    len = Math.floor(len / 2);
  }
  return probes;
}

/** What n becomes each time it is halved (rounding down) until a single entry is left: 7 → 3 → 1. */
export function halvings(n: number): number[] {
  const out: number[] = [];
  for (let len = Math.floor(n); len > 1; ) out.push((len = Math.floor(len / 2)));
  return out;
}

/** Average entries examined by a successful sequential search over n entries: (n + 1) / 2. */
export function sequentialAverage(n: number): number {
  return n <= 0 ? 0 : (n + 1) / 2;
}

/**
 * The A02 bookshelf: n sorted record keys (student numbers). Deterministic and strictly
 * increasing with irregular gaps, so the middle entry is never guessable from its index.
 */
export function makeShelf(n: number, start = 2026_00000, seed = 11): number[] {
  const keys: number[] = [];
  let k = start;
  let s = seed;
  for (let i = 0; i < n; i += 1) {
    s = (s * 48271) % 2147483647;
    k += 1 + (s % 3);
    keys.push(k);
  }
  return keys;
}

/** Plain time for a number of comparisons at `msPerCompare`, e.g. "2.5 分钟" / "0.15 秒". */
export function formatDuration(comparisons: number, msPerCompare: number): string {
  const ms = comparisons * msPerCompare;
  if (ms < 1000) return `${+(ms / 1000).toFixed(3)} 秒`;
  if (ms < 60_000) return `${+(ms / 1000).toFixed(2)} 秒`;
  return `${+(ms / 60_000).toFixed(2)} 分钟`;
}
