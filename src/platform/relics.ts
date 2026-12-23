import { chapterByStep } from './chapters.ts';
import { chapterBefore } from './journeys.ts';
import type { Journey } from './journey.ts';

/**
 * Keepsakes (接力物): the shape of what each chapter hands to the next. Worlds never import each
 * other, so the agreement lives here. A chapter builds its own in `LevelModule.relic`; the next
 * one reads it from `chapter.carried` and shows it, in the room, when its first act opens.
 */
export interface TreeNode {
  readonly op: string;
  readonly kids: readonly TreeNode[];
}
export interface RelicData {
  /** D01. One byte, 0–255. */
  readonly byte: { readonly pattern: number };
  /** D04. A black and white picture, row by row, and what storing it costs before and after packing. */
  readonly image: { readonly size: number; readonly pixels: readonly number[]; readonly rawBits: number; readonly packedBits: number };
  /** L01. Gates the player wrapped, and how many NAND gates each one takes. */
  readonly gates: { readonly gates: readonly { readonly name: string; readonly nands: number }[] };
  /** L04. The last sum on the 4-bit adder–subtractor. `out` is the 4-bit pattern. */
  readonly adder: { readonly a: number; readonly b: number; readonly subtract: boolean; readonly out: number };
  /** L06. What is left in the four cells. */
  readonly memory: { readonly bits: number; readonly cells: readonly number[] };
  /** L10. The program that ran on the player's processor (16-bit words) and what it put out. */
  readonly processor: { readonly program: readonly number[]; readonly outputs: readonly number[] };
  /** V01. Machine code of the textbook machine, the cell it wrote and the value there. */
  readonly machineCode: { readonly bytes: readonly number[]; readonly cell: number; readonly value: number };
  /** R01. A CS-RISC-16 program over an array. */
  readonly arrayProgram: { readonly source: string; readonly values: readonly number[]; readonly result: number };
  /** R04. A recursion: its argument, how many frames were stacked at most, and what came back. */
  readonly tower: { readonly n: number; readonly depth: number; readonly result: number };
  /** R06. Pixels a machine program lit (palette numbers, row by row). */
  readonly drawing: { readonly width: number; readonly height: number; readonly pixels: readonly number[] };
  /** C01. An expression and the tree it grew into. */
  readonly syntaxTree: { readonly expr: string; readonly tree: TreeNode };
  /** C02. The array the player's sorting program was given, and what it left. */
  readonly sorter: { readonly before: readonly number[]; readonly after: readonly number[] };
  /** C04. The picture a function drew (palette numbers, row by row). */
  readonly picture: { readonly width: number; readonly height: number; readonly pixels: readonly number[] };
  /** O01. A process and the states it went through. */
  readonly process: { readonly pid: number; readonly name: string; readonly states: readonly string[] };
  /** O03. Who had the processor, from when to when. */
  readonly timetable: { readonly policy: string; readonly slots: readonly { readonly task: string; readonly from: number; readonly to: number }[] };
  /** O05. A lock and the order in which it was held. */
  readonly mutex: { readonly holders: readonly string[] };
  /** A01. Comparisons counted on the same `n` records. */
  readonly counts: { readonly n: number; readonly counts: readonly { readonly name: string; readonly compares: number }[] };
  /** A04. What is in the stack, bottom first. */
  readonly well: { readonly items: readonly number[] };
  /** DS01. A binary tree kept in an array: children of i at 2i+1 and 2i+2. */
  readonly arrayTree: { readonly slots: readonly (number | null)[] };
  /** FS01. Record keys in their hash buckets. */
  readonly buckets: { readonly buckets: readonly (readonly number[])[] };
  /** I01. A search tree: parent of each node (−1 for the root) and the nodes on the way chosen. */
  readonly searchTree: { readonly parents: readonly number[]; readonly path: readonly number[] };
  /** N01. A trained network: layer sizes, weights in order, and how many points it gets right. */
  readonly network: { readonly layers: readonly number[]; readonly weights: readonly number[]; readonly right: number; readonly total: number };
  /** N05. A sentence; the last `added` words were written by the machine. */
  readonly sentence: { readonly words: readonly string[]; readonly added: number };
  /** T01. A paper tape after the machine stopped (one character a cell, `_` for blank), and where its head is. */
  readonly tape: { readonly cells: string; readonly head: number };
  /** T04. A public key, a message and what it became. */
  readonly publicLock: { readonly n: number; readonly e: number; readonly message: number; readonly locked: number };
}
export type RelicKind = keyof RelicData;

interface RelicRule<K extends RelicKind> {
  readonly kind: K;
  readonly ok: (d: Record<string, unknown>) => boolean;
  /** Shown to players who come in from the side, always marked 「示例」. */
  readonly sample: { readonly data: RelicData[K]; readonly caption: string };
}

const int = (x: unknown, lo = -1e9, hi = 1e9): x is number => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
const text = (x: unknown, max = 4000): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;
const list = (x: unknown, each: (v: unknown) => boolean, min = 1, max = 4096): x is unknown[] => Array.isArray(x) && x.length >= min && x.length <= max && x.every(each);
const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const ints = (x: unknown, lo?: number, hi?: number, min = 1, max = 4096) => list(x, (v) => int(v, lo, hi), min, max);
const node = (x: unknown, depth = 0): boolean => obj(x) && text(x.op, 24) && depth < 24 && list(x.kids, (k) => node(k, depth + 1), 0, 8);
const grid = (d: Record<string, unknown>) => int(d.width, 1, 128) && int(d.height, 1, 128) && ints(d.pixels, 0, 255) && (d.pixels as number[]).length === d.width * d.height;
const rule = <K extends RelicKind>(kind: K, ok: RelicRule<K>['ok'], data: RelicData[K], caption: string): RelicRule<K> => ({ kind, ok, sample: { data, caption } });

const n = (op: string, ...kids: TreeNode[]): TreeNode => ({ op, kids });
/** The course's 7 × 7 picture (Chap01), the one act 2 packs. */
const BLOT = '0000000111111111111111111111111100011110000000000';
const SMILE = '0011110001000010101001011000000110100101100110010100001000111100';
const digits = (s: string) => [...s].map(Number);

/** Which keepsake belongs to which chapter (by its first act). */
export const RELICS = {
  D01: rule('byte', (d) => int(d.pattern, 0, 255), { pattern: 0b10111100 }, '10111100：无符号 188，补码 −68，浮点 −3/8'),
  D04: rule('image', (d) => int(d.size, 2, 64) && ints(d.pixels, 0, 1) && (d.pixels as number[]).length === (d.size as number) ** 2 && int(d.rawBits, 1) && int(d.packedBits, 1), { size: 7, pixels: digits(BLOT), rawBits: 49, packedBits: 30 }, '一张 7 × 7 的图，49 位压到 30 位'),
  L01: rule('gates', (d) => list(d.gates, (g) => obj(g) && text(g.name, 12) && int(g.nands, 1, 99)), { gates: [{ name: '非', nands: 1 }, { name: '与', nands: 2 }, { name: '或', nands: 3 }, { name: '异或', nands: 4 }] }, '非、与、或、异或，全用与非门搭成'),
  L04: rule('adder', (d) => int(d.a, 0, 15) && int(d.b, 0, 15) && typeof d.subtract === 'boolean' && int(d.out, 0, 15), { a: 5, b: 3, subtract: true, out: 2 }, '0101 − 0011 = 0010'),
  L06: rule('memory', (d) => int(d.bits, 1, 16) && ints(d.cells, 0, 65535, 4, 4), { bits: 4, cells: [3, 9, 5, 12] }, '四格里存着 3、9、5、12'),
  L10: rule('processor', (d) => ints(d.program, 0, 65535, 1, 256) && ints(d.outputs, -65536, 65535, 0, 64), { program: [0x1005, 0x1103, 0x2000, 0x8000, 0x9000], outputs: [8] }, '5 条指令的小程序，算出 5 + 3 = 8'),
  V01: rule('machineCode', (d) => ints(d.bytes, 0, 255, 2, 256) && int(d.cell, 0, 255) && int(d.value, 0, 255), { bytes: [0x15, 0x6c, 0x16, 0x6d, 0x50, 0x56, 0x30, 0x6e, 0xc0, 0x00], cell: 0x6e, value: 0x08 }, '10 个字节，把两数之和写进 6E'),
  R01: rule('arrayProgram', (d) => text(d.source) && ints(d.values, -32768, 65535, 1, 64) && int(d.result, -32768, 65535), { source: 'loop: LDR R4, [R1 + 0]', values: [3, 1, 4, 1, 5], result: 14 }, '走完 5 个数，和是 14'),
  R04: rule('tower', (d) => int(d.n, 0, 64) && int(d.depth, 1, 256) && int(d.result), { n: 5, depth: 6, result: 120 }, '算 5! 时叠了 6 层，带回 120'),
  R06: rule('drawing', grid, { width: 8, height: 8, pixels: digits(SMILE) }, '一张 8 × 8 的笑脸'),
  C01: rule('syntaxTree', (d) => text(d.expr, 120) && node(d.tree), { expr: '2 + 3 * 4', tree: n('+', n('2'), n('*', n('3'), n('4'))) }, '2 + 3 * 4：先乘后加'),
  C02: rule('sorter', (d) => ints(d.before, -32768, 65535, 1, 64) && ints(d.after, -32768, 65535, 1, 64), { before: [5, 2, 8, 1, 9, 3], after: [1, 2, 3, 5, 8, 9] }, '5 2 8 1 9 3 排成 1 2 3 5 8 9'),
  C04: rule('picture', grid, { width: 8, height: 8, pixels: digits(SMILE) }, '函数画出的一张笑脸'),
  O01: rule('process', (d) => int(d.pid, 0, 65535) && text(d.name, 24) && list(d.states, (s) => text(s, 12), 1, 64), { pid: 1, name: '画图程序', states: ['创建', '就绪', '运行', '等待', '就绪', '运行', '退出'] }, '1 号进程，从创建走到退出'),
  O03: rule('timetable', (d) => text(d.policy, 40) && list(d.slots, (s) => obj(s) && text(s.task, 12) && int(s.from, 0) && int(s.to, 0) && (s.to as number) > (s.from as number), 1, 256), { policy: '时间片轮转', slots: [{ task: 'P1', from: 0, to: 2 }, { task: 'P2', from: 2, to: 4 }, { task: 'P3', from: 4, to: 5 }, { task: 'P1', from: 5, to: 7 }, { task: 'P2', from: 7, to: 8 }] }, '三个进程轮流用 CPU，每次最多 2 格'),
  O05: rule('mutex', (d) => list(d.holders, (h) => text(h, 12), 1, 64), { holders: ['小明', '小红'] }, '钥匙先后在小明、小红手里，一次只有一个人'),
  A01: rule('counts', (d) => int(d.n, 1) && list(d.counts, (c) => obj(c) && text(c.name, 12) && int(c.compares, 0), 1, 16), { n: 16, counts: [{ name: '一张张翻', compares: 16 }, { name: '从中间翻', compares: 5 }] }, '16 条记录：一张张翻最多比 16 次，从中间翻最多 5 次'),
  A04: rule('well', (d) => ints(d.items, -32768, 65535, 0, 64), { items: [3, 8, 5] }, '栈里从下到上是 3、8、5'),
  DS01: rule('arrayTree', (d) => list(d.slots, (v) => v === null || int(v), 1, 127), { slots: [8, 3, 10, 1, 6, null, 14] }, '7 格数组里的一棵树'),
  FS01: rule('buckets', (d) => list(d.buckets, (b) => ints(b, 0, 1e9, 0, 64), 1, 64), { buckets: [[21, 14], [8], [], [3, 24], [11], [5], [27]] }, '8 条记录分进 7 个桶'),
  I01: rule('searchTree', (d) => ints(d.parents, -1, 100_000, 1) && ints(d.path, 0, 100_000, 1), { parents: [-1, 0, 0, 0, 1, 1, 2, 3, 6, 6, 8], path: [0, 2, 6, 8, 10] }, '翻看 11 个局面，走 4 步到终点'),
  N01: rule('network', (d) => ints(d.layers, 1, 64, 2, 8) && list(d.weights, (w) => typeof w === 'number' && Number.isFinite(w), 1) && int(d.right, 0) && int(d.total, 1), { layers: [2, 2, 1], weights: [6, 6, -3, -5, -5, 7, 8, 8, -12], right: 4, total: 4 }, '两层网络，异或四题全对'),
  N05: rule('sentence', (d) => list(d.words, (w) => text(w, 24), 1, 64) && int(d.added, 0, 64), { words: ['Transformer', '通过', '注意力', '预测', '下一个', 'Token'], added: 2 }, 'Transformer 通过注意力预测，机器接上“下一个 Token”'),
  T01: rule('tape', (d) => text(d.cells, 256) && int(d.head, 0, 255), { cells: '*1100*', head: 5 }, '1011 加 1，纸带上停着 1100'),
  T04: rule('publicLock', (d) => int(d.n, 2) && int(d.e, 2) && int(d.message, 0) && int(d.locked, 0), { n: 55, e: 3, message: 8, locked: 17 }, '公钥 (55, 3)，把 8 锁成 17'),
} as const;

export type RelicChapter = keyof typeof RELICS;

/** What a chapter opens with. `own` is false for the sample shown to those who skipped the chapter before. */
export interface Carried {
  readonly from: string;
  readonly title: string;
  readonly name: string;
  readonly kind: RelicKind;
  readonly data: unknown;
  readonly caption: string;
  readonly own: boolean;
}

/** What the numbers of a drawing look like. The machine's own palette; a unit test holds the two together. */
export const PIXEL_COLORS = ['#111827', '#F8FAFC', '#EF4444', '#10B981', '#3B82F6', '#F59E0B', '#06B6D4', '#A855F7', '#F97316', '#84CC16', '#38BDF8', '#F43F5E', '#14B8A6', '#6366F1', '#CBD5E1', '#64748B'] as const;

/** Shape check for saved data: a keepsake that does not fit is replaced by the sample. */
export function fits(chapterId: string, kind: string, data: unknown): boolean {
  const r = (RELICS as Readonly<Record<string, RelicRule<RelicKind>>>)[chapterId];
  return Boolean(r) && r.kind === kind && obj(data) && r.ok(data);
}

export function carriedInto(chapterId: string, journey: Journey): Carried | null {
  const before = chapterBefore(chapterId);
  return before && carriedFrom(before.id, journey);
}
/** What a chapter hands over: the player's own, or the sample. */
export function carriedFrom(chapterId: string, journey: Journey): Carried | null {
  const before = chapterByStep[chapterId];
  if (!before?.story) return null;
  const r = (RELICS as Readonly<Record<string, RelicRule<RelicKind>>>)[before.id];
  const kept = journey.relics[before.id];
  // the first saves of version 7 kept a byte as a bare number
  const data = kept?.kind === 'byte' && typeof kept.data === 'number' ? { pattern: kept.data } : kept?.data;
  const own = Boolean(kept) && fits(before.id, kept.kind, data);
  return {
    from: before.id,
    title: before.title,
    name: before.story.relic,
    kind: r.kind,
    data: own ? data : r.sample.data,
    caption: own ? kept.caption : r.sample.caption,
    own,
  };
}

/** Typed access for a scene that knows which keepsake it is handed. */
export function carriedAs<K extends RelicKind>(carried: Carried | null, kind: K): RelicData[K] | null {
  return carried?.kind === kind ? (carried.data as RelicData[K]) : null;
}
