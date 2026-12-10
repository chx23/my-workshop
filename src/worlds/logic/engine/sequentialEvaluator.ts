import type { CircuitGraph, ComponentLibrary, Inputs, RuntimeState, Signal } from './contracts.ts';
import {
  compileGateKernel,
  maskSignal,
  mergeMasks,
  signalMask,
  type BitSignal,
} from './combinationalEvaluator.ts';

export interface SequentialEvaluator {
  readonly cycle: number;
  step(inputs: Inputs, tick: boolean): Record<string, Signal>;
  state(): RuntimeState;
  reset(state?: RuntimeState): void;
  /** Value on an output port of a top-level node after the last `step`. */
  readPort(nodeId: string, handle: string, bits: number): Signal;
}

/** Synchronous gate-level evaluator. Zero ISA semantics live here. */
export function compileSequential(
  graph: CircuitGraph,
  library: ComponentLibrary = {}
): SequentialEvaluator {
  const kernel = compileGateKernel(graph, library);
  const registerDevices = kernel.storage.filter((s) => s.kind === 'DFF');
  const memoryDevices = kernel.storage.filter((s) => s.kind === 'RAM');
  let registers: Record<string, BitSignal> = {};
  let memories: Record<string, BitSignal[]> = {};
  let cycle = 0;

  function reset(state?: RuntimeState) {
    if (
      state &&
      (!Number.isSafeInteger(state.cycle) ||
        state.cycle < 0 ||
        !state.registers ||
        typeof state.registers !== 'object')
    ) {
      throw new Error('时钟状态无效。');
    }
    cycle = state?.cycle ?? 0;
    registers = Object.fromEntries(
      registerDevices.map((r) => [r.key, signalMask(state?.registers[r.key] ?? 0, r.bits)])
    );
    memories = Object.fromEntries(
      memoryDevices.map((m) => {
        const words = state?.memories?.[m.key] ?? Array(256).fill(0);
        if (!Array.isArray(words) || words.length !== 256) throw new Error('存储器状态无效。');
        return [m.key, Array.from(words, (w) => signalMask(w, 8))];
      })
    );
  }

  reset();

  return {
    get cycle() {
      return cycle;
    },
    reset,
    readPort: (nodeId, handle, bits) => kernel.readPort(nodeId, handle, bits),
    state: () => ({
      cycle,
      registers: Object.fromEntries(
        registerDevices.map((r) => [r.key, maskSignal(registers[r.key], r.bits)])
      ),
      ...(memoryDevices.length
        ? {
            memories: Object.fromEntries(
              memoryDevices.map((m) => [
                m.key,
                memories[m.key].map((word) => maskSignal(word, 8)),
              ])
            ),
          }
        : {}),
    }),
    step(inputs, tick) {
      kernel.evaluate(inputs, registers, memories);
      if (tick) {
        const nextRegisters = Object.fromEntries(
          registerDevices.map((r) => {
            const rst = kernel.read(r.rst, 1);
            const data = kernel.read(r.d, r.bits);
            const zero = { known: 2 ** r.bits - 1, value: 0 };
            return [r.key, rst.known ? (rst.value ? zero : data) : mergeMasks(data, zero)];
          })
        );

        const nextMemories = Object.fromEntries(
          memoryDevices.map((m) => {
            const rst = kernel.read(m.rst, 1);
            const we = kernel.read(m.we, 1);
            const zero = { known: 255, value: 0 };
            if (rst.known && rst.value) return [m.key, Array(256).fill(zero)];
            const old = memories[m.key];
            const next = [...old];
            if (!we.known || we.value) {
              const addr = kernel.read(m.addr, 8);
              const data = kernel.read(m.d, 8);
              const certain = Boolean(we.known && addr.known === 255);
              for (let address = 0; address < 256; address += 1) {
                if ((address & addr.known) === addr.value) {
                  next[address] = certain ? data : mergeMasks(old[address], data);
                }
              }
            }
            if (!rst.known) {
              for (let address = 0; address < 256; address += 1) {
                next[address] = mergeMasks(next[address], zero);
              }
            }
            return [m.key, next];
          })
        );

        // Simultaneous update: every collector sampled the pre-edge graph before any state mutated.
        registers = nextRegisters;
        memories = nextMemories;
        cycle += 1;
        kernel.evaluate(inputs, registers, memories);
      }
      return kernel.outputs();
    },
  };
}
