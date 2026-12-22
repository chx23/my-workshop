import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { assemble } from '../engine/assembler.ts';
import type { Circuit, ComponentLibrary, RuntimeState, Signal } from '../engine/contracts.ts';
import { createProbe, type ProbeSnapshot } from '../engine/probe.ts';
import { compileSequential, type SequentialEvaluator } from '../engine/sequentialEvaluator.ts';
import { L14_REFERENCE_ASSEMBLY, programmingCases, type ProgramCase } from './catalog.ts';
import type { Guess } from './circuitRuntime.ts';
import { bootOwn, clockOwn, ownCircuit, type OwnCpu, type OwnRun } from './ownCpu.ts';
import { programmingMachine, programmingMachineLibrary } from './referenceCircuits.ts';

/**
 * L14: the player writes assembly for the gate-level CPU built in L13. The ROM gets the
 * assembled words; every run steps the real gate netlist (no ISA interpreter).
 */

export type Assembled =
  | { readonly ok: true; readonly words: readonly number[]; readonly lines: readonly number[] }
  | { readonly ok: false; readonly error: string; readonly line: number };

export interface MachineRun {
  readonly runtime: RuntimeState;
  /** Values on the CPU's OUTPUT pins after the last clock edge. */
  readonly pins: Readonly<Record<string, Signal>>;
  readonly outputs: readonly number[];
  readonly instructions: number;
  readonly stop: 'halt' | 'fault' | 'budget' | null;
}

export interface ProgramState {
  readonly levelId: 'L14';
  readonly source: string;
  readonly assembled: Assembled;
  readonly caseIndex: number;
  readonly machine: MachineRun | null;
  readonly playing: boolean;
  readonly tick: number;
  /** The player's own CPU from L13, running in step with the reference machine. It never takes part in grading. */
  readonly own: { readonly cpu: OwnCpu; readonly run: OwnRun | null } | null;
  /** The guess for this lesson's question; not kept in the draft. */
  readonly guess: Guess | null;
}

export type ProgramAction =
  | { readonly type: 'edit'; readonly source: string }
  | { readonly type: 'selectCase'; readonly index: number }
  | { readonly type: 'step'; readonly unit: 'cycle' | 'instruction' }
  | { readonly type: 'run' }
  | { readonly type: 'play'; readonly on: boolean }
  | { readonly type: 'resetMachine' }
  /** Plugs the player's CPU in beside the reference machine, or takes it out. */
  | { readonly type: 'mount'; readonly cpu: OwnCpu | null }
  | { readonly type: 'guess'; readonly choice: number }
  | { readonly type: 'reveal' }
  | { readonly type: 'forgetGuess' };

export const STARTER_SOURCE = `; RAM[240] 里放着一个数 n。
; 1. 把 n 备份到 RAM[242]
; 2. 依次输出 n, n-1, ..., 0
; 3. 最后 HLT 停机
; 可用指令：MOVI A, 数 / MOVI B, 数 / ADD / SUB / LOAD 地址 / STORE 地址 / JMP 标签 / JZ 标签 / OUT / HLT
HLT
`;

const OUT_WORD = 0x8000;
const JZ_OPCODE = 7;

export const CASES: readonly ProgramCase[] = programmingCases('L14');

export function assembleSource(source: string): Assembled {
  try {
    const res = assemble(source);
    return { ok: true, words: res.words, lines: res.listing.map((l) => l.line) };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const m = /第 (\d+) 行/.exec(message);
    return { ok: false, error: message, line: m ? Number(m[1]) : 1 };
  }
}

let machineLib: ComponentLibrary | null = null;
export function machineLibrary(): ComponentLibrary {
  machineLib ??= programmingMachineLibrary();
  return machineLib;
}

const circuitCache = new Map<string, Circuit>();
/** The fixed CPU with this program burned into its ROM. */
export function machineCircuit(words: readonly number[], source = ''): Circuit {
  const key = words.join(',');
  const hit = circuitCache.get(key);
  if (hit) return hit;
  const base = programmingMachine('L14');
  const circuit: Circuit = { ...base, nodes: base.nodes.map((n) => (n.id === 'program' ? { ...n, words: [...words], programSource: source } : n)) };
  if (circuitCache.size > 16) circuitCache.clear();
  circuitCache.set(key, circuit);
  return circuit;
}

const evalCache = new WeakMap<Circuit, SequentialEvaluator>();
function evaluatorFor(circuit: Circuit): SequentialEvaluator {
  let ev = evalCache.get(circuit);
  if (!ev) {
    ev = compileSequential(circuit, machineLibrary());
    evalCache.set(circuit, ev);
  }
  return ev;
}

function dataFor(test: ProgramCase): Signal[] {
  const memory = Array<Signal>(256).fill(0);
  for (const [addr, value] of Object.entries(test.memory)) memory[Number(addr)] = value;
  return memory;
}

function boot(words: readonly number[], test: ProgramCase): MachineRun {
  const memory = dataFor(test);
  const ev = evaluatorFor(machineCircuit(words));
  ev.reset({ cycle: 0, registers: {}, memories: { memory } });
  const pins = ev.step({ E: 1, R: 0 }, false);
  return { runtime: ev.state(), pins, outputs: [], instructions: 0, stop: null };
}

/** One rising clock edge of the gate-level CPU (mirrors the grading runner's bookkeeping). */
function clockOnce(words: readonly number[], run: MachineRun, test: ProgramCase): MachineRun {
  if (run.stop) return run;
  const ev = evaluatorFor(machineCircuit(words));
  ev.reset(run.runtime);
  const pre = ev.step({ E: 1, R: 0 }, false);
  const executed = pre.Phase === 2 && pre.Halt === 0 && pre.Fault === 0;
  const outEvent = executed && pre.IR === OUT_WORD;
  const pins = ev.step({ E: 1, R: 0 }, true);
  const outputs = outEvent && typeof pins.Out === 'number' ? [...run.outputs, pins.Out] : run.outputs;
  const runtime = ev.state();
  const stop = pins.Fault === 1 ? 'fault' : pins.Halt === 1 ? 'halt' : runtime.cycle >= test.maxCycles ? 'budget' : null;
  return { runtime, pins, outputs, instructions: run.instructions + (executed ? 1 : 0), stop };
}

export function createProgramState(draft?: unknown): ProgramState {
  const d = draft && typeof draft === 'object' ? (draft as Record<string, unknown>) : null;
  const source = d && typeof d.source === 'string' && d.source.length <= 20000 ? d.source : STARTER_SOURCE;
  const caseIndex = d && typeof d.caseIndex === 'number' && Number.isInteger(d.caseIndex) && d.caseIndex >= 0 && d.caseIndex < CASES.length ? d.caseIndex : 3;
  return { levelId: 'L14', source, assembled: assembleSource(source), caseIndex, machine: null, playing: false, tick: 0, own: null, guess: null };
}

export function serializeProgramDraft(state: ProgramState) {
  return { source: state.source, caseIndex: state.caseIndex };
}

/** Both machines at the start of a run, or where they are now. */
function currentRun(state: ProgramState): Pick<ProgramState, 'machine' | 'own'> & { machine: MachineRun } | null {
  if (!state.assembled.ok) return null;
  const { words } = state.assembled;
  const test = CASES[state.caseIndex];
  if (state.machine && !state.machine.stop) return { machine: state.machine, own: state.own };
  const machine = boot(words, test);
  return { machine, own: state.own && { cpu: state.own.cpu, run: bootOwn(state.own.cpu, words, dataFor(test), machine.pins) } };
}

type Runs = NonNullable<ReturnType<typeof currentRun>>;
function tickBoth(words: readonly number[], { machine, own }: Runs, test: ProgramCase): Runs {
  const next = clockOnce(words, machine, test);
  return { machine: next, own: own?.run && next !== machine ? { cpu: own.cpu, run: clockOwn(own.cpu, words, own.run, next.pins) } : own };
}

const stopped = { machine: null, playing: false } as const;
/** Takes both machines back to before power-on. */
const switchedOff = (state: ProgramState): ProgramState => ({ ...state, ...stopped, own: state.own && { cpu: state.own.cpu, run: null } });

export function reduceProgram(state: ProgramState, action: ProgramAction): ProgramState {
  switch (action.type) {
    case 'edit':
      if (action.source === state.source) return state;
      return { ...switchedOff(state), source: action.source, assembled: assembleSource(action.source) };
    case 'selectCase':
      if (action.index < 0 || action.index >= CASES.length) return state;
      return { ...switchedOff(state), caseIndex: action.index };
    case 'resetMachine':
      return { ...switchedOff(state), tick: state.tick + 1 };
    case 'mount':
      return { ...state, ...stopped, own: action.cpu && { cpu: action.cpu, run: null }, tick: state.tick + 1 };
    case 'play': {
      if (!action.on) return { ...state, playing: false };
      const run = currentRun(state);
      return run ? { ...state, ...run, playing: true } : state;
    }
    case 'step': {
      const run = currentRun(state);
      if (!run || !state.assembled.ok) return state;
      const words = state.assembled.words;
      const test = CASES[state.caseIndex];
      let next = tickBoth(words, run, test);
      if (action.unit === 'instruction') {
        const before = run.machine.instructions;
        for (let i = 0; i < 2 && next.machine.instructions === before && !next.machine.stop; i += 1) next = tickBoth(words, next, test);
      }
      return { ...state, ...next, tick: state.tick + 1, playing: state.playing && !next.machine.stop };
    }
    case 'run': {
      let next = currentRun(state);
      if (!next || !state.assembled.ok) return state;
      while (!next.machine.stop) next = tickBoth(state.assembled.words, next, CASES[state.caseIndex]);
      return { ...state, ...next, tick: state.tick + 1, playing: false };
    }
    case 'guess':
      return revealProgram({ ...state, guess: { choice: action.choice, got: null, truth: null } });
    case 'reveal':
      return state.guess && state.guess.got === null ? revealProgram(state) : state;
    case 'forgetGuess':
      return { ...state, guess: null };
    default:
      return state;
  }
}

/**
 * The question of this lesson. Its answer is counted on the gate-level machine, for the player's
 * program and for the model one, each with OUT and the JZ after it changing places.
 */
export const PROGRAM_QUESTION = {
  question: '把循环里的 OUT 挪到 JZ 后面，n 还是 3。一共输出几个数？',
  options: ['3 个', '4 个', '停不下来'],
  why: '先判断再输出，A 变成 0 时 JZ 先跳走，只剩 3、2、1。台上跑的是没挪过的。',
  next: '在「汇编程序」里真的挪一次再提交，看判题说少了什么，然后挪回来。',
} as const;
const QUESTION_CASE = CASES.findIndex((c) => c.memory[240] === 3);

const finished = new Map<string, MachineRun>();
/** A whole run from power-on to the stop, for this program and data. */
export function wholeRun(words: readonly number[], caseIndex: number): MachineRun {
  const key = `${caseIndex}:${words.join()}`;
  let run = finished.get(key);
  if (!run) {
    run = boot(words, CASES[caseIndex]);
    while (!run.stop) run = clockOnce(words, run, CASES[caseIndex]);
    if (finished.size > 24) finished.clear();
    finished.set(key, run);
  }
  return run;
}
/** The same program with OUT moved behind the JZ that follows it; null while it has no such pair. */
export function outAfterJz(words: readonly number[]): readonly number[] | null {
  const at = words.findIndex((w, i) => w === OUT_WORD && (words[i + 1] ?? 0) >> 12 === JZ_OPCODE);
  return at < 0 ? null : words.map((w, i) => (i === at ? words[at + 1] : i === at + 1 ? words[at] : w));
}
const countOf = (words: readonly number[]) => {
  const moved = outAfterJz(words);
  if (!moved) return -1;
  const run = wholeRun(moved, QUESTION_CASE);
  // a half-written program that merely runs on past its end is no answer yet
  return run.stop === 'budget' ? (run.outputs.length > 4 ? 2 : -1) : run.outputs.length === 3 ? 0 : run.outputs.length === 4 ? 1 : -1;
};

export function canRevealProgram(state: ProgramState): boolean {
  return state.assembled.ok && countOf(state.assembled.words) >= 0;
}

function revealProgram(state: ProgramState): ProgramState {
  if (!state.guess || !state.assembled.ok || !canRevealProgram(state)) return state;
  const ref = assembleSource(L14_REFERENCE_ASSEMBLY);
  const ran = reduceProgram(reduceProgram(state, { type: 'selectCase', index: QUESTION_CASE }), { type: 'run' });
  return { ...ran, guess: { choice: state.guess.choice, got: countOf(state.assembled.words), truth: ref.ok ? countOf(ref.words) : null } };
}

/** Live values on every top-level port of the CPU (for the 3D view). */
const snapCache = new WeakMap<MachineRun, ProbeSnapshot>();
export function machineSnapshot(state: ProgramState): ProbeSnapshot | null {
  if (!state.assembled.ok) return null;
  const run = state.machine;
  if (run && snapCache.has(run)) return snapCache.get(run)!;
  const circuit = machineCircuit(state.assembled.words);
  const runtime = run?.runtime ?? boot(state.assembled.words, CASES[state.caseIndex]).runtime;
  const snap = createProbeCached(circuit).evaluate({ E: 1, R: 0 }, runtime);
  if (run) snapCache.set(run, snap);
  return snap;
}

const probeCache = new WeakMap<Circuit, ReturnType<typeof createProbe>>();
function createProbeCached(circuit: Circuit) {
  let p = probeCache.get(circuit);
  if (!p) {
    p = createProbe(circuit, machineLibrary());
    probeCache.set(circuit, p);
  }
  return p;
}

/** The same for the player's own CPU. */
const ownSnaps = new WeakMap<OwnRun, ProbeSnapshot>();
const ownProbes = new WeakMap<Circuit, ReturnType<typeof createProbe>>();
export function ownSnapshot(state: ProgramState): ProbeSnapshot | null {
  if (!state.own || !state.assembled.ok) return null;
  const { cpu } = state.own;
  const circuit = ownCircuit(cpu, state.assembled.words);
  let probe = ownProbes.get(circuit);
  if (!probe) ownProbes.set(circuit, (probe = createProbe(circuit, cpu.library)));
  const run = state.own.run ?? bootOwn(cpu, state.assembled.words, dataFor(CASES[state.caseIndex]), {});
  const hit = ownSnaps.get(run);
  if (hit) return hit;
  const snap = probe.evaluate({ E: 1, R: 0 }, run.runtime);
  if (state.own.run) ownSnaps.set(run, snap);
  return snap;
}

/** Editor line of the instruction the CPU is working on (IR during decode/execute, PC at fetch). */
export function currentLine(state: ProgramState): number | null {
  if (!state.assembled.ok || !state.machine) return null;
  const pins = state.machine.pins;
  const pc = typeof pins.PC === 'number' ? pins.PC : 0;
  const addr = pins.Phase === 0 ? pc : Math.max(0, pc);
  return state.assembled.lines[addr] ?? null;
}

export type ProgramFocus = { readonly kind: 'program'; readonly caseIndex: number; readonly reason: string } | { readonly kind: 'asm'; readonly line: number; readonly message: string };

/** Grades on the gate-level CPU; the DigitalJS-backed judge is loaded on demand (see gradeCircuit). */
export async function gradeProgram(state: ProgramState): Promise<GradeResult> {
  if (!state.assembled.ok) {
    return {
      passed: false,
      summary: `汇编没通过：${state.assembled.error}`,
      checks: [{ label: `第 ${state.assembled.line} 行`, passed: false, detail: state.assembled.error }],
      focus: { kind: 'asm', line: state.assembled.line, message: state.assembled.error } satisfies ProgramFocus,
    };
  }
  const circuit = machineCircuit(state.assembled.words, state.source);
  const { judge } = await import('../engine/simulator.ts');
  const result = judge(circuit, machineLibrary());
  if (result.error) {
    return { passed: false, summary: result.error, checks: [{ label: '门级 CPU', passed: false, detail: result.error }] };
  }
  const checks = result.rows.map((r) => ({ label: r.scenarioLabel ?? '测试', passed: r.passed, detail: r.program?.reason }));
  const firstFail = result.rows.findIndex((r) => !r.passed);
  const cycles = result.rows.reduce((s, r) => s + (r.cycle ?? 0), 0);
  const words = state.assembled.words.length;
  const refWords = assembleSource(L14_REFERENCE_ASSEMBLY);
  const ref = refWords.ok ? refWords.words.length : words;
  return {
    passed: result.passed,
    summary: result.passed ? `全部 ${result.rows.length} 组 n 都输出正确并正常停机` : `通过 ${result.rows.length - result.rows.filter((r) => !r.passed).length} / ${result.rows.length} 组：${result.rows[firstFail].program?.reason ?? ''}`,
    checks,
    stars: result.passed ? (words <= ref ? 3 : words <= ref + 3 ? 2 : 1) : undefined,
    metrics: [
      { label: '指令条数', value: String(words) },
      { label: '总时钟拍', value: String(cycles) },
    ],
    focus: firstFail >= 0 ? ({ kind: 'program', caseIndex: firstFail, reason: result.rows[firstFail].program?.reason ?? '' } satisfies ProgramFocus) : undefined,
  };
}

/** Demo: type the program in a few visible chunks, then step and run it on the gate-level CPU. */
export function programDemo(): TimedAction<ProgramAction>[] {
  const chunks: [string, string][] = [
    ['; 倒数程序：先备份 n，再循环输出\nLOAD 240\nSTORE 242\n', 'LOAD 240 把 n 读进 A（顺便更新零标志 Z），STORE 242 把它备份到 RAM[242]。'],
    ['MOVI B, 1\n', 'B 放步长 1。写 B 不会改动 Z。'],
    ['loop: OUT\nJZ done\n', '循环开头先输出 A；A 已经是 0 就跳去停机。'],
    ['SUB\nJMP loop\n', '否则 A 减 1，跳回循环开头。'],
    ['done: HLT\n', '最后停机。'],
  ];
  const steps: TimedAction<ProgramAction>[] = [
    { action: { type: 'selectCase', index: 3 }, delayMs: 700, caption: '用 n = 3 来演示：应该输出 3, 2, 1, 0。' },
  ];
  let source = '';
  for (const [chunk, caption] of chunks) {
    source += chunk;
    steps.push({ action: { type: 'edit', source }, delayMs: 2000, caption });
  }
  for (let i = 0; i < 4; i += 1) {
    steps.push({ action: { type: 'step', unit: 'instruction' }, delayMs: i === 0 ? 1600 : 1100, caption: i === 0 ? '一条一条执行：每条指令要走取指、译码、执行三拍。' : '看 A、PC 和 RAM 在门级电路里一步步变化。' });
  }
  steps.push({ action: { type: 'run' }, delayMs: 1600, caption: '剩下的按「跑完」：OUT 依次是 3 2 1 0，然后停机。' });
  // the question is about n = 3, so the machine comes to rest on another number
  const other = CASES.findIndex((c) => c.memory[240] === 5);
  steps.push({ action: { type: 'selectCase', index: other }, delayMs: 1100, caption: '换成 n = 5，程序不用改。' });
  steps.push({ action: { type: 'run' }, delayMs: 1600, caption: 'OUT 依次是 5 4 3 2 1 0，然后停机。' });
  return steps;
}
