import type { StageSet } from '../../../../platform/three/sets/types.ts';

/** One lighting plan for the whole computer hall: cool ceiling tubes in rows, a warm desk lamp far right. */
const env: StageSet['env'] = {
  top: '#39424a',
  horizon: '#4d5658',
  bottom: '#15191a',
  intensity: 0.7,
  panels: [
    { size: [22, 1.5], color: '#f3f7ff', power: 5.2, at: [0, 14, 7] },
    { size: [22, 1.5], color: '#f3f7ff', power: 4.4, at: [0, 14, 1] },
    { size: [22, 1.5], color: '#e6efff', power: 3, at: [0, 14, -6] },
    { size: [5, 13], color: '#cfe0ff', power: 4.6, at: [-17, 6, 7] },
    { size: [3, 10], color: '#ffc98a', power: 3.4, at: [17, 5, 5] },
    { size: [16, 1.2], color: '#fff0d8', power: 1.7, at: [0, 2, 18] },
  ],
};

/** The room as seen from the place at `x`. Only the lights move along the row. */
export const hallSet = (id: string, x: number, span = 13): StageSet => ({
  id,
  background: '#0e1213',
  fog: [30, 92],
  exposure: 1.06,
  ambient: 0.16,
  sky: ['#e2ecf6', '#141614', 0.5],
  sun: { at: [x - 7.5, 15, 15], look: [x + 0.5, 3.4, 0.6], color: '#f6f3ea', intensity: 2.2, span },
  lamp: { at: [x + 14, 9, 8], color: '#ffbf85', intensity: 95, distance: 40 },
  env,
  occlusion: { radius: 0.75, intensity: 2.5 },
});
