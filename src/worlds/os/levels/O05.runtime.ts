import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { allDone, canStep, countInterleavings, explore, replay, type ExploreResult, type ReplayResult } from '../engine/interleave.ts';
import { BREAD_PLANS, breadSystem, type BreadPlan } from '../engine/programs.ts';
import { gradeRounds, isIntIn, isRecord, listOf } from './common.ts';

/**
 * O05 买面包: two roommates run the same plan, one atomic step at a time, in an order the player
 * chooses. First find an interleaving of 方案一 that buys two loaves; then pick a plan the
 * engine proves correct over every possible interleaving.
 */

export const O05_ROUNDS = [{ label: '买多了' }, { label: '修好它' }] as const;
export const FIX_PLANS: readonly BreadPlan[] = [2, 3, 4, 5];
export const WHO = ['A', 'B'] as const;
const MAX_STEPS = 40;

export interface O05State {
  readonly round: number;
  readonly schedule: readonly number[];
  readonly plan: BreadPlan | null;
  readonly firstPlan: BreadPlan | null;
}

export type O05Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'step'; readonly proc: number }
  | { readonly type: 'undo' }
  | { readonly type: 'clear' }
  | { readonly type: 'choosePlan'; readonly plan: BreadPlan };

const SYS1 = breadSystem(1);

export function runOf(schedule: readonly number[]): ReplayResult {
  return replay(SYS1, schedule);
}

const exploreCache = new Map<BreadPlan, ExploreResult>();
export function exploreFor(plan: BreadPlan): ExploreResult {
  let r = exploreCache.get(plan);
  if (!r) {
    r = explore(breadSystem(plan));
    exploreCache.set(plan, r);
  }
  return r;
}

export function planVerdict(plan: BreadPlan): { ok: boolean; breads: number[]; bad: { bread: number; schedule: readonly number[] } | null; interleavings: number | null; states: number } {
  const e = exploreFor(plan);
  const breads = [...new Set(e.outcomes.map((o) => o.state.vars.bread))].sort();
  const badOutcome = e.outcomes.find((o) => o.state.vars.bread !== 1);
  const ok = e.complete && e.deadlocks.length === 0 && e.violations.length === 0 && !badOutcome;
  return {
    ok,
    breads,
    bad: badOutcome ? { bread: badOutcome.state.vars.bread, schedule: badOutcome.schedule } : null,
    interleavings: countInterleavings(breadSystem(plan)),
    states: e.states,
  };
}

const isPlan = (v: unknown): v is BreadPlan => FIX_PLANS.includes(v as BreadPlan);

export function createO05State(draft?: unknown): O05State {
  const base: O05State = { round: 0, schedule: [], plan: null, firstPlan: null };
  if (!isRecord(draft)) return base;
  const schedule = listOf(draft.schedule, MAX_STEPS, (v): v is number => isIntIn(v, 0, 1));
  const plan = draft.plan === null || isPlan(draft.plan) ? (draft.plan as BreadPlan | null) : undefined;
  const firstPlan = draft.firstPlan === null || isPlan(draft.firstPlan) ? (draft.firstPlan as BreadPlan | null) : undefined;
  if (!isIntIn(draft.round, 0, 1) || !schedule || runOf(schedule).stuckAt !== null || plan === undefined || firstPlan === undefined) return base;
  return { round: draft.round, schedule, plan, firstPlan };
}

export function serializeO05(s: O05State): unknown {
  return { round: s.round, schedule: s.schedule, plan: s.plan, firstPlan: s.firstPlan };
}

export function reduceO05(s: O05State, a: O05Action): O05State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, 1) ? { ...s, round: a.index } : s;
    case 'step': {
      if (!isIntIn(a.proc, 0, 1) || s.schedule.length >= MAX_STEPS) return s;
      return canStep(SYS1, runOf(s.schedule).final, a.proc) ? { ...s, schedule: [...s.schedule, a.proc] } : s;
    }
    case 'undo':
      return s.schedule.length ? { ...s, schedule: s.schedule.slice(0, -1) } : s;
    case 'clear':
      return s.schedule.length ? { ...s, schedule: [] } : s;
    case 'choosePlan':
      return isPlan(a.plan) ? { ...s, plan: a.plan, firstPlan: s.firstPlan ?? a.plan } : s;
    default:
      return s;
  }
}

export function scheduleText(schedule: readonly number[]): string {
  return schedule.map((p) => WHO[p]).join(' ');
}

export function gradeO05(s: O05State): GradeResult {
  const run = runOf(s.schedule);
  const done = allDone(SYS1, run.final);
  const bread = run.final.vars.bread;
  const v = s.plan === null ? null : planVerdict(s.plan);
  const g = gradeRounds([
    {
      round: 0,
      label: '找一种交错，让方案一买回两份面包',
      passed: done && bread === 2,
      detail: !done ? `走了 ${s.schedule.length} 步，两人还没都做完` : `按 ${scheduleText(s.schedule)} 执行，冰箱里有 ${bread} 份面包`,
    },
    {
      round: 1,
      label: '换一个在所有交错下都只买一份的方案',
      passed: v?.ok ?? false,
      detail:
        v === null || s.plan === null
          ? '还没选方案'
          : v.ok
            ? `检查了 ${v.states} 个状态，无论怎样交错都正好一份`
            : `${BREAD_PLANS[s.plan - 1].name}：按 ${scheduleText(v.bad?.schedule ?? [])} 执行会买回 ${v.bad?.bread} 份`,
    },
  ]);
  return { ...g, stars: g.passed ? (s.firstPlan !== null && planVerdict(s.firstPlan).ok ? 3 : 2) : undefined };
}

function stepCaption(schedule: readonly number[], k: number): string {
  const before = runOf(schedule.slice(0, k)).final;
  const p = schedule[k];
  const ins = SYS1.programs[p].code[before.pcs[p]];
  const after = runOf(schedule.slice(0, k + 1)).final;
  const what: Record<string, string> = {
    'if (noBread)': after.pcs[p] === 5 ? '看到有面包了，回去' : '冰箱里没面包',
    'if (noNote)': after.pcs[p] === 5 ? '看到便签了，回去' : '也没有便签',
    'leave Note': '贴上便签',
    'buy bread': `买回一份面包（现在 ${after.vars.bread} 份）`,
    'remove Note': '撕掉便签',
  };
  return `${WHO[p]}：${ins.text}，${what[ins.text] ?? ''}。`;
}

export function autoSolveO05(start: O05State): TimedAction<O05Action>[] {
  const out: TimedAction<O05Action>[] = [];
  let s = start;
  const push = (action: O05Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceO05(s, action);
  };
  push({ type: 'selectRound', index: 0 }, 500, '方案一：先看冰箱和便签，再贴便签去买。关键是“看”和“贴”之间的空隙。');
  push({ type: 'clear' }, 1000, '从头排一种交错。');
  const witness = exploreFor(1).outcomes.find((o) => o.state.vars.bread === 2)?.schedule ?? [];
  const firstB = witness.indexOf(1);
  witness.forEach((p, k) => push({ type: 'step', proc: p }, k === firstB ? 2200 : 1250, k === firstB ? `A 还没买回来，B 就去看冰箱了。${stepCaption(witness, k)}` : stepCaption(witness, k)));
  push({ type: 'selectRound', index: 1 }, 2200, '两人都看到“没面包、没便签”，于是都买了。换个方案。');
  const good = FIX_PLANS.filter((p) => planVerdict(p).ok).sort((a, b) => planVerdict(a).states - planVerdict(b).states)[0];
  push({ type: 'choosePlan', plan: good }, 2600, `${BREAD_PLANS[good - 1].name}：${BREAD_PLANS[good - 1].idea}引擎穷举所有交错，次次正好一份。`);
  return out;
}
