import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { ENCODING_NAMES, INT_ENCODINGS, addInts, decodeInt, encodeInt, toBits, type IntEncoding, type IntFormat } from '../engine/integers.ts';
import { arrayOf, focusRound, gradeFromChecks, isIntIn, isRecord, nullOr, isBool, setAt } from './common.ts';

/**
 * D02 补码之环: the 16 patterns of a 4-bit word on a ring. Part one plants a flag on −5 in each
 * signed encoding; part two predicts where a two's complement sum lands and whether it overflows.
 */

export const D02_BITS = 4;
export const D02_FIND_VALUE = -5;

export type D02Round =
  | { readonly kind: 'find'; readonly encoding: IntEncoding; readonly value: number }
  | { readonly kind: 'add'; readonly a: number; readonly b: number };

export const D02_ROUNDS: readonly D02Round[] = [
  { kind: 'find', encoding: 'signMagnitude', value: D02_FIND_VALUE },
  { kind: 'find', encoding: 'onesComplement', value: D02_FIND_VALUE },
  { kind: 'find', encoding: 'twosComplement', value: D02_FIND_VALUE },
  { kind: 'find', encoding: 'excess', value: D02_FIND_VALUE },
  { kind: 'add', a: -2, b: -6 },
  { kind: 'add', a: 5, b: 4 },
  { kind: 'add', a: 6, b: -3 },
  { kind: 'add', a: -7, b: -3 },
];

export const fmt4 = (encoding: IntEncoding): IntFormat => ({ encoding, bits: D02_BITS });
const TWOS = fmt4('twosComplement');

export function patternOf(encoding: IntEncoding, value: number): number {
  const r = encodeInt(fmt4(encoding), value);
  if (!r.ok) throw new Error(r.reason);
  return r.pattern;
}

export function roundLabel(r: D02Round): string {
  return r.kind === 'find' ? `${ENCODING_NAMES[r.encoding]} ${fmtSigned(r.value)}` : `${fmtSigned(r.a)} + ${fmtSigned(r.b)}`;
}

/** −5 → "−5"; keeps the negative zero of sign–magnitude / ones' complement visible as "−0". */
export function fmtSigned(v: number): string {
  return v < 0 || Object.is(v, -0) ? `−${-v}` : String(v);
}

/** Engine result of an add round. */
export function sumOf(r: Extract<D02Round, { kind: 'add' }>) {
  return addInts(TWOS, patternOf('twosComplement', r.a), patternOf('twosComplement', r.b));
}

export interface D02State {
  readonly round: number;
  /** Encoding whose values label the ring. */
  readonly view: IntEncoding;
  /** Tile picked per round. */
  readonly picks: readonly (number | null)[];
  /** Overflow prediction per add round (null elsewhere / unanswered). */
  readonly overflow: readonly (boolean | null)[];
  /** Add rounds whose walk has been played. */
  readonly walked: readonly boolean[];
  /** Bumps on each walk so the scene replays the marker animation. */
  readonly walkTick: number;
  /** Find rounds whose present pick has been turned over (not saved: a reloaded ring starts covered). */
  readonly checked: readonly boolean[];
}

export type D02Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'setView'; readonly encoding: IntEncoding }
  | { readonly type: 'pick'; readonly pattern: number }
  | { readonly type: 'setOverflow'; readonly value: boolean }
  | { readonly type: 'walk' }
  | { readonly type: 'check' };

const N = D02_ROUNDS.length;
const NONE: readonly boolean[] = D02_ROUNDS.map(() => false);

/** Whether the pick of a find round has been turned over and really reads as the number asked for. */
export function solvedFind(s: D02State, i: number): boolean {
  const r = D02_ROUNDS[i];
  const pick = s.picks[i];
  return r.kind === 'find' && s.checked[i] && pick !== null && decodeInt(fmt4(r.encoding), pick) === r.value;
}

/** Whether the values of an encoding may be read off the ring. While a question about it is open, only the bits are. */
export function readable(s: D02State, view: IntEncoding): boolean {
  if (D02_ROUNDS[s.round].kind === 'add') return true;
  const i = D02_ROUNDS.findIndex((r) => r.kind === 'find' && r.encoding === view);
  return i < 0 || solvedFind(s, i);
}

/** What the picked pattern is worth in the encoding on the ring, or null while that is still covered. */
export function pickedValue(s: D02State, view: IntEncoding = s.view): number | null {
  const pick = s.picks[s.round];
  const r = D02_ROUNDS[s.round];
  if (pick === null) return null;
  return readable(s, view) || (r.kind === 'find' && r.encoding === view && s.checked[s.round]) ? decodeInt(fmt4(view), pick) : null;
}

/** Edges p → p+1 of the ring where the value does not go on by one: −0 next to 0 is no break. */
export function breaksOf(view: IntEncoding): number[] {
  const size = 2 ** D02_BITS;
  return Array.from({ length: size }, (_, p) => p).filter((p) => Math.abs(decodeInt(fmt4(view), (p + 1) % size) - decodeInt(fmt4(view), p)) > 1);
}

export function createD02State(draft?: unknown): D02State {
  const base: D02State = { round: 0, view: 'signMagnitude', picks: D02_ROUNDS.map(() => null), overflow: D02_ROUNDS.map(() => null), walked: NONE, walkTick: 0, checked: NONE };
  if (!isRecord(draft)) return base;
  const picks = arrayOf(draft.picks, N, nullOr((v): v is number => isIntIn(v, 0, 15)));
  const overflow = arrayOf(draft.overflow, N, nullOr(isBool));
  const walked = arrayOf(draft.walked, N, isBool);
  const view = INT_ENCODINGS.find((e) => e === draft.view);
  if (!isIntIn(draft.round, 0, N - 1) || !picks || !overflow || !walked || !view) return base;
  return { ...base, round: draft.round, view, picks, overflow, walked };
}

export function serializeD02(s: D02State): unknown {
  return { round: s.round, view: s.view, picks: s.picks, overflow: s.overflow, walked: s.walked };
}

export function reduceD02(s: D02State, a: D02Action): D02State {
  const cur = D02_ROUNDS[s.round];
  switch (a.type) {
    case 'selectRound': {
      if (!isIntIn(a.index, 0, N - 1)) return s;
      const next = D02_ROUNDS[a.index];
      return { ...s, round: a.index, view: next.kind === 'add' ? 'twosComplement' : next.encoding };
    }
    case 'setView':
      if (!INT_ENCODINGS.includes(a.encoding) || cur.kind === 'add') return s;
      return { ...s, view: a.encoding };
    case 'pick':
      if (!isIntIn(a.pattern, 0, 15)) return s;
      if (s.picks[s.round] === a.pattern) return s;
      return { ...s, picks: setAt(s.picks, s.round, a.pattern), checked: setAt(s.checked, s.round, false) };
    case 'check':
      if (cur.kind !== 'find' || s.picks[s.round] === null) return s;
      return { ...s, view: cur.encoding, checked: setAt(s.checked, s.round, true) };
    case 'setOverflow':
      if (cur.kind !== 'add') return s;
      return { ...s, overflow: setAt(s.overflow, s.round, a.value) };
    case 'walk':
      if (cur.kind !== 'add') return s;
      return { ...s, walked: setAt(s.walked, s.round, true), walkTick: s.walkTick + 1 };
    default:
      return s;
  }
}

export function gradeD02(s: D02State): GradeResult {
  const checks: GradeCheck[] = D02_ROUNDS.map((r, i) => {
    const label = r.kind === 'find' ? `${ENCODING_NAMES[r.encoding]}里的 ${fmtSigned(r.value)}` : `${fmtSigned(r.a)} + ${fmtSigned(r.b)}`;
    const pick = s.picks[i];
    if (pick === null) return { label, passed: false, detail: '还没有在环上选位置' };
    if (r.kind === 'find') {
      const v = decodeInt(fmt4(r.encoding), pick);
      return { label, passed: v === r.value, detail: v === r.value ? toBits(pick, D02_BITS) : `${toBits(pick, D02_BITS)} 在${ENCODING_NAMES[r.encoding]}里是 ${fmtSigned(v)}` };
    }
    const sum = sumOf(r);
    const ov = s.overflow[i];
    if (pick !== sum.pattern) return { label, passed: false, detail: `落点不对：${toBits(pick, D02_BITS)} 是 ${fmtSigned(decodeInt(TWOS, pick))}` };
    if (ov === null) return { label, passed: false, detail: '落点对了，还要判断有没有溢出' };
    if (ov !== sum.overflow) return { label, passed: false, detail: sum.overflow ? `真实和是 ${fmtSigned(sum.trueSum)}，超出了 −8 … 7，是溢出` : `真实和 ${fmtSigned(sum.trueSum)} 在 −8 … 7 内，没有溢出` };
    return { label, passed: true, detail: `${sum.bits}${sum.overflow ? '，溢出' : ''}` };
  });
  return gradeFromChecks(checks);
}

/** Demo: plant the four flags, then predict and walk each sum. Rounds are independent, so it works from any state. */
export function autoSolveD02(): TimedAction<D02Action>[] {
  const out: TimedAction<D02Action>[] = [];
  const findCaption: Record<string, string> = {
    signMagnitude: '原码：最高位是符号，后三位是 5（101），所以 −5 是 1101。',
    onesComplement: '反码：把 +5（0101）每一位取反，得到 1010。',
    twosComplement: '补码：反码再加 1，1010 + 1 = 1011。',
    excess: '移码：加上 8 再写成二进制，−5 + 8 = 3，就是 0011。',
  };
  D02_ROUNDS.forEach((r, i) => {
    out.push({ action: { type: 'selectRound', index: i }, delayMs: i === 0 ? 400 : i > 4 ? 1700 : 1500, caption: `第 ${i + 1} 题：${roundLabel(r)}` });
    if (r.kind === 'find') {
      out.push({ action: { type: 'setView', encoding: r.encoding }, delayMs: 900, caption: `把环上的数字换成${ENCODING_NAMES[r.encoding]}来读。` });
      out.push({ action: { type: 'pick', pattern: patternOf(r.encoding, r.value) }, delayMs: 1300, caption: findCaption[r.encoding] });
      out.push({ action: { type: 'check' }, delayMs: 1500, caption: `揭晓：${toBits(patternOf(r.encoding, r.value), D02_BITS)} 按${ENCODING_NAMES[r.encoding]}读，正是 ${fmtSigned(r.value)}。整圈的数都掀开了。` });
      return;
    }
    const sum = sumOf(r);
    out.push({ action: { type: 'pick', pattern: sum.pattern }, delayMs: 1300, caption: `从 ${fmtSigned(r.a)} 出发，${r.b > 0 ? '顺' : '逆'}时针走 ${Math.abs(r.b)} 格，落在 ${sum.bits}。` });
    out.push({
      action: { type: 'setOverflow', value: sum.overflow },
      delayMs: 1000,
      caption: sum.overflow ? `真实和 ${fmtSigned(sum.trueSum)} 装不进 4 位，跨过了接缝：溢出。` : `真实和 ${fmtSigned(sum.trueSum)} 在 −8 … 7 内，没跨接缝。`,
    });
    out.push({ action: { type: 'walk' }, delayMs: 1100, caption: '走一遍验证。' });
  });
  return out;
}

export function roundState(s: D02State, i: number, grade: GradeResult | null): 'todo' | 'done' | 'fail' {
  if (grade && !grade.passed && !grade.checks[i]?.passed && focusRound(grade.focus) !== null && s.picks[i] !== null) return 'fail';
  const r = D02_ROUNDS[i];
  const answered = s.picks[i] !== null && (r.kind === 'find' || s.overflow[i] !== null);
  return answered ? 'done' : 'todo';
}
