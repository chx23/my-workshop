import { boardKey, isGoal, manhattan, misplaced, neighbors, type Board, type PuzzleMove } from './puzzle.ts';

/**
 * Tree search over the eight-puzzle, recording the search tree exactly as the course draws it:
 * every expanded node gets an expansion index, every generated child hangs under its parent.
 *
 * Shared rules (course p78–84: an "open" container for generated, an indexed "closed" container
 * for examined states, a hash to look states up):
 * - a child whose state was already generated anywhere in the tree is not generated again;
 * - the goal test happens when a node is taken out of "open" to be expanded;
 * - children are generated in the order of {@link neighbors}.
 *
 * Strategies differ only in which open node goes next:
 * - `bfs`: the oldest (a queue);
 * - `dfs`: the newest (a stack, first child on top), never deeper than `depthLimit`;
 * - `greedy`: smallest h, ties to the oldest — Brookshear's "leftmost leaf with the smallest
 *   heuristic value";
 * - `astar`: smallest g + h, ties to smaller h then oldest. A cheaper path to a state still in
 *   "open" re-parents it, so A* with an admissible heuristic returns a shortest path.
 */

export type Strategy = 'bfs' | 'dfs' | 'greedy' | 'astar';
export type HeuristicId = 'none' | 'misplaced' | 'manhattan';

export interface SearchNode {
  readonly id: number;
  readonly board: Board;
  readonly key: string;
  parent: number | null;
  depth: number;
  move: PuzzleMove | null;
  readonly h: number;
  readonly children: number[];
  /** Position in the expansion order, or null while the node is still open. */
  expandedAt: number | null;
  /** Number of expansions done when this node was generated (0 for the root). */
  readonly bornAt: number;
}

export interface SearchOptions {
  readonly heuristic?: HeuristicId;
  /** DFS only: children deeper than this are not generated. */
  readonly depthLimit?: number;
  /** Stop after this many expansions (the node budget). */
  readonly maxExpansions?: number;
}

export interface SearchRun {
  readonly strategy: Strategy;
  readonly heuristic: HeuristicId;
  readonly depthLimit: number | null;
  readonly nodes: readonly SearchNode[];
  /** Node ids in expansion order. */
  readonly order: readonly number[];
  readonly goalId: number | null;
  /** Node ids from the root to the goal (empty when not found). */
  readonly path: readonly number[];
  /** True when "open" ran empty without reaching the goal. */
  readonly exhausted: boolean;
}

export const DEFAULT_MAX_EXPANSIONS = 5000;

export function heuristicValue(id: HeuristicId, b: Board): number {
  return id === 'manhattan' ? manhattan(b) : id === 'misplaced' ? misplaced(b) : 0;
}

/** The mutable tree both the automatic run and a hand-driven expansion use. */
export class SearchTree {
  readonly nodes: SearchNode[] = [];
  readonly order: number[] = [];
  private readonly index = new Map<string, number>();
  private readonly heuristic: HeuristicId;
  private readonly depthLimit: number | null;
  private readonly reparent: boolean;

  constructor(start: Board, heuristic: HeuristicId = 'none', depthLimit: number | null = null, reparent = false) {
    this.heuristic = heuristic;
    this.depthLimit = depthLimit;
    this.reparent = reparent;
    this.add(start, null, null);
  }

  private add(board: Board, parent: number | null, move: PuzzleMove | null): SearchNode {
    const node: SearchNode = {
      id: this.nodes.length,
      board,
      key: boardKey(board),
      parent,
      depth: parent === null ? 0 : this.nodes[parent].depth + 1,
      move,
      h: heuristicValue(this.heuristic, board),
      children: [],
      expandedAt: null,
      bornAt: this.order.length,
    };
    this.nodes.push(node);
    this.index.set(node.key, node.id);
    if (parent !== null) this.nodes[parent].children.push(node.id);
    return node;
  }

  isOpen(id: number): boolean {
    const n = this.nodes[id];
    return n !== undefined && n.expandedAt === null;
  }

  /** Open node ids, oldest first. */
  open(): number[] {
    return this.nodes.filter((n) => n.expandedAt === null).map((n) => n.id);
  }

  /** Expands an open node and returns the ids of the children it generated. */
  expand(id: number): number[] {
    const node = this.nodes[id];
    if (!node || node.expandedAt !== null) throw new RangeError(`node ${id} is not open`);
    node.expandedAt = this.order.length;
    this.order.push(id);
    if (this.depthLimit !== null && node.depth >= this.depthLimit) return [];
    const born: number[] = [];
    for (const nb of neighbors(node.board)) {
      const seen = this.index.get(boardKey(nb.board));
      if (seen === undefined) {
        born.push(this.add(nb.board, id, nb.move).id);
      } else if (this.reparent) {
        const other = this.nodes[seen];
        if (other.expandedAt === null && other.depth > node.depth + 1) this.moveUnder(other, id, nb.move);
      }
    }
    return born;
  }

  private moveUnder(n: SearchNode, parent: number, move: PuzzleMove): void {
    if (n.parent !== null) {
      const sib = this.nodes[n.parent].children;
      sib.splice(sib.indexOf(n.id), 1);
    }
    n.parent = parent;
    n.move = move;
    n.depth = this.nodes[parent].depth + 1;
    this.nodes[parent].children.push(n.id);
  }

  pathTo(id: number): number[] {
    const path: number[] = [];
    for (let cur: number | null = id; cur !== null; cur = this.nodes[cur].parent) path.unshift(cur);
    return path;
  }
}

function pickNext(tree: SearchTree, strategy: Strategy, stack: number[], cursor: { at: number }): number | undefined {
  if (strategy === 'bfs') {
    // ids grow with generation order, so the queue head is the first open id
    while (cursor.at < tree.nodes.length && !tree.isOpen(cursor.at)) cursor.at += 1;
    return cursor.at < tree.nodes.length ? cursor.at : undefined;
  }
  if (strategy === 'dfs') {
    while (stack.length > 0) {
      const id = stack.pop() as number;
      if (tree.isOpen(id)) return id;
    }
    return undefined;
  }
  let best: SearchNode | undefined;
  for (const n of tree.nodes) {
    if (n.expandedAt !== null) continue;
    if (!best) {
      best = n;
      continue;
    }
    const fa = strategy === 'astar' ? n.depth + n.h : n.h;
    const fb = strategy === 'astar' ? best.depth + best.h : best.h;
    if (fa < fb || (fa === fb && strategy === 'astar' && n.h < best.h)) best = n;
  }
  return best?.id;
}

export function runSearch(start: Board, strategy: Strategy, options: SearchOptions = {}): SearchRun {
  const heuristic: HeuristicId = strategy === 'greedy' || strategy === 'astar' ? (options.heuristic ?? 'manhattan') : 'none';
  const depthLimit = strategy === 'dfs' ? Math.max(0, Math.floor(options.depthLimit ?? 8)) : null;
  const max = Math.max(1, Math.floor(options.maxExpansions ?? DEFAULT_MAX_EXPANSIONS));
  const tree = new SearchTree(start, heuristic, depthLimit, strategy === 'astar');
  const stack = [0];
  const cursor = { at: 0 };
  let goalId: number | null = null;
  let exhausted = false;
  while (tree.order.length < max) {
    const id = pickNext(tree, strategy, stack, cursor);
    if (id === undefined) {
      exhausted = true;
      break;
    }
    const born = tree.expand(id);
    if (isGoal(tree.nodes[id].board)) {
      goalId = id;
      break;
    }
    if (strategy === 'dfs') for (let i = born.length - 1; i >= 0; i -= 1) stack.push(born[i]);
  }
  return {
    strategy,
    heuristic,
    depthLimit,
    nodes: tree.nodes,
    order: tree.order,
    goalId,
    path: goalId === null ? [] : tree.pathTo(goalId),
    exhausted,
  };
}

/** Length (in moves) of a shortest solution, via A* with Manhattan distance; null if unsolvable. */
export function optimalSolutionLength(start: Board, maxExpansions = 60_000): number | null {
  const run = runSearch(start, 'astar', { heuristic: 'manhattan', maxExpansions });
  return run.goalId === null ? null : run.nodes[run.goalId].depth;
}

/**
 * Replays a hand-chosen expansion order under the BFS/DFS generation rules. Returns null as
 * soon as a pick is not an open node, so a reducer can reject it.
 */
export function replayExpansions(start: Board, picks: readonly number[], rules: { readonly depthLimit?: number } = {}): SearchTree | null {
  const tree = new SearchTree(start, 'none', rules.depthLimit ?? null);
  for (const id of picks) {
    if (!tree.isOpen(id)) return null;
    tree.expand(id);
  }
  return tree;
}

/** Index of the first pick that differs from the engine's order, or -1 if `picks` is a prefix of it. */
export function firstDeviation(picks: readonly number[], order: readonly number[]): number {
  for (let i = 0; i < picks.length; i += 1) if (picks[i] !== order[i]) return i;
  return -1;
}
