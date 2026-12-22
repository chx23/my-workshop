import type { V3 } from '../../../../platform/three/primitives.tsx';

/** A flat thing that leans towards the reader: its back edge is raised by `tilt` radians. */
export interface Leaning {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly tilt: number;
}
/** From the thing's own frame (x right, y off its surface, z towards the reader) to the bench. */
export function onPlane(p: Leaning, x: number, y: number, z: number): V3 {
  const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
  return [p.x + x, p.y + y * c - z * s, p.z + y * s + z * c];
}
