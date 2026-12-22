/**
 * Traveling salesman by brute force (Brookshear §12.5, course Ch11 p47).
 *
 * A tour starts and ends at city 0 and visits every other city once. A tour and its reverse have
 * the same length, so the distinct tours number (n−1)!/2 (n ≥ 3). The slide's count (n−1)! counts
 * each direction separately.
 */

export interface TspMap {
  readonly names: readonly string[];
  /** Symmetric distance matrix, 0 on the diagonal. */
  readonly dist: readonly (readonly number[])[];
}

/** Slide Ch11 p47: A–B 2, A–C 6, A–D 5, B–C 4, B–D 4, C–D 2. */
export const COURSE_MAP: TspMap = {
  names: ['A', 'B', 'C', 'D'],
  dist: [
    [0, 2, 6, 5],
    [2, 0, 4, 4],
    [6, 4, 0, 2],
    [5, 4, 2, 0],
  ],
};

/** Euclidean map from coordinates, distances rounded to one decimal. */
export function mapFromPoints(names: readonly string[], pts: readonly (readonly [number, number])[]): TspMap {
  const dist = pts.map((a) => pts.map((b) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * 10) / 10));
  return { names, dist };
}

export function factorial(n: number): bigint {
  let f = 1n;
  for (let i = 2; i <= n; i += 1) f *= BigInt(i);
  return f;
}

/** Distinct tours through n cities: (n−1)!/2 for n ≥ 3, 1 for n ≤ 2. */
export function countTours(n: number): bigint {
  return n < 3 ? 1n : factorial(n - 1) / 2n;
}

/** log10 of a positive bigint, accurate to ~1e-12 relative. */
export function log10Big(x: bigint): number {
  if (x <= 0n) return -Infinity;
  const s = x.toString();
  const head = Number(s.slice(0, 15));
  return Math.log10(head) + (s.length - Math.min(15, s.length));
}

/** "1.71×10^98" style text for big counts, rounded to two decimals; plain digits below 10^6. */
export function sciText(x: bigint): string {
  if (x < 1_000_000n) return x.toString();
  const e = x.toString().length - 1;
  const unit = 10n ** BigInt(e - 2);
  const hundredths = (x + unit / 2n) / unit;
  // 9.996 rounds up to ten, which is one power more
  return hundredths === 1000n ? `1.00×10^${e + 1}` : `${(Number(hundredths) / 100).toFixed(2)}×10^${e}`;
}

/** Checks that `tour` lists every city exactly once starting at 0 (the return home is implied). */
export function validTour(map: TspMap, tour: readonly number[]): boolean {
  const n = map.names.length;
  if (tour.length !== n || tour[0] !== 0) return false;
  const seen = new Set(tour);
  return seen.size === n && tour.every((c) => Number.isInteger(c) && c >= 0 && c < n);
}

/** Length of the closed tour (including the leg back to the start). */
export function tourLength(map: TspMap, tour: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < tour.length; i += 1) sum += map.dist[tour[i]][tour[(i + 1) % tour.length]];
  return Math.round(sum * 10) / 10;
}

/** Every distinct tour (one direction each), in lexicographic order of the middle cities. */
export function enumerateTours(n: number): number[][] {
  const out: number[][] = [];
  const rest = Array.from({ length: n - 1 }, (_, i) => i + 1);
  const permute = (prefix: number[], left: number[]) => {
    if (left.length === 0) {
      if (n < 3 || prefix[1] < prefix[prefix.length - 1]) out.push(prefix);
      return;
    }
    left.forEach((c, i) => permute([...prefix, c], [...left.slice(0, i), ...left.slice(i + 1)]));
  };
  permute([0], rest);
  return out;
}

export interface TspSolution {
  readonly best: readonly number[];
  readonly bestLength: number;
  readonly examined: number;
  readonly lengths: readonly number[];
}

/** Brute force: measure every distinct tour and keep the shortest. */
export function bruteForce(map: TspMap): TspSolution {
  const tours = enumerateTours(map.names.length);
  const lengths = tours.map((t) => tourLength(map, t));
  let bi = 0;
  lengths.forEach((l, i) => {
    if (l < lengths[bi]) bi = i;
  });
  return { best: tours[bi], bestLength: lengths[bi], examined: tours.length, lengths };
}

/** Same cities in the reverse direction, still starting at 0. */
export function reverseTour(tour: readonly number[]): number[] {
  return [tour[0], ...tour.slice(1).reverse()];
}

/** The NP side: checking one proposed tour against a budget is fast (linear in n). */
export function verifyWithinBudget(map: TspMap, tour: readonly number[], budget: number): boolean {
  return validTour(map, tour) && tourLength(map, tour) <= budget;
}

/** The most cities whose tours can all be measured in `seconds` at `perSecond` tours a second. */
export function citiesWithin(seconds: number, perSecond: number): number {
  const budget = Math.log10(seconds * perSecond);
  let n = 3;
  while (log10Big(countTours(n + 1)) <= budget) n += 1;
  return n;
}

/** log10 of the edge, in metres, of a cube stacked from 10^logCount boxes of `box` metres. */
export function pileEdgeLog(logCount: number, box = 0.1): number {
  return logCount / 3 + Math.log10(box);
}
