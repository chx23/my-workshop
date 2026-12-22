import type { Moves } from './board.ts';
import { BUDGET, METHOD_IDS, METHODS, methodOf, type MethodId, type Setup } from './methods.ts';
import { overlay, think, thin, type Thought, type Tree } from './search.ts';
import stored from './exam.json' with { type: 'json' };

/**
 * The positions of the application and everything that is computed about them. All of it runs in the
 * worker (mind.worker.ts); the same functions run in the tests without one.
 */
export interface Puzzle {
  readonly moves: Moves;
  /** `win`: a line can be forced; `hold`: all moves but the answers lose. */
  readonly kind: 'win' | 'hold';
  /** All right moves, proven by scripts/train/tree.exam.ts as far as `CHECKED` moves ahead. */
  readonly answers: readonly number[];
  /** Moves until the line is complete. */
  readonly within: number;
}
export const PUZZLES = stored.puzzles as readonly Puzzle[];
export const CHECKED = stored.checked;
/** The settings that solve everything, out of all that were tried when the puzzles were made. */
export const PASSING = stored.passing as readonly Setup[];
export const TRIED = stored.tried;
/** One threat that has to be blocked. A policy that keeps `falls` moves or fewer overlooks it. */
export const NARROW = stored.narrow;
export const FOUR = stored.four;

/** Largest tree that is ever drawn; branches that were struck off fill what the visited ones leave. */
export const DRAWN = 27_000;
const drawn = (t: Thought): Thought => (t.tree ? { ...t, tree: thin(t.tree, Math.max(0, DRAWN - t.last - 1)) } : t);

export interface Attempt {
  readonly rod: number;
  readonly right: boolean;
  readonly thought: Thought;
}
export function attempt(p: Puzzle, setup: Setup, draw: boolean): Attempt {
  const thought = think(p.moves, methodOf(setup), { depth: setup.depth, budget: BUDGET }, draw);
  return { rod: thought.rod, right: !thought.short && p.answers.includes(thought.rod), thought: drawn(thought) };
}

export const SAME_DEPTH = 3;
/** Positions on which pruned and unpruned search are laid on top of each other. */
export const SAME_AT: readonly Moves[] = stored.same;

export type Job =
  | { readonly kind: 'reply'; readonly moves: Moves; readonly look: number }
  | { readonly kind: 'same'; readonly at: number }
  | { readonly kind: 'force' }
  | { readonly kind: 'narrow'; readonly keep: number }
  | { readonly kind: 'trial'; readonly setup: Setup }
  | { readonly kind: 'grade'; readonly setup: Setup };
export interface Same {
  readonly full: Thought;
  readonly cut: Thought;
  /** The whole tree, with what α-β never looked at struck off. */
  readonly tree: Tree;
}
export interface Answers {
  readonly reply: Thought;
  readonly same: Same;
  readonly force: Readonly<Record<MethodId, Thought>>;
  readonly narrow: Thought;
  readonly trial: readonly Attempt[];
  readonly grade: readonly Attempt[];
}
export type AnswerTo<J extends Job> = Answers[J['kind']];

/** Depth of the machine in the exhibit about width: enough to see one move and its answer several times over. */
export const NARROW_DEPTH = 5;
export function work<J extends Job>(job: J): AnswerTo<J>;
export function work(job: Job): Answers[Job['kind']] {
  switch (job.kind) {
    case 'reply':
      return drawn(think(job.moves, METHODS.value, { depth: job.look, budget: BUDGET }, true));
    case 'same': {
      const moves = SAME_AT[job.at], limits = { depth: SAME_DEPTH, budget: BUDGET };
      const full = think(moves, { ...METHODS.value, cut: false }, limits, true);
      const cut = think(moves, METHODS.value, limits, true);
      return { full: { ...full, tree: null }, cut: { ...cut, tree: null }, tree: overlay(full.tree!, cut.tree!) };
    }
    case 'force':
      return Object.fromEntries(METHOD_IDS.map((id) => [id, drawn(think(FOUR.moves, METHODS[id], { depth: 64, budget: BUDGET }, true))])) as Answers['force'];
    case 'narrow':
      return drawn(think(NARROW.moves, { ...METHODS.policy, guide: job.keep < 16, width: job.keep }, { depth: NARROW_DEPTH, budget: BUDGET }, true));
    case 'trial':
    case 'grade':
      return PUZZLES.map((p) => attempt(p, job.setup, job.kind === 'trial'));
  }
}
