import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { applyMove, correctMoves, describeEvent, PSTATE_NAMES, PSTATES, replayDrill, TRANSITIONS, EVENT_TRANSITION, type DrillMove, type DrillState, type OsEvent, type PState } from '../engine/process.ts';
import { isIntIn, isRecord, listOf } from './common.ts';

/**
 * O02 进程的一生: the player is the scheduler. Each OS event (a program starts, the CPU frees
 * up, a disk read finishes, the timer fires…) must be answered with one state transition of one
 * process. The engine rejects illegal moves and moves that do not fit the event.
 */

export const O02_PIDS: readonly string[] = ['P1', 'P2', 'P3'];

export const O02_EVENTS: readonly OsEvent[] = [
  { kind: 'arrive', pid: 'P1' },
  { kind: 'arrive', pid: 'P2' },
  { kind: 'cpuIdle' },
  { kind: 'ioRequest' },
  { kind: 'cpuIdle' },
  { kind: 'arrive', pid: 'P3' },
  { kind: 'timer' },
  { kind: 'ioDone' },
  { kind: 'cpuIdle' },
  { kind: 'finish' },
  { kind: 'cpuIdle' },
  { kind: 'finish' },
  { kind: 'cpuIdle' },
  { kind: 'finish' },
];

export interface O02State {
  /** Accepted moves, in order; the drill state is always a replay of this log. */
  readonly log: readonly DrillMove[];
  readonly selected: string | null;
  readonly rejects: number;
  readonly lastError: string | null;
  /** Bumps on every rejection so the scene can flash. */
  readonly errorTick: number;
  /** The move that was refused last: the gate goes up at its destination. */
  readonly lastTry: DrillMove | null;
}

/** What the three programs are. The first is the one the machine starts by itself. */
export const O02_NAMES: Readonly<Record<string, string>> = { P1: '画图程序', P2: '写作业', P3: '听音乐' };

export type O02Action =
  | { readonly type: 'select'; readonly pid: string | null }
  | { readonly type: 'move'; readonly pid: string; readonly to: PState }
  | { readonly type: 'moveSelected'; readonly to: PState };

const isMove = (v: unknown): v is DrillMove => isRecord(v) && typeof v.pid === 'string' && O02_PIDS.includes(v.pid) && PSTATES.includes(v.to as PState);

export function drillOf(s: O02State): DrillState {
  return replayDrill(O02_PIDS, O02_EVENTS, s.log).state;
}

export function createO02State(draft?: unknown): O02State {
  const base: O02State = { log: [], selected: null, rejects: 0, lastError: null, errorTick: 0, lastTry: null };
  if (!isRecord(draft)) return base;
  const log = listOf(draft.log, O02_EVENTS.length, isMove);
  if (!log || !isIntIn(draft.rejects, 0, 9999) || replayDrill(O02_PIDS, O02_EVENTS, log).failedAt !== null) return base;
  return { ...base, log, rejects: draft.rejects };
}

export function serializeO02(s: O02State): unknown {
  return { log: s.log, rejects: s.rejects };
}

function tryMove(s: O02State, m: DrillMove): O02State {
  const r = applyMove(drillOf(s), O02_EVENTS, m);
  if (!r.ok) return { ...s, rejects: s.rejects + 1, lastError: r.reason, errorTick: s.errorTick + 1, lastTry: m };
  return { ...s, log: [...s.log, m], selected: null, lastError: null, lastTry: null };
}

export function reduceO02(s: O02State, a: O02Action): O02State {
  switch (a.type) {
    case 'select':
      return a.pid === null || O02_PIDS.includes(a.pid) ? { ...s, selected: a.pid } : s;
    case 'move':
      return O02_PIDS.includes(a.pid) && PSTATES.includes(a.to) ? tryMove(s, { pid: a.pid, to: a.to }) : s;
    case 'moveSelected':
      if (!PSTATES.includes(a.to)) return s;
      if (s.selected === null) return { ...s, lastError: '先点一个进程，再点它要去的地方。', errorTick: s.errorTick + 1, lastTry: null };
      return tryMove(s, { pid: s.selected, to: a.to });
    default:
      return s;
  }
}

export function gradeO02(s: O02State): GradeResult {
  const r = replayDrill(O02_PIDS, O02_EVENTS, s.log);
  const handled = r.failedAt === null ? r.state.next : r.failedAt;
  const allDone = O02_PIDS.every((p) => r.state.states[p] === 'terminated');
  const checks = [
    {
      label: '每一步都是合法的状态转换',
      passed: r.failedAt === null,
      detail: r.failedAt === null ? `${s.log.length} 次转换都通过了状态机检查` : `第 ${r.failedAt + 1} 步：${r.reason}`,
    },
    {
      label: `处理完全部 ${O02_EVENTS.length} 个事件`,
      passed: handled === O02_EVENTS.length,
      detail: handled === O02_EVENTS.length ? '一个不落' : `处理到第 ${handled} 个，下一件：${describeEvent(r.state, O02_EVENTS[handled])}`,
    },
    {
      label: '三个进程都走到了退出',
      passed: allDone,
      detail: O02_PIDS.map((p) => `${p} ${PSTATE_NAMES[r.state.states[p]]}`).join('，'),
    },
  ];
  const passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? `全部事件处理完毕，被拒绝 ${s.rejects} 次` : `还差一点：${checks.find((c) => !c.passed)?.label}`,
    checks,
    stars: passed ? (s.rejects === 0 ? 3 : s.rejects <= 2 ? 2 : 1) : undefined,
    metrics: [
      { label: '转换', value: String(s.log.length) },
      { label: '被拒绝', value: String(s.rejects) },
    ],
    focus: passed ? undefined : { event: handled },
  };
}

const WHY: Readonly<Record<OsEvent['kind'], string>> = {
  arrive: '新进程先进入就绪队列排队。',
  cpuIdle: 'CPU 空了，调度器从就绪队列挑一个，把时间片发给它。',
  ioRequest: '要等磁盘，就让出 CPU，进入等待。',
  ioDone: '等的事件发生了：回到就绪队列，而不是直接上 CPU。',
  timer: '时间片用完被抢占：运行 → 就绪。',
  finish: '做完了：运行 → 退出。',
};

export function autoSolveO02(start: O02State): TimedAction<O02Action>[] {
  const out: TimedAction<O02Action>[] = [];
  let s = start;
  for (let guard = 0; guard < O02_EVENTS.length; guard += 1) {
    const d = drillOf(s);
    const e = O02_EVENTS[d.next];
    if (!e) break;
    const m = correctMoves(d, O02_EVENTS)[0];
    if (!m) break;
    const t = TRANSITIONS[EVENT_TRANSITION[e.kind]];
    const action: O02Action = { type: 'move', pid: m.pid, to: m.to };
    out.push({ action, delayMs: 1900, caption: `${describeEvent(d, e)}${WHY[e.kind]}（${m.pid}：${PSTATE_NAMES[t.from]} → ${PSTATE_NAMES[t.to]}）` });
    s = reduceO02(s, action);
  }
  return out;
}
