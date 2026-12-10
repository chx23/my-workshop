import { collect, type StepEvent } from './steps.ts';

/**
 * Two-dimensional arrays in one-dimensional memory (slides Ch7 p.16–20).
 *
 * The course numbers rows and columns from 1. With x the address of entry [1,1], c columns,
 * r rows and every entry taking `size` cells:
 *   row major:    address(i, j) = x + size × (c × (i − 1) + (j − 1))
 *   column major: address(i, j) = x + size × (r × (j − 1) + (i − 1))
 */

export type MajorOrder = 'row' | 'column';

export interface ArraySpec {
  readonly base: number;
  readonly rows: number;
  readonly cols: number;
  readonly order: MajorOrder;
  readonly size?: number;
}

export function inBounds(spec: ArraySpec, i: number, j: number): boolean {
  return Number.isInteger(i) && Number.isInteger(j) && i >= 1 && i <= spec.rows && j >= 1 && j <= spec.cols;
}

/** Cells between [1,1] and [i,j] in memory order (0 for [1,1]). */
export function offsetOf(spec: ArraySpec, i: number, j: number): number {
  if (!inBounds(spec, i, j)) throw new RangeError(`[${i},${j}] is outside a ${spec.rows}×${spec.cols} array`);
  const k = spec.order === 'row' ? spec.cols * (i - 1) + (j - 1) : spec.rows * (j - 1) + (i - 1);
  return k * (spec.size ?? 1);
}

export function addressOf(spec: ArraySpec, i: number, j: number): number {
  return spec.base + offsetOf(spec, i, j);
}

/** The entry whose first cell is `address`, or null if the address is not the start of one. */
export function entryAt(spec: ArraySpec, address: number): { i: number; j: number } | null {
  const size = spec.size ?? 1;
  const d = address - spec.base;
  if (!Number.isInteger(d) || d < 0 || d % size !== 0) return null;
  const k = d / size;
  if (k >= spec.rows * spec.cols) return null;
  return spec.order === 'row' ? { i: Math.floor(k / spec.cols) + 1, j: (k % spec.cols) + 1 } : { i: (k % spec.rows) + 1, j: Math.floor(k / spec.rows) + 1 };
}

/** Lays the array out in memory order, one `place` event per entry. */
export function* unfold(spec: ArraySpec): Generator<StepEvent, number, void> {
  const total = spec.rows * spec.cols;
  for (let k = 0; k < total; k += 1) {
    const e = entryAt(spec, spec.base + k * (spec.size ?? 1))!;
    const offset = offsetOf(spec, e.i, e.j);
    yield { kind: 'place', i: e.i, j: e.j, address: spec.base + offset, offset, note: `[${e.i},${e.j}] 放在地址 ${spec.base + offset}` };
  }
  return total;
}

export function unfoldTrace(spec: ArraySpec) {
  return collect(unfold(spec));
}

/** The formula with the numbers filled in, e.g. "100 + 5 × (3 − 1) + (4 − 1) = 113". */
export function formulaText(spec: ArraySpec, i: number, j: number): string {
  const size = spec.size ?? 1;
  const inner = spec.order === 'row' ? `${spec.cols} × (${i} − 1) + (${j} − 1)` : `${spec.rows} × (${j} − 1) + (${i} − 1)`;
  const body = size === 1 ? inner : `${size} × (${inner})`;
  return `${spec.base} + ${body} = ${addressOf(spec, i, j)}`;
}
