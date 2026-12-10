import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import type { GradeResult as NeuralGrade } from './neuralLevels.ts';

/** Shared, React-free helpers for the ai world level runtimes. */

export function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export function isIntIn(x: unknown, lo: number, hi: number): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
}

export function isNumIn(x: unknown, lo: number, hi: number): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
}

export function isBool(x: unknown): x is boolean {
  return typeof x === 'boolean';
}

export function oneOf<T extends string | number>(x: unknown, options: readonly T[]): x is T {
  return options.includes(x as T);
}

/** An array of at most `max` entries that all pass `ok`. */
export function listOf<T>(x: unknown, max: number, ok: (v: unknown) => v is T): T[] | null {
  if (!Array.isArray(x) || x.length > max) return null;
  return x.every(ok) ? (x as T[]) : null;
}

export function setAt<T>(arr: readonly T[], i: number, v: T): T[] {
  const out = [...arr];
  out[i] = v;
  return out;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Rounds to `step` and strips float noise so slider values compare exactly. */
export function snap(v: number, step: number): number {
  return Number((Math.round(v / step) * step).toFixed(6));
}

/**
 * Builds the platform grade from engine checks. `rounds[i]` is the round the i-th check
 * belongs to; `focus.round` points the panel at the first failing round.
 */
export function gradeFromChecks(
  checks: readonly GradeCheck[],
  rounds: readonly number[] = [],
  extra: Omit<Partial<GradeResult>, 'passed' | 'checks'> = {}
): GradeResult {
  const passedCount = checks.filter((c) => c.passed).length;
  const firstFail = checks.findIndex((c) => !c.passed);
  const passed = firstFail < 0;
  return {
    passed,
    summary: passed ? `全部 ${checks.length} 项都对了` : `对了 ${passedCount} / ${checks.length} 项，先看「${checks[firstFail].label}」`,
    checks,
    focus: passed ? undefined : { round: rounds[firstFail] ?? 0 },
    ...extra,
  };
}

/** Engine checks of the shared neural graders, as platform checks. */
export function neuralChecks(g: NeuralGrade): GradeCheck[] {
  return g.checks.map((c) => ({ label: c.label, passed: c.passed, detail: c.detail }));
}

export function focusRound(focus: unknown): number | null {
  return isRecord(focus) && isIntIn(focus.round, 0, 99) ? focus.round : null;
}

/** Collects timed actions while folding them through the reducer, so later steps can read state. */
export function scriptBuilder<S, A>(start: S, reduce: (s: S, a: A) => S, pace = 1) {
  const out: TimedAction<A>[] = [];
  let state = start;
  return {
    push(action: A, delayMs: number, caption: string) {
      out.push({ action, delayMs: Math.round(delayMs * pace), caption });
      state = reduce(state, action);
    },
    get state(): S {
      return state;
    },
    actions: out,
  };
}

export function fmt(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : '—';
  return v.toFixed(digits).replace('-', '−');
}
