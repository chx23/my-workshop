import type { V3 } from '../../../../platform/three/primitives.tsx';
import { COLS, ROWS } from '../../levels/arrayRuntime.ts';
import { onPlane } from '../archive/plane.ts';

/**
 * One tray of 32 cells, eight to a row, back to front. The three acts number it differently:
 * 100…119 for the array, 0x30…0x4F for the list, 1…15 for the tree.
 */
export const CELLS = 32;
export const ACROSS = 8;
export const BED = { x: 0.2, y: 1.02, z: 0.15, tilt: 0.42 } as const;
export const PITCH = { x: 1.3, z: 1.16 } as const;
/** Turn of a tile that lies in the tray and of one that stands on the board behind it. */
export const LYING: V3 = [BED.tilt - Math.PI / 2, 0, 0];
export const STANDING: V3 = [-0.14, 0, 0];

/** Middle of cell `k`, `off` above its floor. */
export const bedAt = (k: number, off = 0.14): V3 => onPlane(BED, ((k % ACROSS) - (ACROSS - 1) / 2) * PITCH.x, off, (Math.floor(k / ACROSS) - 1.5) * PITCH.z - 0.15);

/** The front board of cell `k`, where its number is printed. */
export const lipAt = (k: number): V3 => onPlane(BED, ((k % ACROSS) - (ACROSS - 1) / 2) * PITCH.x, 0.24, (Math.floor(k / ACROSS) - 1) * PITCH.z - 0.16);

/** The score table: four students down, five marks across. */
export const BOARD = { x: 0.2, y: 4.05, z: -3.1, dx: 1.08, dy: 0.72 } as const;
export const boardAt = (i: number, j: number): V3 => {
  const y = ((ROWS - 1) / 2 - (i - 1)) * BOARD.dy;
  return [BOARD.x + (j - 1 - (COLS - 1) / 2) * BOARD.dx, BOARD.y + y * Math.cos(0.14), BOARD.z - y * Math.sin(0.14) + 0.14];
};

/** Where the node of tree cell `i` (1-based) hangs: level by level, each under its parent. */
export function airAt(i: number): V3 {
  const level = Math.floor(Math.log2(i));
  const n = 2 ** level;
  return [BED.x + ((i - n + 0.5) / n - 0.5) * 11.2, 5.35 - level * 0.86, -2.9 + level * 0.06];
}

/** The tiles waiting in front of the tray. */
export const rackAt = (k: number): V3 => [BED.x + (k - 3.5) * 1.06, 0.4, 3.5];

/**
 * The same twenty tiles serve all three acts. Who a tile is: [row, column] of the table, then a
 * name, a pointer or a letter; tiles nobody needs lie under the tray.
 */
export const TILES = ROWS * COLS;
export const LIST_TILES: Readonly<Record<string, { readonly name: number; readonly pointer: number }>> = {
  Alice: { name: 0, pointer: 1 },
  Bill: { name: 5, pointer: 6 },
  Carol: { name: 10, pointer: 11 },
  David: { name: 15, pointer: 16 },
  Fred: { name: 4, pointer: 9 },
};
export const LETTER_TILES: Readonly<Record<string, number>> = { A: 0, B: 5, C: 10, D: 15, E: 1, F: 4, G: 6, H: 11 };
