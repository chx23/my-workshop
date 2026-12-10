/**
 * Tic-tac-toe rules and an exact minimax solver used as ground truth for MCTS (course Ch10
 * p101–117: game trees, why exhaustive search breaks down, Monte Carlo tree search).
 *
 * Cells are row-major: 0 empty, 1 = X, 2 = O. X always moves first.
 */

export type Cell = 0 | 1 | 2;
export type TttBoard = readonly Cell[];
export type Player = 1 | 2;
export type GameResult = Player | 'draw' | null;

export const LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export const EMPTY_TTT: TttBoard = [0, 0, 0, 0, 0, 0, 0, 0, 0];

/** Parses "X.O/.O./X.." ('.', '_' or '-' empty). */
export function parseTtt(text: string): TttBoard {
  const s = text.replace(/[\s/|]/g, '').toUpperCase();
  if (!/^[XO._-]{9}$/.test(s)) throw new RangeError(`not a tic-tac-toe board: "${text}"`);
  const b = s.split('').map((ch) => (ch === 'X' ? 1 : ch === 'O' ? 2 : 0)) as Cell[];
  const x = b.filter((v) => v === 1).length;
  const o = b.filter((v) => v === 2).length;
  if (x !== o && x !== o + 1) throw new RangeError(`impossible move counts X=${x} O=${o}`);
  return b;
}

export function formatTtt(b: TttBoard): string {
  const s = b.map((v) => (v === 1 ? 'X' : v === 2 ? 'O' : '.')).join('');
  return `${s.slice(0, 3)}/${s.slice(3, 6)}/${s.slice(6)}`;
}

export function isTttBoard(b: unknown): b is TttBoard {
  return Array.isArray(b) && b.length === 9 && b.every((v) => v === 0 || v === 1 || v === 2);
}

export function toMove(b: TttBoard): Player {
  const x = b.filter((v) => v === 1).length;
  const o = b.filter((v) => v === 2).length;
  return x === o ? 1 : 2;
}

export function other(p: Player): Player {
  return p === 1 ? 2 : 1;
}

export function result(b: TttBoard): GameResult {
  for (const [a, c, d] of LINES) {
    if (b[a] !== 0 && b[a] === b[c] && b[a] === b[d]) return b[a] as Player;
  }
  return b.every((v) => v !== 0) ? 'draw' : null;
}

export function legalMoves(b: TttBoard): number[] {
  if (result(b) !== null) return [];
  const out: number[] = [];
  b.forEach((v, i) => {
    if (v === 0) out.push(i);
  });
  return out;
}

export function play(b: TttBoard, cell: number): TttBoard {
  if (!Number.isInteger(cell) || cell < 0 || cell > 8 || b[cell] !== 0 || result(b) !== null) {
    throw new RangeError(`illegal move ${cell} on ${formatTtt(b)}`);
  }
  const next = b.slice();
  next[cell] = toMove(b);
  return next;
}

const memo = new Map<string, number>();

/** Game value for the player to move: +1 forced win, 0 draw, −1 forced loss. */
export function minimaxValue(b: TttBoard): number {
  const r = result(b);
  if (r === 'draw') return 0;
  if (r !== null) return r === toMove(b) ? 1 : -1;
  const key = b.join('');
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  let best = -2;
  for (const m of legalMoves(b)) best = Math.max(best, 0 - minimaxValue(play(b, m)));
  memo.set(key, best);
  return best;
}

/** Every move that keeps the best achievable value (the solver's answer set). */
export function bestMoves(b: TttBoard): number[] {
  const moves = legalMoves(b);
  const scored = moves.map((m) => ({ m, v: 0 - minimaxValue(play(b, m)) }));
  const top = Math.max(...scored.map((s) => s.v));
  return scored.filter((s) => s.v === top).map((s) => s.m);
}

export const CELL_NAMES: readonly string[] = ['左上', '上中', '右上', '左中', '中心', '右中', '左下', '下中', '右下'];
