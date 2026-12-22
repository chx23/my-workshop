import { CELLS, Grid, PLAIN_ORDER, RODS, TALL, type Moves } from './board.ts';

/**
 * Proofs instead of scores: can the side to move complete a line whatever the other side does,
 * within so many moves? The puzzles and the exhibits are checked with this, not with a network.
 */
const ends = (g: Grid, side: number, rod: number) => g.tall[rod] < TALL && g.completes(side, rod + 16 * g.tall[rod]);

/* Many orders of the same moves lead to one position. What was found out about it is kept, with the
 * whole position and whose turn it is beside it, so that a proof never rests on two positions that only look alike. */
let size = 1 << 17;
let place = new Int32Array(size * 5), yes = new Int8Array(size), no = new Int8Array(size);
/** Long proofs meet far more positions than the small table holds, and would work the same things out again and again. The page never asks for one. */
function room(within: number): void {
  if (within < 13 || size > 1 << 17) return;
  size = 1 << 21;
  place = new Int32Array(size * 5);
  yes = new Int8Array(size);
  no = new Int8Array(size);
}
function slot(g: Grid): number {
  const [a, c] = g.lo, [b, d] = g.hi, side = g.count & 1;
  let h = side ^ Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b) ^ Math.imul(c, 0xc2b2ae35) ^ Math.imul(d, 0x27d4eb2f);
  h ^= h >>> 15;
  const i = (Math.imul(h, 0x2c1b3c6d) >>> 7) & (size - 1), k = i * 5;
  if (place[k] !== a || place[k + 1] !== b || place[k + 2] !== c || place[k + 3] !== d || place[k + 4] !== side || (yes[i] === 0 && no[i] === 0)) {
    place[k] = a;
    place[k + 1] = b;
    place[k + 2] = c;
    place[k + 3] = d;
    place[k + 4] = side;
    yes[i] = 127;
    no[i] = 0;
  }
  return i;
}

/**
 * The side to move completes a line within `within` moves (its own and the answers, so an odd number).
 * Short wins are looked for first: that is much faster than one search to the full depth.
 */
export function forces(g: Grid, within: number): boolean {
  room(within);
  for (let n = 1; n < within; n += 2) if (force(g, n)) return true;
  return force(g, within);
}
function force(g: Grid, within: number): boolean {
  const me = g.count & 1, you = me ^ 1;
  for (let r = 0; r < RODS; r += 1) if (ends(g, me, r)) return true;
  if (within < 3) return false;
  let must = -1;
  for (let r = 0; r < RODS; r += 1) if (ends(g, you, r)) {
    if (must >= 0) return false;
    must = r;
  }
  if (within >= 5) {
    const i = slot(g);
    if (yes[i] <= within) return true;
    if (no[i] >= within) return false;
  }
  let won = false;
  for (const r of PLAIN_ORDER) {
    if (g.tall[r] >= TALL || (must >= 0 && r !== must)) continue;
    g.play(r);
    won = lost(g, within - 1);
    g.undo(r);
    if (won) break;
  }
  if (within >= 5) {
    // the search below may have used the same slot for another position
    const i = slot(g);
    if (won) yes[i] = Math.min(yes[i], within);
    else no[i] = Math.max(no[i], within);
  }
  return won;
}
/** Whatever the side to move plays, the other side completes a line within `within` moves. */
export function helpless(g: Grid, within: number): boolean {
  room(within);
  for (let n = 2; n < within; n += 2) if (lost(g, n)) return true;
  return lost(g, within);
}
function lost(g: Grid, within: number): boolean {
  // one answer and one more move are needed at the very least
  if (within < 2 || g.count === CELLS) return false;
  const me = g.count & 1, you = me ^ 1;
  for (let r = 0; r < RODS; r += 1) if (ends(g, me, r)) return false;
  let must = -1;
  for (let r = 0; r < RODS; r += 1) if (ends(g, you, r)) {
    if (must >= 0) return true;
    must = r;
  }
  for (const r of PLAIN_ORDER) {
    if (g.tall[r] >= TALL || (must >= 0 && r !== must)) continue;
    g.play(r);
    const beaten = force(g, within - 1);
    g.undo(r);
    if (!beaten) return false;
  }
  return true;
}

/** Moves after which the win can no longer be stopped. */
export function winningMoves(moves: Moves, within: number): number[] {
  const g = new Grid(moves), out: number[] = [];
  for (let r = 0; r < RODS; r += 1) {
    if (g.tall[r] >= TALL) continue;
    const at = g.play(r);
    if (at || helpless(g, within - 1)) out.push(r);
    g.undo(r);
  }
  return out;
}
/** After this move the other side cannot force a win within `within` moves. */
export function holds(moves: Moves, rod: number, within: number): boolean {
  const g = new Grid(moves);
  return g.tall[rod] < TALL && (g.play(rod) || !forces(g, within));
}
/** All moves that hold. */
export const safeMoves = (moves: Moves, within: number): number[] => Array.from({ length: RODS }, (_, r) => r).filter((r) => holds(moves, r, within));
