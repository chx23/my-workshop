import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { canStep, explore, isBlocked, replay, step, type ExecState, type ExploreResult } from '../engine/interleave.ts';
import { pcSystem, PC_CORRECT, producerWaitStep, type PcConfig } from '../engine/programs.ts';
import { gradeRounds, isIntIn, isRecord, listOf } from './common.ts';

/**
 * O06 信号量: a producer and a consumer share a ring buffer. Round 0: drive the two processes
 * until the producer is stopped by P(empty) in front of a full buffer. Round 1: set the initial
 * semaphore values and the producer's P order; the engine checks every interleaving.
 */

export const BUFFER = 3;
export const ITEMS = 4;
export const O06_ROUNDS = [{ label: '放满了' }, { label: '配信号量' }] as const;
export const WHO = ['生产者', '消费者'] as const;
export const SEM_FIELDS = ['empty', 'full', 'mutex'] as const;
export type SemField = (typeof SEM_FIELDS)[number];
export const SEM_MAX = 5;
const MAX_STEPS = 80;

export const SYS0 = pcSystem(PC_CORRECT(BUFFER, ITEMS));

/** A consumer removes its item at store; the later used++ is bookkeeping. */
export function bufferSlots(sys: typeof SYS0, s: ExecState) {
  const consumer = sys.programs[1].code;
  const consumed = consumer.findIndex(i => i.op === 'store');
  const recorded = consumer.findIndex(i => i.op === 'add' && i.v === 'used');
  const first = (s.vars.used + Number(s.pcs[1] > consumed && s.pcs[1] <= recorded)) % BUFFER;
  const count = Math.max(0, Math.min(BUFFER, s.vars.count));
  const occupied = new Set(Array.from({ length: count }, (_, i) => (first + i) % BUFFER));
  return { first, next: (first + count) % BUFFER, occupied };
}

/** The starting configuration of round 1: plausible values, wrong order. */
export const START_CFG: PcConfig = { size: BUFFER, items: ITEMS, empty: BUFFER, full: 0, mutex: 1, producerOrder: 'mutexFirst' };

export interface O06State {
  readonly round: number;
  readonly schedule: readonly number[];
  readonly cfg: PcConfig;
  /** Number of configurations the player checked that turned out wrong (for stars). */
  readonly misses: number;
  /** Key of the last checked configuration, so the panel can show its verdict. */
  readonly checked: string | null;
}

export type O06Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'step'; readonly proc: number }
  | { readonly type: 'undo' }
  | { readonly type: 'clear' }
  | { readonly type: 'setSem'; readonly field: SemField; readonly value: number }
  | { readonly type: 'setOrder'; readonly order: PcConfig['producerOrder'] }
  | { readonly type: 'check' };

export function cfgKey(cfg: PcConfig): string {
  return `${cfg.empty},${cfg.full},${cfg.mutex},${cfg.producerOrder}`;
}

const cache = new Map<string, ExploreResult>();
export function exploreCfg(cfg: PcConfig): ExploreResult {
  const k = cfgKey(cfg);
  let r = cache.get(k);
  if (!r) {
    r = explore(pcSystem(cfg));
    cache.set(k, r);
  }
  return r;
}

/** Only the producer works, until something stops it. */
export function soloFill(cfg: PcConfig): number[] {
  const sys = pcSystem(cfg);
  let s: ExecState = replay(sys, []).final;
  const out: number[] = [];
  while (out.length < 200 && canStep(sys, s, 0)) {
    s = step(sys, s, 0) as ExecState;
    out.push(0);
  }
  return out;
}

/** How full the producer alone can get the buffer before something stops it. */
export function maxFill(cfg: PcConfig): number {
  return Math.max(...replay(pcSystem(cfg), soloFill(cfg)).states.map((s) => s.vars.count));
}

export interface CfgVerdict {
  readonly ok: boolean;
  readonly reason: string;
  /** The interleaving that shows the problem (or a clean run). */
  readonly witness: readonly number[];
  readonly kind: 'ok' | 'deadlock' | 'violation' | 'small';
  readonly states: number;
}

export function verdictOf(cfg: PcConfig): CfgVerdict {
  const e = exploreCfg(cfg);
  if (e.deadlocks.length) {
    const d = e.deadlocks[0];
    return { ok: false, kind: 'deadlock', witness: d.schedule, states: e.states, reason: `死锁：生产者、消费者都卡在 P 上（empty=${d.state.vars.empty}，full=${d.state.vars.full}，mutex=${d.state.vars.mutex}）` };
  }
  if (e.violations.length) {
    const v = e.violations[0];
    return { ok: false, kind: 'violation', witness: v.schedule, states: e.states, reason: v.state.violation ?? '出错' };
  }
  const fill = maxFill(cfg);
  if (fill < cfg.size) {
    return { ok: false, kind: 'small', witness: [], states: e.states, reason: `从不出错，但生产者最多只能放 ${fill} 项，${cfg.size} 格的缓冲区没用满` };
  }
  return { ok: e.complete && e.outcomes.length > 0, kind: 'ok', witness: e.outcomes[0]?.schedule ?? [], states: e.states, reason: `检查了 ${e.states} 个状态：不溢出、不取空、不丢更新、不死锁，缓冲区能放满 ${cfg.size} 项` };
}

const isOrder = (v: unknown): v is PcConfig['producerOrder'] => v === 'emptyFirst' || v === 'mutexFirst';

export function createO06State(draft?: unknown): O06State {
  const base: O06State = { round: 0, schedule: [], cfg: START_CFG, misses: 0, checked: null };
  if (!isRecord(draft)) return base;
  const schedule = listOf(draft.schedule, MAX_STEPS, (v): v is number => isIntIn(v, 0, 1));
  const c = draft.cfg;
  if (!isIntIn(draft.round, 0, 1) || !schedule || replay(SYS0, schedule).stuckAt !== null || !isRecord(c) || !isIntIn(draft.misses, 0, 999)) return base;
  if (!SEM_FIELDS.every((f) => isIntIn(c[f], 0, SEM_MAX)) || !isOrder(c.producerOrder)) return base;
  const cfg: PcConfig = { ...START_CFG, empty: c.empty as number, full: c.full as number, mutex: c.mutex as number, producerOrder: c.producerOrder };
  return { round: draft.round, schedule, cfg, misses: draft.misses, checked: null };
}

export function serializeO06(s: O06State): unknown {
  return { round: s.round, schedule: s.schedule, cfg: { empty: s.cfg.empty, full: s.cfg.full, mutex: s.cfg.mutex, producerOrder: s.cfg.producerOrder }, misses: s.misses };
}

export function reduceO06(s: O06State, a: O06Action): O06State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, 1) ? { ...s, round: a.index } : s;
    case 'step':
      if (!isIntIn(a.proc, 0, 1) || s.schedule.length >= MAX_STEPS) return s;
      return canStep(SYS0, replay(SYS0, s.schedule).final, a.proc) ? { ...s, schedule: [...s.schedule, a.proc] } : s;
    case 'undo':
      return s.schedule.length ? { ...s, schedule: s.schedule.slice(0, -1) } : s;
    case 'clear':
      return s.schedule.length ? { ...s, schedule: [] } : s;
    case 'setSem':
      return SEM_FIELDS.includes(a.field) && isIntIn(a.value, 0, SEM_MAX) ? { ...s, cfg: { ...s.cfg, [a.field]: a.value } } : s;
    case 'setOrder':
      return isOrder(a.order) ? { ...s, cfg: { ...s.cfg, producerOrder: a.order } } : s;
    case 'check': {
      const k = cfgKey(s.cfg);
      if (s.checked === k) return s;
      return { ...s, checked: k, misses: s.misses + (verdictOf(s.cfg).ok ? 0 : 1) };
    }
    default:
      return s;
  }
}

/** True when the producer is held at P(empty) by a full buffer. */
export function producerHeld(sched: readonly number[]): boolean {
  const s = replay(SYS0, sched).final;
  return isBlocked(SYS0, s, 0) && s.pcs[0] === producerWaitStep('emptyFirst') && s.vars.count === BUFFER;
}

export function gradeO06(s: O06State): GradeResult {
  const fin = replay(SYS0, s.schedule).final;
  const v = verdictOf(s.cfg);
  const g = gradeRounds([
    {
      round: 0,
      label: '让生产者在放满的缓冲区前被 P(empty) 挡住',
      passed: producerHeld(s.schedule),
      detail: `缓冲区 ${fin.vars.count}/${BUFFER}，empty = ${fin.vars.empty}，生产者${isBlocked(SYS0, fin, 0) ? '被挡住了' : '还能走'}`,
    },
    { round: 1, label: '信号量初值和次序在所有交错下都正确', passed: v.ok, detail: v.reason },
  ]);
  return { ...g, stars: g.passed ? Math.max(1, 3 - s.misses) : undefined };
}

const STEP_NOTE: Record<string, string> = {
  'P(empty)': '先占一个空位',
  'P(mutex)': '再进缓冲区',
};

export function autoSolveO06(start: O06State): TimedAction<O06Action>[] {
  const out: TimedAction<O06Action>[] = [];
  let s = start;
  const push = (action: O06Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceO06(s, action);
  };
  push({ type: 'selectRound', index: 0 }, 500, '缓冲区 3 格。empty 数空位，full 数存货，mutex 保证一次只有一人改缓冲区。');
  push({ type: 'clear' }, 900, '只让生产者干活，看它能放几项。');
  let made = 0;
  for (let k = 0; k < MAX_STEPS && !producerHeld(s.schedule); k += 1) {
    const fin = replay(SYS0, s.schedule).final;
    if (!canStep(SYS0, fin, 0)) break;
    const ins = SYS0.programs[0].code[fin.pcs[0]];
    const after = replay(SYS0, [...s.schedule, 0]).final;
    const newItem = after.vars.made > made;
    made = after.vars.made;
    const caption = producerHeld([...s.schedule, 0])
      ? '缓冲区满了，empty = 0：下一次 P(empty) 走不动，生产者被挡在门外。'
      : ins.text === 'P(empty)' && fin.pcs[0] === 0 && fin.vars.made === 0
        ? `P(empty)：empty 从 ${fin.vars.empty} 减到 ${after.vars.empty}，${STEP_NOTE[ins.text]}。`
        : newItem
          ? `放好第 ${made} 项：empty = ${after.vars.empty}，full = ${after.vars.full}。`
          : '';
    push({ type: 'step', proc: 0 }, caption ? 1100 : 280, caption || `${WHO[0]}：${ins.text}`);
  }
  const now = verdictOf(s.cfg);
  if (now.ok) {
    push({ type: 'selectRound', index: 1 }, 2200, '第二小题：这组初值和次序已经是对的了，再检查一遍。');
  } else {
    push({ type: 'selectRound', index: 1 }, 2200, s.cfg.producerOrder === 'mutexFirst' ? '现在生产者先 P(mutex) 再 P(empty)：缓冲区满时它握着 mutex 等空位，消费者进不来腾位置。' : '第二小题：先看看现在这组初值哪里不对。');
    push({ type: 'check' }, 2400, `检查一下：${now.reason}。`);
  }
  if (s.cfg.producerOrder !== 'emptyFirst') push({ type: 'setOrder', order: 'emptyFirst' }, 6400, '先等空位，再拿钥匙：被挡住时手里不握 mutex。');
  const target = PC_CORRECT(BUFFER, ITEMS);
  for (const f of SEM_FIELDS) {
    if (s.cfg[f] !== target[f]) push({ type: 'setSem', field: f, value: target[f] }, 1000, `${f} = ${target[f]}`);
  }
  push({ type: 'check' }, 2000, `empty = 缓冲区大小 ${BUFFER}，full = 0，mutex = 1。穷举所有交错：一切正常。`);
  return out;
}
