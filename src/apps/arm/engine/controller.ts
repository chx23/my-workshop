import { judgeEach, judgeTogether, TOGETHER_OPS } from './judge.ts';
import { read, READER_OPS, shares, type ReaderId } from './readers.ts';
import { search, type Brain, type SearchResult } from './solver.ts';

/** What the machine is built from: an eye, a rule, a way to search, and how careful it is. */
export interface Controller {
  readonly eye: ReaderId;
  /** Use the fact that every digit appears exactly once. */
  readonly rule: boolean;
  readonly brain: Brain;
  /** Below this certainty the machine stops and calls a person. 0: never. */
  readonly stop: number;
}

/**
 * How a round ends. `done`: the puzzle is finished. `asked`: it called for help. The rest are
 * failures: `repeat` read one digit twice, `stuck` tried every board it could reach,
 * `wrong` pushed the tiles, felt finished, and was not.
 */
export type Ending = 'done' | 'asked' | 'repeat' | 'stuck' | 'wrong';

export interface Round {
  /** What the machine believes stands on each cell; 0 is the hole. */
  readonly seen: readonly number[];
  /** Shares of 1…8 per cell; empty for the hole. */
  readonly shares: readonly (readonly number[])[];
  readonly sure: number;
  readonly repeated: readonly number[];
  readonly ending: Ending;
  readonly plan: SearchResult | null;
  /** Multiply–adds of the eye and basic steps of the rest. */
  readonly ops: { readonly eye: number; readonly rule: number; readonly brain: number };
}

export const totalOps = (r: Round) => r.ops.eye + r.ops.rule + r.ops.brain;

export function push(board: readonly number[], cell: number): number[] {
  const next = board.slice();
  next[board.indexOf(0)] = board[cell];
  next[cell] = 0;
  return next;
}
export const isFinished = (b: readonly number[]) => b.every((v, i) => v === (i + 1) % 9);

const seenBefore = new WeakMap<Float32Array, Partial<Record<ReaderId, readonly number[]>>>();
export function sharesOf(eye: ReaderId, picture: Float32Array): readonly number[] {
  let memo = seenBefore.get(picture);
  if (!memo) seenBefore.set(picture, (memo = {}));
  return (memo[eye] ??= shares(eye, read(eye, picture).scores));
}

/** `board` is how the tiles really stand; `pictures[d − 1]` is what the camera takes of tile d. */
export function runRound(board: readonly number[], pictures: readonly Float32Array[], c: Controller): Round {
  const cells = board.map((_, i) => i).filter((i) => board[i] !== 0);
  const perCell = cells.map((i) => sharesOf(c.eye, pictures[board[i] - 1]));
  const belief = c.rule ? judgeTogether(perCell) : judgeEach(perCell);
  const seen = new Array<number>(9).fill(0);
  const all: (readonly number[])[] = Array.from({ length: 9 }, () => []);
  cells.forEach((cell, k) => {
    seen[cell] = belief.digits[k];
    all[cell] = perCell[k];
  });
  const base = { seen, shares: all, sure: belief.sure, repeated: belief.repeated };
  const ops = { eye: READER_OPS[c.eye] * 8, rule: c.rule ? TOGETHER_OPS : 0, brain: 0 };
  if (belief.sure < c.stop) return { ...base, ending: 'asked', plan: null, ops };
  if (belief.repeated.length) return { ...base, ending: 'repeat', plan: null, ops };
  const plan = search(seen, c.brain);
  const end = plan.cells.reduce<readonly number[]>(push, board);
  return { ...base, ending: !plan.found ? 'stuck' : isFinished(end) ? 'done' : 'wrong', plan, ops: { ...ops, brain: plan.ops } };
}
