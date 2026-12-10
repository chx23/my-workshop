/**
 * Eight-puzzle state space (Brookshear Ch. 11 / course Ch10 p58–74).
 *
 * A board is 9 cells in row-major order; 0 is the hole. The goal is
 *   1 2 3
 *   4 5 6
 *   7 8 _
 */

export type Board = readonly number[];

export const GOAL: Board = [1, 2, 3, 4, 5, 6, 7, 8, 0];

/** Course start state of the search-tree slides: 135 / 42_ / 786. */
export const COURSE_START: Board = [1, 3, 5, 4, 2, 0, 7, 8, 6];

/** Course heuristic example (p69): 152 / 48_ / 763, projected cost 7. */
export const COURSE_HEURISTIC_EXAMPLE: Board = [1, 5, 2, 4, 8, 0, 7, 6, 3];

/** Which way a tile slides into the hole. */
export type MoveDir = 'up' | 'down' | 'left' | 'right';

export interface PuzzleMove {
  readonly tile: number;
  readonly dir: MoveDir;
}

export interface Neighbor {
  readonly board: Board;
  readonly move: PuzzleMove;
}

/** True when `b` holds each of 0..8 exactly once. */
export function isBoard(b: unknown): b is Board {
  if (!Array.isArray(b) || b.length !== 9) return false;
  const seen = new Set<number>();
  for (const v of b) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 8 || seen.has(v)) return false;
    seen.add(v);
  }
  return true;
}

/**
 * Parses "135/42_/786", "135 42_ 786" or "135420786" ('_' or '0' is the hole).
 * Throws on anything that is not a permutation of 0..8.
 */
export function parseBoard(text: string): Board {
  const digits = text.replace(/[\s/|,]/g, '').replace(/_/g, '0');
  if (!/^[0-8]{9}$/.test(digits)) throw new RangeError(`not an eight-puzzle board: "${text}"`);
  const board = digits.split('').map(Number);
  if (!isBoard(board)) throw new RangeError(`tiles must be 0..8 exactly once: "${text}"`);
  return board;
}

export function boardKey(b: Board): string {
  return b.join('');
}

/** "135/42_/786" — the compact form the course slides use. */
export function formatBoard(b: Board): string {
  const s = b.map((v) => (v === 0 ? '_' : String(v))).join('');
  return `${s.slice(0, 3)}/${s.slice(3, 6)}/${s.slice(6)}`;
}

export function isGoal(b: Board): boolean {
  return b.every((v, i) => v === GOAL[i]);
}

/** Number of tile pairs out of order (hole ignored). */
export function inversions(b: Board): number {
  const tiles = b.filter((v) => v !== 0);
  let n = 0;
  for (let i = 0; i < tiles.length; i += 1) {
    for (let j = i + 1; j < tiles.length; j += 1) if (tiles[i] > tiles[j]) n += 1;
  }
  return n;
}

/**
 * On a 3×3 board a slide never changes inversion parity, and the goal has 0 inversions,
 * so exactly the boards with an even inversion count can reach it (9!/2 = 181 440 states).
 */
export function isSolvable(b: Board): boolean {
  return inversions(b) % 2 === 0;
}

/**
 * Children in the course's order: the tile below the hole moves up, the tile on the left
 * moves right, the tile above moves down, the tile on the right moves left. For 135/42_/786
 * this yields "Move 6 Up, Move 2 Right, Move 5 Down" exactly as on slide 63.
 */
export function neighbors(b: Board): Neighbor[] {
  const hole = b.indexOf(0);
  const r = Math.floor(hole / 3);
  const c = hole % 3;
  const out: Neighbor[] = [];
  const slide = (from: number, dir: MoveDir) => {
    const next = b.slice();
    next[hole] = b[from];
    next[from] = 0;
    out.push({ board: next, move: { tile: b[from], dir } });
  };
  if (r < 2) slide(hole + 3, 'up');
  if (c > 0) slide(hole - 1, 'right');
  if (r > 0) slide(hole - 3, 'down');
  if (c < 2) slide(hole + 1, 'left');
  return out;
}

/** Slides `tile` into the hole if it is adjacent; otherwise returns null. */
export function slideTile(b: Board, tile: number): Board | null {
  const n = neighbors(b).find((x) => x.move.tile === tile);
  return n ? n.board : null;
}

/** Sum over tiles of |row − goalRow| + |col − goalCol| (the course's "projected cost"). */
export function manhattan(b: Board): number {
  let d = 0;
  b.forEach((v, i) => {
    if (v === 0) return;
    const g = v - 1;
    d += Math.abs(Math.floor(i / 3) - Math.floor(g / 3)) + Math.abs((i % 3) - (g % 3));
  });
  return d;
}

/** Per-tile Manhattan distances (0 for the hole), for drawing the course's red numbers. */
export function tileDistances(b: Board): number[] {
  return b.map((v, i) => {
    if (v === 0) return 0;
    const g = v - 1;
    return Math.abs(Math.floor(i / 3) - Math.floor(g / 3)) + Math.abs((i % 3) - (g % 3));
  });
}

/** Number of tiles not on their goal cell. */
export function misplaced(b: Board): number {
  return b.reduce((n, v, i) => n + (v !== 0 && v !== GOAL[i] ? 1 : 0), 0);
}

export const MOVE_DIR_ZH: Readonly<Record<MoveDir, string>> = { up: '上', down: '下', left: '左', right: '右' };

export function describeMove(m: PuzzleMove): string {
  return `${m.tile} 往${MOVE_DIR_ZH[m.dir]}`;
}
