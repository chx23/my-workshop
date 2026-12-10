import type { Circuit, ComponentLibrary, Inputs, RuntimeState, Signal, SimulationStep } from './contracts.ts';
import { validateCircuit } from './model.ts';
import { getPorts } from './ports.ts';
import { compileSequential, type SequentialEvaluator } from './sequentialEvaluator.ts';

/**
 * Live probe over the real gate-level kernel: given inputs (and register state for clocked
 * circuits) it reports the value on every top-level output port, so views can colour each
 * wire by the signal it actually carries. No ISA or level semantics live here.
 */
export interface ProbeSnapshot {
  /** `${nodeId}:${handle}` → value on that top-level output port. */
  readonly ports: Readonly<Record<string, Signal>>;
  /** OUTPUT node id → value. */
  readonly outputs: Readonly<Record<string, Signal>>;
  /** Register / memory state after this evaluation. */
  readonly state: RuntimeState;
}

export interface CircuitProbe {
  /** Evaluates from `state` (or reset state); with `tick` a rising clock edge is applied first. */
  evaluate(inputs: Inputs, state?: RuntimeState | null, tick?: boolean): ProbeSnapshot;
  /** Replays a stimulus sequence from reset and returns the snapshot after step `upto` (inclusive). */
  replay(steps: readonly SimulationStep[], upto: number): ProbeSnapshot;
}

interface PortRef {
  readonly key: string;
  readonly node: string;
  readonly handle: string;
  readonly bits: number;
}

export function createProbe(circuit: Circuit, library: ComponentLibrary): CircuitProbe {
  const error = validateCircuit(circuit, library)[0];
  if (error) throw new Error(error);
  const evaluator: SequentialEvaluator = compileSequential(circuit, library);
  const refs: PortRef[] = [];
  for (const node of circuit.nodes) {
    for (const port of getPorts(node, library).outputs) {
      refs.push({ key: `${node.id}:${port.id}`, node: node.id, handle: port.id, bits: port.bits });
    }
  }

  const snapshot = (outputs: Record<string, Signal>): ProbeSnapshot => {
    const ports: Record<string, Signal> = {};
    for (const r of refs) ports[r.key] = evaluator.readPort(r.node, r.handle, r.bits);
    return { ports, outputs, state: evaluator.state() };
  };

  return {
    evaluate(inputs, state, tick = false) {
      evaluator.reset(state ?? undefined);
      return snapshot(evaluator.step(inputs, tick));
    },
    replay(steps, upto) {
      evaluator.reset();
      let outputs: Record<string, Signal> = {};
      const last = Math.min(upto, steps.length - 1);
      for (let i = 0; i <= last; i += 1) outputs = evaluator.step(steps[i].inputs, steps[i].tick);
      if (last < 0) outputs = evaluator.step({}, false);
      return snapshot(outputs);
    },
  };
}
