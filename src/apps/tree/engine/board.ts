/**
 * Four in a row in space: sixteen rods, four beads high. A game is the list of rods that were
 * played; whoever moves first owns the beads with even numbers.
 * A cell is `rod + 16 × level`, a rod is `column + 4 × row`.
 */
export const RODS = 16;
export const TALL = 4;
export const CELLS = RODS * TALL;
export type Side = 0 | 1;
export type Moves = readonly number[];

export const cellAt = (column: number, row: number, level: number) => column + 4 * row + 16 * level;
export const rodName = (rod: number) => `${'ABCD'[rod & 3]}${(rod >> 2) + 1}`;
export const sideOf = (moves: Moves): Side => (moves.length & 1) as Side;

/** Every straight run of four cells, found by walking from each cell in each of the thirteen directions. */
function findLines(): number[][] {
  const found: number[][] = [];
  const inside = (v: number) => v >= 0 && v < 4;
  for (let level = 0; level < 4; level += 1) for (let row = 0; row < 4; row += 1) for (let column = 0; column < 4; column += 1) {
    for (let dl = 0; dl <= 1; dl += 1) for (let dr = -1; dr <= 1; dr += 1) for (let dc = -1; dc <= 1; dc += 1) {
      // of two opposite directions only one is walked
      if (dl === 0 && (dr < 0 || (dr === 0 && dc <= 0))) continue;
      if (![column + 3 * dc, row + 3 * dr, level + 3 * dl].every(inside)) continue;
      found.push([0, 1, 2, 3].map((k) => cellAt(column + k * dc, row + k * dr, level + k * dl)));
    }
  }
  return found;
}
export const LINES: readonly (readonly number[])[] = findLines();

const bit = (cell: number) => 1 << (cell & 31);
const half = (cells: readonly number[], upper: boolean) => cells.reduce((m, c) => (c >= 32 === upper ? m | bit(c) : m), 0);
/** Each line as 64 bits, split in two halves of 32: levels one and two, levels three and four. */
export const LINE_LO = Int32Array.from(LINES, (l) => half(l, false));
export const LINE_HI = Int32Array.from(LINES, (l) => half(l, true));
/** The lines through each cell, at most seven. */
export const THROUGH: readonly Uint8Array[] = Array.from({ length: CELLS }, (_, c) => Uint8Array.from(LINES.flatMap((l, i) => (l.includes(c) ? [i] : []))));
/** Rods in the order an unadvised player would look at them: those with the most lines first. */
export const PLAIN_ORDER: readonly number[] = Array.from({ length: RODS }, (_, r) => r).sort((a, b) => {
  const worth = (r: number) => [0, 1, 2, 3].reduce((n, l) => n + THROUGH[r + 16 * l].length, 0);
  return worth(b) - worth(a) || a - b;
});

/** The board while a search walks over it: one bit for each bead, changed in place. */
export class Grid {
  readonly lo = new Int32Array(2);
  readonly hi = new Int32Array(2);
  readonly tall = new Uint8Array(RODS);
  count = 0;

  constructor(moves: Moves = []) {
    for (const rod of moves) this.play(rod);
  }
  /** Drops a bead of the side to move and says whether it completes a line. */
  play(rod: number): boolean {
    const side = this.count & 1, cell = rod + 16 * this.tall[rod];
    this.tall[rod] += 1;
    this.count += 1;
    if (cell < 32) this.lo[side] |= bit(cell);
    else this.hi[side] |= bit(cell);
    return this.completes(side, cell);
  }
  undo(rod: number): void {
    this.count -= 1;
    this.tall[rod] -= 1;
    const side = this.count & 1, cell = rod + 16 * this.tall[rod];
    if (cell < 32) this.lo[side] &= ~bit(cell);
    else this.hi[side] &= ~bit(cell);
  }
  /** Whether this side has a full line through this cell, the cell itself taken as its own. */
  completes(side: number, cell: number): boolean {
    const lo = cell < 32 ? this.lo[side] | bit(cell) : this.lo[side];
    const hi = cell < 32 ? this.hi[side] : this.hi[side] | bit(cell);
    const lines = THROUGH[cell];
    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i], a = LINE_LO[l], b = LINE_HI[l];
      if ((lo & a) === a && (hi & b) === b) return true;
    }
    return false;
  }
  has(side: number, cell: number): boolean {
    return ((cell < 32 ? this.lo[side] : this.hi[side]) & bit(cell)) !== 0;
  }
}

export interface Outcome {
  readonly over: boolean;
  /** null: a draw, or not over yet. */
  readonly winner: Side | null;
  /** The cells of the finished line. */
  readonly line: readonly number[] | null;
}
/** How a game stands. Moves after the end would be a bug of the caller. */
export function outcome(moves: Moves): Outcome {
  const g = new Grid(moves);
  for (const side of [0, 1] as const) {
    const i = LINES.findIndex((l) => l.every((c) => g.has(side, c)));
    if (i >= 0) return { over: true, winner: side, line: LINES[i] };
  }
  return { over: g.count === CELLS, winner: null, line: null };
}
export function heights(moves: Moves): number[] {
  const h = Array.from({ length: RODS }, () => 0);
  for (const r of moves) h[r] += 1;
  return h;
}
export const legal = (moves: Moves, rod: number) => Number.isInteger(rod) && rod >= 0 && rod < RODS && heights(moves)[rod] < TALL;
/** The cell each bead went to, in playing order. */
export function cellsOf(moves: Moves): number[] {
  const h = Array.from({ length: RODS }, () => 0);
  return moves.map((r) => r + 16 * h[r]++);
}
/** A list of rods that really can be played in this order, with nobody having won before the last bead. */
export function isGame(x: unknown): x is number[] {
  if (!Array.isArray(x) || x.length > CELLS) return false;
  const g = new Grid();
  let won = false;
  for (const r of x) {
    if (won || !Number.isInteger(r) || r < 0 || r >= RODS || g.tall[r] >= TALL) return false;
    won = g.play(r);
  }
  return true;
}
