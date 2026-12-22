/**
 * Lossless compression from Brookshear §1.8 / course slides Ch1 p55–62:
 * Huffman coding with deterministic tie-breaking, and run-length encoding.
 */

/* ================= Huffman ================= */

export interface HuffLeaf {
  readonly kind: 'leaf';
  readonly id: number;
  readonly symbol: string;
  readonly weight: number;
}

export interface HuffInternal {
  readonly kind: 'node';
  readonly id: number;
  readonly weight: number;
  /** Branch labelled 0. */
  readonly left: HuffTree;
  /** Branch labelled 1. */
  readonly right: HuffTree;
}

export type HuffTree = HuffLeaf | HuffInternal;

export interface SymbolWeight {
  readonly symbol: string;
  readonly weight: number;
}

/**
 * Leaves get ids 0…n−1 in input order; every merge gets the next id. Ids double as the
 * "age" used to break ties, so the same input always yields the same tree.
 */
export function makeLeaves(weights: readonly SymbolWeight[]): HuffLeaf[] {
  const seen = new Set<string>();
  return weights.map((w, id) => {
    if (seen.has(w.symbol)) throw new Error(`符号「${w.symbol}」重复`);
    if (!(w.weight > 0) || !Number.isFinite(w.weight)) throw new RangeError(`符号「${w.symbol}」的权重必须为正`);
    seen.add(w.symbol);
    return { kind: 'leaf', id, symbol: w.symbol, weight: w.weight };
  });
}

/** Orders roots for "the two smallest": lighter first; on equal weight the older node (lower id). */
export function compareRoots(a: HuffTree, b: HuffTree): number {
  return a.weight - b.weight || a.id - b.id;
}

/**
 * Joins two subtrees under a new node. Following the course figure (A ~ 0, B ~ 10, C ~ 110,
 * D ~ 111), the heavier subtree goes on the 0 (left) branch; on a tie the older one does.
 */
export function mergeTrees(a: HuffTree, b: HuffTree, id: number): HuffInternal {
  const aFirst = a.weight > b.weight || (a.weight === b.weight && a.id < b.id);
  const [left, right] = aFirst ? [a, b] : [b, a];
  return { kind: 'node', id, weight: left.weight + right.weight, left, right };
}

/** The two roots the textbook algorithm merges next. */
export function twoSmallest(roots: readonly HuffTree[]): [HuffTree, HuffTree] {
  if (roots.length < 2) throw new Error('至少需要两棵子树才能合并');
  const sorted = [...roots].sort(compareRoots);
  return [sorted[0], sorted[1]];
}

/** Builds the Huffman tree by repeatedly merging the two smallest roots. */
export function buildHuffman(weights: readonly SymbolWeight[]): HuffTree {
  if (weights.length === 0) throw new Error('没有符号');
  let roots: HuffTree[] = makeLeaves(weights);
  let nextId = roots.length;
  while (roots.length > 1) {
    const [a, b] = twoSmallest(roots);
    roots = roots.filter((r) => r !== a && r !== b);
    roots.push(mergeTrees(a, b, nextId));
    nextId += 1;
  }
  return roots[0];
}

/** Code table read from the root: left = 0, right = 1. A one-symbol tree gets code "0". */
export function huffmanCodes(tree: HuffTree): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (t: HuffTree, prefix: string) => {
    if (t.kind === 'leaf') out[t.symbol] = prefix || '0';
    else {
      walk(t.left, prefix + '0');
      walk(t.right, prefix + '1');
    }
  };
  walk(tree, '');
  return out;
}

export function leavesOf(tree: HuffTree): HuffLeaf[] {
  return tree.kind === 'leaf' ? [tree] : [...leavesOf(tree.left), ...leavesOf(tree.right)];
}

/** Σ weight × depth — the total encoded length when weights are counts. */
export function weightedPathLength(tree: HuffTree): number {
  const codes = huffmanCodes(tree);
  return leavesOf(tree).reduce((sum, l) => sum + l.weight * codes[l.symbol].length, 0);
}

/** Average bits per symbol, weighted by frequency. */
export function averageCodeLength(tree: HuffTree): number {
  const total = leavesOf(tree).reduce((s, l) => s + l.weight, 0);
  return weightedPathLength(tree) / total;
}

/** No code is a prefix of another (instant, unambiguous decoding). */
export function isPrefixFree(codes: Readonly<Record<string, string>>): boolean {
  const list = Object.values(codes);
  return list.every((a, i) => list.every((b, j) => i === j || !b.startsWith(a)));
}

/** Symbol counts in order of first appearance. */
export function frequencies(text: string): SymbolWeight[] {
  const order: string[] = [];
  const counts = new Map<string, number>();
  for (const ch of text) {
    if (!counts.has(ch)) order.push(ch);
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  return order.map((symbol) => ({ symbol, weight: counts.get(symbol) as number }));
}

/** Bits per symbol of the shortest fixed-length code for `symbolCount` symbols. */
export function fixedCodeWidth(symbolCount: number): number {
  if (!Number.isInteger(symbolCount) || symbolCount < 1) throw new RangeError('符号数必须为正整数');
  return Math.max(1, Math.ceil(Math.log2(symbolCount)));
}

export function huffmanEncode(text: string, codes: Readonly<Record<string, string>>): string {
  let out = '';
  for (const ch of text) {
    const c = codes[ch];
    if (c === undefined) throw new Error(`码表里没有「${ch}」`);
    out += c;
  }
  return out;
}

export function huffmanDecode(bits: string, tree: HuffTree): string {
  if (!/^[01]*$/.test(bits)) throw new SyntaxError('只能包含 0 和 1');
  if (tree.kind === 'leaf') return tree.symbol.repeat(bits.length);
  let out = '';
  let t: HuffInternal = tree;
  for (const b of bits) {
    const next: HuffTree = b === '0' ? t.left : t.right;
    if (next.kind === 'leaf') {
      out += next.symbol;
      t = tree;
    } else t = next;
  }
  if (t !== tree) throw new SyntaxError('位串在一个码字中间结束');
  return out;
}

/* ================= Run-length encoding ================= */

export interface Run {
  readonly value: 0 | 1;
  readonly length: number;
}

export function runsOf(bits: readonly (0 | 1)[]): Run[] {
  const out: Run[] = [];
  for (const b of bits) {
    const last = out[out.length - 1];
    if (last && last.value === b) out[out.length - 1] = { value: b, length: last.length + 1 };
    else out.push({ value: b, length: 1 });
  }
  return out;
}

export interface RleGroup extends Run {
  /** value bit followed by the length field, e.g. "0111". */
  readonly code: string;
}

/**
 * Course convention: each group is 1 value bit + k length bits. The length field stores
 * 1 … 2^k, with all zeros meaning 2^k (so with k = 3, "1000" is eight 1s). Longer runs are
 * split into full groups first.
 */
export function rleEncode(bits: readonly (0 | 1)[], lengthBits: number): { readonly groups: RleGroup[]; readonly totalBits: number } {
  if (!Number.isInteger(lengthBits) || lengthBits < 1 || lengthBits > 16) throw new RangeError('长度字段位数必须是 1–16');
  const max = 2 ** lengthBits;
  const groups: RleGroup[] = [];
  for (const run of runsOf(bits)) {
    let left = run.length;
    while (left > 0) {
      const len = Math.min(left, max);
      const field = (len % max).toString(2).padStart(lengthBits, '0');
      groups.push({ value: run.value, length: len, code: `${run.value}${field}` });
      left -= len;
    }
  }
  return { groups, totalBits: groups.length * (1 + lengthBits) };
}

export function rleDecode(code: string, lengthBits: number): (0 | 1)[] {
  const w = 1 + lengthBits;
  if (!/^[01]*$/.test(code) || code.length % w !== 0) throw new SyntaxError(`编码长度必须是 ${w} 的倍数`);
  const out: (0 | 1)[] = [];
  for (let i = 0; i < code.length; i += w) {
    const value = code[i] === '1' ? 1 : 0;
    const field = parseInt(code.slice(i + 1, i + w), 2);
    const len = field === 0 ? 2 ** lengthBits : field;
    for (let k = 0; k < len; k += 1) out.push(value);
  }
  return out;
}

/** What one bit of a packed picture is for. The last two are the price of a badly chosen field. */
export type RleCellKind = 'value' | 'length' | 'repeat' | 'idle';

export interface RleCell {
  readonly bit: 0 | 1;
  readonly kind: RleCellKind;
  readonly group: number;
}

/**
 * Every bit of the packed form with its purpose. `repeat`: a run too long for the field had to
 * start another group, value bit and all. `idle`: leading zeros of a field wider than the run needs.
 */
export function rleCells(bits: readonly (0 | 1)[], lengthBits: number): RleCell[] {
  const max = 2 ** lengthBits;
  const out: RleCell[] = [];
  const { groups } = rleEncode(bits, lengthBits);
  groups.forEach((g, group) => {
    const again = group > 0 && groups[group - 1].value === g.value;
    const first = g.length === max ? 0 : g.code.indexOf('1', 1) - 1;
    [...g.code].forEach((ch, i) => {
      const kind: RleCellKind = again ? 'repeat' : i === 0 ? 'value' : i - 1 < first ? 'idle' : 'length';
      out.push({ bit: ch === '1' ? 1 : 0, kind, group });
    });
  });
  return out;
}

/** The 7×7 black-and-white picture from the course slide (row-major, 49 bits). */
export const COURSE_RLE_IMAGE: readonly (0 | 1)[] = [
  [0, 0, 0, 0, 0, 0, 0],
  [1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 1, 1, 1],
  [1, 1, 1, 1, 0, 0, 0],
  [1, 1, 1, 1, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0],
].flat() as (0 | 1)[];
