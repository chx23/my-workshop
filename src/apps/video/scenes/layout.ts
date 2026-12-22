import type { StageSet } from '../../../platform/three/sets/types.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { FRAMES } from '../engine/movie.ts';
import { lengthOf, SHORT, type VideoState } from '../model.ts';

/** One sound stage, three tables in a row. In front of each hangs a strip of film, behind it a screen. */
export const PLACES = { play: 0, inspect: 36, build: 72 } as const;
export type Place = keyof typeof PLACES;
export const ROOM = { x0: -22, x1: 94, wall: -10.5, floor: -3.4 } as const;

export const SCREEN = { at: [-1.7, 7.4, -5.6], w: 8.4, h: 6.3 } as const;
/** The front of the lens, from where the beam spreads. */
export const LENS = [-6.55, 5.55, -1.75] as const;

/** The sloping desk with the keys, one in front of each table. */
export const DESK = { y: 0.34, z: 3.9, lean: 0.3, depth: 2.7 } as const;

/** The clapperboard hangs between screen and card. */
export const SLATE = { at: [4.5, 7.7, -2.6], turn: [0, -0.18, 0], w: 3.4 } as const;

/** The strip hangs on a wide arc around the viewer: `s` runs along it, 0 in the middle. */
export const BEND = 27;
export const STRIP_Y = 3.05;
export interface Pose {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}
export const poseAt = (s: number): Pose => {
  const a = s / BEND;
  return { x: BEND * Math.sin(a), z: BEND * (1 - Math.cos(a)), yaw: -a };
};
/** Where along the arc a point of the scene lies. */
export const alongAt = (x: number) => BEND * Math.asin(Math.max(-1, Math.min(1, x / BEND)));

export interface Track {
  /** Width of one picture with its margin. */
  readonly pitch: number;
  /** Pictures at most. */
  readonly length: number;
}
export const LONG: Track = { pitch: 0.75, length: FRAMES };
export const WIDE: Track = { pitch: 1.43, length: SHORT };
/** The middle of picture `i` along the arc, when the strip is fully out. */
export const placeOn = (t: Track, i: number) => (i - (t.length - 1) / 2) * t.pitch;
/** Height of the film: the picture is 4 : 3, with a row of holes on both sides. */
export const filmHeight = (t: Track) => t.pitch * 0.99;

/** The end of the arc on both sides. */
export const endOf = (t: Track) => (t.length * t.pitch) / 2;
/** The picture under a point of the arc. */
export const pictureAt = (t: Track, s: number) => Math.max(0, Math.min(t.length - 1, Math.floor((s + endOf(t)) / t.pitch)));
/** Follows the line of sight through `p` until it meets the arc. */
export function alongSight(eye: { x: number; z: number }, p: { x: number; z: number }): number {
  let x = p.x;
  for (let i = 0; i < 5; i += 1) x = eye.x + ((p.x - eye.x) * (poseAt(alongAt(x)).z - eye.z)) / (p.z - eye.z);
  return alongAt(x);
}

/** Pictures a second. The film is slowed down so that each one can be seen; one second of it holds 25. */
export function rateOf(s: VideoState): number {
  const rate = s.act !== 'inspect' ? 8 : s.probe === 'order' ? 2.5 : 5;
  return stageBridge.motionReduced() ? Math.min(3, rate) : rate;
}
export const runSeconds = (s: VideoState) => lengthOf(s) / rateOf(s);

const cam = (place: Place, p: readonly [number, number, number], t: readonly [number, number, number]) => ({ position: [PLACES[place] + p[0], p[1], p[2]] as const, target: [PLACES[place] + t[0], t[1], t[2]] as const });
const CAMERAS = {
  play: cam('play', [0, 6.0, 17.6], [0, 3.35, -0.5]),
  inspect: cam('inspect', [0, 6.0, 17.6], [0, 3.35, -0.5]),
  build: cam('build', [0, 6.0, 17.6], [0, 3.35, -0.5]),
} as const;

const room = (place: Place, sun: number): StageSet => {
  const x = PLACES[place];
  return {
    id: 'film-stage',
    background: '#07090d',
    fog: [26, 62],
    exposure: 1.08,
    ambient: 0.26,
    sky: ['#cfe0f2', '#10151b', 0.75],
    sun: { at: [x + 8.5, 13.5, 11], look: [x, 0.6, 0.5], color: '#fff1dd', intensity: sun, span: 13 },
    // the working lamp on the left, warm against the cool cloth
    lamp: { at: [x - 10.5, 5.2, 3.2], color: '#ffb168', intensity: 120, distance: 22 },
    env: {
      top: '#38424f',
      horizon: '#2e3640',
      bottom: '#0c0e12',
      intensity: 0.72,
      panels: [
        { size: [16, 5], color: '#f4f7ff', power: 3.4, at: [2, 14, 5] },
        { size: [5, 12], color: '#ffd2a0', power: 5.0, at: [-16, 6, 4] },
        { size: [4, 12], color: '#a8ccff', power: 3.4, at: [16, 6, 4] },
        { size: [18, 2.2], color: '#cfe0ff', power: 1.6, at: [0, 6, -16] },
        { size: [12, 1.6], color: '#ffe6c6', power: 1.7, at: [0, 2, 17] },
      ],
    },
    occlusion: { radius: 0.7, intensity: 2.4 },
  };
};
const VIEWS = {
  play: { set: room('play', 2.5), camera: CAMERAS.play },
  inspect: { set: room('inspect', 2.5), camera: CAMERAS.inspect },
  build: { set: room('build', 2.5), camera: CAMERAS.build },
} as const;
export const placeOf = (act: string): Place => (act === 'inspect' || act === 'build' ? act : 'play');
export const view = (_: VideoState, act: string) => VIEWS[placeOf(act)];
