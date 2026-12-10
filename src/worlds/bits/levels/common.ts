import type { GradeCheck, GradeResult } from '../../../platform/contracts.ts';

/** Shared, React-free helpers for the bits world level runtimes. */

export function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export function isIntIn(x: unknown, lo: number, hi: number): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
}

/** A fixed-length array whose every entry passes `ok` (or is null when `nullable`). */
export function arrayOf<T>(x: unknown, length: number, ok: (v: unknown) => v is T): T[] | null {
  if (!Array.isArray(x) || x.length !== length) return null;
  return x.every(ok) ? (x as T[]) : null;
}

export function nullOr<T>(ok: (v: unknown) => v is T): (v: unknown) => v is T | null {
  return (v: unknown): v is T | null => v === null || ok(v);
}

export function isBool(x: unknown): x is boolean {
  return typeof x === 'boolean';
}

/** Replaces one entry of a readonly array. */
export function setAt<T>(arr: readonly T[], i: number, v: T): T[] {
  const out = [...arr];
  out[i] = v;
  return out;
}

/**
 * Turns per-item engine checks into the platform grade. `focus` is the index of the first
 * failing check so scenes and panels can jump to it.
 */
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

/** The round a failed grade points at, if any. */
export function focusRound(focus: unknown): number | null {
  return isRecord(focus) && isIntIn(focus.round, 0, 99) ? focus.round : null;
}
