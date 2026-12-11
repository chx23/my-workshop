/*
 * Pure helpers for the algo flagship scenes (shelf picking, spring motion, camera lean).
 * Kept free of React / three so they can be unit tested directly.
 */

export type Vec3 = readonly [number, number, number];

/** Exponential damping factor for a frame of `dt` seconds at rate `k` (0..1). */
export const dampK = (k: number, dt: number) => 1 - Math.exp(-k * Math.min(dt, 0.1));

/**
 * One semi-implicit Euler step of a damped spring pulling `x` towards 0. With the defaults
 * (ζ ≈ 0.42) a plate dropped from above overshoots its rest by about a fifth and settles.
 */
export function springStep(x: number, v: number, dt: number, stiffness = 170, damping = 11): [number, number] {
  const h = Math.min(dt, 1 / 30);
  const nv = v + (-stiffness * x - damping * v) * h;
  return [x + nv * h, nv];
}

/** `base` moved a fraction `lean` of the way towards `point`. */
export function leanPoint(base: Vec3, point: Vec3, lean: number): Vec3 {
  return [base[0] + (point[0] - base[0]) * lean, base[1] + (point[1] - base[1]) * lean, base[2] + (point[2] - base[2]) * lean];
}

/**
 * Book index under a point on the face of a shelf wall of `rows` × `cols` spines (reading
 * order: left to right, top row first). `x0` is the left edge, `topY` the top board, `rowH`
 * the board pitch, `bookW` the spine pitch. Returns −1 off the wall.
 */
export function shelfIndexAt(x: number, y: number, rows: number, cols: number, x0: number, topY: number, rowH: number, bookW: number): number {
  const col = Math.floor((x - x0) / bookW);
  // A row owns the band from its board up to just below the board above.
  const row = Math.floor((topY + rowH - 0.04 - y) / rowH);
  if (col < 0 || col >= cols || row < 0 || row >= rows) return -1;
  return row * cols + col;
}

export type HalfPick = 'left' | 'hit' | 'right';

/** Which answer a click on book `k` gives while `[lo, hi]` is in play with `mid` probed; null outside. */
export function pickForBook(k: number, lo: number, hi: number, mid: number): HalfPick | null {
  if (k < lo || k > hi) return null;
  return k < mid ? 'left' : k > mid ? 'right' : 'hit';
}

/** Per-row column spans [row, fromCol, toCol] (inclusive) covering books `a..b` in reading order. */
export function rowSpans(a: number, b: number, cols: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  if (b < a) return out;
  for (let r = Math.floor(a / cols); r <= Math.floor(b / cols); r += 1) {
    const from = r === Math.floor(a / cols) ? a % cols : 0;
    const to = r === Math.floor(b / cols) ? b % cols : cols - 1;
    out.push([r, from, to]);
  }
  return out;
}

/** Ease-in drop: position 0 → 1 over `dur` seconds, accelerating like a falling object. */
export const dropCurve = (t: number, dur: number) => {
  const u = Math.max(0, Math.min(1, t / dur));
  return u * u;
};
