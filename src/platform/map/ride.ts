import { MathUtils, Vector3 } from 'three';
import { along, LENGTH, STATIONS, TERMINI } from './route.ts';

/** A place where the tram can stop: a station on the line, or the machine on a siding behind one. */
export interface Halt {
  readonly kind: 'stop' | 'app' | 'console';
  readonly id: string;
  /** Distance along the line. The last siding lies past the end of the rails. */
  readonly s: number;
  readonly at: Vector3;
  readonly leg: number;
}
/** Way between a station and its siding, and between two sidings of one station. */
const SIDING = 1.05;
export const HALTS: readonly Halt[] = STATIONS.flatMap((s): Halt[] => [
  { kind: 'stop', id: s.id, s: s.s, at: s.at, leg: s.leg },
  ...TERMINI.filter((t) => t.from === s.id).map((t, i): Halt => ({ kind: t.id === 'console' ? 'console' : 'app', id: t.id, s: s.s + SIDING * (i + 1), at: new Vector3(...t.at), leg: s.leg })),
]);
export const haltOf = (id: string): Halt => HALTS.find((h) => h.id === id)!;
const FIRST = HALTS[0].s, LAST = HALTS[HALTS.length - 1].s;
export const onLine = (s: number): number => Math.min(LAST, Math.max(FIRST, s));

export function nearest(s: number): Halt {
  return HALTS.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a));
}
/** Where a push along the line comes to rest: a small one already reaches the next halt. */
export function settle(s: number, way: number): Halt {
  if (!way) return nearest(s);
  const ahead = way > 0 ? HALTS.find((h) => h.s >= s - 0.3) : [...HALTS].reverse().find((h) => h.s <= s + 0.3);
  return ahead ?? nearest(s);
}
export function step(from: Halt, by: number): Halt {
  return HALTS[Math.min(HALTS.length - 1, Math.max(0, HALTS.indexOf(from) + by))];
}

/** The tram stops one length short of a station, and waits there while the visitor looks at the sidings. */
const TRAM_GAP = 1.05;
const KNOTS = HALTS.reduce<[number, number][]>((out, h) => [...out, [h.s, h.kind === 'stop' ? Math.max(0.2, h.s - TRAM_GAP) : out[out.length - 1][1]]], []);
export function tramAt(s: number): number {
  const i = KNOTS.findIndex(([at]) => at >= s);
  if (i <= 0) return KNOTS[i < 0 ? KNOTS.length - 1 : 0][1];
  const [a, b] = [KNOTS[i - 1], KNOTS[i]];
  return MathUtils.mapLinear(s, a[0], b[0], a[1], b[1]);
}

const way = new Vector3(), p = new Vector3();
/** Eye height of someone kneeling at the table, the halt right of the words. */
export function rideView(s: number, aspect: number, eye: Vector3, target: Vector3): void {
  along(Math.min(LENGTH, Math.max(0, s)), p, way);
  let near = 0;
  for (const h of HALTS) {
    if (h.kind === 'stop') continue;
    const k = MathUtils.smoothstep(1 - Math.abs(h.s - s) / SIDING, 0, 1);
    if (k <= 0) continue;
    p.lerp(h.at, k);
    near = Math.max(near, k);
  }
  const back = Math.min(2.2, Math.max(1, 1.6 / Math.max(0.6, aspect)));
  // upright windows have the words above, not beside
  const aside = aspect < 1 ? 0 : -1.35 * back;
  target.set(p.x + aside, p.y + 0.62 + near * 0.2, p.z - 0.5);
  eye.set(p.x + aside * 0.8, p.y + 0.62 + (2.35 + near * 0.75) * back, p.z + (6.5 + near * 0.6) * back);
}
