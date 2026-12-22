import { afternoon } from '../archive/light.ts';

/** The stairwell: two bays of the same shaft, a stair climbing round each. */
export const PLACES = [0, 27] as const;
export const DESK = [0.8, 0.64, 6.7] as const;
export const FLOOR = { x0: -16, x1: 44, z0: -13, z1: 8.4 } as const;

const at = (place: number, x: number, y: number, z: number) => [PLACES[place] + x, y, z] as const;

export const WELL_CAMERAS = [
  { position: at(0, 1.9, 8.2, 17.4), target: at(0, 1.9, 1.0, 1.4) },
  { position: at(1, 1.9, 8.4, 17.4), target: at(1, 1.9, 1.0, 1.4) },
] as const;
export const WELL_CLOSING = { position: at(1, 1.9, 6.2, 17.0), target: at(1, 2.1, 2.7, -1.6) } as const;
export const WELL_KEEPSAKES = {
  arrive: { position: at(0, -8.8, 1.5, -3.6), rotation: [0, 0.3, 0], scale: 1.5 },
  leave: { position: at(1, -7.7, 0.02, -1.8), rotation: [0, 0.28, 0], scale: 0.9 },
} as const;
export const WELL_SETS = PLACES.map((x) => afternoon('stairwell', x, { tone: '#6a5c49', look: [x + 0.5, 0.8, -0.4] }));
