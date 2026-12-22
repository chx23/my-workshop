import type { StageSet } from '../../../../platform/three/sets/types.ts';

/** The clockmaker's attic: one bench under a pitched roof, three machines, moonlight through the skylights. */
export const STATIONS = [0, 26.4, 52.8] as const;
export const BENCH = { x0: -18, x1: 76, z0: -5.4, z1: 6.6 } as const;
/** Foot of the roof slope at the back wall, and its pitch. */
export const EAVES = { y: 2.9, z: -7.4, pitch: 0.86 } as const;
export const BAY = 4.4;
/** Left edge of the skylight bay, from the middle of its station. */
export const SKY_X = 3.5;
/** The skylight's extent up the slope. */
export const SKY_S = [1.3, 7.0] as const;

/** A point on the roof slope: `s` along it from the eaves, `out` towards the room. */
export function onSlope(x: number, s: number, out = 0): [number, number, number] {
  const c = Math.cos(EAVES.pitch), n = Math.sin(EAVES.pitch);
  return [x, EAVES.y + s * n - out * c, EAVES.z + s * c + out * n];
}

const at = (station: number, x: number, y: number, z: number) => [STATIONS[station] + x, y, z] as const;

export const ATTIC_CAMERAS = [
  { position: at(0, 1.9, 8.4, 17.2), target: at(0, 1.9, 1.95, -0.4) },
  { position: at(1, 1.9, 8.4, 17.2), target: at(1, 1.9, 1.95, -0.4) },
  { position: at(2, 1.9, 8.2, 17.2), target: at(2, 1.9, 2.05, -0.4) },
] as const;

const room = (station: number): StageSet => ({
  id: 'attic',
  background: '#0a0c12',
  fog: [26, 70],
  exposure: 1.08,
  ambient: 0.12,
  sky: ['#c3d2ee', '#3a2414', 0.72],
  // the work lamp over the bench
  sun: { at: at(station, -5.5, 11.5, 10.5), look: at(station, 0.6, 0.8, -0.8), color: '#ffdcae', intensity: 2.5, span: 13 },
  // the moon in the skylight
  lamp: { at: at(station, 8.6, 9.2, -1.2), color: '#9dbcff', intensity: 60, distance: 26 },
  env: {
    top: '#26324a',
    horizon: '#3d3a3c',
    bottom: '#1a110a',
    intensity: 0.7,
    panels: [
      { size: [12, 7], color: '#ffe0b0', power: 3.4, at: [-6, 13, 8] },
      { size: [6, 9], color: '#a9c6ff', power: 6.2, at: [8, 10, -12] },
      { size: [4, 12], color: '#ffc98a', power: 3.4, at: [-16, 5, 4] },
      { size: [16, 2], color: '#ffe6c2', power: 2, at: [0, 4, 17] },
      { size: [3, 10], color: '#9fbdf5', power: 2.6, at: [17, 6, 0] },
    ],
  },
  occlusion: { radius: 0.8, intensity: 2.4 },
});
export const ATTIC_SETS = [room(0), room(1), room(2)] as const;

export const ATTIC_KEEPSAKES = {
  arrive: { position: at(0, -5.7, 0, 3.7), rotation: [0, 0.3, 0], scale: 0.96 },
  leave: { position: at(2, -3.5, 0, 4.9), rotation: [0, 0.22, 0], scale: 0.88 },
} as const;
export const ATTIC_CLOSING = { position: at(2, 2.4, 6.2, 16.4), target: at(2, 2.4, 2.5, -1.5) } as const;
