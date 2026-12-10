import { legalMoves, other, play, result, toMove, type GameResult, type Player, type TttBoard } from './tictactoe.ts';

/**
 * Monte Carlo tree search on tic-tac-toe, split into the four phases the course lists
 * (Ch10 p113): 选择 selection → 扩展 expansion → 模拟 simulation → 回溯 backpropagation.
 *
 * Every phase is a pure function of a serialisable {@link MctsState}; randomness comes from a
 * Park–Miller generator whose state lives inside the MCTS state, so a run is fully determined
 * by its seed and the actions taken.
 *
 * Statistics are stored from the point of view of the player who made the move into a node
 * (`mover`): a win counts 1, a draw ½. Selection at a fully expanded node picks the child with
 * the largest UCB1 = wins/visits + c·√(ln parentVisits / visits), c = √2; ties go to the
 * child expanded first.
 */

export type MctsPhase = 'select' | 'expand' | 'simulate' | 'backprop';

export interface MctsNode {
  readonly id: number;
  readonly board: TttBoard;
  readonly move: number | null;
  readonly parent: number | null;
  readonly mover: Player;
  readonly children: readonly number[];
  /** Legal moves not expanded yet, ascending. */
  readonly untried: readonly number[];
  readonly visits: number;
  readonly wins: number;
}

export interface Rollout {
  readonly moves: readonly number[];
  readonly result: Exclude<GameResult, null>;
}

export interface MctsState {
  readonly nodes: readonly MctsNode[];
  readonly rng: number;
  readonly iteration: number;
  readonly phase: MctsPhase;
  /** Current node: where selection stands, the new leaf after expansion. */
  readonly cursor: number;
  /** Root … cursor. */
  readonly path: readonly number[];
  /** The playout of the current iteration, once simulated. */
  readonly rollout: Rollout | null;
}

export const UCB_C = Math.SQRT2;

/* ---------------- seedable random numbers ---------------- */

const MOD = 2147483647;

export function seedRng(seed: number): number {
  const s = Math.abs(Math.floor(seed)) % MOD;
  return s === 0 ? 1 : s;
}

/** One Park–Miller step: returns the next state and a value in [0, 1). */
export function nextRandom(state: number): [number, number] {
  const s = (state * 16807) % MOD;
  return [s, (s - 1) / (MOD - 1)];
}

/* ---------------- tree helpers ---------------- */

export function createMcts(board: TttBoard, seed: number): MctsState {
  const root: MctsNode = {
    id: 0,
    board,
    move: null,
    parent: null,
    mover: other(toMove(board)),
    children: [],
    untried: legalMoves(board),
    visits: 0,
    wins: 0,
  };
  return settle({ nodes: [root], rng: seedRng(seed), iteration: 0, phase: 'select', cursor: 0, path: [0], rollout: null });
}

export function isTerminal(n: MctsNode): boolean {
  return result(n.board) !== null;
}

export function ucb1(parentVisits: number, child: MctsNode, c = UCB_C): number {
  if (child.visits === 0) return Infinity;
  return child.wins / child.visits + c * Math.sqrt(Math.log(parentVisits) / child.visits);
}

/** The child selection should take from the cursor, or null when selection is over. */
export function bestUcbChild(s: MctsState): number | null {
  if (s.phase !== 'select') return null;
  const node = s.nodes[s.cursor];
  let best: number | null = null;
  let bestVal = -Infinity;
  for (const id of node.children) {
    const v = ucb1(node.visits, s.nodes[id]);
    if (v > bestVal) {
      bestVal = v;
      best = id;
    }
  }
  return best;
}

/** Moves selection past nodes that need no decision (untried moves left, or game over). */
function settle(s: MctsState): MctsState {
  if (s.phase !== 'select') return s;
  const node = s.nodes[s.cursor];
  if (isTerminal(node)) return { ...s, phase: 'simulate' };
  if (node.untried.length > 0) return { ...s, phase: 'expand' };
  return s;
}

function replaceNode(nodes: readonly MctsNode[], n: MctsNode): MctsNode[] {
  const out = nodes.slice();
  out[n.id] = n;
  return out;
}

/* ---------------- the four phases ---------------- */

/** 选择: step from the cursor into one of its children. Null if not allowed right now. */
export function mctsSelect(s: MctsState, childId: number): MctsState | null {
  if (s.phase !== 'select' || !s.nodes[s.cursor].children.includes(childId)) return null;
  return settle({ ...s, cursor: childId, path: [...s.path, childId] });
}

/** 扩展: add one untried move (chosen at random) as a new child of the cursor. */
export function mctsExpand(s: MctsState): MctsState | null {
  if (s.phase !== 'expand') return null;
  const node = s.nodes[s.cursor];
  const [rng, u] = nextRandom(s.rng);
  const k = Math.min(node.untried.length - 1, Math.floor(u * node.untried.length));
  const move = node.untried[k];
  const board = play(node.board, move);
  const child: MctsNode = {
    id: s.nodes.length,
    board,
    move,
    parent: node.id,
    mover: toMove(node.board),
    children: [],
    untried: legalMoves(board),
    visits: 0,
    wins: 0,
  };
  const parent: MctsNode = { ...node, children: [...node.children, child.id], untried: node.untried.filter((m) => m !== move) };
  return { ...s, nodes: [...replaceNode(s.nodes, parent), child], rng, phase: 'simulate', cursor: child.id, path: [...s.path, child.id] };
}

/** 模拟: play uniformly random moves from the cursor until the game ends. */
export function mctsSimulate(s: MctsState): MctsState | null {
  if (s.phase !== 'simulate') return null;
  let board = s.nodes[s.cursor].board;
  let rng = s.rng;
  const moves: number[] = [];
  while (result(board) === null) {
    const legal = legalMoves(board);
    const [next, u] = nextRandom(rng);
    rng = next;
    const m = legal[Math.min(legal.length - 1, Math.floor(u * legal.length))];
    moves.push(m);
    board = play(board, m);
  }
  return { ...s, rng, phase: 'backprop', rollout: { moves, result: result(board) as Exclude<GameResult, null> } };
}

export function rewardFor(mover: Player, r: Exclude<GameResult, null>): number {
  return r === 'draw' ? 0.5 : r === mover ? 1 : 0;
}

/** 回溯: add the playout result to every node on the path, then start the next iteration. */
export function mctsBackprop(s: MctsState): MctsState | null {
  if (s.phase !== 'backprop' || !s.rollout) return null;
  let nodes = s.nodes;
  for (const id of s.path) {
    const n = nodes[id];
    nodes = replaceNode(nodes, { ...n, visits: n.visits + 1, wins: n.wins + rewardFor(n.mover, s.rollout.result) });
  }
  return settle({ nodes, rng: s.rng, iteration: s.iteration + 1, phase: 'select', cursor: 0, path: [0], rollout: null });
}

/** Runs the rest of the current iteration with UCB1 selection. */
export function mctsFinishIteration(s: MctsState): MctsState {
  let cur = s;
  const start = s.iteration;
  while (cur.iteration === start) {
    const next =
      cur.phase === 'select'
        ? mctsSelect(cur, bestUcbChild(cur) as number)
        : cur.phase === 'expand'
          ? mctsExpand(cur)
          : cur.phase === 'simulate'
            ? mctsSimulate(cur)
            : mctsBackprop(cur);
    if (!next) throw new Error(`MCTS stuck in phase ${cur.phase}`);
    cur = next;
  }
  return cur;
}

export function runMcts(board: TttBoard, seed: number, iterations: number): MctsState {
  let s = createMcts(board, seed);
  const n = Math.max(0, Math.floor(iterations));
  for (let i = 0; i < n; i += 1) s = mctsFinishIteration(s);
  return s;
}

/** The move MCTS would play: the most visited root child (ties: better win rate, then lower cell). */
export function recommendedMove(s: MctsState): number | null {
  const root = s.nodes[0];
  let best: MctsNode | null = null;
  for (const id of root.children) {
    const c = s.nodes[id];
    if (
      !best ||
      c.visits > best.visits ||
      (c.visits === best.visits && c.wins / Math.max(1, c.visits) > best.wins / Math.max(1, best.visits))
    ) {
      best = c;
    }
  }
  return best ? best.move : null;
}

export function winRate(n: MctsNode): number {
  return n.visits === 0 ? 0 : n.wins / n.visits;
}
