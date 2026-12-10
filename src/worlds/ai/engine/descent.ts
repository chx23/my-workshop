/**
 * Gradient descent on the smallest loss surface that still has a real shape: fitting the line
 * ŷ = w·x + b to four points by mean squared error. The surface L(w, b) is a stretched bowl
 * (Hessian eigenvalues ≈ 3.6 and 1.4), so one learning rate is crawling, another zig-zags
 * down, and a slightly larger one throws the ball out of the bowl (η > 2 / 3.6 ≈ 0.55).
 */

export interface LinePoint {
  readonly x: number;
  readonly y: number;
}

export interface WB {
  readonly w: number;
  readonly b: number;
}

/** y = 2x + 1 sampled at x = −1..2. */
export const LINE_DATA: readonly LinePoint[] = [
  { x: -1, y: -1 },
  { x: 0, y: 1 },
  { x: 1, y: 3 },
  { x: 2, y: 5 },
];

export const BOWL_START: WB = { w: -1.5, b: 4 };
export const BOWL_MIN: WB = { w: 2, b: 1 };

export function lineLoss(p: WB, data: readonly LinePoint[] = LINE_DATA): number {
  let s = 0;
  for (const d of data) {
    const e = p.w * d.x + p.b - d.y;
    s += e * e;
  }
  return s / data.length;
}

/** ∂L/∂w = (2/n) Σ e·x, ∂L/∂b = (2/n) Σ e. */
export function lineGradient(p: WB, data: readonly LinePoint[] = LINE_DATA): WB {
  let gw = 0;
  let gb = 0;
  for (const d of data) {
    const e = p.w * d.x + p.b - d.y;
    gw += e * d.x;
    gb += e;
  }
  return { w: (2 * gw) / data.length, b: (2 * gb) / data.length };
}

/** One step w ← w − η·∂L/∂w, b ← b − η·∂L/∂b. */
export function descentStep(p: WB, lr: number, data: readonly LinePoint[] = LINE_DATA): WB {
  const g = lineGradient(p, data);
  return { w: p.w - lr * g.w, b: p.b - lr * g.b };
}

/** Positions visited, starting point first, one entry per learning rate in `lrs`. */
export function descentTrail(lrs: readonly number[], start: WB = BOWL_START): WB[] {
  const out: WB[] = [start];
  let p = start;
  for (const lr of lrs) {
    p = descentStep(p, lr);
    out.push(p);
  }
  return out;
}

/** Largest stable learning rate 2 / λmax of the loss Hessian. */
export function stabilityLimit(data: readonly LinePoint[] = LINE_DATA): number {
  const n = data.length;
  const sxx = data.reduce((s, d) => s + d.x * d.x, 0);
  const sx = data.reduce((s, d) => s + d.x, 0);
  // Hessian = (2/n) [[Σx², Σx], [Σx, n]]
  const a = (2 * sxx) / n;
  const c = 2;
  const off = (2 * sx) / n;
  const lmax = (a + c) / 2 + Math.sqrt(((a - c) / 2) ** 2 + off * off);
  return 2 / lmax;
}

/** True when `lr` makes the loss grow over a few steps from the start (the ball leaves the bowl). */
export function diverges(lr: number, steps = 12): boolean {
  const trail = descentTrail(new Array<number>(steps).fill(lr));
  const last = lineLoss(trail[trail.length - 1]);
  return !Number.isFinite(last) || last > lineLoss(BOWL_START);
}
