import { Vector3 } from 'three';

export type Look = 'table' | 'shelf' | 'piece';
type Vec = readonly [number, number, number];
/** Seen from the visitor's chair; walked up to the shelf; holding one piece. */
const POSES: Readonly<Record<Look, { readonly eye: Vec; readonly target: Vec }>> = {
  table: { eye: [-9.2, 23.8, 31.2], target: [-5.6, 0.9, -1.7] },
  shelf: { eye: [-5.2, 13.6, 17.9], target: [-4.2, 5.75, -11] },
  piece: { eye: [-3.4, 8.9, 9.6], target: [-2.1, 6.9, -5.4] },
};
/** Narrow windows step back until the table fits between the words and the edge; upright ones have the words above, so the table moves to the middle. */
export function placeEye(look: Look, aspect: number, eye: Vector3, target: Vector3) {
  const pose = POSES[look];
  target.set(...pose.target);
  eye.set(...pose.eye).sub(target).multiplyScalar(Math.min(aspect < 1 ? 1.75 : 3, Math.max(1, 1.6 / Math.max(0.7, aspect)))).add(target);
  if (aspect < 1) {
    eye.x -= pose.target[0];
    target.x = 0;
  }
}
export function atlasView(look: Look, aspect: number) {
  const eye = new Vector3(), target = new Vector3();
  placeEye(look, aspect, eye, target);
  return { position: eye.toArray() as [number, number, number], target: target.toArray() as [number, number, number] };
}
