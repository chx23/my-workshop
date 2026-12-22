import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { allDone, canStep, countByOutcome, countInterleavings, explore, replay, type ExploreResult, type ReplayResult, type System } from '../engine/interleave.ts';
import { BREAD_PLANS, breadSystem, casualBreadSystem, type BreadPlan } from '../engine/programs.ts';
import { gradeRounds, isIntIn, isRecord, listOf } from './common.ts';

/**
 * O05 买面包: two roommates run the same plan, one atomic step at a time, in an order the player
 * chooses. A free warm-up shows the trouble without any agreement. Then find an interleaving of
 * 方案一 that buys two loaves, and pick a plan the engine proves correct over every possible
 * interleaving. The picked plan can be pushed by hand too, so the player may try to break it.
 */

export const O05_ROUNDS = [{ label: '留了便签' }, { label: '换个方案' }, { label: '没有约定' }] as const;
/** The warm-up was added later, so it has the last index but comes first on the board. */
export const WARM_UP = 2;
export const ROUND_ORDER = [WARM_UP, 0, 1] as const;
export const FIX_PLANS: readonly BreadPlan[] = [2, 3, 4, 5];
export const WHO = ['A', 'B'] as const;
export const ROOMMATES = ['小明', '小红'] as const;
const MAX_STEPS = 40;

export interface O05State {
  readonly round: number;
  readonly schedule: readonly number[];
  readonly plan: BreadPlan | null;
  readonly firstPlan: BreadPlan | null;
  /** Interleaving under the chosen plan. Free play: it is never graded. */
  readonly trial: readonly number[];
  /** Interleaving of the warm-up, where nobody leaves a note. Never graded either. */
  readonly casual: readonly number[];
}

export type O05Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'step'; readonly proc: number }
  | { readonly type: 'undo' }
  | { readonly type: 'clear' }
  | { readonly type: 'choosePlan'; readonly plan: BreadPlan }
  /** Lays out the interleaving with which the engine breaks the chosen plan. */
  | { readonly type: 'counterexample' };

const SYS1 = breadSystem(1);
const CASUAL = casualBreadSystem();
const systems = new Map<BreadPlan, System>();
function systemOf(plan: BreadPlan): System {
  let s = systems.get(plan);
  if (!s) systems.set(plan, (s = breadSystem(plan)));
  return s;
}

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

/** Every interleaving of what is being acted out, sorted by the loaves it leaves behind. Null: endless busy waiting. */
export const casualTally = countByOutcome(CASUAL, 'bread');
const tallies = new Map<BreadPlan, ReadonlyMap<number, number> | null>();
export function tallyOf(plan: BreadPlan): ReadonlyMap<number, number> | null {
  if (!tallies.has(plan)) tallies.set(plan, countByOutcome(systemOf(plan), 'bread'));
  return tallies.get(plan)!;
}

/** What the two roommates are acting out. `plan` is null in the warm-up. */
export function activeBread(s: O05State): { plan: BreadPlan | null; sys: System; schedule: readonly number[]; run: ReplayResult } {
  if (s.round === WARM_UP) return { plan: null, sys: CASUAL, schedule: s.casual, run: replay(CASUAL, s.casual) };
  const plan = s.round === 1 && s.plan !== null ? s.plan : 1;
  const schedule = s.round === 0 ? s.schedule : s.trial;
  const sys = systemOf(plan);
  return { plan, sys, schedule, run: replay(sys, schedule) };
}

const isPlan = (v: unknown): v is BreadPlan => FIX_PLANS.includes(v as BreadPlan);

export function createO05State(draft?: unknown): O05State {
  const base: O05State = { round: WARM_UP, schedule: [], plan: null, firstPlan: null, trial: [], casual: [] };
  if (!isRecord(draft)) return base;
  const schedule = listOf(draft.schedule, MAX_STEPS, (v): v is number => isIntIn(v, 0, 1));
  const plan = draft.plan === null || isPlan(draft.plan) ? (draft.plan as BreadPlan | null) : undefined;
  const firstPlan = draft.firstPlan === null || isPlan(draft.firstPlan) ? (draft.firstPlan as BreadPlan | null) : undefined;
  // drafts from before these two were added do not have them
  const [trial, casual] = [draft.trial, draft.casual].map((d) => (d === undefined ? [] : listOf(d, MAX_STEPS, (v): v is number => isIntIn(v, 0, 1))));
  if (!isIntIn(draft.round, 0, O05_ROUNDS.length - 1) || !schedule || runOf(schedule).stuckAt !== null || plan === undefined || firstPlan === undefined || !trial || !casual) return base;
  if (trial.length && (plan === null || replay(systemOf(plan), trial).stuckAt !== null)) return base;
  if (replay(CASUAL, casual).stuckAt !== null) return base;
  return { round: draft.round, schedule, plan, firstPlan, trial, casual };
}

export function serializeO05(s: O05State): unknown {
  return { round: s.round, schedule: s.schedule, plan: s.plan, firstPlan: s.firstPlan, trial: s.trial, casual: s.casual };
}

const withSchedule = (s: O05State, schedule: readonly number[]): O05State => (s.round === WARM_UP ? { ...s, casual: schedule } : s.round === 0 ? { ...s, schedule } : { ...s, trial: schedule });

export function reduceO05(s: O05State, a: O05Action): O05State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, O05_ROUNDS.length - 1) ? { ...s, round: a.index } : s;
    case 'step': {
      if (!isIntIn(a.proc, 0, 1) || (s.round === 1 && s.plan === null)) return s;
      const { sys, schedule, run } = activeBread(s);
      if (schedule.length >= MAX_STEPS || !canStep(sys, run.final, a.proc)) return s;
      return withSchedule(s, [...schedule, a.proc]);
    }
    case 'undo': {
      const { schedule } = activeBread(s);
      return schedule.length ? withSchedule(s, schedule.slice(0, -1)) : s;
    }
    case 'clear':
      return activeBread(s).schedule.length ? withSchedule(s, []) : s;
    case 'choosePlan':
      return isPlan(a.plan) ? { ...s, plan: a.plan, firstPlan: s.firstPlan ?? a.plan, trial: [] } : s;
    case 'counterexample': {
      const bad = s.round === 1 && s.plan !== null ? planVerdict(s.plan).bad : null;
      return bad ? { ...s, trial: bad.schedule } : s;
    }
    default:
      return s;
  }
}

export function scheduleText(schedule: readonly number[]): string {
  return schedule.map((p) => ROOMMATES[p]).join('、');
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
      detail: !done ? `走了 ${s.schedule.length} 步，两人还没都做完` : `按${scheduleText(s.schedule)}的次序走，冰箱里有 ${bread} 份面包`,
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
            : `${BREAD_PLANS[s.plan - 1].name}：按${scheduleText(v.bad?.schedule ?? [])}的次序走，会买回 ${v.bad?.bread} 份`,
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
  return `${ROOMMATES[p]}：${ins.text}，${what[ins.text] ?? ''}。`;
}

/** The slip the slides describe: both look before either has left a note. 0 is 小明, 1 is 小红. */
export const CLASH: readonly number[] = [0, 0, 1, 1, 0, 0, 0, 1, 1, 1];

/** A run of the locked plan in which 小红 comes at the worst moment and simply has to wait. */
const LOCKED_DEMO: readonly (readonly [number, string])[] = [
  [0, '自己推一遍。小明先拿到冰箱的钥匙，锁上门。'],
  [0, '小明看冰箱：没有面包。这时小红来了也打不开，她只能等。'],
  [0, '小明出门买回一份，放进冰箱。'],
  [0, '小明还回钥匙。'],
  [1, '轮到小红拿钥匙。'],
  [1, '小红打开冰箱，看到已经有面包，不买了。'],
  [1, '小红还回钥匙。还是一份，不多不少。'],
];

export function autoSolveO05(start: O05State): TimedAction<O05Action>[] {
  const out: TimedAction<O05Action>[] = [];
  let s = start;
  const push = (action: O05Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceO05(s, action);
  };
  push({ type: 'selectRound', index: 0 }, 500, '方案一：先看冰箱和便签，再贴便签去买。关键是“看”和“贴”之间的空隙。');
  push({ type: 'clear' }, 1000, '从头排一种交错。');
  const firstB = CLASH.indexOf(1);
  const note = CLASH.indexOf(0, firstB);
  const pace = (k: number) => (k > 0 && stepCaption(CLASH, k - 1).includes('buy') ? 2900 : k === firstB || k === note ? 2200 : 1250);
  // a trip to the shop takes the longest to watch
  CLASH.forEach((p, k) => {
    const before = k === firstB ? '小明看完了，便签还没贴，小红就来看了。' : k === note ? '两人都看过了，谁也不知道对方要去买。' : '';
    push({ type: 'step', proc: p }, pace(k), before + stepCaption(CLASH, k));
  });
  push({ type: 'selectRound', index: 1 }, 2200, '两人都看到“没面包、没便签”，于是都买了。换个方案。');
  const good = FIX_PLANS.filter((p) => planVerdict(p).ok).sort((a, b) => planVerdict(a).states - planVerdict(b).states)[0];
  push({ type: 'choosePlan', plan: good }, 2600, `${BREAD_PLANS[good - 1].name}：${BREAD_PLANS[good - 1].idea}引擎穷举所有交错，次次正好一份。`);
  if (good === 5) LOCKED_DEMO.forEach(([proc, caption], k) => push({ type: 'step', proc }, k === 0 ? 2200 : k === 3 ? 3400 : 1400, caption));
  return out;
}
