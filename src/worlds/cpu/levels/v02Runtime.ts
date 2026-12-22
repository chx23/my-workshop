import type { GradeResult } from '../../../platform/contracts.ts';
import { assembleV8, bootV8, decodeV8, effectTarget, hex2, stepV8, type V8Effect, type V8Program, type V8State } from '../engine/v8.ts';

/**
 * V02 逐拍追踪: before each instruction runs, the player predicts what it will change.
 * The real V8 engine executes the step and checks the prediction; a wrong guess does not
 * advance the machine, so the finished log is a fully verified trace.
 */

export interface TraceRound {
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly memory?: Readonly<Record<number, number>>;
  /** The exam's answer table: what to read off when the program halts. */
  readonly asked: readonly ({ readonly kind: 'reg'; readonly index: number } | { readonly kind: 'mem'; readonly addr: number })[];
}

export const TRACE_ROUNDS: readonly TraceRound[] = [
  {
    id: 'hw2',
    title: '2024 年作业 2 第 4 题',
    source: `; 从地址 00 开始运行（2024 年作业 2 第 4 题）
00: 20A6
02: 4001
04: 5201
06: 30A0
08: C000`,
    asked: [
      { kind: 'reg', index: 0 },
      { kind: 'reg', index: 1 },
      { kind: 'reg', index: 2 },
      { kind: 'mem', addr: 0xa0 },
    ],
  },
  {
    id: 'pickmax',
    title: '2024 年期中测验第 4 部分',
    source: `; 从地址 80 开始运行，x = [A0] = 82，y = [A1] = 94（2024 年期中测验第 4 部分）
80: 11A0
82: 12A1
84: 23FF
86: 9423
88: 2301
8A: 5443
8C: 5514
8E: 2080
90: 8605
92: B698
94: 31A2
96: C000
98: 32A2
9A: C000`,
    memory: { 0xa0: 0x82, 0xa1: 0x94 },
    asked: [
      { kind: 'mem', addr: 0xa2 },
      { kind: 'reg', index: 5 },
    ],
  },
];

export type Dest = { readonly kind: 'reg'; readonly index: number } | { readonly kind: 'mem'; readonly addr: number } | { readonly kind: 'jump' } | { readonly kind: 'halt' };

export interface Prediction {
  readonly dest: Dest;
  /** New register / memory value, or the PC after a JUMP; ignored for HALT. */
  readonly value: number;
}

export interface Attempt extends Prediction {
  readonly round: number;
  readonly step: number;
  readonly ok: boolean;
}

export interface V02State {
  readonly round: number;
  readonly machine: V8State;
  readonly attempts: readonly Attempt[];
  readonly dest: Dest;
  /** Raw hex text typed for the value. */
  readonly valueText: string;
  readonly feedback: { readonly ok: boolean; readonly text: string } | null;
  readonly showText: boolean;
  readonly tick: number;
  /** A side trip that never counts: what the machine does when PC is pointed at data. */
  readonly stray: V8State | null;
}

/** Where the stray PC is sent: the numbers of both questions live here. */
export const STRAY_ADDR = 0xa0;

export type V02Action =
  | { readonly type: 'stray' }
  | { readonly type: 'setDest'; readonly dest: Dest }
  | { readonly type: 'setValue'; readonly text: string }
  | { readonly type: 'predict'; readonly dest: Dest; readonly value: number }
  | { readonly type: 'commit' }
  | { readonly type: 'nextRound' }
  | { readonly type: 'goRound'; readonly round: number }
  | { readonly type: 'toggleText' };

const programs = new Map<string, V8Program>();
export function roundProgram(i: number): V8Program {
  const r = TRACE_ROUNDS[i];
  let p = programs.get(r.id);
  if (!p) {
    p = assembleV8(r.source);
    programs.set(r.id, p);
  }
  return p;
}

export function bootRound(i: number): V8State {
  return bootV8(roundProgram(i), { memory: TRACE_ROUNDS[i].memory });
}

export function predictionMatches(p: Prediction, e: V8Effect): boolean {
  switch (p.dest.kind) {
    case 'reg':
      return e.kind === 'reg' && e.index === p.dest.index && e.value === (p.value & 0xff);
    case 'mem':
      return e.kind === 'mem' && e.addr === p.dest.addr && e.value === (p.value & 0xff);
    case 'jump':
      return e.kind === 'jump' && e.target === (p.value & 0xff);
    case 'halt':
      return e.kind === 'halt';
    default:
      return false;
  }
}

export function destLabel(d: Dest): string {
  if (d.kind === 'reg') return `R${d.index.toString(16).toUpperCase()}`;
  if (d.kind === 'mem') return `内存[${hex2(d.addr)}]`;
  if (d.kind === 'jump') return 'PC';
  return '停机';
}

/** Explains a wrong guess without giving the value away. */
function mistakeText(p: Prediction, e: V8Effect, before: V8State): string {
  const d = decodeV8((before.mem[before.pc] << 8) | before.mem[(before.pc + 1) & 0xff]);
  const target = effectTarget(d);
  if (target === 'reg' && p.dest.kind === 'reg' && e.kind === 'reg' && e.index === p.dest.index) return `写到 ${destLabel(p.dest)} 是对的，但值不是 ${hex2(p.value)}。`;
  if (target === 'mem' && p.dest.kind === 'mem' && e.kind === 'mem' && e.addr === p.dest.addr) return `写到 ${destLabel(p.dest)} 是对的，但值不是 ${hex2(p.value)}。`;
  if (target === 'jump' && p.dest.kind === 'jump') return `这条是跳转，但执行后 PC 不是 ${hex2(p.value)}。比一比 R0 和条件寄存器。`;
  const kind = target === 'reg' ? '某个寄存器' : target === 'mem' ? '某个内存格子' : target === 'jump' ? 'PC（这是一条跳转）' : '停机';
  return `这条指令改的不是 ${destLabel(p.dest)}，它改的是${kind}。先看第一个十六进制数字（操作码）。`;
}

function replay(round: number, attempts: readonly Attempt[]): V8State | null {
  let m = bootRound(round);
  for (const a of attempts) {
    if (a.round !== round || !a.ok) continue;
    if (m.halted) return null;
    const next = stepV8(m);
    if (!next.lastEffect || !predictionMatches(a, next.lastEffect)) return null;
    m = next;
  }
  return m;
}

export function createV02State(draft?: unknown): V02State {
  const base: V02State = { round: 0, machine: bootRound(0), attempts: [], dest: { kind: 'reg', index: 0 }, valueText: '', feedback: null, showText: false, tick: 0, stray: null };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as { round?: unknown; attempts?: unknown; showText?: unknown };
  if (typeof d.round !== 'number' || !Number.isInteger(d.round) || d.round < 0 || d.round >= TRACE_ROUNDS.length || !Array.isArray(d.attempts)) return base;
  const attempts = d.attempts.filter((a): a is Attempt => isAttempt(a)).slice(0, 400);
  const machine = replay(d.round, attempts);
  if (!machine) return base;
  for (let r = 0; r < d.round; r += 1) if (!replay(r, attempts)?.halted) return base;
  return { ...base, round: d.round, machine, attempts, showText: d.showText === true };
}

function isAttempt(a: unknown): boolean {
  if (!a || typeof a !== 'object') return false;
  const x = a as Record<string, unknown>;
  const dest = x.dest as Record<string, unknown> | undefined;
  return typeof x.round === 'number' && typeof x.step === 'number' && typeof x.ok === 'boolean' && typeof x.value === 'number' && !!dest && ['reg', 'mem', 'jump', 'halt'].includes(dest.kind as string);
}

export function serializeV02(s: V02State) {
  return { round: s.round, attempts: s.attempts, showText: s.showText };
}

export function parseHexByte(text: string): number | null {
  const t = text.trim().replace(/^0x/i, '');
  return /^[0-9a-f]{1,2}$/i.test(t) ? parseInt(t, 16) : null;
}

export function reduceV02(state: V02State, a: V02Action): V02State {
  if (a.type === 'stray') return { ...state, stray: stepV8({ ...state.machine, pc: STRAY_ADDR, phase: 'FETCH', halted: false }), feedback: null, tick: state.tick + 1 };
  const s = state.stray ? { ...state, stray: null } : state;
  switch (a.type) {
    case 'setDest':
      return { ...s, dest: a.dest, feedback: null };
    case 'setValue':
      return { ...s, valueText: a.text.slice(0, 4), feedback: null };
    case 'predict':
      return { ...s, dest: a.dest, valueText: hex2(a.value), feedback: null };
    case 'toggleText':
      return { ...s, showText: !s.showText };
    case 'goRound': {
      if (a.round < 0 || a.round >= TRACE_ROUNDS.length || a.round === s.round) return s;
      // Only rounds whose predecessors are finished can be opened.
      for (let r = 0; r < a.round; r += 1) if (!replay(r, s.attempts)?.halted) return s;
      const machine = replay(a.round, s.attempts) ?? bootRound(a.round);
      return { ...s, round: a.round, machine, feedback: null, tick: s.tick + 1 };
    }
    case 'nextRound':
      if (!s.machine.halted || s.round >= TRACE_ROUNDS.length - 1) return s;
      return { ...s, round: s.round + 1, machine: replay(s.round + 1, s.attempts) ?? bootRound(s.round + 1), dest: { kind: 'reg', index: 0 }, valueText: '', feedback: null, tick: s.tick + 1 };
    case 'commit': {
      if (s.machine.halted) return s;
      const value = s.dest.kind === 'halt' ? 0 : parseHexByte(s.valueText);
      if (value === null) return { ...s, feedback: { ok: false, text: '先填一个两位十六进制数作为新值，比如 4C。' } };
      const next = stepV8(s.machine);
      const effect = next.lastEffect!;
      const step = s.machine.steps;
      const pred: Prediction = { dest: s.dest, value };
      const ok = predictionMatches(pred, effect);
      const attempt: Attempt = { ...pred, round: s.round, step, ok };
      if (!ok) return { ...s, attempts: [...s.attempts, attempt], feedback: { ok: false, text: mistakeText(pred, effect, s.machine) } };
      const text = effect.kind === 'halt' ? '对，停机了。读一读题目要的答案表。' : `对：${next.trace.summary}`;
      return { ...s, machine: next, attempts: [...s.attempts, attempt], valueText: '', feedback: { ok: true, text }, tick: s.tick + 1 };
    }
    default:
      return s;
  }
}

export function answerTable(round: number, m: V8State): { label: string; value: string }[] {
  return TRACE_ROUNDS[round].asked.map((q) =>
    q.kind === 'reg' ? { label: `R${q.index.toString(16).toUpperCase()}`, value: hex2(m.regs[q.index]) } : { label: `[${hex2(q.addr)}]`, value: hex2(m.mem[q.addr]) }
  );
}

/** Re-verifies the whole log on the engine. */
export function gradeV02(s: V02State): GradeResult {
  const checks = TRACE_ROUNDS.map((r, i) => {
    const m = replay(i, s.attempts);
    const mine = s.attempts.filter((a) => a.round === i);
    const wrong = mine.filter((a) => !a.ok).length;
    const done = Boolean(m?.halted && !m.fault);
    const steps = mine.filter((a) => a.ok).length;
    return {
      label: `第 ${i + 1} 题 ${r.title}`,
      passed: done,
      detail: done
        ? `${steps} 步全部预测正确${wrong > 0 ? `（中途猜错 ${wrong} 次）` : ''}；答案：${answerTable(i, m!).map((x) => `${x.label} = ${x.value}`).join('，')}`
        : `完成了 ${steps} 步，还没有走到停机`,
    };
  });
  const passed = checks.every((c) => c.passed);
  const wrong = s.attempts.filter((a) => !a.ok).length;
  const total = s.attempts.filter((a) => a.ok).length;
  return {
    passed,
    summary: passed ? `两道题共 ${total} 步全部追踪正确` : `还有题目没追踪到停机`,
    checks,
    stars: passed ? (wrong === 0 ? 3 : wrong <= 3 ? 2 : 1) : undefined,
    metrics: [
      { label: '预测正确', value: String(total) },
      { label: '猜错', value: String(wrong) },
    ],
    focus: passed ? undefined : { round: checks.findIndex((c) => !c.passed) },
  };
}

/** The right prediction for the next step (used by the demo script; computed by actually running the engine). */
export function correctPrediction(m: V8State): Prediction | null {
  if (m.halted) return null;
  const e = stepV8(m).lastEffect!;
  if (e.kind === 'reg') return { dest: { kind: 'reg', index: e.index }, value: e.value };
  if (e.kind === 'mem') return { dest: { kind: 'mem', addr: e.addr }, value: e.value };
  if (e.kind === 'jump') return { dest: { kind: 'jump' }, value: e.target };
  return { dest: { kind: 'halt' }, value: 0 };
}
