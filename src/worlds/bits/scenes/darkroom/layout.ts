import type { StageSet } from '../../../../platform/three/sets/types.ts';

/**
 * The darkroom and archive next door to the metrology room: the same granite, walnut and brass,
 * but the light comes from a red safelight on one side and a cold viewing box on the other.
 */
export const STATIONS = [0, 25, 50] as const;
export const BENCH = { x0: -16, x1: 76, z0: -7.4, z1: 8.6 } as const;
/** The rail under the ceiling that carries trees, films and prints from one machine to the next. */
export const BEAM = { y: 7.2, z: -1.2 } as const;

const at = (station: number, x: number, y: number, z: number) => [STATIONS[station] + x, y, z] as const;

export const PICTURE_CAMERAS = [
  { position: at(0, 0.7, 8.2, 16.8), target: at(0, 0.7, 2.35, -0.4) },
  { position: at(1, 1.5, 7.6, 18.2), target: at(1, 1.5, 2.5, -0.2) },
  { position: at(2, 1.5, 7.6, 18.2), target: at(2, 1.5, 2.5, -0.2) },
] as const;
/** The last look: the picture as bytes, packed, and at home in the building. */
export const CLOSING_CAMERA = { position: at(2, 1.9, 8.6, 18.4), target: at(2, 1.9, 2.75, 0) } as const;

/** The byte comes in beside the press; the packed picture leaves beside the building. */
export const PICTURE_KEEPSAKES = {
  arrive: { position: at(0, -8.4, 0.02, 1.7), rotation: [0, 0.3, 0], scale: 1.07 },
  leave: { position: at(2, -8.2, 0.02, 1.6), rotation: [0, 0.3, 0], scale: 1.08 },
} as const;

interface Light {
  readonly sun: readonly [number, number, number];
  readonly tint: string;
  readonly power: number;
  readonly lamp: string;
  readonly glow: number;
  readonly lampAt: readonly [number, number, number];
}

const env: StageSet['env'] = {
  top: '#2e3034',
  horizon: '#4a3f3a',
  bottom: '#120c0b',
  intensity: 0.74,
  panels: [
    { size: [14, 8], color: '#f3f6ff', power: 3, at: [4, 14, 5] },
    // the viewing box: cold and tall, on the right
    { size: [6, 14], color: '#cfe4ff', power: 6.2, at: [16, 6, 5] },
    // the safelight: small and red, on the left
    { size: [4, 9], color: '#ff4a2c', power: 6.5, at: [-15, 6, 3] },
    { size: [18, 2.2], color: '#ffd9b0', power: 1.9, at: [0, 5, -16] },
    { size: [12, 1.4], color: '#e8f0ff', power: 1.8, at: [0, 2, 17] },
  ],
};

const room = (station: number, l: Light): StageSet => ({
  id: 'darkroom',
  background: '#0d0a0a',
  fog: [25, 66],
  exposure: 1.08,
  ambient: 0.12,
  sky: ['#e4ecf6', '#150c0b', 0.44],
  sun: { at: at(station, ...l.sun), look: at(station, 0.6, 1.2, -0.6), color: l.tint, intensity: l.power, span: 13 },
  lamp: { at: at(station, ...l.lampAt), color: l.lamp, intensity: l.glow, distance: 40 },
  env,
  occlusion: { radius: 0.7, intensity: 2.6 },
});

export const PICTURE_SETS = [
  // developing: the safelight is close
  room(0, { sun: [7.5, 13.5, 10], tint: '#fbf6ee', power: 2.15, lamp: '#ff4526', glow: 170, lampAt: [-17, 6.4, -4.2] }),
  // sorting films: the cold box leads
  room(1, { sun: [8.5, 13, 9.5], tint: '#eef4ff', power: 2.3, lamp: '#ff6a3a', glow: 200, lampAt: [-18.5, 6.4, -4.6] }),
  // the archive: a plain warm lamp over the stairs
  room(2, { sun: [8, 13.5, 11], tint: '#fff3e2', power: 2.35, lamp: '#ffab66', glow: 190, lampAt: [20, 8, -3.5] }),
] as const;
