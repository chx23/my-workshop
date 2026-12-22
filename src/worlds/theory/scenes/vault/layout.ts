import type { StageSet } from '../../../../platform/three/sets/types.ts';

/** The vault under the attic: a wall of deposit boxes, two round doors, and one shaft of warm light from above. */
export const STATIONS = [0, 28] as const;
/** Where the round doors are, from the middle of their station, and how wide they open. */
export const DOOR = { x: 3.6, y: 3.95, r: 3.5 } as const;
export const WALL_Z = -6.4;
/** The shaft up to the attic. */
export const SHAFT = { x: -11.0, z: -3.6 } as const;

const at = (station: number, x: number, y: number, z: number) => [STATIONS[station] + x, y, z] as const;

export const VAULT_CAMERAS = [
  { position: at(0, 1.9, 6.4, 17.2), target: at(0, 1.9, 2.55, -0.4) },
  { position: at(1, 1.9, 6.5, 17.2), target: at(1, 1.9, 3.1, -0.4) },
] as const;

const room = (station: number): StageSet => ({
  id: 'vault',
  background: '#06090f',
  fog: [30, 90],
  exposure: 1.08,
  ambient: 0.1,
  sky: ['#d8e4f4', '#2a3038', 0.95],
  sun: { at: at(station, 7, 12.5, 11), look: at(station, 0.4, 1.6, -2.2), color: '#e6eefb', intensity: 2.9, span: 13 },
  // what falls through the hatch
  lamp: { at: at(station, station === 0 ? -9.6 : -11, 7.6, -1.6), color: '#ffbe73', intensity: 64, distance: 22 },
  env: {
    top: '#1c2a3d',
    horizon: '#46566b',
    bottom: '#0c1016',
    intensity: 0.85,
    panels: [
      { size: [18, 2.4], color: '#e2efff', power: 6.5, at: [0, 13, 5] },
      { size: [3, 12], color: '#c9dfff', power: 4, at: [17, 7, 6] },
      { size: [3, 9], color: '#ffc27d', power: 5, at: [-17, 8, 0] },
      { size: [20, 3], color: '#9db9dc', power: 1.8, at: [0, 5, 18] },
      { size: [10, 8], color: '#7f9cc4', power: 1.3, at: [0, 5, -17] },
    ],
  },
  occlusion: { radius: 0.8, intensity: 2.4 },
});
export const VAULT_SETS = [room(0), room(1)] as const;

export const VAULT_KEEPSAKES = {
  arrive: { position: at(0, 6.5, 0, -1.9), rotation: [0, -0.22, 0], scale: 1.18 },
  leave: { position: at(1, 3.7, 0, 4.3), rotation: [0, -0.12, 0], scale: 0.86 },
} as const;
export const VAULT_CLOSING = { position: at(1, 1.4, 5.8, 16.4), target: at(1, 1.4, 3.1, -1.2) } as const;
