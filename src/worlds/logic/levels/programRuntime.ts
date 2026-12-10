import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { assemble } from '../engine/assembler.ts';
import type { Circuit, ComponentLibrary, RuntimeState, Signal } from '../engine/contracts.ts';
import { createProbe, type ProbeSnapshot } from '../engine/probe.ts';
import { compileSequential, type SequentialEvaluator } from '../engine/sequentialEvaluator.ts';
import { L14_REFERENCE_ASSEMBLY, programmingCases, type ProgramCase } from './catalog.ts';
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
}

export type ProgramAction =
  | { readonly type: 'edit'; readonly source: string }
  | { readonly type: 'selectCase'; readonly index: number }
  | { readonly type: 'step'; readonly unit: 'cycle' | 'instruction' }
  | { readonly type: 'run' }
  | { readonly type: 'play'; readonly on: boolean }
  | { readonly type: 'resetMachine' };

export const STARTER_SOURCE = `; RAM[240] 里放着一个数 n。
; 1. 把 n 备份到 RAM[242]
; 2. 依次输出 n, n-1, ..., 0
; 3. 最后 HLT 停机
; 可用指令：MOVI A, 数 / MOVI B, 数 / ADD / SUB / LOAD 地址 / STORE 地址 / JMP 标签 / JZ 标签 / OUT / HLT
HLT
`;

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

function boot(words: readonly number[], test: ProgramCase): MachineRun {
  const memory = Array<Signal>(256).fill(0);
  for (const [addr, value] of Object.entries(test.memory)) memory[Number(addr)] = value;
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
  const outEvent = executed && pre.IR === 0x8000;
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
  return { levelId: 'L14', source, assembled: assembleSource(source), caseIndex, machine: null, playing: false, tick: 0 };
}

export function serializeProgramDraft(state: ProgramState) {
  return { source: state.source, caseIndex: state.caseIndex };
}

function currentRun(state: ProgramState): MachineRun | null {
  if (!state.assembled.ok) return null;
  if (state.machine && !state.machine.stop) return state.machine;
  return boot(state.assembled.words, CASES[state.caseIndex]);
}

export function reduceProgram(state: ProgramState, action: ProgramAction): ProgramState {
  switch (action.type) {
    case 'edit':
      if (action.source === state.source) return state;
      return { ...state, source: action.source, assembled: assembleSource(action.source), machine: null, playing: false };
    case 'selectCase':
      if (action.index < 0 || action.index >= CASES.length) return state;
      return { ...state, caseIndex: action.index, machine: null, playing: false };
    case 'resetMachine':
      return { ...state, machine: null, playing: false, tick: state.tick + 1 };
    case 'play': {
      if (!action.on) return { ...state, playing: false };
      const run = currentRun(state);
      return run ? { ...state, machine: run, playing: true } : state;
    }
    case 'step': {
      const run = currentRun(state);
      if (!run || !state.assembled.ok) return state;
      const words = state.assembled.words;
      const test = CASES[state.caseIndex];
      let next = clockOnce(words, run, test);
      if (action.unit === 'instruction') {
        const before = run.instructions;
        for (let i = 0; i < 2 && next.instructions === before && !next.stop; i += 1) next = clockOnce(words, next, test);
      }
      return { ...state, machine: next, tick: state.tick + 1, playing: state.playing && !next.stop };
    }
    case 'run': {
      const run = currentRun(state);
      if (!run || !state.assembled.ok) return state;
      const test = CASES[state.caseIndex];
      let next = run;
      while (!next.stop) next = clockOnce(state.assembled.words, next, test);
      return { ...state, machine: next, tick: state.tick + 1, playing: false };
    }
    default:
      return state;
  }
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
  steps.push({ action: { type: 'run' }, delayMs: 1600, caption: '剩下的一口气跑完：OUT 依次是 3 2 1 0，然后停机。' });
  return steps;
}
