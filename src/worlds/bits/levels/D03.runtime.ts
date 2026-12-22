import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { decodeFloat8, encodeFloat8, float8Groups, formatDyadic, listFloat8Values, sumInOrder } from '../engine/float8.ts';
import { arrayOf, gradeFromChecks, isIntIn, isRecord, nullOr, setAt } from './common.ts';

/**
 * D03 浮点标尺: encode two values into S1E3M4 (one of them loses a bit), read two bytes back
 * off the ruler, then find the addition order that survives truncation.
 */

export type D03Round =
  | { readonly kind: 'encode'; readonly target: number }
  | { readonly kind: 'decode'; readonly pattern: number }
  | { readonly kind: 'order'; readonly values: readonly number[] };

export const D03_ROUNDS: readonly D03Round[] = [
  { kind: 'encode', target: 9 / 8 },
  { kind: 'encode', target: 2 + 5 / 8 },
  { kind: 'decode', pattern: 0b10111100 },
  { kind: 'decode', pattern: 0b00111001 },
  { kind: 'order', values: [2.5, 1 / 8, 1 / 8] },
];

const N = D03_ROUNDS.length;
const ORDER_ROUND = D03_ROUNDS.findIndex((r) => r.kind === 'order');
const ORDER_LEN = (D03_ROUNDS[ORDER_ROUND] as Extract<D03Round, { kind: 'order' }>).values.length;

export function d03RoundLabel(r: D03Round): string {
  if (r.kind === 'encode') return `存 ${formatDyadic(r.target)}`;
  if (r.kind === 'decode') return `读 ${float8Groups(r.pattern)}`;
  return `${r.values.map(formatDyadic).join(' + ')}`;
}

export interface D03State {
  readonly round: number;
  /** The byte under construction in each encode round. */
  readonly patterns: readonly number[];
  /** Representable value (by its normalized byte) picked on the ruler in each decode round. */
  readonly picks: readonly (number | null)[];
  /** Addition order (indices into the order round's values). */
  readonly order: readonly number[];
  readonly tick: number;
  /** The byte the player sets freely once the chapter is done; it is what they carry away. Never graded. */
  readonly free: number;
}

/** A byte the player has just read off the ruler: 188, −68 and −3/8 at once. */
const FREE_START = 0b10111100;

export type D03Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'toggle'; readonly bit: number }
  | { readonly type: 'pickValue'; readonly pattern: number }
  | { readonly type: 'swapOrder'; readonly index: number }
  | { readonly type: 'toggleFree'; readonly bit: number };

function isPermutation(x: unknown): x is number[] {
  return Array.isArray(x) && x.length === ORDER_LEN && [...x].sort().every((v, i) => v === i);
}

const REPRESENTABLE = new Set(listFloat8Values().map((v) => v.pattern));

export function createD03State(draft?: unknown): D03State {
  const base: D03State = { round: 0, patterns: D03_ROUNDS.map(() => 0), picks: D03_ROUNDS.map(() => null), order: Array.from({ length: ORDER_LEN }, (_, i) => i), tick: 0, free: FREE_START };
  if (!isRecord(draft)) return base;
  const patterns = arrayOf(draft.patterns, N, (v): v is number => isIntIn(v, 0, 255));
  const picks = arrayOf(draft.picks, N, nullOr((v): v is number => isIntIn(v, 0, 255) && REPRESENTABLE.has(v)));
  if (!isIntIn(draft.round, 0, N - 1) || !patterns || !picks || !isPermutation(draft.order)) return base;
  return { ...base, round: draft.round, patterns, picks, order: draft.order, free: isIntIn(draft.free, 0, 255) ? draft.free : FREE_START };
}

export function serializeD03(s: D03State): unknown {
  return { round: s.round, patterns: s.patterns, picks: s.picks, order: s.order, free: s.free };
}

export function reduceD03(s: D03State, a: D03Action): D03State {
  const cur = D03_ROUNDS[s.round];
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, N - 1) ? { ...s, round: a.index } : s;
    case 'toggle':
      if (cur.kind !== 'encode' || !isIntIn(a.bit, 0, 7)) return s;
      return { ...s, patterns: setAt(s.patterns, s.round, s.patterns[s.round] ^ (1 << a.bit)), tick: s.tick + 1 };
    case 'pickValue':
      if (cur.kind !== 'decode' || !REPRESENTABLE.has(a.pattern)) return s;
      return { ...s, picks: setAt(s.picks, s.round, a.pattern), tick: s.tick + 1 };
    case 'swapOrder': {
      // Swaps positions index and index + 1.
      if (cur.kind !== 'order' || !isIntIn(a.index, 0, ORDER_LEN - 2)) return s;
      const order = [...s.order];
      [order[a.index], order[a.index + 1]] = [order[a.index + 1], order[a.index]];
      return { ...s, order, tick: s.tick + 1 };
    }
    case 'toggleFree':
      return isIntIn(a.bit, 0, 7) ? { ...s, free: s.free ^ (1 << a.bit) } : s;
    default:
      return s;
  }
}

/** Running sum of the order round in the player's order, every partial stored in a byte. */
export function orderSum(s: D03State) {
  const r = D03_ROUNDS[ORDER_ROUND] as Extract<D03Round, { kind: 'order' }>;
  return sumInOrder(s.order.map((i) => encodeFloat8(r.values[i]).pattern));
}

export function gradeD03(s: D03State): GradeResult {
  const checks: GradeCheck[] = D03_ROUNDS.map((r, i) => {
    if (r.kind === 'encode') {
      const want = encodeFloat8(r.target);
      const p = s.patterns[i];
      const v = decodeFloat8(p);
      const label = `把 ${formatDyadic(r.target)} 存进一个字节`;
      if (p === want.pattern) return { label, passed: true, detail: `${float8Groups(p)}${want.status === 'truncated' ? `，截断误差 ${formatDyadic(want.error)}` : ''}` };
      if (v === want.stored) return { label, passed: false, detail: `${float8Groups(p)} 的值对了，但尾数第一位是 0。要从最左边的 1 开始抄，这样写法才只有一种` };
      if (Math.abs(v) > Math.abs(r.target)) return { label, passed: false, detail: `${float8Groups(p)} 是 ${formatDyadic(v)}，比目标还大；放不下的位只能丢掉` };
      return { label, passed: false, detail: `${float8Groups(p)} 是 ${formatDyadic(v)}，还能更接近 ${formatDyadic(r.target)}` };
    }
    if (r.kind === 'decode') {
      const label = `读出 ${float8Groups(r.pattern)}`;
      const pick = s.picks[i];
      if (pick === null) return { label, passed: false, detail: '还没在标尺上选值' };
      const want = decodeFloat8(r.pattern);
      const got = decodeFloat8(pick);
      return { label, passed: got === want, detail: got === want ? formatDyadic(got) : `你选的是 ${formatDyadic(got)}` };
    }
    const sum = orderSum(s);
    const label = `让 ${r.values.map(formatDyadic).join('、')} 的和不丢精度`;
    return { label, passed: sum.stored === sum.exact, detail: `按这个顺序得到 ${formatDyadic(sum.stored)}，准确值是 ${formatDyadic(sum.exact)}` };
  });
  return gradeFromChecks(checks);
}

/** Demo: flip exactly the bits that differ, pick the right tick, then move the big number last. */
export function autoSolveD03(start: D03State): TimedAction<D03Action>[] {
  const out: TimedAction<D03Action>[] = [];
  let s = start;
  const push = (action: D03Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceD03(s, action);
  };
  D03_ROUNDS.forEach((r, i) => {
    push({ type: 'selectRound', index: i }, i === 0 ? 400 : 900, `第 ${i + 1} 题：${d03RoundLabel(r)}`);
    if (r.kind === 'encode') {
      const want = encodeFloat8(r.target);
      const fieldCaption = (bit: number) =>
        bit === 7
          ? '符号位：正数是 0。'
          : bit >= 4
            ? `阶码：小数点要从 .mmmm 右移 ${want.shift} 位，加上 4 写成 ${(((want.pattern >> 4) & 7) >>> 0).toString(2).padStart(3, '0')}。`
            : `尾数：从最左边的 1 开始抄，${(want.pattern & 15).toString(2).padStart(4, '0')}${want.status === 'truncated' ? `，最后的 ${want.lostBits} 放不下，丢掉` : ''}。`;
      const flips = [7, 6, 5, 4, 3, 2, 1, 0].filter((bit) => ((s.patterns[i] ^ want.pattern) >> bit) & 1);
      const note = want.status === 'truncated' ? ` 存进去的是 ${formatDyadic(want.stored)}，比目标少了 ${formatDyadic(want.error)}：这就是截断误差。` : '';
      let lastField = '';
      flips.forEach((bit, k) => {
        const field = bit === 7 ? 's' : bit >= 4 ? 'e' : 'm';
        const caption = field === lastField ? '同一段继续拨。' : fieldCaption(bit);
        lastField = field;
        push({ type: 'toggle', bit }, 750, k === flips.length - 1 ? caption + note : caption);
      });
      return;
    }
    if (r.kind === 'decode') {
      const f = float8Groups(r.pattern);
      const v = decodeFloat8(r.pattern);
      const target = encodeFloat8(v).pattern;
      if (s.picks[i] !== target) push({ type: 'pickValue', pattern: target }, 1600, `${f}：尾数 .${f.slice(6)}，阶码 ${f.slice(2, 5)} 是 ${((r.pattern >> 4) & 7) - 4}，再看符号位，得 ${formatDyadic(v)}。`);
      return;
    }
    // Bubble the largest value to the end so the small ones are added first.
    const big = r.values.indexOf(Math.max(...r.values));
    let pos = s.order.indexOf(big);
    while (pos < s.order.length - 1) {
      push({ type: 'swapOrder', index: pos }, 1200, pos === 0 ? '先加 2 1/2 会把 1/8 截掉。把 2 1/2 往后挪。' : '两个 1/8 先相加得 1/4，再加 2 1/2 就存得下。');
      pos += 1;
    }
  });
  return out;
}
