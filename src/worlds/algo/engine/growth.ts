/**
 * Growth functions for A05 (slides Ch4 p.94–97): how many basic steps an algorithm of each
 * class needs on n items. log is base 2 throughout, as in the course (binary search ≈ log₂ n).
 */

export type GrowthId = 'logn' | 'n' | 'nlogn' | 'n2' | 'exp';

export interface GrowthFn {
  readonly id: GrowthId;
  readonly label: string;
  /** Course example of an algorithm in this class. */
  readonly example: string;
  readonly f: (n: number) => number;
}

export const GROWTH: readonly GrowthFn[] = [
  { id: 'logn', label: 'log₂n', example: '二分查找', f: (n) => (n <= 1 ? 0 : Math.log2(n)) },
  { id: 'n', label: 'n', example: '顺序查找', f: (n) => n },
  { id: 'nlogn', label: 'n log₂n', example: '合并排序（也叫归并排序）', f: (n) => (n <= 1 ? 0 : n * Math.log2(n)) },
  { id: 'n2', label: 'n²', example: '插入排序', f: (n) => n * n },
  { id: 'exp', label: '2ⁿ', example: '穷举所有子集', f: (n) => 2 ** n },
];

export const GROWTH_BY_ID: Readonly<Record<GrowthId, GrowthFn>> = Object.fromEntries(GROWTH.map((g) => [g.id, g])) as Record<GrowthId, GrowthFn>;

export function steps(id: GrowthId, n: number): number {
  return GROWTH_BY_ID[id].f(n);
}

/** One row per n: the step count of every function. */
export function growthTable(ns: readonly number[], ids: readonly GrowthId[] = GROWTH.map((g) => g.id)): { n: number; values: Record<GrowthId, number> }[] {
  return ns.map((n) => ({ n, values: Object.fromEntries(ids.map((id) => [id, steps(id, n)])) as Record<GrowthId, number> }));
}

/** Largest integer n with f(n) ≤ budget (f increasing on n ≥ 1). */
export function maxNWithin(id: GrowthId, budget: number): number {
  const f = GROWTH_BY_ID[id].f;
  if (f(1) > budget) return 0;
  let lo = 1;
  let hi = 2;
  while (f(hi) <= budget && hi < 2 ** 52) {
    lo = hi;
    hi *= 2;
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (f(mid) <= budget) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** How many times larger f(b) is than f(a). */
export function growthRatio(id: GrowthId, a: number, b: number): number {
  const fa = steps(id, a);
  return fa === 0 ? Infinity : steps(id, b) / fa;
}

/** Human-sized duration for `count` steps at `perSecond` steps per second. */
export function humanTime(count: number, perSecond: number): string {
  const s = count / perSecond;
  if (s < 1e-3) return `${+(s * 1e6).toPrecision(3)} 微秒`;
  if (s < 1) return `${+(s * 1e3).toPrecision(3)} 毫秒`;
  if (s < 60) return `${+s.toPrecision(3)} 秒`;
  if (s < 3600) return `${+(s / 60).toPrecision(3)} 分钟`;
  if (s < 86400) return `${+(s / 3600).toPrecision(3)} 小时`;
  if (s < 86400 * 365) return `${+(s / 86400).toPrecision(3)} 天`;
  const years = s / (86400 * 365);
  return years < 1e4 ? `${+years.toPrecision(3)} 年` : `${years.toExponential(1).replace('e+', '×10^')} 年`;
}

/** Compact step count: 1024, 6.6万, 4.3×10^9. */
export function compactCount(v: number): string {
  if (!Number.isFinite(v)) return '∞';
  if (v < 1e4) return String(Math.round(v * 10) / 10);
  if (v < 1e8) return `${+(v / 1e4).toPrecision(3)}万`;
  const [m, e] = v.toExponential(1).split('e+');
  const sup = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  return `${m}×10${[...e].map((d) => sup[Number(d)]).join('')}`;
}
