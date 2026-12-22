import * as THREE from 'three';
import { BOWL_MIN, BOWL_START, lineLoss, type WB } from '../../engine/descent.ts';

/**
 * The loss of the line fit, carved in stone. Height is proportional to the loss, so the basin is the
 * real surface: long in one direction, steep in the other.
 */
/** The ball starts on the lip: any setting worse than the first one lies outside. */
export const RIM_LOSS = lineLoss(BOWL_START) * 1.004;
export const DEPTH = 2.0;
export const FLOOR = 0.34;
const SCALE = 0.76;

/** Bench position over a setting of the line. The long axis of the basin runs along the bench. */
export const plan = (p: WB): readonly [number, number] => [-(p.b - BOWL_MIN.b) * SCALE, (p.w - BOWL_MIN.w) * SCALE];
export const heightAt = (p: WB): number => FLOOR + (lineLoss(p) / RIM_LOSS) * DEPTH;

/** Setting on the level line `loss`, in direction `a`. The loss is quadratic, so one probe scales it. */
export function levelPoint(a: number, loss: number): WB {
  const u = { w: BOWL_MIN.w + Math.cos(a), b: BOWL_MIN.b + Math.sin(a) };
  const k = Math.sqrt(loss / lineLoss(u));
  return { w: BOWL_MIN.w + Math.cos(a) * k, b: BOWL_MIN.b + Math.sin(a) * k };
}

const RINGS = 26;
const SIDES = 96;
/** Inside, lip and outside in one skin: [share of the rim ellipse, height]. */
const PROFILE: readonly (readonly [number, number])[] = [
  ...Array.from({ length: RINGS + 1 }, (_, i) => [i / RINGS, FLOOR + (i / RINGS) ** 2 * DEPTH] as const),
  [1.012, FLOOR + DEPTH + 0.05],
  [1.05, FLOOR + DEPTH + 0.08],
  [1.09, FLOOR + DEPTH + 0.05],
  [1.105, FLOOR + DEPTH - 0.04],
  [1.09, FLOOR + DEPTH - 0.3],
  [1.02, FLOOR + DEPTH - 0.85],
  [0.88, FLOOR + DEPTH - 1.4],
  [0.7, FLOOR + DEPTH - 1.8],
  [0.56, 0.16],
  [0.56, 0],
];

export function basinGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  PROFILE.forEach(([k, y]) => {
    for (let s = 0; s <= SIDES; s += 1) {
      const p = levelPoint((s / SIDES) * Math.PI * 2, RIM_LOSS * k * k);
      const [x, z] = k === 0 ? [0, 0] : plan(p);
      pos.push(x, y, z);
      uv.push(x * 0.14 + 0.5 + y * 0.05, z * 0.14 + 0.5 + y * 0.09);
    }
  });
  for (let r = 0; r < PROFILE.length - 1; r += 1)
    for (let s = 0; s < SIDES; s += 1) {
      const a = r * (SIDES + 1) + s;
      const b = a + SIDES + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Where a setting puts the ball: on the stone, or on the bench beyond the rim once the loss is past it. */
export function landing(p: WB): readonly [number, number, number] {
  const [x, z] = plan(p);
  const r = Math.sqrt(lineLoss(p) / RIM_LOSS);
  if (!(r > 1)) return [x, heightAt(p), z];
  // the settings run away without end; the ball stops at a fixed distance outside the wall
  const k = Math.min(1.9, Math.max(1.35, r)) / r;
  return [x * k, 0, z * k];
}

/** The ball between two settings: along the stone while both lie inside, through the air otherwise. */
export function rollAt(from: WB, to: WB, t: number): readonly [number, number, number] {
  const p = { w: from.w + (to.w - from.w) * t, b: from.b + (to.b - from.b) * t };
  if (lineLoss(from) <= RIM_LOSS && lineLoss(to) <= RIM_LOSS) return [plan(p)[0], heightAt(p), plan(p)[1]];
  const a = landing(from);
  const b = landing(to);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * 2.6, a[2] + (b[2] - a[2]) * t];
}
