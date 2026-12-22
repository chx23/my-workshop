import type { V3 } from '../../../../platform/three/primitives.tsx';
import { courseQueue } from '../../engine/stackQueue.ts';
import { onPlane } from '../archive/plane.ts';

/** The queue's cells stand in a ring that leans towards the reader. Cell 0 is at the top, then clockwise. */
export const CELLS = courseQueue().cells.length;
export const RING = { x: 3.1, y: 2.14, z: -0.7, r: 2.72, tilt: 0.62 } as const;

export const cellAngle = (i: number): number => (i / CELLS) * Math.PI * 2;

export const cellAt = (i: number, off = 0.4, r: number = RING.r): V3 => onPlane(RING, Math.sin(cellAngle(i)) * r, off, -Math.cos(cellAngle(i)) * r);

/** Next angle of a hand that moves to `cell` the short way round, so that last → 0 does not spin back. */
export function turnTo(from: number, cell: number): number {
  const full = Math.PI * 2;
  let d = (cellAngle(cell) - from) % full;
  if (d > Math.PI) d -= full;
  if (d < -Math.PI) d += full;
  return from + d;
}

/** Where a ledger lies: on the pile, or on the trolley once its call is over. */
export const LEDGER = { w: 4.3, h: 0.54, d: 2.1 } as const;
export const PILE: V3 = [0.2, 0.34, -1.1];
export const TROLLEY: V3 = [5.2, 0.62, -3.9];
export const SUPPLY: V3 = [-4.35, 0.12, -0.5];
export const SMALL = 0.56;
export const pileAt = (depth: number): V3 => [PILE[0] + ((depth * 7) % 5) * 0.03 - 0.06, PILE[1] + depth * LEDGER.h, PILE[2] + ((depth * 3) % 4) * 0.03];
export const doneAt = (k: number): V3 => [TROLLEY[0], TROLLEY[1] + k * LEDGER.h * SMALL, TROLLEY[2]];

/** The runaway pile comes down: where ledger `i` is, `t` seconds after it tips. */
export function toppled(i: number, y0: number, t: number): { readonly at: V3; readonly turn: V3 } {
  const u = Math.max(0, t - i * 0.012);
  const a = i * 2.4;
  const speed = 1.2 + ((i * 37) % 11) * 0.24 + i * 0.05;
  const rest = 0.16 + ((i * 13) % 7) * 0.16 - y0;
  // everything lands behind the desk: more to the sides than to the front
  const land = Math.sqrt(Math.max(0, (y0 + 0.4) / 7));
  const k = Math.min(1, u / Math.max(0.3, land));
  return {
    at: [Math.cos(a) * speed * 1.7 * k, Math.max(rest, -7 * u * u), Math.sin(a) * speed * (Math.sin(a) > 0 ? 0.55 : 1) * k],
    turn: [Math.sin(a * 1.3) * 0.5 * k, a * 0.6 * k, Math.cos(a * 1.7) * 0.45 * k],
  };
}
