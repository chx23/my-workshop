/**
 * Five-state process model (课件 p58: 创建 / 就绪 / 运行 / 等待 / 退出) with legal-transition
 * validation, plus an event-driven scheduler drill where the player answers each OS event with a
 * transition. Illegal or off-event moves are rejected with a plain-language reason.
 */

export type PState = 'new' | 'ready' | 'running' | 'waiting' | 'terminated';

export const PSTATES: readonly PState[] = ['new', 'ready', 'running', 'waiting', 'terminated'];

export const PSTATE_NAMES: Readonly<Record<PState, string>> = {
  new: '创建',
  ready: '就绪',
  running: '运行',
  waiting: '等待',
  terminated: '退出',
};

export type TransitionName = 'admit' | 'dispatch' | 'timeout' | 'block' | 'wake' | 'exit';

export const TRANSITIONS: Readonly<Record<TransitionName, { from: PState; to: PState; label: string }>> = {
  admit: { from: 'new', to: 'ready', label: '进入就绪队列' },
  dispatch: { from: 'ready', to: 'running', label: '被调度' },
  timeout: { from: 'running', to: 'ready', label: '时间片完' },
  block: { from: 'running', to: 'waiting', label: '等待事件' },
  wake: { from: 'waiting', to: 'ready', label: '事件发生' },
  exit: { from: 'running', to: 'terminated', label: '结束' },
};

export function transitionBetween(from: PState, to: PState): TransitionName | null {
  const hit = (Object.keys(TRANSITIONS) as TransitionName[]).find((k) => TRANSITIONS[k].from === from && TRANSITIONS[k].to === to);
  return hit ?? null;
}

/** Why a move between two states is not allowed (assumes it is not in the table). */
export function explainIllegal(from: PState, to: PState): string {
  if (from === to) return `它已经在「${PSTATE_NAMES[to]}」了。`;
  if (from === 'terminated') return '退出的进程已经从系统里消失，不会再回来。';
  if (to === 'new') return '「创建」只发生在进程刚出生的时候，回不去。';
  if (from === 'new') return '刚创建的进程要先进入就绪队列，排队等 CPU。';
  if (from === 'waiting' && to === 'running') return '等待的进程等到事件后，要先回到就绪队列排队，不能直接上 CPU。';
  if (from === 'waiting' && to === 'terminated') return '进程只能在运行时结束，等待中的进程先要被唤醒、再被调度。';
  if (from === 'ready' && to === 'waiting') return '只有正在运行的进程自己才知道要等什么，就绪的进程不会去等待。';
  if (from === 'ready' && to === 'terminated') return '进程只能在运行时结束，就绪的进程还没拿到 CPU。';
  return `「${PSTATE_NAMES[from]}」不能直接变成「${PSTATE_NAMES[to]}」。`;
}

/* ---------------- event-driven drill ---------------- */

export type OsEventKind = 'arrive' | 'cpuIdle' | 'ioRequest' | 'ioDone' | 'timer' | 'finish';

export interface OsEvent {
  readonly kind: OsEventKind;
  /** Only for `arrive`: which new process shows up. */
  readonly pid?: string;
}

export const EVENT_TRANSITION: Readonly<Record<OsEventKind, TransitionName>> = {
  arrive: 'admit',
  cpuIdle: 'dispatch',
  ioRequest: 'block',
  ioDone: 'wake',
  timer: 'timeout',
  finish: 'exit',
};

export interface DrillState {
  readonly states: Readonly<Record<string, PState>>;
  /** Waiting processes in the order they started waiting (the disk serves them first come, first served). */
  readonly waitQueue: readonly string[];
  /** Index of the next unanswered event. */
  readonly next: number;
}

export interface DrillMove {
  readonly pid: string;
  readonly to: PState;
}

export type MoveResult = { readonly ok: true; readonly state: DrillState; readonly transition: TransitionName } | { readonly ok: false; readonly reason: string };

export function createDrill(pids: readonly string[]): DrillState {
  return { states: Object.fromEntries(pids.map((p) => [p, 'new' as PState])), waitQueue: [], next: 0 };
}

export function runningPid(s: DrillState): string | null {
  return Object.keys(s.states).find((p) => s.states[p] === 'running') ?? null;
}

/** The process an event is about, resolved against the current state (null for cpuIdle, or if impossible). */
export function eventSubject(s: DrillState, e: OsEvent): string | null {
  switch (e.kind) {
    case 'arrive':
      return e.pid ?? null;
    case 'ioDone':
      return s.waitQueue[0] ?? null;
    case 'cpuIdle':
      return null;
    default:
      return runningPid(s);
  }
}

/** Plain description of an event as it would appear on the OS's desk. */
export function describeEvent(s: DrillState, e: OsEvent): string {
  const who = eventSubject(s, e);
  switch (e.kind) {
    case 'arrive':
      return `用户启动了程序，新进程 ${who} 被创建。`;
    case 'cpuIdle':
      return 'CPU 空出来了，该从就绪队列里挑一个进程上去。';
    case 'ioRequest':
      return `运行中的 ${who ?? '进程'} 要读磁盘，数据不会马上到。`;
    case 'ioDone':
      return `磁盘读完了，${who ?? '等待的进程'} 要的数据到了。`;
    case 'timer':
      return `定时器中断：${who ?? '运行中的进程'} 的时间片用完了。`;
    case 'finish':
      return `${who ?? '运行中的进程'} 执行完了最后一条指令，调用退出。`;
  }
}

/** Validates a move against the state machine, the single CPU, and the current event. */
export function applyMove(s: DrillState, events: readonly OsEvent[], m: DrillMove): MoveResult {
  const e = events[s.next];
  if (!e) return { ok: false, reason: '所有事件都处理完了。' };
  const from = s.states[m.pid];
  if (from === undefined) return { ok: false, reason: `没有叫 ${m.pid} 的进程。` };
  const t = transitionBetween(from, m.to);
  if (!t) return { ok: false, reason: `${m.pid}：${explainIllegal(from, m.to)}` };
  if (t === 'dispatch' && runningPid(s) !== null) return { ok: false, reason: `只有一个 CPU，${runningPid(s)} 还在上面运行。` };
  const want = EVENT_TRANSITION[e.kind];
  const subject = eventSubject(s, e);
  if (t !== want) {
    return { ok: false, reason: `${m.pid} 从「${PSTATE_NAMES[from]}」到「${PSTATE_NAMES[m.to]}」本身合法，但现在发生的事要的是「${TRANSITIONS[want].label}」。` };
  }
  if (subject !== null && subject !== m.pid) return { ok: false, reason: `这件事说的是 ${subject}，不是 ${m.pid}。` };
  const states = { ...s.states, [m.pid]: m.to };
  let waitQueue = s.waitQueue;
  if (t === 'block') waitQueue = [...waitQueue, m.pid];
  if (t === 'wake') waitQueue = waitQueue.filter((p) => p !== m.pid);
  return { ok: true, transition: t, state: { states, waitQueue, next: s.next + 1 } };
}

/** The moves that would correctly answer the current event (several for cpuIdle). */
export function correctMoves(s: DrillState, events: readonly OsEvent[]): DrillMove[] {
  const e = events[s.next];
  if (!e) return [];
  const t = TRANSITIONS[EVENT_TRANSITION[e.kind]];
  const subject = eventSubject(s, e);
  return Object.keys(s.states)
    .filter((p) => s.states[p] === t.from && (subject === null || subject === p))
    .map((pid) => ({ pid, to: t.to }))
    .filter((m) => applyMove(s, events, m).ok);
}

/** Replays a move log; returns the final state or the index of the first rejected move. */
export function replayDrill(pids: readonly string[], events: readonly OsEvent[], log: readonly DrillMove[]): { state: DrillState; failedAt: number | null; reason?: string } {
  let s = createDrill(pids);
  for (let i = 0; i < log.length; i += 1) {
    const r = applyMove(s, events, log[i]);
    if (!r.ok) return { state: s, failedAt: i, reason: r.reason };
    s = r.state;
  }
  return { state: s, failedAt: null };
}
