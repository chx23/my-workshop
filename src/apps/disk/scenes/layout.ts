import type { StageSet } from '../../../platform/three/sets/types.ts';
import { PASS, SECTORS, TRACKS, TURN, blockAt } from '../engine/drive.ts';
import type { DiskState } from '../model.ts';

/** One clean room, three benches in a row, the same open disk on each. */
export const PLACES = { play: 0, inspect: 30, build: 60 } as const;
export type Place = keyof typeof PLACES;
export const placeOf = (act: string): Place => (act in PLACES ? (act as Place) : 'play');
export const ROOM = { x0: -18, x1: 80, wall: -8.6 } as const;

/* ---------------- the disk, in its own plane: x right, y up, hub at the origin ---------------- */

export const PLATTER = 3;
export const RIM_TRACK = 2.66;
export const INNER_TRACK = 1.2;
export const PITCH = (RIM_TRACK - INNER_TRACK) / (TRACKS - 1);
export const trackRadius = (track: number): number => RIM_TRACK - track * PITCH;

export const PIVOT = [4.3, -1.5] as const;
export const ARM = 3.9;
const D = Math.hypot(PIVOT[0], PIVOT[1]);
const TO_PIVOT = Math.atan2(PIVOT[1], PIVOT[0]);
/** Where around the hub the head stands when it is this far out: hub, pivot and head make a triangle. */
export const headAngle = (r: number): number => TO_PIVOT + Math.acos((D * D + r * r - ARM * ARM) / (2 * D * r));
export const headAt = (track: number): [number, number] => {
  const r = trackRadius(track), a = headAngle(r);
  return [r * Math.cos(a), r * Math.sin(a)];
};
/** How the arm is turned, measured from the x axis. */
export const armAngle = (track: number): number => {
  const [x, y] = headAt(track);
  return Math.atan2(y - PIVOT[1], x - PIVOT[0]);
};
/** Track nearest to a point of the platter, or null beside the tracks. */
export function trackUnder(x: number, y: number): number | null {
  const t = Math.round((RIM_TRACK - Math.hypot(x, y)) / PITCH);
  return t >= 0 && t < TRACKS ? t : null;
}

/**
 * The platter turns anticlockwise. Its sector boundaries follow the path of the head, as on a real
 * disk, so whatever the track, the head meets the same part of the turn at the same time.
 */
export const turnOf = (time: number): number => ((time % TURN) / TURN) * Math.PI * 2;
/** Block at a point of the platter, the platter having turned by `turn`. */
export function blockUnder(x: number, y: number, turn: number): number | null {
  const track = trackUnder(x, y);
  if (track === null) return null;
  const part = (headAngle(Math.hypot(x, y)) - (Math.atan2(y, x) - turn)) / (Math.PI * 2);
  return blockAt(track, Math.floor((part - Math.floor(part)) * SECTORS) % SECTORS);
}
/** Middle of a block, on the platter itself. */
export function middleOf(block: number, along = 0.5): [number, number] {
  const r = trackRadius(Math.floor(block / SECTORS));
  const a = headAngle(r) - (((block % SECTORS) + along) * PASS * Math.PI * 2) / TURN;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/** Where the disk stands on its bench, and how far it leans back. */
export const STAND = { at: [-2.55, 3.55, -0.7] as const, lean: -0.62, scale: 1.08 } as const;
/** The same three things stand around it on every bench: a screen, a console and something in front. */
export const SCREEN = { at: [7.45, 2.92, -0.1], turn: [-0.18, -0.16, 0], width: 5.9, height: 4.0 } as const;
export const DESK = { at: [7.25, 0.9, 3.75], width: 5.9, depth: 2.9 } as const;
export const FRONT = [-1.05, 0.5, 3.95] as const;

/* ---------------- light and viewpoint ---------------- */

const cam = (place: Place) => ({ position: [PLACES[place] + 2.05, 8.0, 15.4] as const, target: [PLACES[place] + 2.05, 2.15, -0.6] as const });

const room = (place: Place): StageSet => {
  const x = PLACES[place];
  return {
    id: 'cleanroom',
    background: '#10161b',
    fog: [26, 62],
    exposure: 0.98,
    ambient: 0.17,
    sky: ['#e3f0f7', '#1b242b', 0.55],
    sun: { at: [x - 11, 12.5, 2.5], look: [x + 0.4, 1.6, -0.8], color: '#f3faff', intensity: 1.7, span: 12 },
    // the yellow light of the next room, where wafers are exposed
    lamp: { at: [x + 5.5, 6.4, -6.2], color: '#ffb73d', intensity: 120, distance: 22 },
    env: {
      top: '#5a6b76',
      horizon: '#48555e',
      bottom: '#12181c',
      intensity: 0.8,
      panels: [
        { size: [16, 2], color: '#f4fbff', power: 5.2, at: [0, 14, 7] },
        { size: [16, 2], color: '#f4fbff', power: 5.2, at: [0, 14, 1] },
        { size: [16, 2], color: '#e6f4ff', power: 4.4, at: [0, 13, -5] },
        { size: [4, 12], color: '#cfe6f4', power: 3.2, at: [-16, 6, 4] },
        { size: [14, 3.4], color: '#ffb23a', power: 3.4, at: [6, 6, -16] },
        { size: [14, 1.6], color: '#dcebf2', power: 1.5, at: [0, 2, 17] },
      ],
    },
    occlusion: { radius: 0.7, intensity: 2.2 },
  };
};
const VIEWS = Object.fromEntries((Object.keys(PLACES) as Place[]).map((p) => [p, { set: room(p), camera: cam(p) }])) as unknown as Record<Place, { set: StageSet; camera: ReturnType<typeof cam> }>;
export const view = (_: DiskState, act: string) => VIEWS[placeOf(act)];
