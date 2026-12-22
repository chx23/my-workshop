import type { StageSet } from '../three/sets/types.ts';
import { waferSet } from '../three/sets/wafer.ts';

/** The floor of the hall. The console stays at the origin, a little above it. */
export const TABLE_Y = -3.3;
/** Top of the plinths. */
export const PLINTH_Y = -2.1;

/** Museum at night: one warm key from the upper left, a low amber lamp, long strips that only polished edges catch. */
const env: StageSet['env'] = {
  top: '#171a22',
  horizon: '#20252e',
  bottom: '#0a0a0e',
  intensity: 0.62,
  panels: [
    { size: [9, 9], color: '#fff1dc', power: 5.2, at: [-7, 15, 6] },
    { size: [2.2, 20], color: '#cfe0ff', power: 5.2, at: [17, 6, 1] },
    { size: [1.6, 18], color: '#ffd9a8', power: 3.4, at: [-17, 5, -3] },
    { size: [22, 1.2], color: '#dfe9ff', power: 2.6, at: [0, 7, -17] },
    { size: [16, 1.1], color: '#ffc27d', power: 1.7, at: [0, 1.4, 18] },
  ],
};
/** High in front, a little to the left; every exhibit gets its share of it through a plate with holes (Hall.tsx). */
export const SUN = { at: [-9, 34, 9], look: [0, -1, -13] } as const;
export const hallSet: StageSet = {
  id: 'hall',
  background: '#05060c',
  fog: [54, 128],
  exposure: 1.06,
  ambient: 0.05,
  sky: ['#c9d6ea', '#1a120a', 0.16],
  sun: { ...SUN, color: '#ffeed6', intensity: 4.1, span: 33 },
  lamp: { at: [7.5, 3.4, 6], color: '#ffb469', intensity: 46, distance: 20 },
  env,
};

/** The console's six layers keep the wafer stage; its one lamp rides down with the visitor. */
export const depthSets: readonly StageSet[] = Array.from({ length: 6 }, (_, level) => ({
  ...waferSet,
  id: 'wafer',
  sun: { ...waferSet.sun, intensity: 1.7 },
  lamp: { at: [5.4, level * -2.45 + 5, -3.4], color: '#ffc886', intensity: 84, distance: 17 },
}));
