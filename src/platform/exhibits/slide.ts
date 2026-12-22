import { rng } from '../three/textures.ts';

/** A board of nine cells; 0 is the gap. */
export type Board = readonly number[];
export const SOLVED: Board = [1, 2, 3, 4, 5, 6, 7, 8, 0];

export interface Slide {
  readonly tile: number;
  readonly from: number;
  readonly to: number;
}
const beside = (a: number, b: number) => Math.abs((a % 3) - (b % 3)) + Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) === 1;
export const legal = (board: Board, s: Slide): boolean => board[s.from] === s.tile && board[s.to] === 0 && beside(s.from, s.to);
export function apply(board: Board, s: Slide): Board {
  const next = [...board];
  next[s.to] = s.tile;
  next[s.from] = 0;
  return next;
}

/** A walk away from the solved board without ever undoing the last slide, and the same walk home. */
export function errand(length: number, seed: number): { start: Board; home: readonly Slide[]; away: readonly Slide[] } {
  const r = rng(seed);
  let board = SOLVED;
  let last = -1;
  const away: Slide[] = [];
  for (let k = 0; k < length; k += 1) {
    const to = board.indexOf(0);
    const from = Array.from({ length: 9 }, (_, i) => i).filter((i) => beside(i, to) && i !== last);
    const pick = from[Math.floor(r() * from.length)];
    const s = { tile: board[pick], from: pick, to };
    away.push(s);
    board = apply(board, s);
    last = to;
  }
  return { start: board, away, home: [...away].reverse().map((s) => ({ tile: s.tile, from: s.to, to: s.from })) };
}
