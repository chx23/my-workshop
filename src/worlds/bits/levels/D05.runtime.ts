import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import {
  COURSE_RLE_IMAGE,
  buildHuffman,
  fixedCodeWidth,
  frequencies,
  huffmanCodes,
  huffmanEncode,
  makeLeaves,
  mergeTrees,
  rleEncode,
  twoSmallest,
  weightedPathLength,
  type HuffTree,
  type SymbolWeight,
} from '../engine/compression.ts';
import { arrayOf, focusRound, isIntIn, isRecord, setAt } from './common.ts';

/**
 * D05 哈夫曼森林: merge a forest of weighted nodes two at a time into a Huffman tree (the course
 * example, then the letters of ABRACADABRA), then pick the run-length field width that
 * compresses the course's 7×7 picture best.
 */

export interface HuffPuzzle {
  readonly title: string;
  readonly weights: readonly SymbolWeight[];
  /** Message encoded once the tree is built (optional). */
  readonly message?: string;
  /** Weights are percentages rather than counts. */
  readonly percent?: boolean;
}

export const D05_MESSAGE = 'ABRACADABRA';
export const D05_PUZZLES: readonly HuffPuzzle[] = [
  {
    title: '课件例子',
    weights: [
      { symbol: 'A', weight: 50 },
      { symbol: 'B', weight: 30 },
      { symbol: 'C', weight: 15 },
      { symbol: 'D', weight: 5 },
    ],
    percent: true,
  },
  { title: D05_MESSAGE, weights: frequencies(D05_MESSAGE), message: D05_MESSAGE },
];
export const RLE_CHOICES: readonly number[] = [2, 3, 4, 5, 6];
export const RLE_ROUND = D05_PUZZLES.length;
const ROUNDS = D05_PUZZLES.length + 1;

export function d05RoundLabel(i: number): string {
  return i < D05_PUZZLES.length ? `哈夫曼：${D05_PUZZLES[i].title}` : '游程编码';
}

/** Rebuilds a forest from its merge history; null if the history is invalid. */
export function replayForest(puzzle: HuffPuzzle, merges: readonly (readonly [number, number])[]): HuffTree[] | null {
  let roots: HuffTree[] = makeLeaves(puzzle.weights);
  let nextId = roots.length;
  for (const [a, b] of merges) {
    const ia = roots.findIndex((r) => r.id === a);
    const ib = roots.findIndex((r) => r.id === b);
    if (ia < 0 || ib < 0 || ia === ib) return null;
    const merged = mergeTrees(roots[ia], roots[ib], nextId);
    nextId += 1;
    const at = Math.min(ia, ib);
    roots = roots.filter((_, i) => i !== ia && i !== ib);
    roots.splice(at, 0, merged);
  }
  return roots;
}

export interface D05State {
  readonly round: number;
  /** Merge history per puzzle: pairs of root ids. */
  readonly merges: readonly (readonly (readonly [number, number])[])[];
  /** Current roots per puzzle (derived from `merges`, kept for the views). */
  readonly forests: readonly (readonly HuffTree[])[];
  /** Root picked first, waiting for its partner. */
  readonly selected: number | null;
  readonly rleBits: number | null;
  /** The film has been wound with the current field: its real length is on show. */
  readonly wound: boolean;
  /** Field widths wound so far, for comparing the strips. */
  readonly tried: readonly number[];
  readonly tick: number;
}

export type D05Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'pick'; readonly id: number }
  | { readonly type: 'undo' }
  | { readonly type: 'resetForest' }
  | { readonly type: 'setRleBits'; readonly bits: number }
  | { readonly type: 'wind' };

function withMerges(s: D05State, puzzle: number, merges: readonly (readonly [number, number])[]): D05State {
  const roots = replayForest(D05_PUZZLES[puzzle], merges);
  if (!roots) return s;
  return { ...s, merges: setAt(s.merges, puzzle, merges), forests: setAt(s.forests, puzzle, roots), selected: null, tick: s.tick + 1 };
}

function isPair(x: unknown): x is [number, number] {
  return Array.isArray(x) && x.length === 2 && isIntIn(x[0], 0, 99) && isIntIn(x[1], 0, 99);
}

export function createD05State(draft?: unknown): D05State {
  const base: D05State = {
    round: 0,
    merges: D05_PUZZLES.map(() => []),
    forests: D05_PUZZLES.map((p) => makeLeaves(p.weights)),
    selected: null,
    rleBits: null,
    wound: false,
    tried: [],
    tick: 0,
  };
  if (!isRecord(draft) || !isIntIn(draft.round, 0, ROUNDS - 1)) return base;
  const merges = arrayOf(draft.merges, D05_PUZZLES.length, (m): m is [number, number][] => Array.isArray(m) && m.length < 20 && m.every(isPair));
  const rle = draft.rleBits === null || (typeof draft.rleBits === 'number' && RLE_CHOICES.includes(draft.rleBits)) ? (draft.rleBits as number | null) : undefined;
  if (!merges || rle === undefined) return base;
  const forests = merges.map((m, i) => replayForest(D05_PUZZLES[i], m));
  if (forests.some((f) => f === null)) return base;
  const tried = Array.isArray(draft.tried) ? RLE_CHOICES.filter((k) => (draft.tried as unknown[]).includes(k)) : [];
  return { ...base, round: draft.round, merges, forests: forests as HuffTree[][], rleBits: rle, tried, wound: draft.wound === true && rle !== null && tried.includes(rle) };
}

export function serializeD05(s: D05State): unknown {
  return { round: s.round, merges: s.merges, rleBits: s.rleBits, wound: s.wound, tried: s.tried };
}

/** The root a node belongs to (clicking any node of a subtree picks its root). */
export function rootOf(roots: readonly HuffTree[], id: number): HuffTree | null {
  const contains = (t: HuffTree): boolean => t.id === id || (t.kind === 'node' && (contains(t.left) || contains(t.right)));
  return roots.find(contains) ?? null;
}

export function reduceD05(s: D05State, a: D05Action): D05State {
  const p = s.round;
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, ROUNDS - 1) ? { ...s, round: a.index, selected: null } : s;
    case 'pick': {
      if (p >= D05_PUZZLES.length) return s;
      const root = rootOf(s.forests[p], a.id);
      if (!root) return s;
      if (s.selected === null) return { ...s, selected: root.id, tick: s.tick + 1 };
      if (s.selected === root.id) return { ...s, selected: null, tick: s.tick + 1 };
      return withMerges(s, p, [...s.merges[p], [s.selected, root.id]]);
    }
    case 'undo':
      if (p >= D05_PUZZLES.length || s.merges[p].length === 0) return s;
      return withMerges(s, p, s.merges[p].slice(0, -1));
    case 'resetForest':
      if (p >= D05_PUZZLES.length || (s.merges[p].length === 0 && s.selected === null)) return s;
      return withMerges(s, p, []);
    case 'setRleBits':
      return RLE_CHOICES.includes(a.bits) ? { ...s, rleBits: a.bits, wound: s.wound && a.bits === s.rleBits, tick: s.tick + 1 } : s;
    case 'wind': {
      const k = s.rleBits;
      if (k === null || p !== RLE_ROUND) return s;
      return { ...s, wound: true, tried: RLE_CHOICES.filter((c) => c === k || s.tried.includes(c)), tick: s.tick + 1 };
    }
    default:
      return s;
  }
}

export function optimalCost(puzzle: HuffPuzzle): number {
  return weightedPathLength(buildHuffman(puzzle.weights));
}

export function bestRleBits(): number {
  return Math.min(...RLE_CHOICES.map((k) => rleEncode(COURSE_RLE_IMAGE, k).totalBits));
}

/** Field width for packing the picture later: the player's own, or the first of the best ones. */
export function packingBits(s: D05State): number {
  return s.rleBits ?? RLE_CHOICES.find((k) => rleEncode(COURSE_RLE_IMAGE, k).totalBits === bestRleBits())!;
}

export interface ForestSummary {
  readonly done: boolean;
  readonly cost: number | null;
  readonly optimal: number;
  readonly codes: Record<string, string> | null;
  readonly fixedBits: number;
  readonly encoded: string | null;
}

export function summarizeForest(s: D05State, i: number): ForestSummary {
  const puzzle = D05_PUZZLES[i];
  const roots = s.forests[i];
  const total = puzzle.weights.reduce((n, w) => n + w.weight, 0);
  const fixedBits = fixedCodeWidth(puzzle.weights.length) * total;
  if (roots.length !== 1) return { done: false, cost: null, optimal: optimalCost(puzzle), codes: null, fixedBits, encoded: null };
  const codes = huffmanCodes(roots[0]);
  return { done: true, cost: weightedPathLength(roots[0]), optimal: optimalCost(puzzle), codes, fixedBits, encoded: puzzle.message ? huffmanEncode(puzzle.message, codes) : null };
}

function fmtCost(puzzle: HuffPuzzle, cost: number): string {
  return puzzle.percent ? `平均 ${(cost / 100).toFixed(2)} 位/符号` : `共 ${cost} 位`;
}

export function gradeD05(s: D05State): GradeResult {
  const checks: GradeCheck[] = D05_PUZZLES.map((puzzle, i) => {
    const sum = summarizeForest(s, i);
    const label = /^[A-Za-z]/.test(puzzle.title) ? `${puzzle.title} 的哈夫曼树` : `${puzzle.title}的哈夫曼树`;
    if (!sum.done) return { label, passed: false, detail: `还剩 ${s.forests[i].length} 棵子树，继续两两合并` };
    const ok = sum.cost === sum.optimal;
    return {
      label,
      passed: ok,
      detail: ok
        ? `${Object.entries(sum.codes ?? {}).map(([k, v]) => `${k}=${v}`).join(' ')}，${fmtCost(puzzle, sum.cost as number)}`
        : `${fmtCost(puzzle, sum.cost as number)}，最优是 ${fmtCost(puzzle, sum.optimal)}：有一步没合并最小的两棵`,
    };
  });
  const best = bestRleBits();
  const got = s.rleBits === null ? null : rleEncode(COURSE_RLE_IMAGE, s.rleBits).totalBits;
  checks.push({
    label: '游程编码的长度字段',
    passed: got === best,
    detail: got === null ? '还没选长度字段的位数' : got === best ? `每组 1 + ${s.rleBits} 位，共 ${got} 位（原图 49 位）` : `1 + ${s.rleBits} 位要 ${got} 位，还有更短的选法`,
  });
  const failed = checks.findIndex((c) => !c.passed);
  const msg = summarizeForest(s, 1);
  return {
    passed: failed < 0,
    summary: failed < 0 ? '两棵树都最优，游程编码也选对了' : `对了 ${checks.filter((c) => c.passed).length} / ${checks.length} 项，先看「${checks[failed].label}」`,
    checks,
    focus: failed < 0 ? undefined : { round: failed },
    metrics: msg.done && msg.encoded ? [{ label: `${D05_MESSAGE} 哈夫曼`, value: `${msg.encoded.length} 位` }, { label: '定长 3 位', value: `${msg.fixedBits} 位` }] : undefined,
  };
}

export function autoSolveD05(start: D05State): TimedAction<D05Action>[] {
  const out: TimedAction<D05Action>[] = [];
  let s = start;
  const push = (action: D05Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceD05(s, action);
  };
  const name = (t: HuffTree) => (t.kind === 'leaf' ? `${t.symbol}（${t.weight}）` : `子树（${t.weight}）`);
  D05_PUZZLES.forEach((puzzle, i) => {
    push({ type: 'selectRound', index: i }, i === 0 ? 400 : 1200, i === 0 ? '课件的例子：A 0.50、B 0.30、C 0.15、D 0.05。' : `${D05_MESSAGE} 里 A 出现 5 次，B、R 各 2 次，C、D 各 1 次。`);
    if (s.merges[i].length > 0 || s.selected !== null) push({ type: 'resetForest' }, 600, '先把这片森林恢复原样。');
    while (s.forests[i].length > 1) {
      const [a, b] = twoSmallest(s.forests[i]);
      push({ type: 'pick', id: a.id }, 900, `现在最小的是 ${name(a)}`);
      push({ type: 'pick', id: b.id }, 900, `和 ${name(b)} 合并成 ${a.weight + b.weight}，重的一组挂左边，左边记 0。`);
    }
  });
  push({ type: 'selectRound', index: RLE_ROUND }, 1200, '课件那张 7×7 的图：游程是 7、25、3、4、10。');
  const best = RLE_CHOICES.find((k) => rleEncode(COURSE_RLE_IMAGE, k).totalBits === bestRleBits()) as number;
  push({ type: 'setRleBits', bits: best }, 1500, `长度字段 ${best} 位最多记 ${2 ** best} 个，每组 ${1 + best} 位，共 ${rleEncode(COURSE_RLE_IMAGE, best).totalBits} 位，比 3 位时的 ${rleEncode(COURSE_RLE_IMAGE, 3).totalBits} 位更短。`);
  push({ type: 'wind' }, 1500, `摇一下把胶片卷起来：${COURSE_RLE_IMAGE.length} 格变成了 ${bestRleBits()} 格，一个像素都没丢。`);
  return out;
}

export function d05RoundState(s: D05State, i: number, grade: GradeResult | null): 'todo' | 'done' | 'fail' {
  if (grade && !grade.passed && focusRound(grade.focus) === i) return 'fail';
  if (i < D05_PUZZLES.length) return s.forests[i].length === 1 ? 'done' : 'todo';
  return s.rleBits !== null ? 'done' : 'todo';
}
