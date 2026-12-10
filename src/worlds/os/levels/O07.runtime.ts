import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { canStep, explore, isDeadlocked, replay, type ExploreResult, type ReplayResult, type System } from '../engine/interleave.ts';
import { DINING_STRATEGIES, diningSystem, forkVar, type DiningStrategy } from '../engine/programs.ts';
import { findCycle, ragFromState, type RagNode } from '../engine/rag.ts';
import { gradeRounds, isIntIn, isRecord, listOf } from './common.ts';

/**
 * O07 哲学家就餐 (flagship): five philosophers, five forks. Round 0: step the naive "left fork
 * first" philosophers into a deadlock; the resource-allocation graph closes into a cycle. Round 1:
 * pick a strategy; the engine searches every interleaving for a deadlock.
 */

export const N = 5;
export const O07_ROUNDS = [{ label: '卡死了' }, { label: '打破循环' }] as const;
export const FIX_STRATEGIES: readonly DiningStrategy[] = ['rightFirst', 'ordered', 'waiter'];
const MAX_STEPS = 60;

export const FORKS = Array.from({ length: N }, (_, k) => forkVar(k));

const systems = new Map<DiningStrategy, System>();
export function systemOf(strategy: DiningStrategy): System {
  let s = systems.get(strategy);
  if (!s) {
    s = diningSystem(N, strategy);
    systems.set(strategy, s);
  }
  return s;
}

const explored = new Map<DiningStrategy, ExploreResult>();
export function exploreStrategy(strategy: DiningStrategy): ExploreResult {
  let e = explored.get(strategy);
  if (!e) {
    e = explore(systemOf(strategy));
    explored.set(strategy, e);
  }
  return e;
}

export function strategyName(id: DiningStrategy): string {
  return DINING_STRATEGIES.find((d) => d.id === id)?.name ?? id;
}
export function strategyIdea(id: DiningStrategy): string {
  return DINING_STRATEGIES.find((d) => d.id === id)?.idea ?? '';
}

export interface O07State {
  readonly round: number;
  /** Interleaving of the naive philosophers (round 0). */
  readonly schedule: readonly number[];
  readonly strategy: DiningStrategy | null;
  readonly firstStrategy: DiningStrategy | null;
  /** Interleaving under the chosen strategy (round 1). */
  readonly trial: readonly number[];
}

export type O07Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'step'; readonly proc: number }
  | { readonly type: 'undo' }
  | { readonly type: 'clear' }
  | { readonly type: 'chooseStrategy'; readonly strategy: DiningStrategy };

/** The strategy and schedule the stage is showing for the current round. */
export function activeRun(s: O07State): { strategy: DiningStrategy; schedule: readonly number[]; run: ReplayResult } {
  const strategy: DiningStrategy = s.round === 1 && s.strategy ? s.strategy : 'naive';
  const schedule = s.round === 1 ? s.trial : s.schedule;
  return { strategy, schedule, run: replay(systemOf(strategy), schedule) };
}

export function cycleOf(strategy: DiningStrategy, schedule: readonly number[]): RagNode[] | null {
  const sys = systemOf(strategy);
  return findCycle(ragFromState(sys, replay(sys, schedule).final, FORKS));
}

const isStrategy = (v: unknown): v is DiningStrategy => FIX_STRATEGIES.includes(v as DiningStrategy);
const isProc = (v: unknown): v is number => isIntIn(v, 0, N - 1);

export function createO07State(draft?: unknown): O07State {
  const base: O07State = { round: 0, schedule: [], strategy: null, firstStrategy: null, trial: [] };
  if (!isRecord(draft)) return base;
  const schedule = listOf(draft.schedule, MAX_STEPS, isProc);
  const trial = listOf(draft.trial, MAX_STEPS, isProc);
  const strategy = draft.strategy === null || isStrategy(draft.strategy) ? (draft.strategy as DiningStrategy | null) : undefined;
  const firstStrategy = draft.firstStrategy === null || isStrategy(draft.firstStrategy) ? (draft.firstStrategy as DiningStrategy | null) : undefined;
  if (!isIntIn(draft.round, 0, 1) || !schedule || !trial || strategy === undefined || firstStrategy === undefined) return base;
  if (replay(systemOf('naive'), schedule).stuckAt !== null) return base;
  if (trial.length && (strategy === null || replay(systemOf(strategy), trial).stuckAt !== null)) return base;
  return { round: draft.round, schedule, strategy, firstStrategy, trial };
}

export function serializeO07(s: O07State): unknown {
  return { round: s.round, schedule: s.schedule, strategy: s.strategy, firstStrategy: s.firstStrategy, trial: s.trial };
}

export function reduceO07(s: O07State, a: O07Action): O07State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, 1) ? { ...s, round: a.index } : s;
    case 'step': {
      if (!isProc(a.proc)) return s;
      if (s.round === 1 && s.strategy === null) return s;
      const { strategy, schedule, run } = activeRun(s);
      if (schedule.length >= MAX_STEPS || !canStep(systemOf(strategy), run.final, a.proc)) return s;
      return s.round === 0 ? { ...s, schedule: [...schedule, a.proc] } : { ...s, trial: [...schedule, a.proc] };
    }
    case 'undo':
      if (s.round === 0) return s.schedule.length ? { ...s, schedule: s.schedule.slice(0, -1) } : s;
      return s.trial.length ? { ...s, trial: s.trial.slice(0, -1) } : s;
    case 'clear':
      if (s.round === 0) return s.schedule.length ? { ...s, schedule: [] } : s;
      return s.trial.length ? { ...s, trial: [] } : s;
    case 'chooseStrategy':
      if (!isStrategy(a.strategy) || a.strategy === s.strategy) return s;
      return { ...s, strategy: a.strategy, firstStrategy: s.firstStrategy ?? a.strategy, trial: [] };
    default:
      return s;
  }
}

export function strategyVerdict(strategy: DiningStrategy): { ok: boolean; states: number; deadlock: readonly number[] | null } {
  const e = exploreStrategy(strategy);
  return { ok: e.complete && e.deadlocks.length === 0 && e.outcomes.length > 0, states: e.states, deadlock: e.deadlocks[0]?.schedule ?? null };
}

export function gradeO07(s: O07State): GradeResult {
  const sys = systemOf('naive');
  const fin = replay(sys, s.schedule).final;
  const stuck = isDeadlocked(sys, fin);
  const cycle = cycleOf('naive', s.schedule);
  const v = s.strategy ? strategyVerdict(s.strategy) : null;
  const g = gradeRounds([
    {
      round: 0,
      label: '让五位哲学家陷入死锁',
      passed: stuck && cycle !== null,
      detail: stuck ? `资源分配图里有一个环：${cycle ? [...cycle, cycle[0]].map((n) => (n.kind === 'process' ? n.id.replace('哲学家 ', 'P') : `叉${n.id.replace('fork', '')}`)).join(' → ') : ''}` : `走了 ${s.schedule.length} 步，还有人能动`,
    },
    {
      round: 1,
      label: '换一种在所有交错下都不会死锁的拿法',
      passed: v?.ok ?? false,
      detail: !s.strategy || !v ? '还没选策略' : v.ok ? `${strategyName(s.strategy)}：检查了 ${v.states} 个状态，没有死锁` : `${strategyName(s.strategy)}：引擎找到一条 ${v.deadlock?.length} 步就卡死的交错`,
    },
  ]);
  return { ...g, stars: g.passed ? (s.firstStrategy && strategyVerdict(s.firstStrategy).ok ? 3 : 2) : undefined };
}

export function autoSolveO07(start: O07State): TimedAction<O07Action>[] {
  const out: TimedAction<O07Action>[] = [];
  let s = start;
  const push = (action: O07Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceO07(s, action);
  };
  push({ type: 'selectRound', index: 0 }, 500, '五位哲学家、五把叉子。每人要同时拿到左右两把才能吃。');
  push({ type: 'clear' }, 900, '每人都先拿左手边的叉子。');
  const deadlock = exploreStrategy('naive').deadlocks[0]?.schedule ?? [];
  deadlock.forEach((p, k) =>
    push({ type: 'step', proc: p }, k === 0 ? 1600 : 1300, k < deadlock.length - 1 ? `哲学家 ${p} 拿起左手的叉子 ${p}。` : `哲学家 ${p} 也拿起左边的。现在每人握一把、等一把：谁都吃不上。`)
  );
  push({ type: 'selectRound', index: 1 }, 2600, '资源分配图连成了一个环：循环等待。要打破它，就得让某个人换个拿法。');
  push({ type: 'chooseStrategy', strategy: 'ordered' }, 2400, `${strategyName('ordered')}：${strategyIdea('ordered')}`);
  push({ type: 'clear' }, 1000, '从头试一遍，看还能不能把他们卡住。');
  const sys = systemOf('ordered');
  for (const p of [0, 1, 2, 3]) {
    const ins = sys.programs[p].code[replay(sys, s.trial).final.pcs[p]];
    push({ type: 'step', proc: p }, 1300, `哲学家 ${p}：${ins.text}。`);
  }
  const p4 = sys.programs[4].code[0].text;
  push({ type: 'step', proc: 3 }, 2600, `哲学家 4 的第一步是“${p4}”，那把正在哲学家 0 手里，他只能空着手等。于是叉子 4 没人抢，哲学家 3 拿到第二把。`);
  push({ type: 'step', proc: 3 }, 1800, `哲学家 3 吃上了，吃完就会放下叉子：环断开了。引擎穷举 ${strategyVerdict('ordered').states} 个状态，没有死锁。`);
  return out;
}
