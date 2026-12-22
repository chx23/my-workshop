import { isGoal, type Board } from './puzzle.ts';
import { SearchTree, heuristicValue, type HeuristicId, type SearchRun } from './treeSearch.ts';

/**
 * The same tree search, but fed an estimate that has been spoiled on purpose:
 * - `triple`: three times the honest value. It overestimates, so A* no longer promises a shortest path.
 * - `astray`: every tile is measured to the home of the next tile. It points somewhere else.
 */
export type EstimateBias = 'honest' | 'triple' | 'astray';
export const BIASES: readonly EstimateBias[] = ['honest', 'triple', 'astray'];

export function biasedEstimate(id: HeuristicId, b: Board, bias: EstimateBias): number {
  if (bias === 'honest') return heuristicValue(id, b);
  if (bias === 'triple') return heuristicValue(id, b) * 3;
  let sum = 0;
  b.forEach((v, i) => {
    if (v === 0) return;
    const home = v % 9;
    const far = Math.abs(Math.floor(i / 3) - Math.floor(home / 3)) + Math.abs((i % 3) - (home % 3));
    sum += id === 'manhattan' ? far : Number(far > 0);
  });
  return sum;
}

/** Best-first search on `h` (greedy) or `g + h` (astar), the same tie rules as `runSearch`. */
export function runBiasedSearch(start: Board, mode: 'greedy' | 'astar', id: HeuristicId, bias: EstimateBias, maxExpansions = 4000): SearchRun {
  const tree = new SearchTree(start, 'none', null, mode === 'astar');
  const h: number[] = [];
  const open = new Set<number>([0]);
  let goalId: number | null = null;
  const score = (n: number) => {
    h[n] ??= biasedEstimate(id, tree.nodes[n].board, bias);
    return h[n];
  };
  while (tree.order.length < maxExpansions && open.size > 0) {
    let best = -1;
    let bf = Infinity;
    for (const n of open) {
      const f = score(n) + (mode === 'astar' ? tree.nodes[n].depth : 0);
      if (f < bf || (f === bf && mode === 'astar' && h[n] < h[best])) [best, bf] = [n, f];
    }
    open.delete(best);
    for (const born of tree.expand(best)) open.add(born);
    if (isGoal(tree.nodes[best].board)) {
      goalId = best;
      break;
    }
  }
  return {
    strategy: mode,
    heuristic: id,
    depthLimit: null,
    nodes: tree.nodes.map((n) => ({ ...n, h: score(n.id) })),
    order: tree.order,
    goalId,
    path: goalId === null ? [] : tree.pathTo(goalId),
    exhausted: goalId === null && open.size === 0,
  };
}
