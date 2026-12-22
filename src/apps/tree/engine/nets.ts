import { CELLS, LINE_HI, LINE_LO, LINES, RODS, type Grid } from './board.ts';
import { randomOf } from './random.ts';
import stored from './nets.json' with { type: 'json' };

/**
 * Two small networks, trained by self-play (scripts/train/tree.fit.py). Both look at the board from
 * the side to move: whose bead is in each cell, and how many beads of one colour lie on each line
 * that the other has not blocked. The value network answers with one number, the policy network
 * with one number for each rod.
 */
export const INPUTS = 2 * CELLS + 6 * LINES.length;

interface Packed { readonly scale: number; readonly data: string }
export interface Net {
  /** One row of weights for each input: only the rows of inputs that are on are ever added. */
  readonly a: Float64Array;
  readonly ab: Float64Array;
  readonly b: Float64Array;
  readonly bb: Float64Array;
  readonly c: Float64Array;
  readonly cb: Float64Array;
}
type PackedNet = Readonly<Record<keyof Net, Packed>>;

function unpack({ scale, data }: Packed): Float64Array {
  const raw = atob(data);
  return Float64Array.from({ length: raw.length }, (_, i) => ((raw.charCodeAt(i) << 24) >> 24) * scale);
}
const net = (p: PackedNet): Net => ({ a: unpack(p.a), ab: unpack(p.ab), b: unpack(p.b), bb: unpack(p.bb), c: unpack(p.c), cb: unpack(p.cb) });
export const REPORT = stored.report;
export const VALUE: Net = net(stored.value);
export const POLICY: Net = net(stored.policy);
/** The same machine before any training: weights straight from the dice. */
export const UNTRAINED: Net = (() => {
  const r = randomOf(2026);
  const dice = (n: number, spread: number) => Float64Array.from({ length: n }, () => (2 * r() - 1) * spread);
  return { a: dice(INPUTS * 32, 0.3), ab: dice(32, 0.3), b: dice(32 * 16, 0.4), bb: dice(16, 0.4), c: dice(16, 0.8), cb: dice(1, 0.2) };
})();

const on = new Int16Array(INPUTS);
const ones = (x: number) => {
  // at most four bits are ever set here
  let n = 0;
  for (let v = x; v; v &= v - 1) n += 1;
  return n;
};
/** The inputs that are 1, as a list. Returns how many there are. */
export function inputs(g: Grid, list: Int16Array = on): number {
  const me = g.count & 1, you = me ^ 1;
  let n = 0;
  for (let w = 0; w < 2; w += 1) {
    const plane = w ? g.hi : g.lo;
    for (let who = 0; who < 2; who += 1) {
      for (let v = plane[who ? you : me]; v; v &= v - 1) list[n++] = who * CELLS + w * 32 + (31 - Math.clz32(v & -v));
    }
  }
  const mlo = g.lo[me], mhi = g.hi[me], ylo = g.lo[you], yhi = g.hi[you];
  for (let l = 0; l < LINE_LO.length; l += 1) {
    const a = LINE_LO[l], b = LINE_HI[l];
    const ma = mlo & a, mb = mhi & b, ya = ylo & a, yb = yhi & b;
    const mine = (ma | mb) !== 0, yours = (ya | yb) !== 0;
    if (mine === yours) continue;
    const many = mine ? ones(ma) + ones(mb) : ones(ya) + ones(yb);
    if (many < 4) list[n++] = 2 * CELLS + 6 * l + (mine ? 0 : 3) + many - 1;
  }
  return n;
}

const wide = new Float64Array(64), narrow = new Float64Array(64);
/** The two hidden layers. Returns the width of the second. */
function lower(p: Net, g: Grid): number {
  const n = inputs(g), WIDE = p.ab.length, NARROW = p.bb.length;
  wide.set(p.ab);
  for (let k = 0; k < n; k += 1) {
    const row = on[k] * WIDE;
    for (let i = 0; i < WIDE; i += 1) wide[i] += p.a[row + i];
  }
  for (let j = 0; j < NARROW; j += 1) {
    let s = p.bb[j];
    for (let i = 0; i < WIDE; i += 1) if (wide[i] > 0) s += wide[i] * p.b[i * NARROW + j];
    narrow[j] = s > 0 ? s : 0;
  }
  return NARROW;
}
/** −1: the side to move is lost. 1: it wins. In between: how games like this one ended. */
export function valueOf(g: Grid, p: Net = VALUE): number {
  const n = lower(p, g);
  let s = p.cb[0];
  for (let j = 0; j < n; j += 1) s += narrow[j] * p.c[j];
  return s / (1 + Math.abs(s));
}
/** How promising each rod looks; only the order matters to the search. */
export function policyOf(g: Grid, out: Float64Array = new Float64Array(RODS)): Float64Array {
  const n = lower(POLICY, g);
  for (let r = 0; r < RODS; r += 1) {
    let s = POLICY.cb[r];
    for (let j = 0; j < n; j += 1) s += narrow[j] * POLICY.c[j * RODS + r];
    out[r] = s;
  }
  return out;
}
/** The policy as shares of all rods that can still be played. */
export function sharesOf(g: Grid): number[] {
  const p = policyOf(g);
  let top = -Infinity;
  for (let r = 0; r < RODS; r += 1) if (g.tall[r] < 4) top = Math.max(top, p[r]);
  const e = Array.from(p, (v, r) => (g.tall[r] < 4 ? Math.exp(v - top) : 0));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}
