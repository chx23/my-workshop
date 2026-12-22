import { Grid, type Moves } from './board.ts';
import { randomOf } from './random.ts';
import { think, type Limits, type Method } from './search.ts';

/** Two settings of the machine play each other. Games come in pairs: one opening, both ways round. */
export interface Player {
  readonly method: Method;
  readonly limits: Limits;
}
export const OPENING = 6;
export const ARENA_SEED = 4041;

/** Six random beads, nobody having won or having a line that could be finished at once. */
export function opening(pair: number): Moves {
  const r = randomOf(ARENA_SEED + pair * 9973);
  for (;;) {
    const g = new Grid(), moves: number[] = [];
    let quiet = true;
    while (moves.length < OPENING && quiet) {
      const rod = Math.floor(r() * 16);
      if (g.tall[rod] >= 4) continue;
      quiet = !g.play(rod);
      moves.push(rod);
    }
    for (let k = 0; k < 16 && quiet; k += 1) if (g.tall[k] < 4) quiet = !g.completes(g.count & 1, k + 16 * g.tall[k]) && !g.completes((g.count & 1) ^ 1, k + 16 * g.tall[k]);
    if (quiet) return moves;
  }
}
export interface Game {
  readonly moves: Moves;
  /** 1: the first of the two players won, −1: it lost, 0: a draw. */
  readonly result: 1 | 0 | -1;
}
/** Even games: `a` moves first. The next game has the same opening with `b` first. */
export function game(a: Player, b: Player, index: number): Game {
  const moves = [...opening(index >> 1)];
  const g = new Grid(moves);
  const swap = index & 1;
  while (g.count < 64) {
    const turn = (g.count & 1) ^ swap;
    const { method, limits } = turn ? b : a;
    const { rod } = think(moves, method, limits);
    moves.push(rod);
    if (g.play(rod)) return { moves, result: turn ? -1 : 1 };
  }
  return { moves, result: 0 };
}

export interface Tally {
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
}
/** Share of points of the first player (a draw is half a point) with its 95 % Wilson interval. */
export function share({ won, drawn, lost }: Tally): { readonly rate: number; readonly low: number; readonly high: number } {
  const n = won + drawn + lost, p = (won + drawn / 2) / n, z = 1.96;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const reach = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return { rate: p, low: mid - reach, high: mid + reach };
}
