/** Two-link arm on a turning base, with a tool that always hangs straight down. */
export const REACH = { shoulder: 1.75, upper: 3.7, fore: 3.5, tool: 1.05 } as const;

export interface Joints {
  /** Turn of the base; 0 looks along +z. */
  readonly yaw: number;
  /** Angle of the upper arm above the horizontal. */
  readonly shoulder: number;
  /** Angle of the forearm above the horizontal. */
  readonly elbow: number;
}

/** Joint angles that put the fingertip at (x, y, z), measured from the foot of the base. */
export function joints(x: number, y: number, z: number): Joints {
  const { upper: a, fore: b } = REACH;
  const r = Math.max(0.35, Math.hypot(x, z));
  const h = y + REACH.tool - REACH.shoulder;
  // out of reach: stretch towards the point, never snap
  const d = Math.min(a + b - 0.02, Math.max(Math.abs(a - b) + 0.02, Math.hypot(r, h)));
  const lift = Math.atan2(h, r);
  const shoulder = lift + Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  const wy = d * Math.sin(lift), wr = d * Math.cos(lift);
  return { yaw: Math.atan2(x, z), shoulder, elbow: Math.atan2(wy - a * Math.sin(shoulder), wr - a * Math.cos(shoulder)) };
}

/** Where the fingertip ends up for these angles: the check on the sum above. */
export function reachOf(j: Joints): [number, number, number] {
  const r = REACH.upper * Math.cos(j.shoulder) + REACH.fore * Math.cos(j.elbow);
  return [r * Math.sin(j.yaw), REACH.shoulder + REACH.upper * Math.sin(j.shoulder) + REACH.fore * Math.sin(j.elbow) - REACH.tool, r * Math.cos(j.yaw)];
}
