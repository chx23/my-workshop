import { prettySymbol, type ParseTree } from '../engine/grammar.ts';
import { CANDIDATES, type Candidate } from '../levels/grammarRuntime.ts';
import type { V3 } from './pipelineLayout.ts';

const NAMES: Record<string, string> = { Statement: '语句', Expression: '表达式', Term: '项', Factor: '因子' };
export const nameOf = (s: string) => NAMES[s] ?? prettySymbol(s);
export const widthOf = (s: string) => ({ 1: 0.44, 2: 0.68, 3: 0.92 })[nameOf(s).length] ?? 0.44;
export const chipWidth = (s: string) => widthOf(s) * 0.85;

const SHELF = [
  ['E1', 'E2', 'E3', 'E5'],
  ['E4', 'T1', 'T2', 'T3'],
  ['T4', 'S2'],
];
const moldWidth = (c: Candidate) => Math.max(1.0, c.rhs.reduce((w, s) => w + chipWidth(s) + 0.05, 0.11));
/** Where each mould lies on the desk. */
export const MOLDS = SHELF.flatMap((ids, row) => {
  let x = -3.24;
  return ids.map((id) => {
    const c = CANDIDATES.find((k) => k.id === id)!;
    const w = moldWidth(c);
    x += w + 0.14;
    return { c, w, at: [x - w / 2 - 0.14, 0.12, 0.02 + row * 0.8] as const };
  });
});

export interface PlacedNode {
  readonly key: string;
  readonly tree: ParseTree;
  readonly position: V3;
  readonly parent: string | null;
  /** Leftmost-derivation order of internal nodes (terminals reuse their parent's). */
  readonly order: number;
}

export interface TreeBox {
  readonly x: number;
  readonly width: number;
  readonly top: number;
  /** Height of the row of words at the foot. */
  readonly foot: number;
}
export const WHOLE_BOARD: TreeBox = { x: 0, width: 6.9, top: 7.35, foot: 2.95 };
export const HALF_BOARDS: readonly TreeBox[] = [
  { ...WHOLE_BOARD, x: -2.02, width: 3.1 },
  { ...WHOLE_BOARD, x: 2.02, width: 3.1 },
];

/** Words in a row at the foot, every rule above the middle of the words it covers. */
export function layoutParseTree(tree: ParseTree, tokenCount: number, box: TreeBox = WHOLE_BOARD): { nodes: PlacedNode[]; leafX: number[]; steps: number } {
  const dx = tokenCount > 1 ? Math.min(1, box.width / (tokenCount - 1)) : 0;
  const leafX = Array.from({ length: tokenCount }, (_, i) => box.x + (i - (tokenCount - 1) / 2) * dx);
  let deepest = 0;
  const scan = (t: ParseTree, d: number) => {
    if (t.productionId === null) return;
    deepest = Math.max(deepest, d);
    t.children.forEach((c) => scan(c, d + 1));
  };
  scan(tree, 0);
  const dy = Math.min(1.05, (box.top - box.foot - 0.75) / Math.max(1, deepest));
  const nodes: PlacedNode[] = [];
  let order = 0;
  const visit = (t: ParseTree, d: number, parent: string | null, path: string, parentOrder: number) => {
    const key = `${path}:${t.symbol}`;
    if (t.productionId === null) {
      nodes.push({ key, tree: t, position: [t.tokenIndex !== null ? leafX[t.tokenIndex] : box.x, box.foot, 0], parent, order: parentOrder });
      return;
    }
    const mine = order;
    order += 1;
    const x = t.end > t.start ? (leafX[t.start] + leafX[t.end - 1]) / 2 : box.x;
    nodes.push({ key, tree: t, position: [x, box.top - d * dy, 0], parent, order: mine });
    t.children.forEach((c, i) => visit(c, d + 1, key, `${path}.${i}`, mine));
  };
  visit(tree, 0, null, 'r', 0);
  return { nodes, leafX, steps: order };
}

/** The plate that tells what became of the sentence, with its keys to the right of it, the whole row centred. */
export const PLATE_AT = [0, 2.56, 1.9] as const;
export function layPlate(text: string, keys: readonly string[]) {
  const w = text.length * 0.275 + 0.5;
  const widths = keys.map((t) => t.length * 0.3 + 0.36);
  const left = -(w + widths.reduce((a, b) => a + b + 0.12, 0)) / 2;
  return { w, x: left + w / 2, keys: widths.map((k, i) => ({ w: k, x: left + w + widths.slice(0, i).reduce((a, b) => a + b + 0.12, 0.12) + k / 2 })) };
}
