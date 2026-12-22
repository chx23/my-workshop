/** Pure timing and path helpers for the hall, tested without a renderer. */
export type P3 = readonly [number, number, number];

/** The point at `t` (0…1, by length) of a polyline, written into `out`. */
export function alongPath(path: readonly P3[], t: number, out: { set(x: number, y: number, z: number): unknown }): void {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
  let left = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < path.length; i += 1) {
    const [a, b] = [path[i - 1], path[i]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (left <= d || i === path.length - 1) {
      const k = d === 0 ? 1 : Math.min(1, left / d);
      out.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
      return;
    }
    left -= d;
  }
}

/** The next position of a wheel that shows `digit` of `size`, reached the short way round from `from`. */
export function nearestTurn(from: number, digit: number, size: number): number {
  const d = (((digit - from) % size) + size) % size;
  return from + (d > size / 2 ? d - size : d);
}

/** How many of the marks (seconds, ascending) have passed at time `t`. */
export function marksPassed(marks: readonly number[], t: number): number {
  let n = 0;
  while (n < marks.length && t >= marks[n]) n += 1;
  return n;
}

/** Clockwise angle from the top of a ring that holds the numbers −half … half − 1. */
export const dialAngle = (v: number, half: number) => (v / half) * Math.PI;

/** First and last pip touched by a walk from `a` to `b`; numbers past ±half run on beyond ±pips/2. */
export function dialSpan(a: number, b: number, half: number, pips: number): [number, number] {
  const k = pips / (2 * half);
  return [Math.floor(Math.min(a, b) * k), Math.floor(Math.max(a, b) * k)];
}
