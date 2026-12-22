import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { COURSE_RLE_IMAGE } from '../engine/compression.ts';
import { STORAGE_BY_ID, STORAGE_LEVELS, averageAccessTime, checkTower, formatLatency, isStorageId, type StorageId } from '../engine/storage.ts';
import { arrayOf, focusRound, isIntIn, isRecord } from './common.ts';

/**
 * D06 存储楼: put five kinds of storage in hierarchy order by swapping neighbours, then find
 * the smallest cache hit rate that keeps the average access time within a budget.
 */

export const D06_START: readonly StorageId[] = ['ssd', 'register', 'hdd', 'cache', 'ram'];
export const D06_CACHE = { hitNs: STORAGE_BY_ID.cache.latencyNs, missNs: STORAGE_BY_ID.ram.latencyNs, budgetNs: 8 } as const;
export const D06_ROUNDS = ['排好楼层', '缓存命中率'] as const;
const N = D06_ROUNDS.length;

export interface D06State {
  readonly round: number;
  /** Tower from top to bottom. */
  readonly order: readonly StorageId[];
  /** Cache hit rate in whole percent. */
  readonly hitRate: number;
  /** Bumped when a batch of requests is sent. */
  readonly sent: number;
  /** Every floor has been visited with a stopwatch: the latencies are on show. */
  readonly timed: boolean;
  /** Hit rates measured with a real batch, latest last. */
  readonly runs: readonly number[];
  /** The packed picture and the floor it lives on; in the closing scene the player may repaint and move it. */
  readonly pixels: readonly (0 | 1)[];
  readonly home: StorageId;
  readonly tick: number;
}

const RUNS_KEPT = 8;

export type D06Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'swap'; readonly index: number }
  | { readonly type: 'setHitRate'; readonly value: number }
  | { readonly type: 'send' }
  | { readonly type: 'time' }
  | { readonly type: 'paint'; readonly index: number }
  | { readonly type: 'place'; readonly id: StorageId };

export function createD06State(draft?: unknown): D06State {
  const base: D06State = { round: 0, order: D06_START, hitRate: 50, sent: 0, timed: false, runs: [], pixels: COURSE_RLE_IMAGE, home: 'ssd', tick: 0 };
  if (!isRecord(draft)) return base;
  const order = arrayOf(draft.order, STORAGE_LEVELS.length, isStorageId);
  if (!isIntIn(draft.round, 0, N - 1) || !order || new Set(order).size !== order.length || !isIntIn(draft.hitRate, 0, 100)) return base;
  const runs = Array.isArray(draft.runs) ? draft.runs.filter((v): v is number => isIntIn(v, 0, 100)).slice(-RUNS_KEPT) : [];
  const pixels = arrayOf(draft.pixels, COURSE_RLE_IMAGE.length, (v): v is 0 | 1 => v === 0 || v === 1);
  return { ...base, round: draft.round, order, hitRate: draft.hitRate, timed: draft.timed === true, runs, pixels: pixels ?? base.pixels, home: isStorageId(draft.home) ? draft.home : base.home };
}

export function serializeD06(s: D06State): unknown {
  return { round: s.round, order: s.order, hitRate: s.hitRate, timed: s.timed, runs: s.runs, pixels: s.pixels, home: s.home };
}

export function reduceD06(s: D06State, a: D06Action): D06State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, N - 1) ? { ...s, round: a.index } : s;
    case 'swap': {
      if (!isIntIn(a.index, 0, s.order.length - 2)) return s;
      const order = [...s.order];
      [order[a.index], order[a.index + 1]] = [order[a.index + 1], order[a.index]];
      return { ...s, order, tick: s.tick + 1 };
    }
    case 'setHitRate':
      return isIntIn(a.value, 0, 100) && a.value !== s.hitRate ? { ...s, hitRate: a.value, tick: s.tick + 1 } : s;
    case 'send':
      return { ...s, sent: s.sent + 1, runs: [...s.runs.filter((r) => r !== s.hitRate), s.hitRate].slice(-RUNS_KEPT) };
    case 'time':
      return { ...s, timed: true, tick: s.tick + 1 };
    case 'paint': {
      if (!isIntIn(a.index, 0, s.pixels.length - 1)) return s;
      const pixels = [...s.pixels];
      pixels[a.index] = pixels[a.index] ? 0 : 1;
      return { ...s, pixels, tick: s.tick + 1 };
    }
    case 'place':
      return a.id === s.home ? s : { ...s, home: a.id, tick: s.tick + 1 };
    default:
      return s;
  }
}

/** Average access time at a whole-percent hit rate. */
export function avgAt(percent: number): number {
  return averageAccessTime(percent / 100, D06_CACHE.hitNs, D06_CACHE.missNs);
}

export function fmtNs(ns: number): string {
  return `${Number(ns.toFixed(2))} ns`;
}

/** Smallest whole percent that meets the budget, computed with the engine. */
export function minimalHitRate(): number {
  for (let p = 0; p <= 100; p += 1) if (avgAt(p) <= D06_CACHE.budgetNs + 1e-9) return p;
  return 100;
}

export function gradeD06(s: D06State): GradeResult {
  const tower = checkTower(s.order);
  const meets = avgAt(s.hitRate) <= D06_CACHE.budgetNs + 1e-9;
  const lowerMeets = s.hitRate > 0 && avgAt(s.hitRate - 1) <= D06_CACHE.budgetNs + 1e-9;
  const checks: GradeCheck[] = [
    { label: '存储楼自上而下的顺序', passed: tower.ok, detail: tower.reason },
    {
      label: `平均访问时间不超过 ${D06_CACHE.budgetNs} ns 的最低命中率`,
      passed: meets && !lowerMeets,
      detail: !meets
        ? `${s.hitRate}% 时平均 ${fmtNs(avgAt(s.hitRate))}，超过 ${D06_CACHE.budgetNs} ns`
        : lowerMeets
          ? `${s.hitRate}% 够用，但 ${s.hitRate - 1}% 也够（${fmtNs(avgAt(s.hitRate - 1))}），再往下找`
          : `${s.hitRate}% 时平均 ${fmtNs(avgAt(s.hitRate))}，${s.hitRate - 1}% 时 ${fmtNs(avgAt(s.hitRate - 1))}`,
    },
  ];
  const failed = checks.findIndex((c) => !c.passed);
  return {
    passed: failed < 0,
    summary: failed < 0 ? '楼层排对了，命中率也正好卡在够用的那一格' : `对了 ${checks.filter((c) => c.passed).length} / ${checks.length} 项，先看「${checks[failed].label}」`,
    checks,
    focus: failed < 0 ? undefined : { round: failed },
    metrics: [{ label: '平均访问时间', value: fmtNs(avgAt(s.hitRate)) }],
  };
}

export function autoSolveD06(start: D06State): TimedAction<D06Action>[] {
  const out: TimedAction<D06Action>[] = [];
  let s = start;
  const push = (action: D06Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceD06(s, action);
  };
  push({ type: 'selectRound', index: 0 }, 400, '存储楼从上往下应该越来越慢、越来越大、每 GB 越来越便宜。');
  push({ type: 'time' }, 1200, '先派人每层跑一趟，用秒表量出各层要等多久。');
  const rank = (id: StorageId) => STORAGE_LEVELS.findIndex((l) => l.id === id);
  for (let guard = 0; guard < 20; guard += 1) {
    const i = s.order.findIndex((id, k) => k + 1 < s.order.length && rank(id) > rank(s.order[k + 1]));
    if (i < 0) break;
    const up = STORAGE_BY_ID[s.order[i]];
    const down = STORAGE_BY_ID[s.order[i + 1]];
    push({ type: 'swap', index: i }, 1500, `${down.name}（${formatLatency(down.latencyNs)}）比${up.name}（${formatLatency(up.latencyNs)}）快，换到上面去。`);
  }
  const { hitNs, missNs, budgetNs } = D06_CACHE;
  push({ type: 'selectRound', index: 1 }, 1500, `命中缓存要 ${hitNs} ns，没命中就得去主存，要 ${missNs} ns。目标：平均不超过 ${budgetNs} ns。`);
  if (s.hitRate !== 50) push({ type: 'setHitRate', value: 50 }, 1000, '先从 50% 看起。');
  push({ type: 'send' }, 1500, `50% 时平均 = 0.5 × ${hitNs} + 0.5 × ${missNs} = ${fmtNs(avgAt(50))}，太慢了。`);
  const best = minimalHitRate();
  for (const p of [90, best - 1]) {
    push({ type: 'setHitRate', value: p }, 1500, `${p}%：平均 ${fmtNs(avgAt(p))}，还超过 ${budgetNs} ns。`);
  }
  push({ type: 'setHitRate', value: best }, 1500, `${best}%：平均 ${fmtNs(avgAt(best))}，刚好不超过 ${budgetNs} ns。`);
  push({ type: 'send' }, 1500, `所以命中率至少要 ${best}%。只有 ${100 - best}% 没命中，平均就从 ${hitNs} ns 拖到了 ${fmtNs(avgAt(best))}。`);
  return out;
}

export function d06RoundState(s: D06State, i: number, grade: GradeResult | null): 'todo' | 'done' | 'fail' {
  if (grade && !grade.passed && focusRound(grade.focus) === i) return 'fail';
  return (i === 0 ? s.order.some((id, k) => id !== D06_START[k]) : s.hitRate !== 50) ? 'done' : 'todo';
}
