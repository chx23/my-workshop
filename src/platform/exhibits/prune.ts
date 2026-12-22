import { rng } from '../three/textures.ts';

/** A small complete game tree, stored level by level; the search over it is the real one. */
export const BRANCH = 3;
export const DEPTH = 3;
export interface Twig {
  readonly id: number;
  readonly parent: number;
  readonly level: number;
  /** Position among its brothers. */
  readonly nth: number;
}
export const TWIGS: readonly Twig[] = (() => {
  const all: Twig[] = [{ id: 0, parent: -1, level: 0, nth: 0 }];
  for (let i = 0; i < all.length; i += 1)
    if (all[i].level < DEPTH) for (let k = 0; k < BRANCH; k += 1) all.push({ id: all.length, parent: i, level: all[i].level + 1, nth: k });
  return all;
})();
export const childrenOf = (id: number): readonly number[] => TWIGS.filter((t) => t.parent === id).map((t) => t.id);

export interface Search {
  /** Nodes in the order they were entered. */
  readonly order: readonly number[];
  /** Never looked at: the cut already proved they cannot matter. */
  readonly cut: ReadonlySet<number>;
  /** From the root to the leaf both sides would play towards. */
  readonly line: readonly number[];
  readonly value: number;
}
/** Alpha–beta with the mover maximising at the root. */
export function alphaBeta(leaf: (id: number) => number): Search {
  const order: number[] = [];
  const cut = new Set<number>();
  const drop = (id: number) => {
    cut.add(id);
    childrenOf(id).forEach(drop);
  };
  const visit = (id: number, alpha: number, beta: number): { value: number; line: number[] } => {
    order.push(id);
    const kids = childrenOf(id);
    if (!kids.length) return { value: leaf(id), line: [id] };
    const max = TWIGS[id].level % 2 === 0;
    let best = { value: max ? -Infinity : Infinity, line: [id] };
    for (let k = 0; k < kids.length; k += 1) {
      if (alpha >= beta) {
        drop(kids[k]);
        continue;
      }
      const r = visit(kids[k], alpha, beta);
      if (max ? r.value > best.value : r.value < best.value) best = { value: r.value, line: [id, ...r.line] };
      if (max) alpha = Math.max(alpha, best.value);
      else beta = Math.min(beta, best.value);
    }
    return best;
  };
  const { value, line } = visit(0, -Infinity, Infinity);
  return { order, cut, line, value };
}
export function leafValues(seed: number): (id: number) => number {
  const r = rng(seed);
  const values = TWIGS.map(() => Math.floor(r() * 19) - 9);
  return (id) => values[id];
}
