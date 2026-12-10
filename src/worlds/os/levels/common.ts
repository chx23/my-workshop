import type { GradeCheck, GradeResult } from '../../../platform/contracts.ts';

/** Shared, React-free helpers for the os world level runtimes. */

export function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export function isIntIn(x: unknown, lo: number, hi: number): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
}

/** A fixed-length array whose every entry passes `ok`. */
export function arrayOf<T>(x: unknown, length: number, ok: (v: unknown) => v is T): T[] | null {
  if (!Array.isArray(x) || x.length !== length) return null;
  return x.every(ok) ? (x as T[]) : null;
}

/** An array of any length up to `max` whose every entry passes `ok`. */
export function listOf<T>(x: unknown, max: number, ok: (v: unknown) => v is T): T[] | null {
  if (!Array.isArray(x) || x.length > max) return null;
  return x.every(ok) ? (x as T[]) : null;
}

export function nullOr<T>(ok: (v: unknown) => v is T): (v: unknown) => v is T | null {
  return (v: unknown): v is T | null => v === null || ok(v);
}

export function setAt<T>(arr: readonly T[], i: number, v: T): T[] {
  const out = [...arr];
  out[i] = v;
  return out;
}

/**
 * Turns engine checks into the platform grade; each check carries the round it belongs to so
 * scenes and panels can jump to the first failure via `focus.round`.
 */
export function gradeRounds(checks: readonly (GradeCheck & { round: number })[], extra: Omit<Partial<GradeResult>, 'passed' | 'checks'> = {}): GradeResult {
  const first = checks.find((c) => !c.passed);
  const ok = checks.filter((c) => c.passed).length;
  return {
    passed: !first,
    summary: first ? `对了 ${ok} / ${checks.length} 项，先看「${first.label}」` : `全部 ${checks.length} 项都对了`,
    checks: checks.map(({ round: _r, ...c }) => c),
    focus: first ? { round: first.round } : undefined,
    ...extra,
  };
}

export function focusRound(focus: unknown): number | null {
  return isRecord(focus) && isIntIn(focus.round, 0, 99) ? focus.round : null;
}

export function pct(x: number, digits = 1): string {
  return `${(x * 100).toFixed(digits)}%`;
}

export function num(x: number, digits = 2): string {
  return Number.isInteger(x) ? String(x) : x.toFixed(digits);
}
