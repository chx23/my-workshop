import { afternoon } from '../archive/light.ts';

/** The catalogue hall: one long reading table, four places at it, card cabinets along the wall. */
export const PLACES = [0, 25, 50, 77] as const;
export const TABLE = { x0: -17, x1: 95, z0: -5.4, z1: 8.4 } as const;
export const WALL_Z = -9.4;
export const DESK = [0.8, 0.64, 6.7] as const;
/** The panel below the terrain is a row taller: the plate under the stamp has to stay above it. */
export const TERRAIN_DESK = [0.8, 0.64, 6.1] as const;

const at = (place: number, x: number, y: number, z: number) => [PLACES[place] + x, y, z] as const;

export const HALL_CAMERAS = [
  { position: at(0, 1.9, 8.2, 17.4), target: at(0, 1.9, 1.0, 1.4) },
  { position: at(1, 1.9, 8.2, 17.4), target: at(1, 1.9, 1.0, 1.4) },
  { position: at(2, 1.9, 8.2, 17.4), target: at(2, 1.9, 1.0, 1.4) },
  { position: at(3, 1.9, 9.2, 18.4), target: at(3, 1.9, 1.3, 1.0) },
] as const;
export const HALL_CLOSING = { position: at(3, 4.6, 7.2, 14.8), target: at(3, 3.3, 2.2, -1.2) } as const;

export const HALL_KEEPSAKES = {
  arrive: { position: at(0, -8.5, 1.2, -3.3), rotation: [0, 0.3, 0], scale: 1.26 },
  leave: { position: at(3, 6.75, 0.02, 4.0), rotation: [0, -0.2, 0], scale: 0.95 },
} as const;

export const HALL_SETS = PLACES.map((x) => afternoon('catalogue-hall', x));
