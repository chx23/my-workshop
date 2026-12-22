import type { V3 } from '../../../../platform/three/primitives.tsx';
import { onPlane } from '../archive/plane.ts';
import { PLACES } from './layout.ts';

/* ---------------- two belts and the junction ---------------- */

/** Surface height and depth of the two input belts, and where the record under the reading head stands. */
export const INPUT = [
  { y: 1.2, z: -1.75 },
  { y: 0.62, z: 1.25 },
] as const;
export const HEAD_X = 2.7;
export const PITCH = 1.42;
export const OVERHEAD = { y: 3.0, z: -5.9 } as const;
export const OUT_PITCH = 1.16;

/** A record of file `f`, `ahead` places from the head of its belt. */
export const inputAt = (f: 0 | 1, ahead: number): V3 => [HEAD_X - ahead * PITCH, INPUT[f].y + 0.4, INPUT[f].z];
/** The `k`-th place on the overhead belt, over station `place`. */
export const outputAt = (k: number, place: number): V3 => [PLACES[place] - 8.1 + k * OUT_PITCH, OVERHEAD.y + 0.4, OVERHEAD.z];
/** Over the rollers, up the slope, along the overhead belt. */
export const CLIMB: readonly V3[] = [
  [4.2, 1.35, -0.2],
  [5.25, 1.5, 0.4],
  [5.25, OVERHEAD.y + 0.5, OVERHEAD.z],
];

/** Places in the merged file where a record is smaller than one before it. */
export function misplaced(keys: readonly number[]): number[] {
  let top = -Infinity;
  return keys.flatMap((k, i) => {
    const bad = k < top;
    top = Math.max(top, k);
    return bad ? [i] : [];
  });
}

/* ---------------- the round table of buckets ---------------- */

export const RING = { x: PLACES[1] + 0.45, y: 1.62, z: -0.75, tilt: 0.3 } as const;
export const LABEL_R = 3.46;
export const MOUTH_R = 4.12;
const STEP = 0.55;
const REACH = 1.55;

/** Bucket 0 is at the back; the numbers run clockwise, as on a clock. */
export const bucketAngle = (k: number, n: number) => (k / n) * Math.PI * 2;
export const onRing = (angle: number, r: number, up: number): V3 => onPlane(RING, Math.sin(angle) * r, up, -Math.cos(angle) * r);
/** Record number `depth` of a bucket that holds `held`: long chains close up like fallen dominoes. */
export function chainAt(k: number, n: number, depth: number, held: number): V3 {
  const a = bucketAngle(k, n);
  // towards the reader there is less room before the desk
  const step = held > 1 ? Math.min(STEP, (REACH * (1 - 0.4 * Math.max(0, -Math.cos(a)))) / (held - 1)) : STEP;
  // seen from the front, records behind one another at the back have to stand higher
  return onRing(a, MOUTH_R + depth * step, 0.26 + depth * step * (0.05 + 0.24 * Math.cos(a)));
}
/** How far the hand turns for a key: it counts off the buckets one by one, round and round. */
export const windTo = (key: number, n: number) => (key / n) * Math.PI * 2;

/** The keys waiting at the left, three to a row. */
export const RACK = { x: PLACES[1] - 7.05, y: 1.72, z: -1.9 } as const;
export const waitingAt = (i: number): V3 => [RACK.x + ((i % 3) - 1) * 0.8, RACK.y + (1.5 - Math.floor(i / 3)) * 0.62, RACK.z + 0.16 - (1.5 - Math.floor(i / 3)) * 0.12];
/** Above the hub, where a key is divided. */
export const HUB: V3 = onRing(0, 0, 0.7);
