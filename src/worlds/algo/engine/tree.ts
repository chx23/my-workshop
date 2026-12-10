import { collect, eventsOf, type StepEvent } from './steps.ts';

/**
 * Binary trees stored without pointers (slides Ch7 p.57–60). Cells are numbered from 1:
 * the root is in cell 1, the children of the node in cell i are in cells 2i and 2i + 1, its
 * parent is in cell ⌊i/2⌋, and its sibling is i + 1 when i is even and i − 1 when i is odd.
 * Slot arrays below are 1-based: index 0 is unused and always null.
 */

export interface TreeNode {
  readonly label: string;
  readonly left?: TreeNode | null;
  readonly right?: TreeNode | null;
}

export type Slots = readonly (string | null)[];
export type TraversalOrder = 'pre' | 'in' | 'post';

export const leftIndex = (i: number) => 2 * i;
export const rightIndex = (i: number) => 2 * i + 1;
export const parentIndex = (i: number) => Math.floor(i / 2);
export const siblingIndex = (i: number) => (i % 2 === 0 ? i + 1 : i - 1);

export function depthOf(tree: TreeNode | null | undefined): number {
  return tree ? 1 + Math.max(depthOf(tree.left), depthOf(tree.right)) : 0;
}

/** Cells needed to store a tree of the given depth (levels 0 … depth−1): 2^depth − 1. */
export const cellsForDepth = (depth: number) => 2 ** depth - 1;

/** Places every node at its course index. Result length is cellsForDepth(depth) + 1. */
export function treeToSlots(tree: TreeNode): (string | null)[] {
  const slots: (string | null)[] = Array.from({ length: cellsForDepth(depthOf(tree)) + 1 }, () => null);
  const place = (t: TreeNode | null | undefined, i: number) => {
    if (!t) return;
    slots[i] = t.label;
    place(t.left, leftIndex(i));
    place(t.right, rightIndex(i));
  };
  place(tree, 1);
  return slots;
}

/** Index of every label in the stored tree. */
export function indexOfLabels(tree: TreeNode): Record<string, number> {
  const out: Record<string, number> = {};
  treeToSlots(tree).forEach((l, i) => {
    if (l !== null && i > 0) out[l] = i;
  });
  return out;
}

/**
 * Problems with a slot array: a node whose parent cell is empty cannot be reached from the
 * root, and a label stored twice is ambiguous.
 */
export function slotProblems(slots: Slots): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < slots.length; i += 1) {
    const l = slots[i];
    if (l === null) continue;
    if (seen.has(l)) problems.push(`${l} 出现了两次`);
    seen.add(l);
    if (i > 1 && slots[parentIndex(i)] == null) problems.push(`第 ${i} 格的 ${l} 没有父节点（第 ${parentIndex(i)} 格是空的）`);
  }
  return problems;
}

export function* traverseSlots(slots: Slots, order: TraversalOrder): Generator<StepEvent, string[], void> {
  const out: string[] = [];
  const name = order === 'pre' ? '前序' : order === 'in' ? '中序' : '后序';
  function* visit(i: number): Generator<StepEvent, void, void> {
    const l = i < slots.length ? slots[i] : null;
    if (l == null) return;
    const emit = function* (): Generator<StepEvent, void, void> {
      out.push(l);
      yield { kind: 'tvisit', index: i, label: l, order: [...out], note: `${name}遍历访问第 ${i} 格的 ${l}` };
    };
    if (order === 'pre') yield* emit();
    yield* visit(leftIndex(i));
    if (order === 'in') yield* emit();
    yield* visit(rightIndex(i));
    if (order === 'post') yield* emit();
  }
  yield* visit(1);
  return out;
}

export function traversalTrace(slots: Slots, order: TraversalOrder) {
  return collect(traverseSlots(slots, order));
}

export function traversal(slots: Slots, order: TraversalOrder): string[] {
  return eventsOf(traversalTrace(slots, order).events, 'tvisit').map((e) => e.label);
}

/** The slides' example tree (p.58): A with children B, C; B has D, E; C has right child F. */
export const COURSE_TREE: TreeNode = {
  label: 'A',
  left: { label: 'B', left: { label: 'D' }, right: { label: 'E' } },
  right: { label: 'C', right: { label: 'F' } },
};
