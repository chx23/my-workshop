import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';

/** Shared, React-free helpers for the theory world level runtimes. */

export function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export function isIntIn(x: unknown, lo: number, hi: number): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
}

export function isStr(x: unknown, max = 4000): x is string {
  return typeof x === 'string' && x.length <= max;
}

export function setAt<T>(arr: readonly T[], i: number, v: T): T[] {
  const out = [...arr];
  out[i] = v;
  return out;
}

/** Per-item engine checks → platform grade; `focus.round` is the first failing check. */
export function gradeFromChecks(checks: readonly GradeCheck[], extra: Omit<Partial<GradeResult>, 'passed' | 'checks'> = {}): GradeResult {
  const passedCount = checks.filter((c) => c.passed).length;
  const firstFail = checks.findIndex((c) => !c.passed);
  const passed = firstFail < 0;
  return {
    passed,
    summary: passed ? `全部 ${checks.length} 项都对了` : `对了 ${passedCount} / ${checks.length} 项，先看「${checks[firstFail].label}」`,
    checks,
    focus: passed ? undefined : { round: firstFail },
    ...extra,
  };
}

export function focusRound(focus: unknown): number | null {
  return isRecord(focus) && isIntIn(focus.round, 0, 99) ? focus.round : null;
}

/** Builds a demo script while folding each action through the reducer, so later steps see the new state. */
export function scriptBuilder<S, A>(start: S, reduce: (s: S, a: A) => S) {
  const out: TimedAction<A>[] = [];
  let state = start;
  return {
    push(action: A, delayMs: number, caption: string) {
      out.push({ action, delayMs, caption });
      state = reduce(state, action);
    },
    get state() {
      return state;
    },
    actions: out,
  };
}
