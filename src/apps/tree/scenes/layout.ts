import type { StageSet } from '../../../platform/three/sets/types.ts';
import type { Plot } from './chart.ts';

/**
 * One planetarium. The rack stands where the projector would be; three desks stand around it, and
 * whoever walks from one to the next sees another part of the dome behind the same rack. Angles
 * are measured round the middle of the hall; a station's own frame has the player on +z.
 */
export const STATIONS = { play: 0, inspect: 2.05, build: -2.05 } as const;
export type Station = keyof typeof STATIONS;
export const DOME = { radius: 26, y: 2, rim: 4.1 } as const;
export const RACK = { y: 3.05, tilt: 0.4, turn: 0.245 } as const;
/** Seconds the best line takes to run from its last position back to the rack. */
export const LINE_SECONDS = 0.9;
/** Seconds the tree takes to grow, by how much there is to see. */
export const growSeconds = (nodes: number) => Math.min(4.2, 1.3 + 0.34 * Math.log2(1 + nodes / 40));

type P3 = readonly [number, number, number];
const turn = (station: Station, [x, y, z]: P3): P3 => {
  const a = STATIONS[station], c = Math.cos(a), s = Math.sin(a);
  return [x * c + z * s, y, z * c - x * s];
};
const cam = (station: Station, position: P3, target: P3) => ({ position: turn(station, position), target: turn(station, target) });

const hall = (station: Station): StageSet => ({
  id: `dome-${station}`,
  background: '#060a18',
  fog: [30, 78],
  exposure: 1.08,
  ambient: 0.16,
  sky: ['#9db8ea', '#1a1210', 0.46],
  // the one spotlight of the hall, high up on the player's side
  sun: { at: turn(station, [-6.5, 17, 11]), look: turn(station, [0, 3.2, 0]), color: '#ffe2b8', intensity: 2.3, span: 9 },
  lamp: { at: turn(station, [7.5, 6.8, 6.5]), color: '#ffc27d', intensity: 70, distance: 18 },
  env: {
    top: '#26335c',
    horizon: '#4a4a63',
    bottom: '#1a120d',
    intensity: 0.7,
    panels: [
      { size: [12, 6], color: '#fff0d8', power: 3.4, at: turn(station, [-4, 14, 6]) },
      { size: [4, 12], color: '#ffd9a8', power: 4.6, at: turn(station, [-16, 7, 5]) },
      { size: [3, 11], color: '#8fb4ff', power: 3.4, at: turn(station, [16, 6, 2]) },
      { size: [20, 2.4], color: '#a9c4ff', power: 1.6, at: turn(station, [0, 7, -16]) },
      { size: [12, 1.6], color: '#ffe2ba', power: 1.5, at: turn(station, [0, 2, 17]) },
    ],
  },
  occlusion: { radius: 0.9, intensity: 2.2 },
});

const place = (station: Station) => {
  const set = hall(station);
  return {
    /** The rack and the lower part of the sky. */
    desk: { set, camera: cam(station, [0, 5.35, 15.4], [0, 5.25, 0]) },
    /** Looking up: the tree over the whole dome, the tips of the rods at the lower edge. */
    sky: { set, camera: cam(station, [-0.6, 6.7, 5.4], [-1.1, 8.55, -5]) },
  };
};
export const VIEWS = { play: place('play'), inspect: place('inspect'), build: place('build') } as const;

/** Where the player stands, by what there is to look at. */
export const stationOf = (act: string): Station => (act === 'inspect' ? 'inspect' : act === 'build' ? 'build' : 'play');
export const view = (s: { readonly up: boolean }, act: string) => VIEWS[stationOf(act)][s.up ? 'sky' : 'desk'];

/** Where the trees grow: straight ahead of the player, above the rack. */
export const PLOT: Plot = { aside: -0.12, low: 0.2, open: 1.36, wide: 1.44, ring: (ply, deepest) => 0.405 * (ply / Math.max(2, deepest)) ** 0.82 };
/** The middle of the rack, where every tree starts. */
export const ROOT = [0, RACK.y + 0.4, -0.3] as const;
