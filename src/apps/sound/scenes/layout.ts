import type { StageSet } from '../../../platform/three/sets/types.ts';
import type { SoundState } from '../model.ts';

/** One studio, five places along its long console. Metres do not matter; one unit is a hand's width. */
export const PLACES = { play: 0, alias: 30, noise: 60, mix: 90, build: 120 } as const;
export type Place = keyof typeof PLACES;
export const ROOM = { x0: -20, x1: 142, wall: -8.4, floor: -2.3 } as const;
/** The console: its flat top ends here, its slope begins at `lip`. */
export const DESK = { z0: 1.2, z1: 6.7 } as const;

/** The string and everything measured on it. ±1 is `amp` above and below the middle. */
export const RIG = { width: 8.4, amp: 1.62, tape: -2.32 } as const;
export const RIG_AT = [0.35, 3.62, -1.9] as const;

export const SWEEP_SECONDS = { string: 4.4, fork: 3.4 } as const;

export const placeOf = (s: SoundState, act: string): Place => (act === 'play' ? 'play' : act === 'build' ? 'build' : s.probe);

const cam = (place: Place, p: readonly [number, number, number], t: readonly [number, number, number]) => ({ position: [PLACES[place] + p[0], p[1], p[2]] as const, target: [PLACES[place] + t[0], t[1], t[2]] as const });
const CAMERAS = {
  play: cam('play', [1.5, 7.3, 14.3], [1.5, 1.62, -0.6]),
  alias: cam('alias', [1.5, 7.3, 14.3], [1.5, 1.62, -0.6]),
  noise: cam('noise', [1.5, 7.3, 14.3], [1.5, 1.62, -0.6]),
  mix: cam('mix', [1.5, 7.3, 14.3], [1.5, 1.62, -0.6]),
  build: cam('build', [1.5, 7.3, 14.3], [1.5, 1.62, -0.6]),
} as const;

const room = (place: Place): StageSet => {
  const x = PLACES[place];
  return {
    id: 'studio',
    background: '#120c09',
    fog: [24, 58],
    exposure: 1.06,
    ambient: 0.13,
    sky: ['#ffe9cf', '#1a0f08', 0.42],
    sun: { at: [x - 7.5, 12.5, 9.5], look: [x + 0.6, 0.8, -1.2], color: '#ffe6c4', intensity: 2.0, span: 12.5 },
    // hangs in front of the microphone
    lamp: { at: [x - 5.2, 6.6, 0.9], color: '#ffc27d', intensity: 95, distance: 17 },
    env: {
      top: '#4a3a2c',
      horizon: '#584638',
      bottom: '#1a100a',
      intensity: 0.7,
      panels: [
        { size: [14, 6], color: '#fff0d8', power: 3.2, at: [0, 14, 5] },
        { size: [5, 13], color: '#ffd9a8', power: 5.2, at: [-16, 7, 5] },
        { size: [3, 10], color: '#a9c8ff', power: 2.6, at: [16, 5, 4] },
        { size: [18, 2.2], color: '#ffe0b0', power: 1.8, at: [0, 6, -16] },
        { size: [12, 1.6], color: '#ffe2ba', power: 1.7, at: [0, 2, 17] },
      ],
    },
    occlusion: { radius: 0.8, intensity: 2.4 },
  };
};
const VIEWS = Object.fromEntries((Object.keys(PLACES) as Place[]).map((p) => [p, { set: room(p), camera: CAMERAS[p] }])) as Record<Place, { set: StageSet; camera: (typeof CAMERAS)[Place] }>;
export const view = (s: SoundState, act: string) => VIEWS[placeOf(s, act)];
