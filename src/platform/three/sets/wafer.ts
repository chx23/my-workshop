import type { StageSet } from './types.ts';

/** The standard stage: a dark wafer in a silver studio. Values are the ones used since v6. */
export const waferSet: StageSet = {
  id: 'wafer',
  background: '#070816',
  fog: [28, 90],
  ambient: 0.16,
  sky: ['#c1d3ea', '#05060c', 0.35],
  sun: { at: [9, 16, 7], color: '#f3f7ff', intensity: 1.25, span: 24 },
  lamp: { at: [-10, 6, -8], color: '#ffbd80', intensity: 40, distance: 60 },
  env: {
    top: '#595d81',
    horizon: '#6f7986',
    bottom: '#191d30',
    intensity: 0.6,
    panels: [
      { size: [18, 18], color: '#ffffff', power: 2.2, at: [0, 16, 0] },
      { size: [5, 22], color: '#cfd6ff', power: 3.5, at: [17, 6, 4] },
      { size: [3, 18], color: '#a0deff', power: 2.4, at: [-17, 5, -2] },
      { size: [16, 3], color: '#c2cdda', power: 2, at: [0, 3, -18] },
      { size: [14, 1.2], color: '#f1ac59', power: 1.6, at: [0, 1.2, 18] },
    ],
  },
  stars: true,
};
