import { CatmullRomCurve3, Vector3 } from 'three';
import { LEGS } from '../journeys.ts';

/**
 * The journey as a railway over a contour model: one line from the front of the table to the summit
 * at the back. Everything here is plain geometry, so the page and its tests agree on every station.
 */
export const SHEET = 0.3;
export const TABLE = { w: 29.4, d: 16 } as const;
/** Rail above the sheet it runs on. */
const BED = 0.2;
const level = (sheets: number) => sheets * SHEET + BED;
const A = level(1), B = level(4), C = level(7), D = level(10);

type Way = readonly [x: number, y: number, z: number, station?: string];
const WAY: readonly Way[] = [
  [-13.2, A, 5.9],
  [-11.7, A, 5.55, 'D01'], [-8.8, A, 5.0, 'D04'],
  [-5.6, A, 5.5, 'L01'], [-2.9, A, 5.0, 'L04'], [-0.2, A, 5.45, 'L06'], [2.5, A, 5.0, 'L10'], [5.2, A, 5.45, 'V01'], [7.9, A, 5.0, 'R01'], [10.6, A + 0.05, 4.7, 'R04'],
  [12.7, A + 0.45, 3.0],
  [10.2, B, 1.5, 'R06'], [7.5, B, 1.1, 'C01'], [4.9, B, 1.5, 'C02'], [2.3, B, 1.1, 'C04'], [-0.3, B, 1.35, 'O01'], [-2.9, B, 0.95, 'O03'], [-5.5, B, 1.0, 'O05'],
  [-8.3, B + 0.4, -0.9],
  [-6.6, C, -3.0, 'A01'], [-3.9, C, -3.5, 'A04'], [-1.2, C, -3.05, 'DS01'], [1.5, C, -3.5, 'FS01'],
  [4.3, C, -3.05, 'I01'], [7.0, C, -3.5, 'N01'], [9.7, C, -3.2, 'N05'],
  [12.3, C + 0.4, -4.7],
  [10.3, D, -6.15, 'T01'], [7.3, D, -5.9, 'T04'],
];

export interface Station {
  readonly id: string;
  /** Distance along the line. */
  readonly s: number;
  /** Its platform, just behind the rails. */
  readonly at: Vector3;
  readonly leg: number;
}
const PER = 40;
/** From the middle of the track to the middle of a platform. */
export const PLATFORM = 0.92;
const curve = new CatmullRomCurve3(WAY.map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal');
/** The line as closely spaced points with the distance travelled at each. */
export const LINE: readonly { readonly p: Vector3; readonly s: number }[] = (() => {
  const n = (WAY.length - 1) * PER;
  const out: { p: Vector3; s: number }[] = [];
  let s = 0;
  for (let i = 0; i <= n; i += 1) {
    const p = curve.getPoint(i / n);
    if (i) s += p.distanceTo(out[i - 1].p);
    out.push({ p, s });
  }
  return out;
})();
export const LENGTH = LINE[LINE.length - 1].s;
export const STATIONS: readonly Station[] = WAY.flatMap(([, , , id], i) =>
  id ? [{ id, s: LINE[i * PER].s, at: LINE[i * PER].p.clone().add(new Vector3(0, 0, -PLATFORM)), leg: LEGS.findIndex((l) => l.chapters.includes(id)) }] : []
);
export const STATION_BY_ID: Readonly<Record<string, Station>> = Object.fromEntries(STATIONS.map((s) => [s.id, s]));

/** Point and heading at a distance along the line. */
export function along(s: number, at: Vector3, heading: Vector3): void {
  let lo = 0, hi = LINE.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (LINE[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = LINE[lo], b = LINE[hi];
  at.lerpVectors(a.p, b.p, Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s))));
  heading.subVectors(b.p, a.p).normalize();
}

/** Where each leg ends: an application on its own siding, or the console after leg two. Their feet, 1.3 across the radius, clear every platform and rail. */
export interface Terminus {
  readonly id: string;
  readonly from: string;
  readonly at: readonly [number, number, number];
}
export const TERMINI: readonly Terminus[] = [
  { id: 'sound', from: 'D04', at: [-11.0, 1.05, 2.75] },
  { id: 'video', from: 'D04', at: [-7.6, 1.05, 2.25] },
  { id: 'console', from: 'R06', at: [12.93, 1.55, -0.97] },
  { id: 'boot', from: 'O05', at: [-11.1, 1.75, -1.0] },
  { id: 'disk', from: 'FS01', at: [2.0, 1.95, -1.83] },
  { id: 'arm', from: 'N05', at: [7.45, 1.95, -1.85] },
  { id: 'tree', from: 'N05', at: [10.2, 1.95, -1.45] },
  { id: 'lock', from: 'T04', at: [3.95, 3.05, -6.15] },
];

const wave = (x: number, k: number) => 0.34 * Math.sin(x * 0.55 + k * 0.9) + 0.22 * Math.sin(x * 0.23 + k * 2.1);
const FRONT = [7.25, 3.55, 3.05, 2.6, -0.62, -1.1, -1.55, -4.45, -4.7, -4.95];
const ease = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const BACK = -TABLE.d / 2 + 0.7, SIDE = TABLE.w / 2 - 0.75;
/** Front edge of sheet `k` (0 is the lowest). The three top sheets only cover the summit on the right. */
export function front(k: number, x: number): number {
  const z = FRONT[k] + (k ? wave(x, k) : 0.06 * Math.sin(x * 0.4));
  return k < 7 ? z : BACK + (z - BACK) * ease(x, 0.4 + (k - 7) * 0.5, 3.4 + (k - 7) * 0.5);
}
/** Outline of a sheet, counter-clockwise seen from above, in (x, −z). */
export function outline(k: number): [number, number][] {
  const inset = k * 0.1;
  const x0 = k < 7 ? -SIDE + inset : 0.4 + (k - 7) * 0.5, x1 = SIDE - inset;
  const pts: [number, number][] = [];
  const n = 90;
  const round = 0.7;
  for (let i = 0; i <= n; i += 1) {
    const x = x0 + ((x1 - x0) * i) / n;
    // corners are sawn round
    const corner = Math.max(0, round - (x - x0), round - (x1 - x)) / round;
    pts.push([x, -(front(k, x) - round * (1 - Math.sqrt(Math.max(0, 1 - corner * corner))))]);
  }
  pts.push([x1, -BACK], [x0, -BACK]);
  return pts;
}
/** Lone hills behind the first leg: only scenery, they balance the summit. */
export const HILLS = [
  { x: -11.3, z: -5.1, r: [2.5, 2.0, 1.55, 1.1, 0.65], from: 7 },
  { x: -7.4, z: -6.3, r: [1.5, 1.0, 0.55], from: 7 },
] as const;
export function hillOutline(h: (typeof HILLS)[number], i: number): [number, number][] {
  return Array.from({ length: 48 }, (_, k) => {
    const a = (k / 48) * Math.PI * 2;
    const r = h.r[i] * (1 + 0.1 * Math.sin(a * 3 + i * 0.7) + 0.07 * Math.sin(a * 5 + 1));
    return [h.x + 0.12 * i + r * Math.cos(a) * 1.15, -h.z + r * Math.sin(a) * 0.86] as [number, number];
  });
}
/** Height of the ground, for piers and posts. */
export function ground(x: number, z: number): number {
  let sheets = 0;
  for (let k = 0; k < FRONT.length; k += 1) if (z < front(k, x) && (k < 7 || x > 0.4 + (k - 7) * 0.5)) sheets = k + 1;
  return sheets * SHEET;
}
