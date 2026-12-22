/**
 * Discrete-event CPU scheduler for one processor (see docs/specs/os-engine.md).
 *
 * Time is an integer count of whatever unit the caller chooses (ms in most lessons, µs in the
 * textbook utilisation questions). Every dispatch that loads a process other than the one whose
 * context is already on the CPU costs `switchCost`; a process that simply keeps the CPU (its
 * quantum ran out but nobody else is ready, or it returns from I/O while the CPU stayed idle)
 * does not pay again.
 */

export interface ProcSpec {
  readonly id: string;
  readonly arrival: number;
  /** Alternating CPU and I/O bursts, starting and ending with CPU: [cpu, io, cpu, …]. */
  readonly bursts: readonly number[];
}

export type Policy =
  | { readonly kind: 'fcfs' }
  | { readonly kind: 'rr'; readonly quantum: number }
  | { readonly kind: 'sjf' }
  | { readonly kind: 'srtf' };

export type PolicyKind = Policy['kind'];

export const POLICY_NAMES: Readonly<Record<PolicyKind, string>> = {
  fcfs: '先来先服务',
  rr: '时间片轮转',
  sjf: '短作业优先',
  srtf: '最短剩余时间优先',
};

export interface SimOptions {
  readonly switchCost?: number;
  /** Hard stop for runaway inputs (default 10 000 000 time units). */
  readonly maxTime?: number;
}

export type SegmentKind = 'run' | 'switch' | 'idle';

export interface Segment {
  readonly kind: SegmentKind;
  /** Process on the CPU (`run`) or being loaded (`switch`); null when idle. */
  readonly pid: string | null;
  readonly start: number;
  readonly end: number;
}

export interface IoSegment {
  readonly pid: string;
  readonly start: number;
  readonly end: number;
}

export interface ProcStats {
  readonly id: string;
  readonly arrival: number;
  readonly finish: number;
  readonly turnaround: number;
  /** Time spent ready but not running (includes the switch that loads it). */
  readonly waiting: number;
  /** First time the process actually ran, minus its arrival. */
  readonly response: number;
  readonly cpuTime: number;
  readonly ioTime: number;
}

export interface SimResult {
  readonly segments: readonly Segment[];
  readonly io: readonly IoSegment[];
  readonly procs: readonly ProcStats[];
  readonly makespan: number;
  readonly busy: number;
  readonly switchTime: number;
  readonly idle: number;
  /** busy / makespan; 1 when nothing ran. */
  readonly utilisation: number;
  readonly avgWaiting: number;
  readonly avgTurnaround: number;
  readonly dispatches: number;
}

/** Returns a plain-language problem with the input, or null when it can be simulated. */
export function validateWorkload(procs: readonly ProcSpec[], policy: Policy, opts: SimOptions = {}): string | null {
  if (procs.length === 0) return '至少要有一个进程';
  const ids = new Set<string>();
  for (const p of procs) {
    if (ids.has(p.id)) return `进程名 ${p.id} 重复了`;
    ids.add(p.id);
    if (!Number.isInteger(p.arrival) || p.arrival < 0) return `${p.id} 的到达时间要是非负整数`;
    if (p.bursts.length === 0 || p.bursts.length % 2 === 0) return `${p.id} 的执行段要以 CPU 段开头和结尾`;
    if (p.bursts.some((b) => !Number.isInteger(b) || b <= 0)) return `${p.id} 的每一段时长都要是正整数`;
  }
  if (policy.kind === 'rr' && (!Number.isInteger(policy.quantum) || policy.quantum <= 0)) return '时间片要是正整数';
  const sc = opts.switchCost ?? 0;
  if (!Number.isInteger(sc) || sc < 0) return '切换开销要是非负整数';
  return null;
}

interface Live {
  readonly spec: ProcSpec;
  readonly index: number;
  burst: number;
  rem: number;
  done: boolean;
  firstRun: number | null;
  finish: number;
}

/** Runs the workload to completion and returns the Gantt timeline and statistics. */
export function simulate(procs: readonly ProcSpec[], policy: Policy, opts: SimOptions = {}): SimResult {
  const problem = validateWorkload(procs, policy, opts);
  if (problem) throw new Error(problem);
  const switchCost = opts.switchCost ?? 0;
  const maxTime = opts.maxTime ?? 10_000_000;
  const live: Live[] = procs.map((spec, index) => ({ spec, index, burst: 0, rem: spec.bursts[0], done: false, firstRun: null, finish: 0 }));
  /** Pending entries into the ready queue: arrivals and I/O completions. */
  const pending: { at: number; order: number; p: Live }[] = live.map((p) => ({ at: p.spec.arrival, order: p.index, p }));
  const ready: Live[] = [];
  const segments: Segment[] = [];
  const io: IoSegment[] = [];
  let t = 0;
  let running: Live | null = null;
  let sliceLeft = Infinity;
  let loaded: Live | null = null;
  let dispatches = 0;
  let seq = live.length;

  const push = (kind: SegmentKind, pid: string | null, start: number, end: number) => {
    if (end <= start) return;
    const last = segments[segments.length - 1];
    if (last && last.kind === kind && last.pid === pid && last.end === start) segments[segments.length - 1] = { ...last, end };
    else segments.push({ kind, pid, start, end });
  };
  const admitUpTo = (time: number) => {
    pending.sort((a, b) => a.at - b.at || a.order - b.order);
    while (pending.length && pending[0].at <= time) ready.push((pending.shift() as { p: Live }).p);
  };
  const pick = (): Live => {
    let best = 0;
    if (policy.kind === 'sjf' || policy.kind === 'srtf') {
      ready.forEach((p, i) => {
        if (p.rem < ready[best].rem) best = i;
      });
    }
    return ready.splice(best, 1)[0];
  };
  const nextPending = () => (pending.length ? Math.min(...pending.map((e) => e.at)) : Infinity);

  while (live.some((p) => !p.done)) {
    if (t > maxTime) throw new Error('模拟时间超出上限');
    admitUpTo(t);
    if (!running) {
      if (ready.length === 0) {
        const next = nextPending();
        push('idle', null, t, next);
        t = next;
        continue;
      }
      const p = pick();
      dispatches += 1;
      if (loaded !== p && switchCost > 0) {
        push('switch', p.spec.id, t, t + switchCost);
        t += switchCost;
        admitUpTo(t);
      }
      loaded = p;
      // someone shorter came in while the switch was going on
      if (policy.kind === 'srtf' && ready.some((q) => q.rem < p.rem)) {
        ready.push(p);
        continue;
      }
      running = p;
      sliceLeft = policy.kind === 'rr' ? policy.quantum : Infinity;
      if (p.firstRun === null) p.firstRun = t;
    }
    const p = running;
    let len = Math.min(p.rem, sliceLeft);
    if (policy.kind === 'srtf') len = Math.min(len, Math.max(1, nextPending() - t));
    push('run', p.spec.id, t, t + len);
    t += len;
    p.rem -= len;
    sliceLeft -= len;
    admitUpTo(t);
    if (p.rem === 0) {
      running = null;
      if (p.burst + 1 < p.spec.bursts.length) {
        const ioLen = p.spec.bursts[p.burst + 1];
        io.push({ pid: p.spec.id, start: t, end: t + ioLen });
        p.burst += 2;
        p.rem = p.spec.bursts[p.burst];
        pending.push({ at: t + ioLen, order: (seq += 1), p });
      } else {
        p.done = true;
        p.finish = t;
      }
    } else if (policy.kind === 'rr' && sliceLeft <= 0) {
      if (ready.length > 0) {
        ready.push(p);
        running = null;
      } else sliceLeft = policy.quantum;
    } else if (policy.kind === 'srtf' && ready.some((q) => q.rem < p.rem)) {
      ready.push(p);
      running = null;
    }
  }

  const stats: ProcStats[] = live.map((p) => {
    const cpuTime = p.spec.bursts.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
    const ioTime = p.spec.bursts.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0);
    const turnaround = p.finish - p.spec.arrival;
    return {
      id: p.spec.id,
      arrival: p.spec.arrival,
      finish: p.finish,
      turnaround,
      waiting: turnaround - cpuTime - ioTime,
      response: (p.firstRun ?? p.spec.arrival) - p.spec.arrival,
      cpuTime,
      ioTime,
    };
  });
  const sum = (k: SegmentKind) => segments.filter((s) => s.kind === k).reduce((a, s) => a + s.end - s.start, 0);
  const makespan = segments.length ? segments[segments.length - 1].end : 0;
  const busy = sum('run');
  return {
    segments,
    io,
    procs: stats,
    makespan,
    busy,
    switchTime: sum('switch'),
    idle: sum('idle'),
    utilisation: makespan === 0 ? 1 : busy / makespan,
    avgWaiting: stats.reduce((a, s) => a + s.waiting, 0) / stats.length,
    avgTurnaround: stats.reduce((a, s) => a + s.turnaround, 0) / stats.length,
    dispatches,
  };
}

/** Longest stretch each process spends off the CPU between two of its own runs (ignoring I/O). */
export function longestTurnGap(result: SimResult): Record<string, number> {
  const out: Record<string, number> = {};
  const lastEnd: Record<string, number> = {};
  for (const s of result.segments) {
    if (s.kind !== 'run' || s.pid === null) continue;
    const prev = lastEnd[s.pid];
    if (prev !== undefined) {
      const ioBetween = result.io.some((r) => r.pid === s.pid && r.start >= prev && r.end <= s.start);
      if (!ioBetween) out[s.pid] = Math.max(out[s.pid] ?? 0, s.start - prev);
    }
    out[s.pid] = out[s.pid] ?? 0;
    lastEnd[s.pid] = s.end;
  }
  return out;
}

/** Keys (policies) whose average waiting time is the lowest (several when tied). */
export function bestPolicies<K extends string>(avg: Readonly<Record<K, number>>): K[] {
  const keys = Object.keys(avg) as K[];
  const min = Math.min(...keys.map((k) => avg[k]));
  return keys.filter((k) => Math.abs(avg[k] - min) < 1e-9);
}

/* ---------------- textbook closed forms (Brookshear §3.3, Q4–Q5) ---------------- */

export interface Fraction {
  readonly num: number;
  readonly den: number;
}

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

export function fraction(num: number, den: number): Fraction {
  const g = gcd(num, den) || 1;
  return { num: num / g, den: den / g };
}

/**
 * Share of CPU time spent running processes when every slot is: one context switch, then the
 * process runs for `min(slice, runBeforeIo)` before its slice ends (quantum expiry or an I/O
 * request). This is the course formula  U = 有效运行时间 / (有效运行时间 + 切换开销).
 */
export function sliceUtilisation(slice: number, switchCost: number, runBeforeIo?: number): Fraction {
  const run = Math.min(slice, runBeforeIo ?? slice);
  return fraction(run, run + switchCost);
}

/** How many full slots (switch + whole slice) fit in `period` — Q4's “processes per second”. */
export function slotsPerPeriod(slice: number, switchCost: number, period: number): number {
  return period / (slice + switchCost);
}
