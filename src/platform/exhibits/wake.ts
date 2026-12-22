import type { RefObject } from 'react';

/** How awake an exhibit is. Read inside useFrame only. */
export interface Wake {
  /** 0 asleep … 1 fully awake, eased. */
  k: number;
  /** Seconds of its own running time; stands still while it is out of sight or motion is reduced. */
  t: number;
  /** Seconds since it woke up; frozen at a telling moment when motion is reduced. */
  since: number;
  /** Close enough to the front to be worth moving. */
  live: boolean;
}
export type WakeRef = RefObject<Wake>;
export interface ExhibitProps {
  readonly wake: WakeRef;
  /** Standing on the journey map at a quarter of its size, where print would be too small to read. */
  readonly mini?: boolean;
}
export const smooth = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
/** 0→1 between `a` and `b`, eased. */
export const ramp = (t: number, a: number, b: number): number => smooth((t - a) / (b - a));
