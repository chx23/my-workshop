import { collect, eventsOf, type StepEvent } from './steps.ts';

/**
 * One-pass merge of two sorted sequential files into a third (slides Ch8 p.30): keep one
 * pointer per input file, compare the two current records, copy the smaller one to the output
 * and advance that pointer; when one file runs out, copy the rest of the other unchanged.
 * Ties take the record from file 0 first, so the merge is stable.
 */

export interface MergeResult {
  readonly output: readonly number[];
  readonly comparisons: number;
}

export function* mergeFiles(a: readonly number[], b: readonly number[]): Generator<StepEvent, MergeResult, void> {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  let comparisons = 0;
  while (i < a.length && j < b.length) {
    comparisons += 1;
    const from: 0 | 1 = a[i] <= b[j] ? 0 : 1;
    const key = from === 0 ? a[i] : b[j];
    const other = from === 0 ? b[j] : a[i];
    out.push(key);
    if (from === 0) i += 1;
    else j += 1;
    yield { kind: 'take', from, key, out: out.length - 1, compared: true, comparisons, note: `${key} 和 ${other} 比，${key} 小，写进输出文件` };
  }
  while (i < a.length) {
    out.push(a[i]);
    yield { kind: 'take', from: 0, key: a[i], out: out.length - 1, compared: false, comparisons, note: `文件 2 读完了，${a[i]} 直接抄过去` };
    i += 1;
  }
  while (j < b.length) {
    out.push(b[j]);
    yield { kind: 'take', from: 1, key: b[j], out: out.length - 1, compared: false, comparisons, note: `文件 1 读完了，${b[j]} 直接抄过去` };
    j += 1;
  }
  return { output: out, comparisons };
}

export const mergeTrace = (a: readonly number[], b: readonly number[]) => collect(mergeFiles(a, b));

/** Which file each output record comes from, read off the merge stream. */
export function mergeSources(a: readonly number[], b: readonly number[]): (0 | 1)[] {
  return eventsOf(mergeTrace(a, b).events, 'take').map((t) => t.from);
}

export function isSorted(xs: readonly number[]): boolean {
  return xs.every((x, k) => k === 0 || xs[k - 1] <= x);
}
