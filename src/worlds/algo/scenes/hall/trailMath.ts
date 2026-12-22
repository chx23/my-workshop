import * as THREE from 'three';
import type { LoopKind } from '../../engine/loops.ts';

/**
 * The flowchart as a railway. Two places stand on the near straight; a while loop puts the gate
 * first and the work second, a repeat loop the other way round. Everything else is the same rail.
 */
export type Stop = 'init' | 'test' | 'body' | 'end';
type P = readonly [number, number];

export const NEAR = 3.05;
export const FAR = 0.05;
export const SLOTS = [-2.9, 1.9] as const;
const LEFT = -4.4;
const RIGHT = 3.7;
export const START: P = [-6.5, NEAR];
export const END: P = [5.4, 3.95];

export const slotOf = (kind: LoopKind, stop: 'test' | 'body') => SLOTS[(kind === 'while') === (stop === 'test') ? 0 : 1];

const line = (...pts: P[]) => new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
function round(): THREE.CurvePath<THREE.Vector3> {
  const r = (NEAR - FAR) / 2;
  const mid = (NEAR + FAR) / 2;
  const arc = (x: number, a0: number, a1: number) => {
    const pts: P[] = [];
    for (let i = 0; i <= 14; i += 1) {
      const a = a0 + ((a1 - a0) * i) / 14;
      pts.push([x + Math.cos(a) * r, mid + Math.sin(a) * r]);
    }
    return line(...pts);
  };
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.LineCurve3(new THREE.Vector3(SLOTS[1], 0, NEAR), new THREE.Vector3(RIGHT, 0, NEAR)));
  path.add(arc(RIGHT, Math.PI / 2, -Math.PI / 2));
  path.add(new THREE.LineCurve3(new THREE.Vector3(RIGHT, 0, FAR), new THREE.Vector3(LEFT, 0, FAR)));
  path.add(arc(LEFT, -Math.PI / 2, (-Math.PI * 3) / 2));
  path.add(new THREE.LineCurve3(new THREE.Vector3(LEFT, 0, NEAR), new THREE.Vector3(SLOTS[0], 0, NEAR)));
  return path;
}
const straight = (a: P, b: P) => {
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.LineCurve3(new THREE.Vector3(a[0], 0, a[1]), new THREE.Vector3(b[0], 0, b[1])));
  return path;
};
const branch = (x: number) => {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const turn = Math.min(x + 2, END[0] - 1);
  path.add(line([x, NEAR], [x + 0.55, NEAR + 0.12], [(x + turn) / 2 + 0.2, (NEAR + END[1]) / 2], [turn - 0.4, END[1] - 0.12], [turn, END[1]]));
  path.add(new THREE.LineCurve3(new THREE.Vector3(turn, 0, END[1]), new THREE.Vector3(END[0], 0, END[1])));
  return path;
};

export type Leg = THREE.CurvePath<THREE.Vector3>;
export const LEGS = {
  enter: straight(START, [SLOTS[0], NEAR]),
  across: straight([SLOTS[0], NEAR], [SLOTS[1], NEAR]),
  round: round(),
  leave: { while: branch(SLOTS[0]), repeat: branch(SLOTS[1]) } as const,
} as const;

/** The rail a trolley takes from one stop to the next. */
export function legOf(kind: LoopKind, from: Stop, to: Stop): Leg {
  if (from === 'init') return LEGS.enter;
  if (to === 'end') return LEGS.leave[kind];
  return slotOf(kind, from as 'test' | 'body') === SLOTS[0] ? LEGS.across : LEGS.round;
}

/** How far along `leg` the point (x, z) lies, looking no further back than `floor`. */
export function alongLeg(leg: Leg, x: number, z: number, floor = 0): number {
  let best = floor;
  let d0 = Infinity;
  const p = new THREE.Vector3();
  for (let i = 0; i <= 80; i += 1) {
    const t = i / 80;
    // never jump over to the other side of the loop: only the stretch just ahead counts
    if (t < floor || t > floor + 0.3) continue;
    leg.getPointAt(t, p);
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < d0) [best, d0] = [t, d];
  }
  return best;
}
