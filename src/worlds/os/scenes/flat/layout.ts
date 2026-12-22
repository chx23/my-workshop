import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { StageSet } from '../../../../platform/three/sets/types.ts';
import type { P2 } from '../parts.tsx';

/** One shared flat, cut open towards the viewer: kitchen, hall with the pickup rack, dining table. */
export const ROOM = { x0: -9.4, x1: 38, z0: -3.6, z1: 9.4 } as const;
export const WALL_H = 6.9;

/* kitchen */
export const FRIDGE_AT: V3 = [-1.2, 0, -2.45];
export const FRIDGE = { w: 2.5, h: 4.3, d: 1.8 } as const;
/** Where each roommate lives, and where each stands to use the fridge. */
export const HOMES: readonly P2[] = [[-4.45, 1.0], [4.1, 1.0]];
export const AT_FRIDGE: readonly P2[] = [[-3.55, -0.5], [1.15, -0.5]];
/** Passing in front of the open fridge doors on the way out. */
export const PASS: P2 = [-0.6, 1.3];
/** The front door: on the way out a person passes the lane in front of the counter. */
export const LANE: P2 = [7.0, 0.1];
export const DOOR: P2 = [7.0, -3.9];
export const CARDS_AT: V3 = [-5.45, 0.5, 5.0];
export const CLIPS: readonly V3[] = [[-2.3, 1.0, 4.9], [5.0, 1.0, 4.9]];
export const RAIL_AT: V3 = [0.72, 0.5, 5.0];
export const RESET_AT: V3 = [2.76, 0.34, 5.0];
export const RULES_AT: V3 = [3.3, 4.65, -3.42];
export const SLATE_AT: V3 = [3.3, 1.86, -2.2];

/* hall */
export const HALL = 14;
export const RACK_AT: V3 = [HALL, 1.25, -0.6];
export const RACK_R = 1.75;
/** The courier lives by the door, the hungry one on the other side. */
export const RACK_HOMES: readonly P2[] = [[HALL - 4.9, 0.9], [HALL + 4.9, 0.9]];
export const AT_RACK: readonly P2[] = [[HALL - 2.35, 0.5], [HALL + 2.35, 0.5]];
/** Peg boards in front: free places, the key, food that is ready. */
export const PEGS: readonly V3[] = [[HALL - 3.25, 0.72, 4.75], [HALL + 3.25, 0.72, 4.75], [HALL, 0.72, 4.75]];
export const PEG_GAP = 0.54;
export const LISTS: readonly V3[] = [[HALL - 3.45, 4.16, -3.4], [HALL + 3.45, 4.16, -3.4]];
export const HALL_CARDS_AT: V3 = [HALL - 6.15, 0.5, 4.9];
export const HALL_GO_AT: V3 = [HALL + 6.1, 0.4, 4.7];

/* dining table */
export const TABLE_AT: V3 = [27.6, 0, 0.3];
export const TABLE_R = 2.35;
export const TABLE_Y = 1.22;
export const SEATS = 5;
/** Two diners in front with a gap between them, so that the table stays in view. */
export const seatAngle = (i: number): number => ((i + 0.5) / SEATS) * Math.PI * 2;
/** Fork k lies between diners k − 1 and k: on the left of k. */
export const forkAngle = (k: number): number => (k / SEATS) * Math.PI * 2;
export const onRing = (angle: number, r: number): P2 => [TABLE_AT[0] + r * Math.sin(angle), TABLE_AT[2] + r * Math.cos(angle)];
export const SEAT_R = 3.02;
export const TABLE_BOARD_AT: V3 = [TABLE_AT[0] - 0.7, 4.42, -3.42];
export const RULE_CARDS_AT: V3 = [TABLE_AT[0] - 0.7, 3.12, -3.42];
export const TABLE_CARDS_AT: V3 = [TABLE_AT[0] - 4.6, 0.5, 4.5];
export const TABLE_GO_AT: V3 = [TABLE_AT[0] + 4.5, 0.4, 4.2];
export const SEAT_PEGS_AT: V3 = [TABLE_AT[0] - 5.0, 0.8, 1.4];

export const FLAT_CAMERAS = [
  { position: [1.4, 6.8, 16.4], target: [1.4, 1.7, 0] },
  { position: [HALL + 0.4, 7.6, 16.2], target: [HALL + 0.4, 1.7, 0] },
  { position: [28.4, 10.6, 13.4], target: [28.4, 1.0, 0.2] },
] as const;
export const FLAT_CLOSING = { position: [-7.0, 15.8, 21.4], target: [13.4, -0.3, 0.9] } as const;

export const FLAT_KEEPSAKES = {
  arrive: { position: [-6.75, 1.02, 1.4], rotation: [0, 0.2, 0], scale: 1.08 },
  leave: { position: [20.8, 0.02, 5.2], rotation: [0, 0, 0], scale: 1.35 },
} as const;

const LAMPS: readonly V3[] = [[1.6, 6.6, 2.2], [HALL + 0.6, 6.6, 2.4], [27.6, 7.0, 2.6]];
const room = (act: 0 | 1 | 2): StageSet => {
  const x = LAMPS[act][0];
  return {
    id: 'shared-flat',
    background: '#0d1018',
    fog: [34, 84],
    exposure: 1.06,
    ambient: 0.16,
    sky: ['#b9c9ea', '#2a1d14', 0.55],
    // the last daylight from the window side; the pendant lamp over each corner does the rest
    sun: { at: [x - 9, 13, 11], look: [x, 1, 0], color: '#ffd9ae', intensity: 1.9, span: act === 2 ? 17 : 13 },
    lamp: { at: LAMPS[act], color: '#ffbe78', intensity: act === 2 ? 92 : 120, distance: 46 },
    env: {
      top: '#38404f',
      horizon: '#5b5046',
      bottom: '#1a130f',
      intensity: 0.8,
      panels: [
        { size: [16, 8], color: '#ffe3bd', power: 3, at: [0, 14, 5] },
        { size: [5, 14], color: '#a9c2ff', power: 5.2, at: [-16, 6, 5] },
        { size: [4, 10], color: '#ffc27e', power: 4, at: [16, 6, 3] },
        { size: [18, 2.4], color: '#ffe8c8', power: 1.9, at: [0, 5, -16] },
        { size: [12, 1.4], color: '#ffd9a6', power: 1.8, at: [0, 2, 17] },
      ],
    },
    occlusion: { radius: 0.7, intensity: 2.4 },
  };
};
export const FLAT_SETS = [room(0), room(1), room(2)] as const;
export const LAMP_X = LAMPS.map((l) => l[0]);
