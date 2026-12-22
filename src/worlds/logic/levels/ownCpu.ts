import type { Circuit, ComponentLibrary, RuntimeState, Signal } from '../engine/contracts.ts';
import { compileSequential, type SequentialEvaluator } from '../engine/sequentialEvaluator.ts';
import { findUnconnectedInputPorts } from '../engine/diagnostics.ts';
import { fullLibrary, probeOf, starterState, type CircuitState } from './circuitRuntime.ts';

/**
 * The computer the player wired in L13, taken off that board to run an L14 program. It is clocked
 * side by side with the reference machine and compared pin by pin, on every tick.
 */
export interface OwnCpu {
  readonly circuit: Circuit;
  readonly library: ComponentLibrary;
}

export interface Divergence {
  readonly cycle: number;
  readonly pin: string;
  readonly want: Signal;
  readonly got: Signal;
}

export interface OwnRun {
  readonly runtime: RuntimeState;
  readonly pins: Readonly<Record<string, Signal>>;
  readonly outputs: readonly number[];
  /** The first place where the two machines part, or null while they agree. */
  readonly diff: Divergence | null;
}

export const CPU_PINS = ['PC', 'IR', 'Phase', 'A', 'B', 'Z', 'Out', 'Halt', 'Fault', 'Memory'] as const;

/** The board from L13 if it can be used here, or the reason why not. */
export function ownCpuFrom(l13: CircuitState | undefined, passed: boolean): { readonly cpu: OwnCpu } | { readonly why: string } {
  // a demonstration leaves the player's own board as it was: empty
  if (!l13 || l13.circuit.nodes.length <= starterState('L13').circuit.nodes.length) return { why: '你还没有自己搭过 L13 的 CPU，先用参考机' };
  if (!passed) return { why: 'L13 还没通过，先用参考机' };
  const library = fullLibrary(l13);
  const open = findUnconnectedInputPorts(l13.circuit, library).length;
  if (open) return { why: `L13 的板子改动过，现在有 ${open} 个脚没接线` };
  const { probe, error } = probeOf(l13.circuit, library);
  if (!probe) return { why: `L13 的板子现在跑不起来：${error ?? '电路不完整'}` };
  const memories = Object.values(probe.evaluate({ E: 1, R: 0 }).state.memories ?? {});
  if (memories.length !== 1) return { why: memories.length ? 'L13 的板子上不止一块 RAM，分不清数据在哪块' : 'L13 的板子上没有 RAM，数据没处放' };
  return { cpu: { circuit: l13.circuit, library } };
}

const burned = new WeakMap<OwnCpu, Map<string, Circuit>>();
/** The player's circuit with this program in its ROM. */
export function ownCircuit(cpu: OwnCpu, words: readonly number[]): Circuit {
  let byWords = burned.get(cpu);
  if (!byWords) burned.set(cpu, (byWords = new Map()));
  const key = words.join();
  let c = byWords.get(key);
  if (!c) {
    if (byWords.size > 8) byWords.clear();
    byWords.set(key, (c = { ...cpu.circuit, nodes: cpu.circuit.nodes.map((n) => (n.type === 'ROM' ? { ...n, words: [...words] } : n)) }));
  }
  return c;
}

const evaluators = new WeakMap<Circuit, SequentialEvaluator>();
function evaluatorOf(cpu: OwnCpu, words: readonly number[]): SequentialEvaluator {
  const circuit = ownCircuit(cpu, words);
  let ev = evaluators.get(circuit);
  if (!ev) evaluators.set(circuit, (ev = compileSequential(circuit, cpu.library)));
  return ev;
}

function compare(run: Omit<OwnRun, 'diff'>, before: Divergence | null, reference: Readonly<Record<string, Signal>>): OwnRun {
  if (before) return { ...run, diff: before };
  const pin = CPU_PINS.find((p) => run.pins[p] !== reference[p]);
  return { ...run, diff: pin ? { cycle: run.runtime.cycle, pin, want: reference[pin], got: run.pins[pin] } : null };
}

/** Power on with the same data in memory as the reference machine. */
export function bootOwn(cpu: OwnCpu, words: readonly number[], memory: readonly Signal[], reference: Readonly<Record<string, Signal>>): OwnRun {
  const ev = evaluatorOf(cpu, words);
  ev.reset();
  const key = Object.keys(ev.state().memories ?? {})[0];
  ev.reset({ cycle: 0, registers: {}, memories: { [key]: [...memory] } });
  const pins = ev.step({ E: 1, R: 0 }, false);
  return compare({ runtime: ev.state(), pins, outputs: [] }, null, reference);
}

/** The same clock edge the reference machine has just had. */
export function clockOwn(cpu: OwnCpu, words: readonly number[], run: OwnRun, reference: Readonly<Record<string, Signal>>): OwnRun {
  const ev = evaluatorOf(cpu, words);
  ev.reset(run.runtime);
  const pre = ev.step({ E: 1, R: 0 }, false);
  const out = pre.Phase === 2 && pre.Halt === 0 && pre.Fault === 0 && pre.IR === 0x8000;
  const pins = ev.step({ E: 1, R: 0 }, true);
  return compare({ runtime: ev.state(), pins, outputs: out && typeof pins.Out === 'number' ? [...run.outputs, pins.Out] : run.outputs }, run.diff, reference);
}
