import { hallSet } from '../hall/sets.ts';

/** Four places along the front of one machine: write a code, step it, change bits, mend a program. */
export const STATIONS = [0, 26, 52, 76] as const;
export const MACHINE = { x0: -20, x1: 95 } as const;
export const TAPES = [-13.5, 13, 39, 64.5, 88] as const;
export const SEAMS = STATIONS.flatMap((x, i) => (i === 3 ? [x - 9, x + 9] : [x - 9.6, ...(i === 0 ? [x - 3.3] : []), x + 8.6]));

const at = (station: number, x: number, y: number, z: number) => [STATIONS[station] + x, y, z] as const;

export const BYTE_CAMERAS = [
  { position: at(0, 1.55, 9.2, 17.4), target: at(0, 1.55, 4.75, 1.4) },
  { position: at(1, 1.55, 9.2, 17.4), target: at(1, 1.55, 4.75, 1.4) },
  { position: at(2, 1.55, 9.2, 17.4), target: at(2, 1.55, 4.75, 1.4) },
  { position: at(3, 0, 9.3, 18.6), target: at(3, 0, 4.7, 1.4) },
] as const;
/** The last look: a step back from the fourth place, with the other three acts' cards hung above it. */
export const CLOSING_CAMERA = { position: at(3, 0, 10.4, 23.4), target: at(3, 0, 6.7, 1.4) } as const;

export const BYTE_KEEPSAKES = {
  /** On the stand between the question keys and the wheels. */
  arrive: { position: at(0, -4.9, 1.8, 3.3), rotation: [-0.3, 0.05, 0], scale: 0.89 },
  leave: { position: at(3, 2.9, 1.0, 6.8), rotation: [-0.12, 0, 0], scale: 1 },
} as const;

/** The eight question keys of the first desk, two to a row. */
export const questionKey = (k: number) => [-7.95 + (k % 2) * 0.91, 0.02, -1.25 + (k >> 1) * 0.68] as const;

export const BYTE_SETS = STATIONS.map((x) => hallSet('machine-hall', x));
