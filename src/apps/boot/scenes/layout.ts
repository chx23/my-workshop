import type { StageSet } from '../../../platform/three/sets/types.ts';
import type { BootState } from '../model.ts';

/**
 * One main board lying in its case, so large that you stand on it. Four places along x; the board,
 * the wall of the case and the cold light strip run through all of them.
 */
export const PLACES = { play: 0, mover: 40, swap: 80, build: 120 } as const;
export type Place = keyof typeof PLACES;
/** Board and case. The board is at y = 0. */
export const CASE = { x0: -34, x1: 154, back: -19, front: 24 } as const;

export const placeOf = (s: BootState, act: string): Place => (act === 'play' ? 'play' : act === 'build' ? 'build' : s.probe);

const cam = (place: Place, p: readonly [number, number, number], t: readonly [number, number, number]) => ({ position: [PLACES[place] + p[0], p[1], p[2]] as const, target: [PLACES[place] + t[0], t[1], t[2]] as const });
const CAMERAS = {
  play: cam('play', [0.6, 11.0, 21.0], [0.9, 2.55, -0.6]),
  mover: cam('mover', [0.8, 13.6, 19.8], [0.8, 0.9, 1.0]),
  swap: cam('swap', [0.8, 12.6, 19.4], [0.8, 1.7, 0.6]),
  build: cam('build', [0.8, 13.4, 19.4], [0.8, 1.5, 0.2]),
} as const;

const room = (place: Place): StageSet => {
  const x = PLACES[place];
  return {
    id: 'case',
    background: '#070a0f',
    fog: [26, 74],
    exposure: 1.08,
    ambient: 0.16,
    sky: ['#cfe2ff', '#0b1512', 0.5],
    // the light strip along the upper edge of the case
    sun: { at: [x - 9, 19, 9], look: [x + 0.8, 0, -1.4], color: '#e4efff', intensity: 2.1, span: 17 },
    lamp: { at: [x + 2, 8.6, place === 'play' ? -2.5 : -8], color: '#ffc79a', intensity: 80, distance: 20 },
    env: {
      top: '#5d7089',
      horizon: '#4a5b70',
      bottom: '#0a1512',
      intensity: 0.75,
      panels: [
        { size: [26, 2.4], color: '#eaf3ff', power: 6.5, at: [0, 14, 6] },
        { size: [3, 12], color: '#bcd6ff', power: 3.4, at: [-17, 7, 4] },
        { size: [3, 10], color: '#ffd9ae', power: 2.0, at: [17, 6, 2] },
        { size: [22, 1.6], color: '#d5e6ff', power: 2.2, at: [0, 7, -17] },
        { size: [16, 1.4], color: '#e8f0ff', power: 1.6, at: [0, 2, 18] },
      ],
    },
    occlusion: { radius: 1, intensity: 2.6 },
  };
};
const VIEWS = Object.fromEntries((Object.keys(PLACES) as Place[]).map((p) => [p, { set: room(p), camera: CAMERAS[p] }])) as Record<Place, { set: StageSet; camera: (typeof CAMERAS)[Place] }>;
export const view = (s: BootState, act: string) => VIEWS[placeOf(s, act)];
