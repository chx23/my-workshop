import * as THREE from 'three';
import { GROWTH, steps, type GrowthId } from '../../engine/growth.ts';
import { N_MAX } from '../../levels/growthRuntime.ts';

/**
 * The relief of the growth functions, sawn from thin sheets like a surveyor's model. Along x: the
 * amount of data n. Across: one ridge for each function. Up: the number of steps, to one true
 * scale, so log n and n hardly leave the table. It is built in slices, one for every n, that the
 * machine lifts one after another.
 */
export const CELL = 0.262;
export const LANE = 1.0;
export const SHEET = 0.14;
export const CEILING = 4.48;
/** n² at the far end just reaches the ceiling. */
export const PER_STEP = CEILING / steps('n2', N_MAX);

/** From the front to the back: what grows faster stands behind what grows slower. */
export const LANES: readonly GrowthId[] = GROWTH.map((g) => g.id);
export const laneZ = (id: GrowthId) => (LANES.length / 2 - 0.5 - LANES.indexOf(id)) * LANE;
export const nX = (n: number) => (n - 0.5 - N_MAX / 2) * CELL;

/** Height of the ridge at n, cut off where the model ends. */
export const ridge = (id: GrowthId, n: number) => Math.min(CEILING, steps(id, n) * PER_STEP);
/** The first n whose step count no longer fits under the ceiling; null if all do. */
export function breaksAt(id: GrowthId): number | null {
  for (let n = 1; n <= N_MAX; n += 1) if (steps(id, n) * PER_STEP > CEILING + 1e-9) return n;
  return null;
}

/** Slope across a ridge: 1 on the crest, 0 at the foot. */
const slope = (z: number) => Math.cos((Math.PI * z) / LANE) ** 1.25;
/** Where the sheet of height h begins on the line z of a ridge (in n, possibly beyond the model). */
export function shore(id: GrowthId, h: number, z: number): number {
  const p = slope(z);
  if (p <= 1e-6) return Infinity;
  const want = h / p / PER_STEP;
  // both growing functions without a closed inverse are solved by halving
  let lo = 0.5;
  let hi = N_MAX + 1;
  if (h / p > CEILING || steps(id, hi) < want) return Infinity;
  if (steps(id, lo) >= want) return lo;
  for (let i = 0; i < 26; i += 1) {
    const mid = (lo + hi) / 2;
    if (steps(id, mid) >= want) hi = mid;
    else lo = mid;
  }
  return hi;
}

const ACROSS = 14;
export const LEVELS = Math.round(CEILING / SHEET);

/** One slice of all five ridges: tops of the sheets, their sawn edges, and the cut at n. */
export function sliceGeometry(n: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const n0 = n - 0.5, n1 = n + 0.5;
  const quad = (a: number[], b: number[], c: number[], d: number[], normal: readonly number[], v: readonly [number, number, number, number], u: number) => {
    const at = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i += 1) (nor.push(...normal), uv.push(u, v[i]));
    idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  const X = (m: number) => (Math.max(n0, Math.min(n1, m)) - 0.5 - N_MAX / 2) * CELL;
  for (const id of LANES) {
    const mid = laneZ(id);
    const zs = Array.from({ length: ACROSS + 1 }, (_, j) => (j / ACROSS - 0.5) * LANE);
    // how many sheets lie on the crest at the right edge: nothing higher can show in this slice
    const top = Math.min(LEVELS, Math.floor(ridge(id, n1) / SHEET + 1e-6));
    const shores = Array.from({ length: top + 2 }, (_, l) => zs.map((z) => (l === 0 ? n0 : l > top ? Infinity : shore(id, l * SHEET, z))));
    for (let j = 0; j < ACROSS; j += 1) {
      const za = mid + zs[j], zb = mid + zs[j + 1];
      for (let l = 0; l <= top; l += 1) {
        const [a, b] = [shores[l][j], shores[l][j + 1]];
        const [c, d] = [shores[l + 1][j], shores[l + 1][j + 1]];
        const y = l * SHEET;
        if (a >= n1 && b >= n1) break;
        const v = (l + 0.5) / LEVELS;
        if (!(c <= n0 && d <= n0)) quad([X(a), y, za], [X(b), y, zb], [X(d), y, zb], [X(c), y, za], [0, 1, 0], [v, v, v, v], 0.25);
        if (l > 0 && !(a <= n0 && b <= n0)) {
          const dx = X(b) - X(a), dz = zb - za;
          const s = Math.hypot(dx, dz) || 1;
          quad([X(a), y - SHEET, za], [X(b), y - SHEET, zb], [X(b), y, zb], [X(a), y, za], [-dz / s, 0, dx / s], [(l - 1) / LEVELS, (l - 1) / LEVELS, l / LEVELS, l / LEVELS], 0.75);
        }
      }
      const h = (z: number) => Math.floor((ridge(id, n1) * slope(z)) / SHEET + 1e-6) * SHEET;
      const [ha, hb] = [h(zs[j]), h(zs[j + 1])];
      if (ha > 0 || hb > 0) quad([X(n1), 0, zb], [X(n1), 0, za], [X(n1), ha, za], [X(n1), hb, zb], [1, 0, 0], [0, 0, ha / CEILING, hb / CEILING], 0.75);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
