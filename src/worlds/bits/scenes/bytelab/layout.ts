import type { StageSet } from '../../../../platform/three/sets/types.ts';

/** The metrology room: one long bench, three machines, one set of levers that travels between them. */
export const STATIONS = [0, 22, 44] as const;
export const BENCH = { x0: -15, x1: 60, z0: -7.4, z1: 8.6 } as const;
/** Height of the lever carriage and where it stands in front of each machine. */
export const CARRIAGE_Z = 3.9;
export const LEVER_GAP = 1.08;
export const leverX = (bit: number) => (3.5 - bit) * LEVER_GAP;

const at = (station: number, x: number, y: number, z: number) => [STATIONS[station] + x, y, z] as const;

export const BYTE_CAMERAS = [
  { position: at(0, 1.75, 7.6, 15.0), target: at(0, 1.75, 1.15, 0.2) },
  { position: at(1, 1.75, 12.4, 13.2), target: at(1, 1.75, 0.0, 0.62) },
  { position: at(2, 1.75, 8.8, 14.6), target: at(2, 1.75, 0.85, -0.1) },
] as const;
/** The last look: all three dials on the wall, the levers still within reach. */
export const CLOSING_CAMERA = { position: at(2, 3.6, 6.6, 16.6), target: at(2, 3.6, 3.0, -2) } as const;

/** The byte that leaves the room, beside the levers that set it. */
export const BYTE_KEEPSAKES = { leave: { position: at(2, 6.6, 0.02, 4.6), rotation: [0, -0.16, 0], scale: 0.95 } } as const;

const room = (station: number): StageSet => ({
  id: 'metrology',
  background: '#0c0a0a',
  fog: [24, 62],
  exposure: 1.06,
  ambient: 0.1,
  sky: ['#dfe6f2', '#0d0b0d', 0.42],
  sun: { at: at(station, -7.5, 13, 9.5), look: at(station, 0, 0.6, -0.4), color: '#fff0dc', intensity: 2.3, span: 12.5 },
  lamp: { at: at(station, 21, 8.5, -8), color: '#ffb478', intensity: 110, distance: 44 },
  env: {
    top: '#3a2f28',
    horizon: '#4c4038',
    bottom: '#120e0c',
    intensity: 0.72,
    panels: [
      { size: [16, 8], color: '#fff1da', power: 3.2, at: [0, 14, 4] },
      { size: [5, 15], color: '#c3d9ff', power: 6.4, at: [-16, 6, 6] },
      { size: [3, 10], color: '#ffc27a', power: 3.4, at: [16, 5, 3] },
      { size: [18, 2.4], color: '#ffe6c2', power: 2.1, at: [0, 5, -16] },
      { size: [12, 1.4], color: '#ffd9a6', power: 2, at: [0, 2, 17] },
    ],
  },
  occlusion: { radius: 0.7, intensity: 2.6 },
});

export const BYTE_SETS = [room(0), room(1), room(2)] as const;
