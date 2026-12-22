/**
 * Concurrency model: a few processes, each a list of atomic steps over shared integer variables.
 * A schedule picks which process takes its next step. `explore` walks every reachable state
 * (so busy-wait loops are fine), reporting deadlocks, assertion violations and final outcomes,
 * each with a witness schedule that reproduces it.
 */

export type Cmp = '==' | '!=' | '<' | '<=' | '>' | '>=';

export interface Cond {
  readonly v: string;
  readonly cmp: Cmp;
  readonly value: number;
}

interface Base {
  /** What the step looks like in the course's pseudo-code. */
  readonly text: string;
}

export type Instr =
  | (Base & { readonly op: 'set'; readonly v: string; readonly value: number })
  | (Base & { readonly op: 'add'; readonly v: string; readonly by: number; readonly check?: Cond; readonly message?: string })
  /** Copies a shared variable into this process's private register. */
  | (Base & { readonly op: 'load'; readonly v: string })
  /** Writes register + by back to a shared variable (the second half of a non-atomic update). */
  | (Base & { readonly op: 'store'; readonly v: string; readonly by: number; readonly check?: Cond; readonly message?: string })
  | (Base & { readonly op: 'jumpIf'; readonly cond: Cond; readonly to: number })
  | (Base & { readonly op: 'jump'; readonly to: number })
  /** Atomic test-and-set: waits while the lock is held, then records the owner (index + 1). */
  | (Base & { readonly op: 'acquire'; readonly v: string })
  | (Base & { readonly op: 'release'; readonly v: string })
  /** Dijkstra P: waits while the count is 0, then subtracts one. */
  | (Base & { readonly op: 'P'; readonly v: string })
  /** Dijkstra V: adds one. */
  | (Base & { readonly op: 'V'; readonly v: string })
  | (Base & { readonly op: 'noop' });

export interface Program {
  readonly name: string;
  readonly code: readonly Instr[];
}

export interface System {
  readonly programs: readonly Program[];
  readonly init: Readonly<Record<string, number>>;
  /** Must hold once every process has finished. */
  readonly finalChecks?: readonly { readonly cond: Cond; readonly message: string }[];
}

export interface ExecState {
  readonly vars: Readonly<Record<string, number>>;
  readonly pcs: readonly number[];
  readonly regs: readonly number[];
  /** First assertion that failed, if any (the run is then considered broken). */
  readonly violation: string | null;
}

export function initialState(sys: System): ExecState {
  return { vars: { ...sys.init }, pcs: sys.programs.map(() => 0), regs: sys.programs.map(() => 0), violation: null };
}

export function holds(c: Cond, vars: Readonly<Record<string, number>>): boolean {
  const x = vars[c.v] ?? 0;
  switch (c.cmp) {
    case '==':
      return x === c.value;
    case '!=':
      return x !== c.value;
    case '<':
      return x < c.value;
    case '<=':
      return x <= c.value;
    case '>':
      return x > c.value;
    case '>=':
      return x >= c.value;
  }
}

export function isDone(sys: System, s: ExecState, i: number): boolean {
  return s.pcs[i] >= sys.programs[i].code.length;
}

export function allDone(sys: System, s: ExecState): boolean {
  return sys.programs.every((_, i) => isDone(sys, s, i));
}

/** True when process i is waiting on a lock or semaphore it cannot take right now. */
export function isBlocked(sys: System, s: ExecState, i: number): boolean {
  if (isDone(sys, s, i)) return false;
  const ins = sys.programs[i].code[s.pcs[i]];
  if (ins.op === 'acquire') return (s.vars[ins.v] ?? 0) !== 0;
  if (ins.op === 'P') return (s.vars[ins.v] ?? 0) <= 0;
  return false;
}

export function canStep(sys: System, s: ExecState, i: number): boolean {
  return i >= 0 && i < sys.programs.length && !isDone(sys, s, i) && !isBlocked(sys, s, i) && s.violation === null;
}

export function isDeadlocked(sys: System, s: ExecState): boolean {
  return s.violation === null && !allDone(sys, s) && sys.programs.every((_, i) => !canStep(sys, s, i));
}

/** Executes process i's next step. Returns null when it cannot move. */
export function step(sys: System, s: ExecState, i: number): ExecState | null {
  if (!canStep(sys, s, i)) return null;
  const ins = sys.programs[i].code[s.pcs[i]];
  const vars: Record<string, number> = { ...s.vars };
  const regs = [...s.regs];
  let pc = s.pcs[i] + 1;
  let violation: string | null = null;
  const check = (c: Cond | undefined, message: string | undefined) => {
    if (c && !holds(c, vars)) violation = message ?? `${c.v} ${c.cmp} ${c.value} 不成立`;
  };
  switch (ins.op) {
    case 'set':
      vars[ins.v] = ins.value;
      break;
    case 'add':
      vars[ins.v] = (vars[ins.v] ?? 0) + ins.by;
      check(ins.check, ins.message);
      break;
    case 'load':
      regs[i] = vars[ins.v] ?? 0;
      break;
    case 'store':
      vars[ins.v] = regs[i] + ins.by;
      check(ins.check, ins.message);
      break;
    case 'jumpIf':
      if (holds(ins.cond, vars)) pc = ins.to;
      break;
    case 'jump':
      pc = ins.to;
      break;
    case 'acquire':
      vars[ins.v] = i + 1;
      break;
    case 'release':
      vars[ins.v] = 0;
      break;
    case 'P':
      vars[ins.v] = (vars[ins.v] ?? 0) - 1;
      break;
    case 'V':
      vars[ins.v] = (vars[ins.v] ?? 0) + 1;
      break;
    case 'noop':
      break;
  }
  const pcs = [...s.pcs];
  pcs[i] = pc;
  const next: ExecState = { vars, pcs, regs, violation };
  if (violation === null && allDone(sys, next)) {
    const failed = sys.finalChecks?.find((f) => !holds(f.cond, vars));
    if (failed) return { ...next, violation: failed.message };
  }
  return next;
}

export interface ReplayResult {
  readonly states: readonly ExecState[];
  readonly final: ExecState;
  /** Index into the schedule of the first step that could not run. */
  readonly stuckAt: number | null;
}

/** Runs a schedule (list of process indices). Stops at the first impossible step. */
export function replay(sys: System, schedule: readonly number[]): ReplayResult {
  const states: ExecState[] = [initialState(sys)];
  for (let k = 0; k < schedule.length; k += 1) {
    const n = step(sys, states[states.length - 1], schedule[k]);
    if (!n) return { states, final: states[states.length - 1], stuckAt: k };
    states.push(n);
  }
  return { states, final: states[states.length - 1], stuckAt: null };
}

function keyOf(s: ExecState): string {
  return `${s.pcs.join(',')}|${s.regs.join(',')}|${Object.keys(s.vars)
    .sort()
    .map((k) => `${k}=${s.vars[k]}`)
    .join(',')}|${s.violation ?? ''}`;
}

export interface Witness {
  readonly state: ExecState;
  readonly schedule: readonly number[];
}

export interface ExploreResult {
  /** Distinct reachable states. */
  readonly states: number;
  /** False if `maxStates` cut the search short. */
  readonly complete: boolean;
  /** Distinct end states where everyone finished cleanly (deduplicated by shared variables). */
  readonly outcomes: readonly Witness[];
  readonly deadlocks: readonly Witness[];
  readonly violations: readonly Witness[];
}

/** Breadth-first search of every reachable state; witnesses are shortest schedules. */
export function explore(sys: System, maxStates = 200_000): ExploreResult {
  const start = initialState(sys);
  const parent = new Map<string, { from: string; proc: number } | null>([[keyOf(start), null]]);
  const queue: ExecState[] = [start];
  const outcomes = new Map<string, Witness>();
  const deadlocks: Witness[] = [];
  const violations: Witness[] = [];
  const pathTo = (k: string): number[] => {
    const out: number[] = [];
    let cur = parent.get(k);
    let key = k;
    while (cur) {
      out.push(cur.proc);
      key = cur.from;
      cur = parent.get(key);
    }
    return out.reverse();
  };
  let complete = true;
  for (let head = 0; head < queue.length; head += 1) {
    const s = queue[head];
    const k = keyOf(s);
    if (s.violation !== null) {
      violations.push({ state: s, schedule: pathTo(k) });
      continue;
    }
    if (allDone(sys, s)) {
      const ok = Object.keys(s.vars)
        .sort()
        .map((v) => `${v}=${s.vars[v]}`)
        .join(',');
      if (!outcomes.has(ok)) outcomes.set(ok, { state: s, schedule: pathTo(k) });
      continue;
    }
    if (isDeadlocked(sys, s)) {
      deadlocks.push({ state: s, schedule: pathTo(k) });
      continue;
    }
    for (let i = 0; i < sys.programs.length; i += 1) {
      const n = step(sys, s, i);
      if (!n) continue;
      const nk = keyOf(n);
      if (parent.has(nk)) continue;
      if (parent.size >= maxStates) {
        complete = false;
        continue;
      }
      parent.set(nk, { from: k, proc: i });
      queue.push(n);
    }
  }
  return { states: parent.size, complete, outcomes: [...outcomes.values()], deadlocks, violations };
}

/**
 * Number of distinct complete schedules (interleavings) from the start, or null when the
 * state graph has a cycle (a busy-wait loop makes the count unbounded).
 */
export function countInterleavings(sys: System, limit = 1_000_000): number | null {
  const memo = new Map<string, number>();
  const onPath = new Set<string>();
  let cyclic = false;
  const visit = (s: ExecState): number => {
    const k = keyOf(s);
    const m = memo.get(k);
    if (m !== undefined) return m;
    if (onPath.has(k)) {
      cyclic = true;
      return 0;
    }
    let total = 0;
    let moved = false;
    onPath.add(k);
    for (let i = 0; i < sys.programs.length && !cyclic; i += 1) {
      const n = step(sys, s, i);
      if (!n) continue;
      moved = true;
      total = Math.min(limit, total + visit(n));
    }
    onPath.delete(k);
    const v = moved ? total : 1;
    memo.set(k, v);
    return v;
  };
  const n = visit(initialState(sys));
  return cyclic ? null : n;
}

/**
 * How many complete interleavings end with each value of variable `v`, or null when a busy-wait
 * loop makes the count unbounded. Shows how rare a bad interleaving is.
 */
export function countByOutcome(sys: System, v: string): ReadonlyMap<number, number> | null {
  const memo = new Map<string, ReadonlyMap<number, number>>();
  const onPath = new Set<string>();
  let cyclic = false;
  const visit = (s: ExecState): ReadonlyMap<number, number> => {
    const k = keyOf(s);
    const known = memo.get(k);
    if (known) return known;
    if (onPath.has(k)) cyclic = true;
    if (cyclic) return new Map();
    onPath.add(k);
    const sum = new Map<number, number>();
    let moved = false;
    for (let i = 0; i < sys.programs.length; i += 1) {
      const n = step(sys, s, i);
      if (!n) continue;
      moved = true;
      for (const [value, ways] of visit(n)) sum.set(value, (sum.get(value) ?? 0) + ways);
    }
    if (!moved) sum.set(s.vars[v] ?? 0, 1);
    onPath.delete(k);
    memo.set(k, sum);
    return sum;
  };
  const out = visit(initialState(sys));
  return cyclic ? null : out;
}
