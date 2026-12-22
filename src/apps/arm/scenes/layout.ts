import type { StageSet } from '../../../platform/three/sets/types.ts';
import type { ArmState, Stage } from '../model.ts';

/** One long workbench. The arm rides a track behind it and follows the player from place to place. */
export const PLACES = { play: 0, lens: 30, galaxy: 62, build: 94 } as const;
export type Place = keyof typeof PLACES;
export const BENCH = { x0: -16, x1: 112, z0: -5.4, z1: 6.4 } as const;

export const TILE = 1.24;
export const PITCH = 1.34;
export const TILE_H = 0.3;
export const TRAY = [0.9, 0, 0.9] as const;
/** Middle of the top face of a tile resting on this cell. */
export const cellAt = (cell: number): [number, number, number] => [TRAY[0] + ((cell % 3) - 1) * PITCH, 0.16 + TILE_H, TRAY[2] + (Math.floor(cell / 3) - 1) * PITCH];
/** The writing stand: a tile held up to the player, 2.3 times as large. */
export const STAND = { at: [-3.55, 2.35, 3.5] as const, pitch: 0.86, yaw: 0.3, scale: 2.3 } as const;
/** Where the arm stands behind each place (relative to it). */
export const ARM_AT: Readonly<Record<Place, readonly [number, number]>> = { play: [0.9, -3.3], lens: [-4.3, -3.3], galaxy: [-6.6, -3.3], build: [1.9, -3.3] };

/** The twelve test boards lie in two rows under the arm. */
export const examAt = (i: number): [number, number, number] => [-3.7 + (i % 6) * 1.86, 0.2, -1.35 + Math.floor(i / 6) * 1.98];
export const EXAM_SECONDS = 0.55;

export const SECONDS: Readonly<Record<Stage, number>> = { scan: 2.3, read: 4.1, think: 2.9, move: 0.82, end: 0 };

export const placeOf = (s: ArmState, act: string): Place => (act === 'play' ? 'play' : act === 'build' ? 'build' : s.probe === 'search' ? 'galaxy' : 'lens');

const cam = (place: Place, p: readonly [number, number, number], t: readonly [number, number, number]) => ({ position: [PLACES[place] + p[0], p[1], p[2]] as const, target: [PLACES[place] + t[0], t[1], t[2]] as const });
const CAMERAS = {
  play: cam('play', [1.7, 8.6, 13.4], [1.5, 1.75, -0.5]),
  lens: cam('lens', [1.6, 7.3, 14.0], [1.5, 1.95, -0.6]),
  galaxy: cam('galaxy', [1.6, 8.8, 14.6], [1.5, 2.7, -0.8]),
  build: cam('build', [1.4, 9.4, 14.0], [1.3, 1.45, 0.35]),
} as const;

const room = (place: Place): StageSet => {
  const x = PLACES[place];
  return {
    id: 'workshop',
    background: '#15181c',
    fog: [26, 64],
    exposure: 1.05,
    ambient: 0.14,
    sky: ['#d5e2f0', '#241a12', 0.5],
    sun: { at: [x - 8.5, 13, 8.5], look: [x + 0.8, 0.8, -0.6], color: '#fff3e2', intensity: 2.15, span: 12 },
    lamp: { at: [x + 13, 8, 1.5], color: '#9cc4ff', intensity: 60, distance: 34 },
    env: {
      top: '#3c434c',
      horizon: '#5a5e62',
      bottom: '#2a1f16',
      intensity: 0.74,
      panels: [
        { size: [15, 7], color: '#ffffff', power: 3, at: [0, 14, 5] },
        { size: [7, 13], color: '#dcecff', power: 5.6, at: [-16, 7, 5] },
        { size: [3, 10], color: '#ffcf96', power: 2.6, at: [16, 5, 4] },
        { size: [18, 2.2], color: '#fff0da', power: 1.8, at: [0, 6, -16] },
        { size: [12, 1.6], color: '#ffe2ba', power: 1.6, at: [0, 2, 17] },
      ],
    },
    occlusion: { radius: 0.8, intensity: 2.4 },
  };
};
const VIEWS = Object.fromEntries((Object.keys(PLACES) as Place[]).map((p) => [p, { set: room(p), camera: CAMERAS[p] }])) as Record<Place, { set: StageSet; camera: (typeof CAMERAS)[Place] }>;
export const view = (s: ArmState, act: string) => VIEWS[placeOf(s, act)];
