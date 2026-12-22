import * as THREE from 'three';
import { pixelAt } from '../console/pixels.ts';
import { placeOf } from './arc.ts';
import { EXHIBITS } from './catalog.ts';
import { PLINTH_Y } from './hallSet.ts';

/** The console leans towards the visitor in the hall, and lies flat once the visitor dives in. */
export const LEAN = 0.37;
export const LIFT = 0.3;

/** Half the picture's height at distance 1 (the stage lens is 42° high). */
const HALF = Math.tan((21 * Math.PI) / 180);
const UP = new THREE.Vector3(0, 1, 0);

/** Direction from the exhibit to the camera: azimuth and height in radians. */
const angle = (az: number, el: number) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
/** Looking straight down on the leaning screen. */
const OVER = new THREE.Vector3(0, Math.cos(LEAN), Math.sin(LEAN));

/** The whole hall. */
const WIDE = { dir: angle(0, 0.26), target: new THREE.Vector3(0, 2.2, -11), range: 52 };
export const VIEWS = EXHIBITS.map((e, i) => {
  const at = placeOf(i);
  return {
    dir: i === 0 ? angle(-0.22, 0.55) : angle(i === 2 ? 0.1 : i % 2 ? -0.24 : -0.18, 0.33).applyAxisAngle(UP, at.yaw),
    heart: new THREE.Vector3(at.x, i === 0 ? LIFT + e.heart[1] : PLINTH_Y + e.heart[1], at.z),
    range: e.range,
    drop: i === 0 ? 1.1 : 1.35,
  };
});
export const heartOf = (i: number): [number, number, number] => VIEWS[i].heart.toArray();

/** A point of the leaning console, given on the console lying flat. */
export const onConsole = (x: number, y: number, z: number, out = new THREE.Vector3()) =>
  out.set(x, y * Math.cos(LEAN) - z * Math.sin(LEAN) + LIFT, y * Math.sin(LEAN) + z * Math.cos(LEAN));
/** Height of the lit cells inside the console. */
export const SCREEN_Y = 0.99;

const right = new THREE.Vector3();
/** 0 is the whole hall, everything in its middle. At an application, the machine stands two thirds across and the words have the left third. */
export function pose(i: number, aspect: number, lift: number, eye: THREE.Vector3, target: THREE.Vector3) {
  if (i === 0) {
    eye.copy(WIDE.dir);
    if (lift) eye.applyAxisAngle(right.set(1, 0, 0), -lift * 0.6);
    // a narrower window steps back until the arc fits
    eye.multiplyScalar(WIDE.range * Math.max(1, 1.52 / Math.max(0.94, aspect)));
    target.copy(WIDE.target);
    eye.add(target);
    return;
  }
  const v = VIEWS[i];
  const range = v.range * (aspect < 1.45 ? 1.45 / Math.max(0.94, aspect) : 1);
  eye.copy(v.dir);
  if (lift) eye.applyAxisAngle(right.crossVectors(UP, v.dir).normalize(), -lift);
  right.crossVectors(UP, eye).normalize();
  const side = aspect < 1.1 ? 0 : 0.325 * range * HALF * aspect;
  target.copy(v.heart).addScaledVector(right, -side);
  target.y -= v.drop;
  eye.multiplyScalar(range).add(target);
}
export function homeView(i: number, aspect: number): { position: [number, number, number]; target: [number, number, number] } {
  const eye = new THREE.Vector3(), target = new THREE.Vector3();
  pose(i, aspect, 0, eye, target);
  return { position: eye.toArray(), target: target.toArray() };
}

const PIXEL_RANGE = 7;
const CONSOLE_RANGE = 24;
const from = new THREE.Vector3(), dir = new THREE.Vector3(), wide = new THREE.Vector3();
/** The opening shot: `k` 0 fills nothing but one pixel, 1 shows the console, 2 the whole hall. */
export function openingPose(k: number, pixel: number, aspect: number, eye: THREE.Vector3, target: THREE.Vector3) {
  const near = Math.min(1, k), far = Math.max(0, k - 1);
  const [x, , z] = pixelAt(pixel, 0);
  onConsole(x, SCREEN_Y, z, from).lerp(VIEWS[0].heart, near);
  pose(0, aspect, 0, wide, target);
  wide.sub(target);
  const range = Math.exp(THREE.MathUtils.lerp(Math.log(PIXEL_RANGE) + (Math.log(CONSOLE_RANGE) - Math.log(PIXEL_RANGE)) * near, Math.log(wide.length()), far));
  dir.copy(OVER).lerp(wide.normalize(), far).normalize();
  target.lerpVectors(from, target.clone(), far);
  eye.copy(target).addScaledVector(dir, range);
}
/** How many pixels of the picture one cell of the screen covers from the first shot's place. */
export const pixelOnScreen = (height: number, cell: number) => (cell / (2 * HALF * PIXEL_RANGE)) * height;
