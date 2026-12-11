/*
 * Pure helpers shared by the bits flagship scenes (dial picking, ruler snapping, camera follow,
 * damped motion). Kept free of React / three so they can be unit tested directly.
 */

export type Vec3 = readonly [number, number, number];

/**
 * Index of the ring slot under a point on the floor, for `size` slots laid out clockwise from
 * the back (slot 0 at −z, slot size/4 at +x), matching `ringPoint` in RingScene.
 */
export function ringSlotAt(x: number, z: number, size: number): number {
  const turn = Math.PI * 2;
  const a = (((Math.atan2(x, -z) % turn) + turn) % turn) / turn;
  return Math.round(a * size) % size;
}

/**
 * Step (0-based) at which a walk of `steps` slots from `start` on a ring of `size` slots moves
 * across the edge between slot `seam` and slot `seam + 1`; −1 if it never does.
 */
export function seamStep(start: number, steps: number, size: number, seam: number): number {
  const dir = Math.sign(steps);
  const wrap = (p: number) => ((p % size) + size) % size;
  for (let i = 0; i < Math.abs(steps); i += 1) {
    const p0 = wrap(start + dir * i);
    const p1 = wrap(p0 + dir);
    if ((p0 === seam && p1 === wrap(seam + 1)) || (p1 === seam && p0 === wrap(seam + 1))) return i;
  }
  return -1;
}

/** Index of the value in an ascending array closest to `v` (ties go to the lower one). */
export function nearestIndex(sorted: readonly number[], v: number): number {
  if (sorted.length === 0) return -1;
  let lo = 0;
  let hi = sorted.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= v) lo = mid;
    else hi = mid;
  }
  return Math.abs(sorted[hi] - v) < Math.abs(sorted[lo] - v) ? hi : lo;
}

/**
 * Orbit target that leans from the level's framing towards a point of interest: the default
 * target shifted by `lean` of the point's offset from the scene centre (y keeps its own lean),
 * so the composition the level was framed with (dock on one side) survives the move.
 */
export function leanTarget(base: Vec3, centre: Vec3, point: Vec3, lean: number, leanY = lean * 0.5): Vec3 {
  return [base[0] + (point[0] - centre[0]) * lean, base[1] + (point[1] - centre[1]) * leanY, base[2] + (point[2] - centre[2]) * lean];
}

/** Frame-rate independent exponential approach of `x` towards `target` (rate `k` per second). */
export function damp(x: number, target: number, k: number, dt: number): number {
  return x + (target - x) * (1 - Math.exp(-k * dt));
}

/**
 * One semi-implicit Euler step of a damped spring (unit mass). Returns the new position and
 * velocity; with damping below 2·√stiffness it overshoots a little and settles.
 */
export function springStep(x: number, v: number, target: number, stiffness: number, damping: number, dt: number): [number, number] {
  const h = Math.min(dt, 1 / 30);
  const nv = v + (stiffness * (target - x) - damping * v) * h;
  return [x + nv * h, nv];
}

/** 0 → 1 → 0 bump of width `w` around `centre` (smooth, for light sweeps). */
export function bump(x: number, centre: number, w: number): number {
  const d = Math.abs(x - centre) / w;
  return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(d * Math.PI);
}
