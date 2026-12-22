import type { HuffTree } from '../../engine/compression.ts';
import type { AccessRun } from '../../engine/storage.ts';

/** Where things hang, stand and travel in the darkroom. Free of React and three, so it can be tested. */

type P3 = readonly [number, number, number];

/* ---------------- the printing console ---------------- */

/** The four-sided drum: where its axle is, how wide and deep a side is, and how far it leans back. */
export const DRUM = { at: [0.25, 0.3, 1.9], width: 11.1, side: 2.98, lean: 0.66 } as const;
/** Bit keys stand in the groups the type case reads: one, three, four. */
export const keyX = (bit: number) => -3.6 + (7 - bit) * 0.93 + (bit < 7 ? 0.2 : 0) + (bit < 4 ? 0.2 : 0);
export const SLOT = { y: -0.62, step: 0.54 } as const;
export const bayX = (i: number) => -4.2 + i * 2.34;
export const slotX = (n: number) => (n - 2.5) * SLOT.step;
export const LAMP = { x: 0.9, length: 4.6 } as const;
export const lampY = (i: number) => 0.52 - i * 0.68;
export const WHEEL = { count: 7, x: -2.72, y: -0.3, step: 0.74, tab: 0.72 } as const;
export const wheelX = (i: number) => WHEEL.x + (i - (WHEEL.count - 1) / 2) * WHEEL.step;

/** A point on the side facing the player, `lift` above its surface, seen from the middle of the station. */
export function onDrum(x: number, y: number, lift = 0.2): P3 {
  const z = DRUM.side / 2 + lift;
  const [c, s] = [Math.cos(DRUM.lean), Math.sin(DRUM.lean)];
  return [DRUM.at[0] + x, DRUM.at[1] + y * c + z * s, DRUM.at[2] - y * s + z * c];
}

/** Where controls stand on the shelf of the viewing desk. */
export const SHELF = { y: 0.55, z: 1.6 } as const;
export const DESK_AT = [0, 0, 3] as const;
/** Controls on the shelf, from left to right. */
export const CONTROL = { undo: 2.7, reset: 4.9, crank: 4.6, rate: { x: -1.85, length: 7.4 }, less: 2.55, more: 3.5, send: 5.1 } as const;
export const onShelf = (x: number): P3 => [DESK_AT[0] + x, SHELF.y + 0.12, DESK_AT[2] + SHELF.z];

/** Clips of the five test strips on the rail, seen from the rail. */
export const stripAt = (i: number): P3 => [0.55 + i * 1.18, -0.72, 0.1];

/* ---------------- the hanging forest ---------------- */

export interface HungNode {
  readonly id: number;
  readonly tree: HuffTree;
  /** The eye it hangs by. */
  readonly x: number;
  readonly y: number;
  readonly parent: number | null;
  /** Bit on the arm it hangs from. */
  readonly bit: '0' | '1' | null;
  readonly children: readonly [number, number] | null;
}

export const HANG = {
  /** From the beam to the eye of a weightless scale, and how much further the whole weight pulls it. */
  drop: 1.05,
  sink: 1.05,
  string: 0.46,
  /** Slope of an arm when everything hangs on one side. */
  tilt: 0.16,
  width: 9.8,
  slot: 2.55,
} as const;

const depthOf = (t: HuffTree): number => (t.kind === 'leaf' ? 0 : 1 + Math.max(depthOf(t.left), depthOf(t.right)));
export const leafCount = (t: HuffTree): number => (t.kind === 'leaf' ? 1 : leafCount(t.left) + leafCount(t.right));

/**
 * Every root hangs from its own spring scale and pulls it down by its weight, so the lightest
 * ones hang highest. Under a joined pair the arm leans towards the heavier side.
 */
export function hangForest(roots: readonly HuffTree[]): HungNode[] {
  const total = roots.reduce((n, r) => n + r.weight, 0);
  const leaves = roots.reduce((n, r) => n + leafCount(r), 0);
  const slot = Math.min(HANG.slot, HANG.width / Math.max(1, leaves - 1));
  // a chain of four arms would reach down to the desk: hang it on shorter strings
  const short = Math.min(1, (3 / Math.max(1, ...roots.map(depthOf))) ** 1.6);
  const place = new Map<number, number>();
  let next = 0;
  const columns = (t: HuffTree): number => {
    const x = t.kind === 'leaf' ? (next++ - (leaves - 1) / 2) * slot : (columns(t.left) + columns(t.right)) / 2;
    place.set(t.id, x);
    return x;
  };
  roots.forEach(columns);
  const out: HungNode[] = [];
  const hang = (t: HuffTree, y: number, parent: number | null, bit: '0' | '1' | null) => {
    const x = place.get(t.id)!;
    out.push({ id: t.id, tree: t, x, y, parent, bit, children: t.kind === 'node' ? [t.left.id, t.right.id] : null });
    if (t.kind === 'leaf') return;
    const lean = (HANG.tilt * short * (t.left.weight - t.right.weight)) / t.weight;
    for (const [side, b] of [[t.left, '0'], [t.right, '1']] as const) hang(side, y + lean * (place.get(side.id)! - x) - HANG.string * short, t.id, b);
  };
  for (const r of roots) hang(r, -HANG.drop - (HANG.sink * r.weight) / total, null, null);
  return out;
}

/* ---------------- the storage building ---------------- */

export const FLOOR = { height: 1.06, base: 1.74, right: 1.3, min: 3.3, max: 7.7, count: 5 } as const;

/** The building stands back from the desk; the lift shaft and the waiting line are to its right. */
export const BUILDING_Z = -1.5;
export const SHAFT = { x: FLOOR.right + 0.78, top: FLOOR.base + FLOOR.count * FLOOR.height } as const;
export const SIDE_X = 4.78;

/** Middle of a floor; 0 is the top one. */
export const floorY = (index: number) => FLOOR.base + (FLOOR.count - 1 - index + 0.5) * FLOOR.height;
export const floorAt = (y: number) => Math.max(0, Math.min(FLOOR.count - 1, Math.round(FLOOR.count - 0.5 - (y - FLOOR.base) / FLOOR.height)));

/** Width on a log scale: 1 KB is the narrowest floor, 8 TB the widest. */
export function floorWidth(bytes: number, smallest: number, largest: number): number {
  return FLOOR.min + ((FLOOR.max - FLOOR.min) * Math.log2(bytes / smallest)) / Math.log2(largest / smallest);
}

/** The neighbour swaps that carry one floor to another place while the rest keep their order. */
export function swapsBetween(from: number, to: number): number[] {
  return from <= to ? Array.from({ length: to - from }, (_, k) => from + k) : Array.from({ length: from - to }, (_, k) => from - 1 - k);
}

/** The order seen while a floor is held over another place. */
export function moved<T>(order: readonly T[], from: number, to: number): T[] {
  const out = [...order];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/* ---------------- the hundred requests ---------------- */

/** Playback speed. The same for every hit rate, otherwise a slow queue would not look slow. */
export const NS_PER_SECOND = 420;

export interface RunMoment {
  /** Requests that are already back. */
  done: number;
  /** 0…1 through the current one. */
  progress: number;
}

/** What a run looks like after `ns` of simulated time. Asked for every frame, so it can fill an object it is given. */
export function momentAt(run: AccessRun, ns: number, out: RunMoment = { done: 0, progress: 0 }): RunMoment {
  const { accesses, totalNs } = run;
  if (ns >= totalNs) {
    out.done = accesses.length;
    out.progress = 0;
    return out;
  }
  let lo = 0;
  let hi = accesses.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (accesses[mid].startNs <= ns) lo = mid;
    else hi = mid - 1;
  }
  out.done = lo;
  out.progress = (ns - accesses[lo].startNs) / accesses[lo].ns;
  return out;
}

/** Down and up the shaft: 0 at the CPU, 1 at the floor that answers, with a stop there. */
export function tripDepth(progress: number): number {
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return progress < 0.4 ? smooth(progress / 0.4) : progress < 0.6 ? 1 : smooth((1 - progress) / 0.4);
}

const RACK = { columns: 10, gap: 0.37, row: 0.46 } as const;
/** Place `i` from the head of the waiting line: a rail that runs to and fro down the rack. */
export function queuePoint(i: number, out: [number, number] = [0, 0]): readonly [number, number] {
  const row = Math.floor(i / RACK.columns);
  const t = i - row * RACK.columns;
  const last = RACK.columns - 1;
  const along = Math.min(t, last);
  // the last step of a row is the bend down to the next one
  out[0] = (row % 2 ? last - along : along) * RACK.gap;
  out[1] = -(row + Math.max(0, t - last)) * RACK.row;
  return out;
}

/* ---------------- things carried from one machine to the next ---------------- */

/** Point at share `t` of the way along a polyline, easing in and out. */
export function alongPath(path: readonly P3[], t: number): P3 {
  const k = Math.min(1, Math.max(0, t));
  const legs = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2]));
  let left = k * k * (3 - 2 * k) * legs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < legs.length; i += 1) {
    if (left <= legs[i] || i === legs.length - 1) {
      const s = legs[i] === 0 ? 1 : Math.min(1, left / legs[i]);
      return [0, 1, 2].map((a) => path[i][a] + (path[i + 1][a] - path[i][a]) * s) as unknown as P3;
    }
    left -= legs[i];
  }
  return path[0];
}

/** The time ruler: every mark is ten times the one before. */
export const RULER = { from: 0.1, decades: 8, length: 11.6 } as const;
export const rulerX = (ns: number): number => (Math.log10(ns / RULER.from) / RULER.decades - 0.5) * RULER.length;
