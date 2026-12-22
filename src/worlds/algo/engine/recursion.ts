import { collect, type StepEvent } from './steps.ts';

/**
 * A tiny language for the course's one-parameter recursive procedures, with an explicit
 * call-frame tracer. Procedures are written as data so that the pseudocode shown to the
 * player and the program that is traced are the same thing (each statement carries the
 * pseudocode line it came from).
 */

export type Expr =
  | { readonly k: 'arg' }
  | { readonly k: 'num'; readonly v: number }
  | { readonly k: 'bin'; readonly op: '+' | '-' | '*'; readonly a: Expr; readonly b: Expr }
  | { readonly k: 'call'; readonly proc: string; readonly arg: Expr };

export interface Cond {
  readonly op: '>' | '<' | '=' | '!=' | '>=' | '<=';
  readonly a: Expr;
  readonly b: Expr;
}

export type Stmt =
  | { readonly k: 'print'; readonly e: Expr; readonly line: number }
  | { readonly k: 'call'; readonly proc: string; readonly arg: Expr; readonly line: number }
  | { readonly k: 'if'; readonly cond: Cond; readonly then: readonly Stmt[]; readonly else?: readonly Stmt[]; readonly line: number }
  | { readonly k: 'return'; readonly e: Expr; readonly line: number };

export interface Procedure {
  readonly name: string;
  readonly param: string;
  readonly body: readonly Stmt[];
  /** Pseudocode, one entry per line; statements point into it. */
  readonly source: readonly string[];
}

export interface RecursiveProgram {
  readonly id: string;
  readonly title: string;
  readonly procs: Readonly<Record<string, Procedure>>;
  readonly entry: string;
  readonly arg: number;
}

export interface RecursionResult {
  readonly output: readonly number[];
  readonly value: number | null;
  /** Most activations that were on the stack at the same time. */
  readonly maxFrames: number;
  readonly calls: number;
  readonly overflow: boolean;
}

/** Where this machine gives up. A real one allows far more, but a pile that tall could not be watched. */
export const MAX_DEPTH = 40;

class Overflow extends Error {}

interface Ctx {
  readonly program: RecursiveProgram;
  nextFrame: number;
  maxFrames: number;
  output: number[];
}

/* ---------------- evaluation ---------------- */

function* evalExpr(e: Expr, n: number, depth: number, ctx: Ctx, line: number): Generator<StepEvent, number, void> {
  switch (e.k) {
    case 'arg':
      return n;
    case 'num':
      return e.v;
    case 'bin': {
      const a = yield* evalExpr(e.a, n, depth, ctx, line);
      const b = yield* evalExpr(e.b, n, depth, ctx, line);
      return e.op === '+' ? a + b : e.op === '-' ? a - b : a * b;
    }
    case 'call': {
      const arg = yield* evalExpr(e.arg, n, depth, ctx, line);
      const v = yield* activate(e.proc, arg, depth + 1, ctx, line);
      return v ?? 0;
    }
  }
}

function holds(op: Cond['op'], a: number, b: number): boolean {
  switch (op) {
    case '>':
      return a > b;
    case '<':
      return a < b;
    case '=':
      return a === b;
    case '!=':
      return a !== b;
    case '>=':
      return a >= b;
    case '<=':
      return a <= b;
  }
}

type BlockOutcome = { readonly returned: false } | { readonly returned: true; readonly value: number };

function* runBlock(body: readonly Stmt[], n: number, frame: number, depth: number, ctx: Ctx): Generator<StepEvent, BlockOutcome, void> {
  for (const s of body) {
    switch (s.k) {
      case 'print': {
        const v = yield* evalExpr(s.e, n, depth, ctx, s.line);
        ctx.output.push(v);
        yield { kind: 'print', frame, depth, line: s.line, value: v, output: [...ctx.output], note: `第 ${depth + 1} 层打印 ${v}` };
        break;
      }
      case 'call': {
        const arg = yield* evalExpr(s.arg, n, depth, ctx, s.line);
        yield* activate(s.proc, arg, depth + 1, ctx, s.line);
        break;
      }
      case 'if': {
        const a = yield* evalExpr(s.cond.a, n, depth, ctx, s.line);
        const b = yield* evalExpr(s.cond.b, n, depth, ctx, s.line);
        const result = holds(s.cond.op, a, b);
        yield { kind: 'test', frame, depth, line: s.line, result, note: result ? '条件成立，进入 then' : s.else ? '条件不成立，走 else' : '条件不成立，什么也不做' };
        const branch = result ? s.then : s.else;
        if (branch) {
          const r = yield* runBlock(branch, n, frame, depth, ctx);
          if (r.returned) return r;
        }
        break;
      }
      case 'return': {
        const v = yield* evalExpr(s.e, n, depth, ctx, s.line);
        return { returned: true, value: v };
      }
    }
  }
  return { returned: false };
}

function* activate(name: string, arg: number, depth: number, ctx: Ctx, line: number): Generator<StepEvent, number | null, void> {
  const p = ctx.program.procs[name];
  if (!p) throw new Error(`unknown procedure ${name}`);
  if (depth >= MAX_DEPTH) {
    yield { kind: 'overflow', depth, note: `调用了 ${MAX_DEPTH} 层还没停：栈溢出` };
    throw new Overflow();
  }
  const frame = ctx.nextFrame;
  ctx.nextFrame += 1;
  ctx.maxFrames = Math.max(ctx.maxFrames, depth + 1);
  yield { kind: 'call', frame, depth, proc: name, arg, line, note: `调用 ${name}(${arg})：栈上压入第 ${depth + 1} 层` };
  const r = yield* runBlock(p.body, arg, frame, depth, ctx);
  const value = r.returned ? r.value : null;
  yield { kind: 'return', frame, depth, value, note: value === null ? `${name}(${arg}) 做完了，弹出第 ${depth + 1} 层` : `${name}(${arg}) 返回 ${value}，弹出第 ${depth + 1} 层` };
  return value;
}

export function* runRecursion(program: RecursiveProgram, arg = program.arg): Generator<StepEvent, RecursionResult, void> {
  const ctx: Ctx = { program, nextFrame: 0, maxFrames: 0, output: [] };
  try {
    const value = yield* activate(program.entry, arg, 0, ctx, -1);
    return { output: ctx.output, value, maxFrames: ctx.maxFrames, calls: ctx.nextFrame, overflow: false };
  } catch (e) {
    if (!(e instanceof Overflow)) throw e;
    return { output: ctx.output, value: null, maxFrames: ctx.maxFrames, calls: ctx.nextFrame, overflow: true };
  }
}

export function recursionTrace(program: RecursiveProgram, arg = program.arg) {
  return collect(runRecursion(program, arg));
}

/** Frames on the stack after the first `cursor` events, bottom first. */
export function stackAt(events: readonly StepEvent[], cursor: number): { frame: number; proc: string; arg: number; value: number | null; returning: boolean }[] {
  const stack: { frame: number; proc: string; arg: number; value: number | null; returning: boolean }[] = [];
  for (let i = 0; i < Math.min(cursor, events.length); i += 1) {
    const e = events[i];
    if (e.kind === 'call') stack.push({ frame: e.frame, proc: e.proc, arg: e.arg, value: null, returning: false });
    else if (e.kind === 'return') stack.pop();
  }
  return stack;
}

/** One activation as it lies in the pile: what it was called with, where it stopped, what it was given back. */
export interface Activation {
  readonly frame: number;
  readonly proc: string;
  readonly arg: number;
  readonly depth: number;
  /** Line of the call it is waiting on; −1 while it is the one at work. */
  readonly waiting: number;
  readonly got: readonly number[];
}

/** Everything called so far: the pile (bottom first) and what has been taken off it, in order. */
export function activationsAt(events: readonly StepEvent[], cursor: number): { readonly pile: readonly Activation[]; readonly done: readonly (Activation & { readonly value: number | null })[] } {
  const pile: Activation[] = [];
  const done: (Activation & { value: number | null })[] = [];
  for (const e of events.slice(0, cursor)) {
    const top = pile.length - 1;
    if (e.kind === 'call') {
      if (top >= 0) pile[top] = { ...pile[top], waiting: e.line };
      pile.push({ frame: e.frame, proc: e.proc, arg: e.arg, depth: e.depth, waiting: -1, got: [] });
    } else if (e.kind === 'return') {
      done.push({ ...pile.pop()!, value: e.value });
      if (top > 0) pile[top - 1] = { ...pile[top - 1], waiting: -1, got: e.value === null ? pile[top - 1].got : [...pile[top - 1].got, e.value] };
    }
  }
  return { pile, done };
}

/** The next thing a hand can do: conditions decide themselves, so they are passed over. */
export function nextBeat(events: readonly StepEvent[], cursor: number): { readonly at: number; readonly event: StepEvent } | null {
  for (let i = cursor; i < events.length; i += 1) if (events[i].kind !== 'test') return { at: i + 1, event: events[i] };
  return null;
}

/* ---------------- textbook programs ---------------- */

const N: Expr = { k: 'arg' };
const num = (v: number): Expr => ({ k: 'num', v });
const add = (a: Expr, b: Expr): Expr => ({ k: 'bin', op: '+', a, b });
const sub = (a: Expr, b: Expr): Expr => ({ k: 'bin', op: '-', a, b });
const mul = (a: Expr, b: Expr): Expr => ({ k: 'bin', op: '*', a, b });
const call = (proc: string, arg: Expr): Expr => ({ k: 'call', proc, arg });

/** Brookshear Ch5 problem 31: print, then recurse. Test1(1) prints 1 2 3 4. */
export const TEST1: RecursiveProgram = {
  id: 'test1',
  title: 'Test1',
  entry: 'Test1',
  arg: 1,
  procs: {
    Test1: {
      name: 'Test1',
      param: 'Count',
      source: ['procedure Test1 (Count)', 'if (Count not 5)', '  then (print the value assigned to Count;', '        apply Test1 to the value Count + 1)'],
      body: [{ k: 'if', line: 1, cond: { op: '!=', a: N, b: num(5) }, then: [{ k: 'print', e: N, line: 2 }, { k: 'call', proc: 'Test1', arg: add(N, num(1)), line: 3 }] }],
    },
  },
};

/** Same procedure with the two statements swapped: recurse, then print. Test2(1) prints 4 3 2 1. */
export const TEST2: RecursiveProgram = {
  id: 'test2',
  title: 'Test2',
  entry: 'Test2',
  arg: 1,
  procs: {
    Test2: {
      name: 'Test2',
      param: 'Count',
      source: ['procedure Test2 (Count)', 'if (Count not 5)', '  then (apply Test2 to the value Count + 1;', '        print the value assigned to Count)'],
      body: [{ k: 'if', line: 1, cond: { op: '!=', a: N, b: num(5) }, then: [{ k: 'call', proc: 'Test2', arg: add(N, num(1)), line: 2 }, { k: 'print', e: N, line: 3 }] }],
    },
  },
};

/** Brookshear Ch5 problem 34: MysteryPrint(3) prints 3 1 0 2 4. */
export const MYSTERY: RecursiveProgram = {
  id: 'mystery',
  title: 'MysteryPrint',
  entry: 'MysteryPrint',
  arg: 3,
  procs: {
    MysteryPrint: {
      name: 'MysteryPrint',
      param: 'N',
      source: ['procedure MysteryPrint (N)', 'if (N > 0) then (print the value of N and', '                 apply MysteryPrint to the value N − 2)', 'print the value of N + 1'],
      body: [
        { k: 'if', line: 1, cond: { op: '>', a: N, b: num(0) }, then: [{ k: 'print', e: N, line: 1 }, { k: 'call', proc: 'MysteryPrint', arg: sub(N, num(2)), line: 2 }] },
        { k: 'print', e: add(N, num(1)), line: 3 },
      ],
    },
  },
};

/** Slides Ch4 p.79: factorial with base case n = 0. */
export const FACTORIAL: RecursiveProgram = {
  id: 'factorial',
  title: 'Factorial',
  entry: 'Factorial',
  arg: 4,
  procs: {
    Factorial: {
      name: 'Factorial',
      param: 'n',
      source: ['factorial(n)', '  if n equal 0', '  then return 1;                    基本项', '  else return n multiply factorial(n−1);  归纳项'],
      body: [{ k: 'if', line: 1, cond: { op: '=', a: N, b: num(0) }, then: [{ k: 'return', e: num(1), line: 2 }], else: [{ k: 'return', e: mul(N, call('Factorial', sub(N, num(1)))), line: 3 }] }],
    },
  },
};

/** Slides Ch4 p.83: f(0) = 0, f(1) = 1, f(n) = f(n−1) + f(n−2). */
export const FIBONACCI: RecursiveProgram = {
  id: 'fib',
  title: 'Fib',
  entry: 'Fib',
  arg: 4,
  procs: {
    Fib: {
      name: 'Fib',
      param: 'n',
      source: ['Fib(n)', '  if n < 2', '  then return n', '  else return Fib(n−1) + Fib(n−2)'],
      body: [{ k: 'if', line: 1, cond: { op: '<', a: N, b: num(2) }, then: [{ k: 'return', e: N, line: 2 }], else: [{ k: 'return', e: add(call('Fib', sub(N, num(1))), call('Fib', sub(N, num(2)))), line: 3 }] }],
    },
  },
};

/** Test1 with the termination test broken (Count not 5 starting from 6): never stops. */
export const RUNAWAY: RecursiveProgram = { ...TEST1, id: 'runaway', title: 'Test1(6)', arg: 6 };

export const PROGRAMS: readonly RecursiveProgram[] = [TEST1, TEST2, MYSTERY, FACTORIAL, FIBONACCI];
export const PROGRAM_BY_ID: Readonly<Record<string, RecursiveProgram>> = Object.fromEntries(PROGRAMS.map((p) => [p.id, p]));
