import { night } from '../observatory/sets.ts';

/** Middle floor: one long marble bench, four stations. The board with the four balls rides from one to the next. */
export const STATIONS = [0, 26, 52, 78] as const;
export const BENCH = { x0: -20, x1: 98, z0: -5.6, z1: 7.6 } as const;

const at = (s: number, x: number, y: number, z: number) => [STATIONS[s] + x, y, z] as const;
export const MARBLE_CAMERAS = [
  { position: at(0, 1.9, 10.6, 15.6), target: at(0, 1.9, 0.5, 1.5) },
  { position: at(1, 1.9, 9.6, 16.4), target: at(1, 1.9, 1.35, 0.6) },
  { position: at(2, 1.9, 9.8, 15.6), target: at(2, 1.9, 0.95, 0.7) },
  { position: at(3, 1.9, 9.8, 15.6), target: at(3, 1.9, 0.95, 0.7) },
] as const;
export const MARBLE_CLOSING = { position: at(3, 2.2, 8.9, 16.2), target: at(3, 2.2, 0.9, 0.5) } as const;
export const MARBLE_SETS = STATIONS.map((x) => night(x, { sun: [-7, 13.5, 9.5], look: [0, 0.4, 0.6], lamp: [8.5, 7.4, 1.5], lampPower: 105, span: 11.5, exposure: 1.0 }));
export const MARBLE_KEEPSAKES = {
  arrive: { position: at(0, -7.0, 0.02, -3.5), rotation: [0, 0.2, 0], scale: 1.5 },
  leave: { position: at(3, -0.6, 0.02, -4.4), rotation: [0, 0.06, 0], scale: 1.2 },
} as const;

/** Distance between two neighbouring balls, and how far the board reaches beyond them. */
export const PITCH = 3.9;
export const MARGIN = 0.25;
/** Board coordinates of an input point: x₁ to the right, x₂ away from the player. */
export const spot = (x1: number, x2: number): readonly [number, number] => [(x1 - 0.5) * PITCH, -(x2 - 0.5) * PITCH];
