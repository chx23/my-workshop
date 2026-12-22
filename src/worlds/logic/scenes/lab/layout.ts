import type { V3 } from '../../../../platform/three/primitives.tsx';
import type { StageSet } from '../../../../platform/three/sets/types.ts';

/*
 * The electronics lab. Every chapter works at one stretch of the same bench; the scenes of a
 * chapter are places along it, and the camera slides from one to the next.
 */

export const STEP = 19;
export const WALL_Z = -12.6;
export const BENCH_Z = [-12.4, 10.6] as const;

export interface BoardSize {
  readonly width: number;
  readonly depth: number;
  /** Middle of the board on the bench. */
  readonly z: number;
}
export const SMALL: BoardSize = { width: 6.9, depth: 5.8, z: -1 };
export const PLAIN: BoardSize = { width: 11.4, depth: 10.2, z: -1.5 };
export const DEEP: BoardSize = { width: 11.8, depth: 12.6, z: -1.9 };
/** The main board the computer is put together on. */
export const MAIN: BoardSize = { width: 12.6, depth: 12, z: -1.6 };

/** Thickness of the mat everything stands on. */
export const MAT = 0.09;
/** Height of a board on its brass feet, above the mat. */
export const BOARD_TOP = 0.34;
/** The sloping panel in front of a board. */
export const PANEL_D = 2.05;
export const PANEL_TILT = 0.24;
export const panelAt = (front: number): V3 => [0, 0.2, front + PANEL_D / 2 + 0.42];

/** The parts tray, and the desk it lies on with the clock beside it. */
export const TRAY = { width: 7.9, depth: 2.7 } as const;
export const deskAt = (b: BoardSize) => ({ z: frontOf(b) + (b === SMALL ? 3.55 : 3.95), scale: b === SMALL ? 0.75 : 1 });
export const TRAY_X = -1.4;
/** Wells of a tray in rows and columns, filled from the back left. */
export function wells(n: number, rows = n <= 4 ? 1 : n <= 10 ? 2 : 3) {
  const cols = Math.max(rows === 1 ? 3 : 1, Math.ceil(n / rows));
  const [w, d] = [(TRAY.width - 0.3) / cols, (TRAY.depth - 0.3) / rows];
  return { rows, cols, w, d, at: (i: number): readonly [number, number] => [((i % cols) - (cols - 1) / 2) * w, (Math.floor(i / cols) - (rows - 1) / 2) * d] };
}

export const frontOf = (b: BoardSize) => b.z + b.depth / 2;
export const backOf = (b: BoardSize) => b.z - b.depth / 2;

export function benchCamera(i: number, size: BoardSize) {
  if (size === SMALL) return { position: [i * STEP, 14, 13.5], target: [i * STEP, 0, -0.3] } as const;
  return size === DEEP || size === MAIN
    ? ({ position: [i * STEP, 23.6, 20.6], target: [i * STEP, 0, -1.75] } as const)
    : ({ position: [i * STEP, 19.8, 18.4], target: [i * STEP, 0, -0.7] } as const);
}

/** How tall a name lying flat at depth `z` has to be to read as 12 px letters on a 1440 x 900 screen. */
export function legible(size: BoardSize, z: number): number {
  const { position: e, target: t } = benchCamera(0, size);
  const far = Math.hypot(t[1] - e[1], t[2] - e[2]);
  const [fy, fz] = [(t[1] - e[1]) / far, (t[2] - e[2]) / far];
  const [dy, dz] = [0.9 - e[1], z - e[2]];
  const depth = dy * fy + dz * fz;
  // screen height gained per unit of depth on the bench; the stage is 840 px high at fov 42
  const slope = (-fy * depth - (dz * -fy + dy * fz) * fz) / depth ** 2;
  return 12.6 / 0.74 / ((420 / Math.tan((21 * Math.PI) / 180)) * Math.abs(slope));
}

/**
 * The keepsake of the last chapter stands on the bench to the left: the camera starts there and
 * slides over to the first board. This chapter's own is set down in front, where the tray stood
 * while there was still work to do.
 */
export function keepsakePlaces(first: BoardSize, i: number, last: BoardSize) {
  // leaning back towards the camera, and larger where the camera stands further away: its words are to be read
  const scale = first === SMALL ? 1.35 : first === PLAIN ? 1.75 : 2.05;
  return {
    arrive: { position: [-first.width / 2 - 2.5 - scale * 1.45, 0.02 + scale * 0.16, frontOf(first) - 1] as V3, rotation: [-0.34, 0.2, 0] as V3, scale },
    leave: { position: [i * STEP + KEEPSAKE_X, 1.35, frontOf(last) + 5.2] as V3, rotation: [-0.42, 0, 0] as V3, scale: 1.3 },
  };
}

/** Where a chapter's own keepsake stands, from the middle of its last board. */
const KEEPSAKE_X = -1.5;
/** Switches it stands in front of: their floating labels would be drawn across it. */
export const behindKeepsake = (x: number) => Math.abs(x - KEEPSAKE_X) < 2.2;

/** The last look at a finished chapter: a little to one side, with the whole bench and the keepsake in sight. */
export function closingView(i: number, size: BoardSize) {
  const deep = size === MAIN ? 1.6 : 0;
  return { position: [i * STEP + 2.6, 19.2 + deep, 18.6 + deep], target: [i * STEP, 0.2, -1.3 - deep * 0.7] } as const;
}

// one object for every set: the reflections are baked once per environment
const env: StageSet['env'] = {
  top: '#7d8f9c',
  horizon: '#66767c',
  bottom: '#20282a',
  intensity: 0.62,
  panels: [
    { size: [8, 14], color: '#e6f1ff', power: 6.5, at: [-16, 9, 3] },
    { size: [8, 14], color: '#d6e7fb', power: 4.5, at: [-16, 9, -10] },
    { size: [14, 6], color: '#dfe9f2', power: 1.6, at: [2, 15, 2] },
    { size: [3, 6], color: '#ffd9a4', power: 2.2, at: [15, 5, 4] },
    { size: [16, 2], color: '#c4d2da', power: 1, at: [0, 4, 18] },
  ],
};

/** Cold daylight from the high windows on the left; one warm lamp stays with the player. */
export function daylight(i: number, chapter: number): StageSet {
  const x = i * STEP;
  // later in the chapter list, later in the day: the light comes in a little lower and steeper across
  const low = chapter * 0.9;
  return {
    id: 'logic-lab',
    background: '#232c30',
    fog: [46, 120],
    exposure: 1.04,
    ambient: 0.2,
    sky: ['#cfe0ee', '#2a2c28', 0.62],
    sun: { at: [x - 15, 19 - low, 7 + low * 0.6], look: [x + 0.4, 0, -1.6], color: '#e4efff', intensity: 3, span: 15 },
    lamp: { at: [x + 7.4, 6.2, 5.4], color: '#ffcf96', intensity: 62, distance: 17 },
    env,
    occlusion: { radius: 0.6, intensity: 2.2 },
  };
}
