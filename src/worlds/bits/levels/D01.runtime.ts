import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { decodeInt, toBits } from '../engine/integers.ts';
import { arrayOf, gradeFromChecks, isIntIn, isRecord, nullOr, setAt } from './common.ts';

/** D01 比特与开关: eight switches build an unsigned byte; lock in each target number. */

export const D01_BITS = 8;
export const D01_TARGETS: readonly number[] = [6, 19, 85, 200];
const U8 = { encoding: 'unsigned', bits: D01_BITS } as const;

export interface D01State {
  /** Current switch pattern 0–255 (bit 7 is the leftmost switch). */
  readonly pattern: number;
  /** Index of the target being built. */
  readonly target: number;
  /** Pattern locked in for each target. */
  readonly answers: readonly (number | null)[];
  /** Index of the switch flipped last (scene pulse), −1 for none. */
  readonly lastFlip: number;
  readonly tick: number;
  /** The last step was 255 + 1: the carry had nowhere to go (not saved). */
  readonly wrapped?: boolean;
}

export type D01Action =
  | { readonly type: 'toggle'; readonly bit: number }
  | { readonly type: 'clear' }
  | { readonly type: 'addOne' }
  | { readonly type: 'selectTarget'; readonly index: number }
  | { readonly type: 'lock' };

export function patternValue(pattern: number): number {
  return decodeInt(U8, pattern);
}

export function createD01State(draft?: unknown): D01State {
  const base: D01State = { pattern: 0, target: 0, answers: D01_TARGETS.map(() => null), lastFlip: -1, tick: 0 };
  if (!isRecord(draft)) return base;
  const answers = arrayOf(draft.answers, D01_TARGETS.length, nullOr((v): v is number => isIntIn(v, 0, 255)));
  if (!isIntIn(draft.pattern, 0, 255) || !isIntIn(draft.target, 0, D01_TARGETS.length - 1) || !answers) return base;
  return { ...base, pattern: draft.pattern, target: draft.target, answers };
}

export function serializeD01(s: D01State): unknown {
  return { pattern: s.pattern, target: s.target, answers: s.answers };
}

export function reduceD01(s: D01State, a: D01Action): D01State {
  switch (a.type) {
    case 'toggle':
      if (!isIntIn(a.bit, 0, D01_BITS - 1)) return s;
      return { ...s, pattern: s.pattern ^ (1 << a.bit), lastFlip: a.bit, tick: s.tick + 1, wrapped: false };
    case 'clear':
      return s.pattern === 0 ? s : { ...s, pattern: 0, lastFlip: -1, tick: s.tick + 1, wrapped: false };
    case 'addOne': {
      const pattern = (s.pattern + 1) % 2 ** D01_BITS;
      return { ...s, pattern, lastFlip: -1, tick: s.tick + 1, wrapped: pattern === 0 };
    }
    case 'selectTarget':
      if (!isIntIn(a.index, 0, D01_TARGETS.length - 1)) return s;
      return { ...s, target: a.index, pattern: s.answers[a.index] ?? s.pattern, wrapped: false };
    case 'lock': {
      const answers = setAt(s.answers, s.target, s.pattern);
      const next = answers.findIndex((v, i) => v === null && i !== s.target);
      return { ...s, answers, target: next >= 0 ? next : s.target, pattern: next >= 0 ? 0 : s.pattern, tick: s.tick + 1, wrapped: false };
    }
    default:
      return s;
  }
}

export function gradeD01(s: D01State): GradeResult {
  const checks = D01_TARGETS.map((t, i) => {
    const p = s.answers[i];
    if (p === null) return { label: `拼出 ${t}`, passed: false, detail: '还没有记下答案' };
    const v = patternValue(p);
    return {
      label: `拼出 ${t}`,
      passed: v === t,
      detail: v === t ? toBits(p, D01_BITS) : `${toBits(p, D01_BITS)} 是 ${v}，${v > t ? '多' : '少'}了 ${Math.abs(v - t)}`,
    };
  });
  return gradeFromChecks(checks);
}

/** Greedy demo: from the biggest place value down, switch on whatever still fits. */
export function autoSolveD01(start: D01State): TimedAction<D01Action>[] {
  const out: TimedAction<D01Action>[] = [];
  let s = start;
  const push = (action: D01Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceD01(s, action);
  };
  D01_TARGETS.forEach((target, i) => {
    push({ type: 'selectTarget', index: i }, i === 0 ? 400 : 900, `下一个数：${target}。从最左边的 128 开始比。`);
    if (s.pattern !== 0) push({ type: 'clear' }, 500, '先把开关全部拨回 0。');
    let left = target;
    for (let bit = D01_BITS - 1; bit >= 0; bit -= 1) {
      const w = 1 << bit;
      if (w > left) continue;
      left -= w;
      push({ type: 'toggle', bit }, 800, left === 0 ? `打开 ${w}，正好凑满 ${target}。` : `${w} 放得下，打开它，还差 ${left}。`);
    }
    push({ type: 'lock' }, 1000, `${toBits(target, D01_BITS)} 就是 ${target}，记下来。`);
  });
  return out;
}
