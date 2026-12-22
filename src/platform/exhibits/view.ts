import * as THREE from 'three';
import { EXHIBITS } from './catalog.ts';
import { PLINTH_Y } from './hallSet.ts';

/** The console leans towards the visitor in the hall, and lies flat once the visitor dives in. */
export const LEAN = 0.37;
export const LIFT = 0.3;

/** Direction from the exhibit to the camera: azimuth and height in radians. */
const angle = (az: number, el: number) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
export const VIEWS = EXHIBITS.map((e, i) => ({
  dir: i === 0 ? angle(-0.22, 0.55) : angle(i % 2 ? -0.24 : -0.18, 0.33),
  heart: new THREE.Vector3(e.heart[0], i === 0 ? LIFT + e.heart[1] : PLINTH_Y + e.heart[1], e.heart[2]),
  range: e.range,
  drop: i === 0 ? 1.1 : 1.35,
}));
export const heartOf = (i: number): [number, number, number] => VIEWS[i].heart.toArray();

const UP = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3();
/** The exhibit stands two thirds across; the words have the left third. */
export function pose(i: number, aspect: number, lift: number, eye: THREE.Vector3, target: THREE.Vector3) {
  const v = VIEWS[i];
  const range = v.range * (aspect < 1.45 ? 1.45 / Math.max(0.94, aspect) : 1);
  eye.copy(v.dir);
  if (lift) eye.applyAxisAngle(right.crossVectors(UP, v.dir).normalize(), -lift);
  right.crossVectors(UP, eye).normalize();
  const side = aspect < 1.1 ? 0 : 0.325 * range * 0.3839 * aspect;
  target.copy(v.heart).addScaledVector(right, -side);
  target.y -= v.drop;
  eye.multiplyScalar(range).add(target);
}
export function homeView(i: number, aspect: number): { position: [number, number, number]; target: [number, number, number] } {
  const eye = new THREE.Vector3(), target = new THREE.Vector3();
  pose(i, aspect, 0, eye, target);
  return { position: eye.toArray(), target: target.toArray() };
}
