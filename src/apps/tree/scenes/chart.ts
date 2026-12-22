import { CUT, SEEN, type Tree } from '../engine/search.ts';
import { DOME } from './layout.ts';

/** Where on the dome a tree grows. Angles as seen from the middle of the dome, in radians. */
export interface Plot {
  /** To the right of straight ahead. */
  readonly aside: number;
  /** Height of the root above the horizon. */
  readonly low: number;
  /** Half the opening of the fan. */
  readonly open: number;
  /** From the root to the ring of this ply, straight up, in a tree so many plies deep. */
  readonly ring: (ply: number, deepest: number) => number;
  /** The dome is wider than it is high: towards the sides the rings are this much further out. */
  readonly wide: number;
}
export interface Planted {
  readonly count: number;
  /** x y z of every position on the dome. */
  readonly at: Float32Array;
  /** Seconds: the twig sprouts, the search arrives, a cut branch comes loose (−1: never). */
  readonly times: Float32Array;
  readonly plot: Plot;
}
const INSIDE = DOME.radius - 0.5;

/** A direction on the dome: `far` from the root of the plot, leaning `lean` from straight up. */
export function spot(plot: Plot, far: number, lean: number, out: Float32Array | number[], i = 0): void {
  // rotate the root direction by `far` towards the heading, all on the unit sphere
  far *= Math.hypot(Math.cos(lean), plot.wide * Math.sin(lean));
  const cl = Math.cos(plot.low), sl = Math.sin(plot.low), cf = Math.cos(far), sf = Math.sin(far);
  const up = Math.cos(lean), side = Math.sin(lean);
  // root direction (0, sl, −cl); "up" on the sphere (0, cl, sl); "side" (1, 0, 0)
  const x = side * sf, y = sl * cf + cl * up * sf, z = -cl * cf + sl * up * sf;
  const ca = Math.cos(plot.aside), sa = Math.sin(plot.aside);
  out[i] = INSIDE * (x * ca - z * sa);
  out[i + 1] = DOME.y + INSIDE * y;
  out[i + 2] = INSIDE * (x * sa + z * ca);
}
/**
 * Gives every position its own bit of sky: a branch gets room for what grows on it, though less
 * than its full share, or one long line of play would push all the others aside. Positions keep
 * the order in which the search looked at them, so the light sweeps from left to right.
 */
export function plant(tree: Tree, plot: Plot, seconds: number, fallAfter?: number): Planted {
  const n = tree.parent.length;
  const weight = new Float32Array(n), taken = new Float32Array(n), from = new Float32Array(n), room = new Float32Array(n), shares = new Float32Array(n);
  for (let i = n - 1; i >= 0; i -= 1) {
    weight[i] = Math.max(weight[i], tree.state[i] === SEEN ? 1 : 0.5) ** 0.78;
    if (i) shares[tree.parent[i]] += weight[i];
    if (i) weight[tree.parent[i]] += weight[i];
  }
  const at = new Float32Array(n * 3), times = new Float32Array(n * 3);
  // laid over each other, the search without pruning really went everywhere before anything falls
  const visited = (i: number) => fallAfter !== undefined || tree.state[i] === SEEN;
  let seen = 0;
  for (let i = 0; i < n; i += 1) if (visited(i)) seen += 1;
  // the first ring sprouts at once, then the search runs through it, slowly at first
  const start = Math.min(0.75, seconds * 0.25), sweep = seconds - start;
  const deepest = tree.ply.reduce((a, b) => Math.max(a, b), 1);
  let k = 0, now = 0;
  from[0] = -plot.open;
  room[0] = 2 * plot.open;
  for (let i = 0; i < n; i += 1) {
    const p = tree.parent[i], ply = tree.ply[i];
    if (i) {
      room[i] = (room[p] * weight[i]) / shares[p];
      from[i] = from[p] + taken[p];
      taken[p] += room[i];
    }
    const jitter = Math.sin(i * 78.233) * 43758.5453, j = jitter - Math.floor(jitter) - 0.5;
    const step = ply ? plot.ring(ply, deepest) - plot.ring(ply - 1, deepest) : 0;
    // leaves of one ply are not lined up on a string
    spot(plot, plot.ring(ply, deepest) + j * step * (ply > 1 ? 0.34 : 0.1), i ? from[i] + room[i] / 2 : 0, at, i * 3);
    if (visited(i)) {
      now = start + sweep * (k / Math.max(1, seen - 1)) ** 0.8;
      k += 1;
      times[i * 3] = ply === 1 ? 0.18 + 0.4 * ((from[i] + plot.open) / (2 * plot.open)) : now - 0.12;
      times[i * 3 + 1] = i ? now : 0;
      // whole branches come loose together, from left to right
      times[i * 3 + 2] = tree.state[i] === SEEN ? -1 : tree.state[p] !== SEEN ? times[p * 3 + 2] + 0.03 : seconds + fallAfter! + 1.6 * ((from[i] + plot.open) / (2 * plot.open)) + (j + 0.5) * 0.25;
    } else {
      // it was a possible move until the moment it was struck off
      times[i * 3] = ply === 1 ? 0.18 + 0.4 * ((from[i] + plot.open) / (2 * plot.open)) : Math.max(0, times[p * 3 + 1] - 0.05);
      times[i * 3 + 1] = -1;
      times[i * 3 + 2] = now + (tree.state[i] === CUT ? 0.12 : 0.05) + (j + 0.5) * 0.35;
    }
  }
  return { count: n, at, times, plot };
}

/** Nearest position to a point of the dome, or −1. Cut branches are gone and cannot be picked. */
export function nearest(planted: Planted, tree: Tree, x: number, y: number, z: number, reach: number): number {
  let best = -1, d0 = reach * reach;
  const { at } = planted;
  for (let i = 0; i < planted.count; i += 1) {
    if (tree.state[i] !== SEEN) continue;
    const dx = at[i * 3] - x, dy = at[i * 3 + 1] - y, dz = at[i * 3 + 2] - z;
    // positions near the root are drawn larger and are easier to hit
    const d = (dx * dx + dy * dy + dz * dz) * (tree.ply[i] <= 1 ? 0.3 : tree.ply[i] === 2 ? 0.7 : 1);
    if (d < d0) [best, d0] = [i, d];
  }
  return best;
}

/** The moves that lead from the root to a position. */
export function pathTo(tree: Tree, id: number): number[] {
  const out: number[] = [];
  for (let i = id; i > 0; i = tree.parent[i]) out.push(i);
  return out.reverse();
}
