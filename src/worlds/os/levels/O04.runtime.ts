import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { bestPolicies, POLICY_NAMES, simulate, type Policy, type ProcSpec, type SimResult } from '../engine/scheduler.ts';
import { arrayOf, gradeRounds, isIntIn, isRecord, nullOr, num, setAt } from './common.ts';

/**
 * O04 调度算法: three schedulers race on the same workload as Gantt lanes. The player predicts
 * which one gives the lowest average waiting time, then runs the race; the last round asks for
 * SJF's average wait on four jobs (6/8/7/3) that arrive together. Everything is recomputed by the scheduler.
 */

export type RaceKind = 'fcfs' | 'rr' | 'sjf';
export const RACE_KINDS: readonly RaceKind[] = ['fcfs', 'rr', 'sjf'];

export interface Workload {
  readonly title: string;
  readonly story: string;
  readonly procs: readonly ProcSpec[];
  readonly quantum: number;
}

const job = (id: string, arrival: number, burst: number): ProcSpec => ({ id, arrival, bursts: [burst] });

export const WORKLOADS: readonly Workload[] = [
  { title: '一个大作业先到', story: 'P1 要 24，P2、P3 各要 3，同时到达，P1 排在最前。', procs: [job('P1', 0, 24), job('P2', 0, 3), job('P3', 0, 3)], quantum: 4 },
  { title: '短作业晚到一步', story: 'P1 要 10，时刻 0 到；P2、P3 各要 1，在时刻 1、2 才到。', procs: [job('P1', 0, 10), job('P2', 1, 1), job('P3', 2, 1)], quantum: 2 },
  { title: '四个作业同时到', story: 'P1 6、P2 8、P3 7、P4 3，同时到达。', procs: [job('P1', 0, 6), job('P2', 0, 8), job('P3', 0, 7), job('P4', 0, 3)], quantum: 4 },
];

/** After the last question: the same four jobs, except that the one in front has grown. Nothing here is graded. */
export const RUSH_LOAD: Workload = {
  title: '排第一的变成长作业',
  story: 'P1 从 6 变成 20，还排在最前。',
  procs: WORKLOADS[2].procs.map((p, i) => (i ? p : { ...p, bursts: [20] })),
  quantum: WORKLOADS[2].quantum,
};

export function policyOf(kind: RaceKind, w: Workload): Policy {
  return kind === 'rr' ? { kind: 'rr', quantum: w.quantum } : { kind };
}

export function raceOf(w: Workload): Record<RaceKind, SimResult> {
  return { fcfs: simulate(w.procs, policyOf('fcfs', w)), rr: simulate(w.procs, policyOf('rr', w)), sjf: simulate(w.procs, policyOf('sjf', w)) };
}

export function winners(w: Workload): RaceKind[] {
  const r = raceOf(w);
  return bestPolicies({ fcfs: r.fcfs.avgWaiting, rr: r.rr.avgWaiting, sjf: r.sjf.avgWaiting });
}

export const O04_ROUNDS = [{ label: '大作业先到' }, { label: '短作业晚到' }, { label: '算一算' }] as const;
const N = O04_ROUNDS.length;

export interface O04State {
  readonly round: number;
  readonly picks: readonly (RaceKind | null)[];
  readonly answer: string;
  /** Prediction locked in when the race was first run, per round (for stars). */
  readonly first: readonly (string | null)[];
  readonly raced: readonly boolean[];
  readonly raceTick: number;
  /** Optional timeline inspection, separate from the scored prediction. */
  readonly inspect?: { policy: RaceKind; time: number };
  /** The long job stands in front (never saved, never graded). */
  readonly rush?: boolean;
}

/** The jobs on the shafts right now. */
export const loadOf = (s: O04State): Workload => (s.rush ? RUSH_LOAD : WORKLOADS[s.round]);

export type O04Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'pick'; readonly policy: RaceKind }
  | { readonly type: 'setAnswer'; readonly text: string }
  | { readonly type: 'race' }
  | { readonly type: 'rush'; readonly on: boolean }
  | { readonly type: 'inspect'; readonly policy: RaceKind; readonly time: number };

const isKind = (v: unknown): v is RaceKind => RACE_KINDS.includes(v as RaceKind);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length <= 20;

export function createO04State(draft?: unknown): O04State {
  const base: O04State = { round: 0, picks: [null, null], answer: '', first: [null, null, null], raced: [false, false, false], raceTick: 0 };
  if (!isRecord(draft)) return base;
  const picks = arrayOf(draft.picks, 2, nullOr(isKind));
  const first = arrayOf(draft.first, 3, nullOr(isStr));
  const raced = arrayOf(draft.raced, 3, (v): v is boolean => typeof v === 'boolean');
  if (!isIntIn(draft.round, 0, N - 1) || !picks || !first || !raced || !isStr(draft.answer)) return base;
  return { ...base, round: draft.round, picks, first, raced, answer: draft.answer };
}

export function serializeO04(s: O04State): unknown {
  return { round: s.round, picks: s.picks, answer: s.answer, first: s.first, raced: s.raced };
}

export function parseAnswer(text: string): number | null {
  const t = text.trim().replace(/，/g, '.');
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const m = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
  return m && Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : null;
}

/** The player's current prediction for a round, or null. */
export function prediction(s: O04State, round: number): string | null {
  if (round < 2) return s.picks[round] ?? null;
  return parseAnswer(s.answer) === null ? null : s.answer.trim();
}

export function queueAt(run: SimResult, time: number) {
  const active = run.segments.find(seg => seg.start <= time && time < seg.end)?.pid;
  // Workloads in this lesson have one CPU burst per process and no I/O.
  const waiting = run.procs.filter(p => p.arrival <= time && time < p.finish && p.id !== active)
    .sort((a, b) => run.segments.findIndex(s => s.pid === a.id && s.end > time) - run.segments.findIndex(s => s.pid === b.id && s.end > time));
  return { active, waiting: waiting.map(p => p.id) };
}

export function reduceO04(s: O04State, a: O04Action): O04State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, N - 1) ? { ...s, round: a.index, inspect: undefined, rush: false } : s;
    case 'inspect':
      if (!s.raced[s.round] || !isKind(a.policy) || !isIntIn(a.time, 0, raceOf(loadOf(s))[a.policy].makespan)) return s;
      return { ...s, inspect: { policy: a.policy, time: a.time } };
    case 'pick':
      return s.round < 2 && isKind(a.policy) ? { ...s, picks: setAt(s.picks, s.round, a.policy) } : s;
    case 'setAnswer':
      return { ...s, answer: a.text.slice(0, 20) };
    case 'rush':
      // only once the question is answered: the long job leaves the short ones' waits as they were
      return s.round === N - 1 && s.raced[s.round] ? { ...s, rush: a.on, inspect: undefined, raceTick: s.raceTick + 1 } : s;
    case 'race': {
      const p = prediction(s, s.round);
      if (p === null) return s;
      return { ...s, raced: setAt(s.raced, s.round, true), first: s.first[s.round] === null ? setAt(s.first, s.round, p) : s.first, inspect: undefined, raceTick: s.raceTick + 1 };
    }
    default:
      return s;
  }
}

function answerOk(text: string | null): boolean {
  const v = text === null ? null : parseAnswer(text);
  return v !== null && Math.abs(v - raceOf(WORKLOADS[2]).sjf.avgWaiting) < 0.01;
}

export function gradeO04(s: O04State): GradeResult {
  const checks = [0, 1].map((r) => {
    const w = WORKLOADS[r];
    const race = raceOf(w);
    const best = winners(w);
    const pick = s.picks[r];
    const avg = RACE_KINDS.map((k) => `${POLICY_NAMES[k]} ${num(race[k].avgWaiting)}`).join('，');
    return {
      round: r,
      label: `「${w.title}」时平均等待最短的算法`,
      passed: pick !== null && best.includes(pick),
      detail: pick === null ? '还没预测' : `平均等待：${avg}`,
    };
  });
  const sjf = raceOf(WORKLOADS[2]).sjf;
  const v = parseAnswer(s.answer);
  const firstMisses = [0, 1].filter((r) => !(s.first[r] !== null && winners(WORKLOADS[r]).includes(s.first[r] as RaceKind))).length + (answerOk(s.first[2]) ? 0 : 1);
  const g = gradeRounds([
    ...checks,
    {
      round: 2,
      label: `「${WORKLOADS[2].title}」时短作业优先的平均等待`,
      passed: answerOk(s.answer),
      detail: v === null ? '填一个数' : `各进程等待 ${sjf.procs.map((p) => `${p.id} ${p.waiting}`).join('、')}，平均 ${num(sjf.avgWaiting)}；你填的是 ${num(v)}`,
    },
  ]);
  return { ...g, stars: g.passed ? Math.max(1, 3 - firstMisses) : undefined };
}

export function autoSolveO04(start: O04State): TimedAction<O04Action>[] {
  const out: TimedAction<O04Action>[] = [];
  let s = start;
  const push = (action: O04Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceO04(s, action);
  };
  const why = [
    '先来先服务让两个短作业在 24 后面干等；短作业优先先把短的做完。',
    '短作业到的时候 P1 已经开始了：不抢占的短作业优先帮不上忙，轮转每 2 个单位就让一次，短作业很快就能插进来。',
  ];
  [0, 1].forEach((r) => {
    const w = WORKLOADS[r];
    const best = winners(w)[0];
    const race = raceOf(w);
    push({ type: 'selectRound', index: r }, r === 0 ? 600 : 2000, `${w.story}`);
    push({ type: 'pick', policy: best }, 2400, `预测：${POLICY_NAMES[best]}。${why[r]}`);
    push({ type: 'race' }, 1400, `开跑：平均等待 ${RACE_KINDS.map((k) => `${POLICY_NAMES[k]} ${num(race[k].avgWaiting)}`).join('，')}。`);
  });
  const sjf = raceOf(WORKLOADS[2]).sjf;
  const order = [...sjf.procs].sort((a, b) => a.waiting - b.waiting);
  push({ type: 'selectRound', index: 2 }, 4200, '短作业优先：按所需时间从短到长排队。');
  push({ type: 'setAnswer', text: num(sjf.avgWaiting) }, 3200, `顺序 ${order.map((p) => p.id).join('、')}，各自等 ${order.map((p) => p.waiting).join('、')}，平均 (${order.map((p) => p.waiting).join(' + ')}) ÷ ${order.length} = ${num(sjf.avgWaiting)}。`);
  push({ type: 'race' }, 1400, '开跑验证：短作业优先这条赛道的平均等待正是这个数。');
  return out;
}
