import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { COURSE_MAP, bruteForce, citiesWithin, countTours, log10Big, mapFromPoints, sciText, tourLength, validTour, type TspMap, type TspSolution } from '../engine/tsp.ts';
import { gradeFromChecks, isIntIn, isRecord, scriptBuilder, setAt } from './common.ts';

/**
 * T04 旅行商与 P 对 NP. Find the shortest tour on the slide's 4-city map and on a 6-city map,
 * then read the brute-force route count off a log-scale tower as n grows.
 */

export interface TspRound {
  readonly title: string;
  readonly map: TspMap;
  /** Scene layout (x, z) per city. */
  readonly layout: readonly (readonly [number, number])[];
  /** Show the distance on every road (true for the slide's map). */
  readonly showWeights: boolean;
}

const COURSE_LAYOUT: readonly (readonly [number, number])[] = [
  [-3.4, -0.4],
  [-0.2, -2.2],
  [2.4, 0.4],
  [-0.8, 1.9],
];

const SIX_POINTS: readonly (readonly [number, number])[] = [
  [-3.6, -0.6],
  [-1.2, -2.4],
  [2.4, -2.0],
  [3.4, 1.0],
  [0.4, 0.2],
  [-1.8, 2.2],
];

export const TSP_ROUNDS: readonly TspRound[] = [
  { title: '课件的 4 座城市', map: COURSE_MAP, layout: COURSE_LAYOUT, showWeights: true },
  { title: '6 座城市', map: mapFromPoints(['A', 'B', 'C', 'D', 'E', 'F'], SIX_POINTS), layout: SIX_POINTS, showWeights: false },
];

export const N_MIN = 3;
export const N_MAX = 20;
export const Q1_N = 15;
export const Q1_CHOICES: readonly number[] = [4, 7, 10, 13];
export const Q2_N = 20;
export const CHECKS_PER_SECOND = 1e9;
export const Q2_CHOICES: readonly string[] = ['不到 1 分钟', '几个小时', '大约几年', '超过一百万年'];

/** Which Q2 bucket a brute-force time falls in. */
export function timeBucket(seconds: number): number {
  if (seconds < 60) return 0;
  if (seconds < 86_400) return 1;
  if (seconds < 3.2e9) return 2;
  return 3;
}

export function bruteSeconds(n: number): number {
  return Number(countTours(n)) / CHECKS_PER_SECOND;
}

export interface T04State {
  readonly round: number;
  readonly paths: readonly (readonly number[])[];
  readonly n: number;
  readonly q1: number | null;
  readonly q2: number | null;
  readonly tick: number;
  /** Routes the player has closed on each map, one direction each. */
  readonly found: readonly (readonly string[])[];
  /** Maps on which the machine has measured every route. */
  readonly surveyed: readonly boolean[];
  /** Index into SPEEDS: how much faster than a billion routes a second. */
  readonly speed: number;
  /** The most cities the lever has been pushed to. */
  readonly reach: number;
}

export type T04Action =
  | { readonly type: 'round'; readonly index: number }
  | { readonly type: 'visit'; readonly city: number }
  | { readonly type: 'undo' }
  | { readonly type: 'clearPath' }
  | { readonly type: 'setN'; readonly n: number }
  | { readonly type: 'q1'; readonly index: number }
  | { readonly type: 'q2'; readonly index: number }
  /** Let the machine measure every route of the map. */
  | { readonly type: 'survey' }
  | { readonly type: 'speed'; readonly index: number };

/** Machines so many times faster than CHECKS_PER_SECOND. */
export const SPEEDS: readonly number[] = [1, 2, 10, 100, 1000];
/** An hour is how long anyone is willing to wait at the lever. */
export const PATIENCE = 3600;

export function citiesInTime(speed: number): number {
  return citiesWithin(PATIENCE, CHECKS_PER_SECOND * speed);
}

/** A tour and its reverse are one route: the direction that names the smaller neighbour first stands for both. */
export function routeKey(tour: readonly number[]): string {
  const back = [tour[0], ...tour.slice(1).reverse()];
  return (tour[1] < back[1] ? tour : back).join('-');
}

const solved = new Map<number, TspSolution>();
export function solutionOf(round: number): TspSolution {
  let s = solved.get(round);
  if (!s) {
    s = bruteForce(TSP_ROUNDS[round].map);
    solved.set(round, s);
  }
  return s;
}

function validPath(p: unknown, n: number): p is number[] {
  return Array.isArray(p) && p.length >= 1 && p.length <= n && p[0] === 0 && new Set(p).size === p.length && p.every((c) => isIntIn(c, 0, n - 1));
}

export function createT04State(draft?: unknown): T04State {
  const base: T04State = { round: 0, paths: TSP_ROUNDS.map(() => [0]), n: 4, q1: null, q2: null, tick: 0, found: TSP_ROUNDS.map(() => []), surveyed: TSP_ROUNDS.map(() => false), speed: 0, reach: 4 };
  if (!isRecord(draft) || !Array.isArray(draft.paths) || draft.paths.length !== TSP_ROUNDS.length) return base;
  if (!draft.paths.every((p, i) => validPath(p, TSP_ROUNDS[i].map.names.length))) return base;
  if (!isIntIn(draft.round, 0, TSP_ROUNDS.length) || !isIntIn(draft.n, N_MIN, N_MAX)) return base;
  const q1 = isIntIn(draft.q1, 0, Q1_CHOICES.length - 1) ? draft.q1 : null;
  const q2 = isIntIn(draft.q2, 0, Q2_CHOICES.length - 1) ? draft.q2 : null;
  const paths = draft.paths as number[][];
  const found = paths.map((p, i) => (p.length === TSP_ROUNDS[i].map.names.length ? [routeKey(p)] : []));
  return { ...base, round: draft.round, paths, n: draft.n, q1, q2, found, reach: draft.n };
}

export function serializeT04(s: T04State): unknown {
  return { round: s.round, paths: s.paths, n: s.n, q1: s.q1, q2: s.q2 };
}

/** Length so far of an open path (no return leg). */
export function openLength(map: TspMap, path: readonly number[]): number {
  let sum = 0;
  for (let i = 1; i < path.length; i += 1) sum += map.dist[path[i - 1]][path[i]];
  return Math.round(sum * 10) / 10;
}

export function reduceT04(s: T04State, a: T04Action): T04State {
  const r = s.round;
  const inMap = r < TSP_ROUNDS.length;
  const path = inMap ? s.paths[r] : [];
  const put = (p: readonly number[]): T04State => ({ ...s, paths: setAt(s.paths, r, p), tick: s.tick + 1 });
  switch (a.type) {
    case 'round':
      return isIntIn(a.index, 0, TSP_ROUNDS.length) && a.index !== r ? { ...s, round: a.index } : s;
    case 'visit': {
      if (!inMap) return s;
      const n = TSP_ROUNDS[r].map.names.length;
      if (!isIntIn(a.city, 0, n - 1) || path.includes(a.city)) return s;
      const next = [...path, a.city];
      if (next.length < n) return put(next);
      const key = routeKey(next);
      return { ...put(next), found: s.found[r].includes(key) ? s.found : setAt(s.found, r, [...s.found[r], key]) };
    }
    case 'undo':
      return inMap && path.length > 1 ? put(path.slice(0, -1)) : s;
    case 'clearPath':
      return inMap && path.length > 1 ? put([0]) : s;
    case 'setN':
      return isIntIn(a.n, N_MIN, N_MAX) && a.n !== s.n ? { ...s, n: a.n, tick: s.tick + 1, reach: Math.max(s.reach, a.n) } : s;
    case 'q1':
      return isIntIn(a.index, 0, Q1_CHOICES.length - 1) ? { ...s, q1: a.index } : s;
    case 'q2':
      return isIntIn(a.index, 0, Q2_CHOICES.length - 1) ? { ...s, q2: a.index } : s;
    case 'survey':
      return inMap && !s.surveyed[r] ? { ...s, surveyed: setAt(s.surveyed, r, true), tick: s.tick + 1 } : s;
    case 'speed':
      return isIntIn(a.index, 0, SPEEDS.length - 1) && a.index !== s.speed ? { ...s, speed: a.index } : s;
    default:
      return s;
  }
}

export function gradeT04(s: T04State): GradeResult {
  const checks: GradeCheck[] = TSP_ROUNDS.map((round, i) => {
    const p = s.paths[i];
    const best = solutionOf(i);
    const label = `${round.title}：最短路线`;
    if (!validTour(round.map, p)) return { label, passed: false, detail: `还有 ${round.map.names.length - p.length} 座城市没走到` };
    const len = tourLength(round.map, p);
    return {
      label,
      passed: len === best.bestLength,
      detail: len === best.bestLength ? `${len}，穷举 ${best.examined} 条路线后确认最短` : `你的路线长 ${len}，还有更短的（穷举 ${best.examined} 条路线可知）`,
    };
  });
  const exp = Math.floor(log10Big(countTours(Q1_N)));
  checks.push({
    label: `${Q1_N} 座城市的路线数`,
    passed: s.q1 !== null && Q1_CHOICES[s.q1] === exp,
    detail: s.q1 === null ? '还没选' : `(${Q1_N}−1)!/2 = ${sciText(countTours(Q1_N))}`,
  });
  const bucket = timeBucket(bruteSeconds(Q2_N));
  checks.push({
    label: `${Q2_N} 座城市穷举要多久`,
    passed: s.q2 === bucket,
    detail: s.q2 === null ? '还没选' : `${sciText(countTours(Q2_N))} 条路线 ÷ 每秒 10 亿条 ≈ ${(bruteSeconds(Q2_N) / 3.156e7).toFixed(1)} 年`,
  });
  return gradeFromChecks(checks);
}

export function autoSolveT04(start: T04State): TimedAction<T04Action>[] {
  const b = scriptBuilder(start, reduceT04);
  TSP_ROUNDS.forEach((round, i) => {
    const best = solutionOf(i);
    const p = b.state.paths[i];
    const done = validTour(round.map, p) && tourLength(round.map, p) === best.bestLength;
    if (done) return;
    b.push({ type: 'round', index: i }, i === 0 ? 500 : 1000, i === 0 ? '先看课件的 4 座城市，从 A 出发，每座城市去一次，再回到 A。' : `6 座城市一共有 ${best.examined} 条不同的路线。电脑把它们全部量一遍，挑出最短的。`);
    if (b.state.paths[i].length > 1) b.push({ type: 'clearPath' }, 600, '清掉原来的路线重新走。');
    for (const city of best.best.slice(1)) {
      const sofar = openLength(round.map, [...b.state.paths[i], city]);
      b.push({ type: 'visit', city }, 950, `去 ${round.map.names[city]}，已走 ${sofar}。`);
    }
    b.push({ type: 'round', index: i }, 900, `再回到起点，全程 ${best.bestLength}：${i === 0 ? '3 条路线里最短的一条。' : '这就是最短路线。'}`);
  });
  b.push({ type: 'round', index: TSP_ROUNDS.length }, 1000, '城市再多一些会怎样？看后面的塔：每一层代表路线数多乘 10。');
  for (const n of [6, 9, 12, 15, 20]) b.push({ type: 'setN', n }, 900, `${n} 座城市：${sciText(countTours(n))} 条路线。`);
  b.push({ type: 'q1', index: Q1_CHOICES.indexOf(Math.floor(log10Big(countTours(Q1_N)))) }, 1200, `${Q1_N} 座城市约 ${sciText(countTours(Q1_N))} 条，选 10 的 ${Math.floor(log10Big(countTours(Q1_N)))} 次方。`);
  b.push({ type: 'q2', index: timeBucket(bruteSeconds(Q2_N)) }, 1400, `${Q2_N} 座城市即使每秒查 10 亿条也要 ${(bruteSeconds(Q2_N) / 3.156e7).toFixed(1)} 年。可以提交了。`);
  return b.actions;
}
