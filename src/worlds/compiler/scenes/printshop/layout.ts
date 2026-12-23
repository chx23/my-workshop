import type { StageSet } from '../../../../platform/three/sets/types.ts';

/** A printing house in three rooms: the composing room, the machine room and the press room. */
export const GAP = 20;
export const stationX = (i: number) => i * GAP;
const at = (i: number, x: number, y: number, z: number) => [i * GAP + x, y, z] as const;

/** Machines with a program on them: an upright board whose foot comes forward to face the eye, and a desk tilted towards the player. */
export const LEAN = 0.3;
export const BOARD_Y = 8.0;
export const BOARD_Z = -0.75;
export const DESK = { y: 0.62, z: 3.3, tilt: 0.72 } as const;
/** A point given on the board, or on the desk, in the frame of the room. */
export const boardPoint = (i: number, x: number, y: number, z = 0) => at(i, x, BOARD_Y + y * Math.cos(LEAN) + z * Math.sin(LEAN), BOARD_Z - y * Math.sin(LEAN) + z * Math.cos(LEAN));
export const deskPoint = (i: number, x: number, z: number, up = 0.14) => at(i, x, DESK.y - z * Math.sin(DESK.tilt) + up * Math.cos(DESK.tilt), DESK.z + z * Math.cos(DESK.tilt) + up * Math.sin(DESK.tilt));

/** The sheet of the press: 16 by 16 squares, on the board of the third station. */
export const SHEET = { side: 16, cell: 0.325, x: -1.38, y: -2.72 } as const;
export const sheetSpot = (i: number) => [SHEET.x + ((i % SHEET.side) - (SHEET.side - 1) / 2) * SHEET.cell, SHEET.y - (Math.floor(i / SHEET.side) - (SHEET.side - 1) / 2) * SHEET.cell] as const;

/** The stage of a code lesson is a narrow upright window, so every machine is built upward. */
export const COMPOSING_CAMERAS = [
  { position: at(0, -0.35, 7.6, 16.6), target: at(0, -0.35, 3.55, 0) },
  { position: at(1, 0, 7.5, 16.6), target: at(1, 0, 3.4, 0) },
] as const;
/** The closing scene keeps the working distance, so what is written on the machines stays readable; it only looks a little higher, clear of the title. */
const lifted = (c: { readonly position: readonly [number, number, number]; readonly target: readonly [number, number, number] }) => ({
  position: [c.position[0], c.position[1] + 0.4, c.position[2]] as const,
  target: [c.target[0], c.target[1] + 0.4, c.target[2]] as const,
});
export const COMPOSING_CLOSING = lifted(COMPOSING_CAMERAS[1]);
export const COMPOSING_KEEPSAKES = {
  arrive: { position: at(0, 2.56, 6.46, 0.3), rotation: [0, -0.1, 0], scale: 0.88 },
  leave: { position: at(1, -2.24, 0.24, 4.1), rotation: [-0.2, 0.06, 0], scale: 1.03 },
} as const;

interface Mood {
  readonly id: string;
  readonly background: string;
  readonly key: string;
  readonly lamp: string;
  readonly cool: string;
  readonly wall: string;
  /** What the front of the room throws back into the faces. */
  readonly front: number;
}
const COMPOSING: Mood = { id: 'composing-room', background: '#0b0c0c', key: '#fff0d8', lamp: '#ffb066', cool: '#bcd3e6', wall: '#3a3228', front: 1.7 };

const room = (mood: Mood, i: number): StageSet => ({
  id: mood.id,
  background: mood.background,
  fog: [26, 60],
  exposure: 1.08,
  ambient: 0.4,
  sky: ['#e6e1d4', '#4a3c2d', 0.95],
  sun: { at: at(i, -6, 11, 15), look: at(i, 0, 3, 0), color: mood.key, intensity: 2.05, span: 13 },
  lamp: { at: at(i, 5.6, 9.6, 3.4), color: mood.lamp, intensity: 95, distance: 30 },
  env: {
    top: '#332c24',
    horizon: mood.wall,
    bottom: '#100e0c',
    intensity: 0.85,
    panels: [
      { size: [10, 4], color: mood.key, power: 1.5, at: [0, 14, -2] },
      { size: [4, 14], color: mood.cool, power: 3 * mood.front, at: [-15, 6, 7] },
      { size: [3, 9], color: mood.lamp, power: 4, at: [14, 6, 6] },
      { size: [16, 5], color: '#ffe9cb', power: mood.front, at: [0, 1, 17] },
    ],
  },
  occlusion: { radius: 0.6, intensity: 2.2 },
});

export const COMPOSING_SETS = [room(COMPOSING, 0), room(COMPOSING, 1)] as const;

const MACHINES: Mood = { id: 'machine-room', background: '#090c0b', key: '#f6f3e6', lamp: '#ffb876', cool: '#c4dcd4', wall: '#2c362f', front: 0.7 };
export const TRACK_CAMERAS = [
  { position: at(0, 0, 8.0, 16.4), target: at(0, 0, 4.0, 0) },
  { position: at(1, 0, 7.8, 16.6), target: at(1, 0, 3.7, 0) },
] as const;
export const TRACK_CLOSING = lifted(TRACK_CAMERAS[1]);
export const TRACK_KEEPSAKES = {
  arrive: { position: at(0, 2.98, 1.42, 1.6), rotation: [0, -0.1, 0], scale: 1.02 },
  leave: { position: at(1, -2.38, 0.02, 4.0), rotation: [-0.2, 0.06, 0], scale: 0.98 },
} as const;
export const TRACK_SETS = [room(MACHINES, 0), room(MACHINES, 1)] as const;

const PRESS: Mood = { id: 'press-room', background: '#0d0b09', key: '#ffeccc', lamp: '#ff9d52', cool: '#cfd8e4', wall: '#4a4034', front: 0.7 };
export const PRESS_CAMERAS = [
  { position: at(0, 0, 8.0, 16.4), target: at(0, 0, 4.0, 0) },
  { position: at(1, 0, 8.0, 16.4), target: at(1, 0, 4.0, 0) },
  { position: at(2, 0, 8.0, 16.4), target: at(2, 0, 4.0, 0) },
] as const;
export const PRESS_CLOSING = lifted(PRESS_CAMERAS[2]);
export const PRESS_KEEPSAKES = {
  arrive: { position: at(0, 2.94, 1.5, 1.7), rotation: [0, -0.1, 0], scale: 1.02 },
  leave: { position: at(2, -1.7, 0.2, 4.05), rotation: [-0.2, 0.06, 0], scale: 0.84 },
} as const;
export const PRESS_SETS = [room(PRESS, 0), room(PRESS, 1), room(PRESS, 2)] as const;
