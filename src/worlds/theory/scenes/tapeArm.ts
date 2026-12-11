/**
 * Pure helpers for the T01 / sandbox tape machine: the read/write arm's two-bone IK and the
 * timing curves of the write etch and the pass show. No three.js here, so they are unit-testable.
 */

/** Joint angles for the arm. Each is a `rotation.x`: a bone along local +y rotated by θ points along (cos θ, sin θ) in the (y, z) plane. */
export interface ArmPose {
  readonly shoulder: number;
  readonly elbow: number;
  readonly wrist: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Two-bone IK in the arm's own (y up, z forward) plane, elbow raised. The stylus (length `ls`)
 * hangs off the wrist at the absolute angle `stylus`; its tip is placed at (`tipY`, `tipZ`)
 * relative to the shoulder. Targets out of reach are clamped to the nearest reachable point.
 */
export function solveArm(tipY: number, tipZ: number, l1: number, l2: number, ls: number, stylus: number): ArmPose {
  const wy = tipY - ls * Math.cos(stylus);
  const wz = tipZ - ls * Math.sin(stylus);
  const d = clamp(Math.hypot(wy, wz), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const base = Math.atan2(wz, wy);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const shoulder = base - a;
  const ey = l1 * Math.cos(shoulder);
  const ez = l1 * Math.sin(shoulder);
  const wyR = d * Math.cos(base);
  const wzR = d * Math.sin(base);
  const bone2 = Math.atan2(wzR - ez, wyR - ey);
  return { shoulder, elbow: bone2 - shoulder, wrist: stylus - bone2 };
}

/** Forward kinematics of `solveArm` (used by tests and handy for debugging). */
export function armTip(pose: ArmPose, l1: number, l2: number, ls: number): [number, number] {
  const a1 = pose.shoulder;
  const a2 = a1 + pose.elbow;
  const a3 = a2 + pose.wrist;
  return [l1 * Math.cos(a1) + l2 * Math.cos(a2) + ls * Math.cos(a3), l1 * Math.sin(a1) + l2 * Math.sin(a2) + ls * Math.sin(a3)];
}

/** Seconds after a step at which the stylus touches the cell and the new symbol appears. */
export const ETCH_AT = 0.14;
/** Seconds after a step at which the carriage and tape start gliding to the new head cell. */
export const GLIDE_AT = 0.2;

/** 0..1 dip of the stylus around the etch moment (down, touch, back up). */
export function etchDip(t: number): number {
  if (t < 0 || t > 0.34) return 0;
  return t < ETCH_AT ? t / ETCH_AT : Math.max(0, 1 - (t - ETCH_AT) / 0.2);
}

/** 0..1 afterglow of a freshly etched cell. */
export function etchGlow(t: number): number {
  if (t < ETCH_AT) return 0;
  return Math.exp(-(t - ETCH_AT) * 3.2);
}

/** Pass show: the tape lights one cell after another, left to right. */
export const PASS_CELL_GAP = 0.085;
export const PASS_RISE = 0.07;
export const PASS_FALL = 1.1;
/** Arm salute length (seconds). */
export const SALUTE_S = 1.5;

/** 0..1 glow of the `index`-th visible cell (from the left) `t` seconds into the pass show. */
export function passWave(t: number, index: number): number {
  const k = t - index * PASS_CELL_GAP;
  if (k < 0) return 0;
  if (k < PASS_RISE) return k / PASS_RISE;
  return Math.max(0, 1 - (k - PASS_RISE) / PASS_FALL);
}

/** When the salute starts: as the light reaches the right end of a tape of `cells` cells. */
export function saluteStart(cells: number): number {
  return Math.max(0, cells - 1) * PASS_CELL_GAP + 0.15;
}

/** 0..1 lift of the arm during the salute (smooth up, hold, down). */
export function saluteLift(t: number): number {
  if (t <= 0 || t >= SALUTE_S) return 0;
  const u = t / SALUTE_S;
  const s = Math.sin(Math.PI * Math.min(1, u * 1.6));
  return u < 0.3125 ? s : u < 0.7 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * ((u - 0.7) / 0.3));
}
