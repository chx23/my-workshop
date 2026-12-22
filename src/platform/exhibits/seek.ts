/** The open hard disk as plain geometry and plain scheduling. */
export const PLATTER = 1.94;
export const HUB: readonly [number, number] = [0, 0.86];
export const PIVOT: readonly [number, number] = [1.42, -1.86];
export const ARM = 2.62;
export const TRACKS = 12;
export const trackRadius = (t: number): number => 0.74 + (t / (TRACKS - 1)) * 1.08;

/** The waiting requests, by track, in the order they came. */
export const QUEUE = [3, 10, 1, 8, 5, 11, 2, 7] as const;
/** One sweep outwards and one back serves every request without swinging to and fro. */
export function sweep(queue: readonly number[], from: number): number[] {
  const up = queue.filter((t) => t >= from).sort((a, b) => a - b);
  const down = queue.filter((t) => t < from).sort((a, b) => b - a);
  return [...up, ...down];
}
/** Tracks crossed in all. */
export const travel = (order: readonly number[], from: number): number => order.reduce((s, t, i) => s + Math.abs(t - (i ? order[i - 1] : from)), 0);

const D = Math.hypot(HUB[0] - PIVOT[0], HUB[1] - PIVOT[1]);
const TO_HUB = Math.atan2(HUB[1] - PIVOT[1], HUB[0] - PIVOT[0]);
/** Angle of the arm that puts its head on a radius: the triangle of hub, pivot and head. */
export function armAngle(radius: number): number {
  return TO_HUB - Math.acos((D * D + ARM * ARM - radius * radius) / (2 * D * ARM));
}
