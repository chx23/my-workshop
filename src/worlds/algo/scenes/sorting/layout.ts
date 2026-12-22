import { afternoon } from '../archive/light.ts';

/** The back room: one overhead belt runs from the junction, on the right, to the round table of buckets. */
export const PLACES = [0, -27] as const;
export const DESK = [0.8, 0.64, 6.7] as const;
export const FLOOR = { x0: -44, x1: 17, z0: -10, z1: 8.6 } as const;

const at = (place: number, x: number, y: number, z: number) => [PLACES[place] + x, y, z] as const;

export const SORTING_CAMERAS = PLACES.map((x) => ({ position: [x + 1.9, 8.2, 17.4] as const, target: [x + 1.9, 0.88, 1.3] as const }));
export const SORTING_CLOSING = { position: at(1, 1.35, 7.2, 16.0), target: at(1, 1.45, 1.75, -1.2) } as const;
export const SORTING_KEEPSAKES = {
  arrive: { position: at(0, 7.75, 2.1, -6.8), rotation: [0, -0.3, 0], scale: 1.8 },
  leave: { position: at(1, -6.9, 0.02, 1.5), rotation: [0, 0.32, 0], scale: 0.84 },
} as const;
export const SORTING_SETS = PLACES.map((x) => afternoon('sorting-line', x, { tone: '#6e6250', look: [x + 0.8, 0.9, -0.4], lamp: [x + 8.4, 4.6, -2.2] }));
