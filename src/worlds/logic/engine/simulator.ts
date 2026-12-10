import { HeadlessCircuit } from 'digitaljs';
import { Vector3vl } from '3vl';
import {
  getLogicLevel,
  isProgrammingLevel,
  isSandboxLevel,
  levelHasFixedRom,
  testInputs,
  testSequences,
} from '../levels/catalog.ts';
import type {
  Circuit,
  CircuitNode,
  ComponentLibrary,
  Inputs,
  RuntimeState,
  Signal,
  Simulation,
  SimulationFrame,
  SimulationStep,
  TestResult,
  TestRow,
} from './contracts.ts';
import { compileCombinational } from './combinationalEvaluator.ts';
import { getPorts, validateCircuit } from './model.ts';
import { flattenGraph, type Endpoint } from './netlist.ts';
import { judgeProgramming } from './programmingRunner.ts';
import { compileSequential } from './sequentialEvaluator.ts';

export type { Signal, Simulation, TestResult, TestRow } from './contracts.ts';
export { hasSequential } from './netlist.ts';

interface Register {
  key: string;
  bits: number;
  q: Endpoint;
  d: Endpoint;
  rst: Endpoint;
}

interface Memory {
  key: string;
  bits: number;
  q: Endpoint;
  addr: Endpoint;
  words?: number[];
  d?: Endpoint;
  we?: Endpoint;
  rst?: Endpoint;
}

/** Compiles the flattened netlist into DigitalJS 0.14.2 HeadlessCircuit devices. */
function compileDigitalJs(circuit: Circuit, library: ComponentLibrary) {
  const flat = flattenGraph(circuit, library);
  const devices: Record<string, Record<string, unknown>> = {};
  const connectors: { from: Endpoint; to: Endpoint }[] = [];
  const registers: Register[] = [];
  const memories: Memory[] = [];
  const nodeMap = new Map(flat.nodes.map((n) => [n.id, n.node]));

  function actual(endpoint: Endpoint): Endpoint[] {
    const node = nodeMap.get(endpoint.id)!;
    if (['DFF', 'ROM', 'RAM'].includes(node.type)) {
      return [{ id: `${endpoint.id}:${endpoint.port}`, port: endpoint.port === 'q' ? 'out' : 'in' }];
    }
    if (node.type === 'NOT' && endpoint.port === 'a') {
      return [
        { id: endpoint.id, port: 'in1' },
        { id: endpoint.id, port: 'in2' },
      ];
    }
    return [
      {
        id: endpoint.id,
        port: endpoint.port === 'a' ? 'in1' : endpoint.port === 'b' ? 'in2' : endpoint.port,
      },
    ];
  }

  for (const { id, node, root } of flat.nodes) {
    const bits = node.bits ?? 1;
    if (node.type === 'ROM' || node.type === 'RAM') {
      const q = { id: `${id}:q`, port: 'out' };
      const addr = { id: `${id}:addr`, port: 'in' };
      devices[q.id] = { type: 'Input', bits, label: q.id };
      devices[addr.id] = { type: 'Output', bits: 8, label: addr.id };
      const memory: Memory = {
        key: id,
        bits,
        q,
        addr,
        ...(node.type === 'ROM' ? { words: node.words ?? [] } : {}),
      };
      if (node.type === 'RAM') {
        for (const [port, width] of [
          ['d', 8],
          ['we', 1],
          ['rst', 1],
        ] as const) {
          const endpoint = { id: `${id}:${port}`, port: 'in' };
          devices[endpoint.id] = { type: 'Output', bits: width, label: endpoint.id };
          memory[port] = endpoint;
        }
      }
      memories.push(memory);
      continue;
    }

    if (node.type === 'DFF') {
      const q = { id: `${id}:q`, port: 'out' };
      const d = { id: `${id}:d`, port: 'in' };
      const rst = { id: `${id}:rst`, port: 'in' };
      devices[q.id] = { type: 'Input', bits, label: q.id };
      devices[d.id] = { type: 'Output', bits, label: d.id };
      devices[rst.id] = { type: 'Output', bits: 1, label: rst.id };
      registers.push({ key: id, bits, q, d, rst });
      continue;
    }

    const type =
      node.type === 'INPUT'
        ? root
          ? 'Input'
          : 'Repeater'
        : node.type === 'OUTPUT'
          ? root
            ? 'Output'
            : 'Repeater'
          : (
              {
                NAND: 'Nand',
                NOT: 'Nand',
                AND: 'And',
                OR: 'Or',
                XOR: 'Xor',
                XNOR: 'Xnor',
                CONST: 'Constant',
                SPLIT: 'BusUngroup',
                JOIN: 'BusGroup',
              } as const
            )[
              node.type as Exclude<
                CircuitNode['type'],
                'INPUT' | 'OUTPUT' | 'COMPONENT' | 'DFF' | 'ROM' | 'RAM'
              >
            ];

    devices[id] = {
      type,
      bits,
      label: id,
      net: node.label,
      ...(node.type === 'CONST'
        ? { constant: (node.value ?? 0).toString(2).padStart(bits, '0') }
        : {}),
      ...(['SPLIT', 'JOIN'].includes(node.type) ? { groups: Array(bits).fill(1) } : {}),
    };
  }

  for (const wire of flat.wires) {
    for (const to of actual(wire.to)) {
      connectors.push({ from: actual(wire.from)[0], to });
    }
  }

  const references = new Map<
    string,
    { device?: string; inputs: Record<string, Endpoint[]>; outputs: Record<string, Endpoint> }
  >();
  for (const [id, ref] of flat.references) {
    references.set(id, {
      device: ref.device,
      inputs: Object.fromEntries(Object.entries(ref.inputs).map(([p, e]) => [p, actual(e)])),
      outputs: Object.fromEntries(Object.entries(ref.outputs).map(([p, e]) => [p, actual(e)[0]])),
    });
  }

  const engine = new HeadlessCircuit({ devices, connectors, subcircuits: {} });
  return { engine, references, registers, memories };
}

type Session = ReturnType<typeof compileDigitalJs>;

function vectorToSignal(vector?: Vector3vl): Signal {
  const bin = vector?.toBin().toUpperCase();
  if (!bin) return 'X';
  return /^[01]+$/.test(bin) ? Number.parseInt(bin, 2) : /^X+$/.test(bin) ? 'X' : bin;
}

function toBinaryString(value: Signal, bits: number): string {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0 || value >= 2 ** bits) {
      throw new Error('寄存器状态超出位宽范围。');
    }
    return value.toString(2).padStart(bits, '0');
  }
  if (value === 'X') return 'X'.repeat(bits);
  if (value.length !== bits || !/^[01X]+$/.test(value)) {
    throw new Error('寄存器状态无效。');
  }
  return value;
}

function initialRuntime(session: Session, state?: RuntimeState): RuntimeState {
  if (
    state &&
    (!Number.isSafeInteger(state.cycle) ||
      state.cycle < 0 ||
      !state.registers ||
      typeof state.registers !== 'object')
  ) {
    throw new Error('时钟状态无效。');
  }
  const memories = Object.fromEntries(
    session.memories
      .filter((m) => m.words === undefined)
      .map((m) => {
        const data = state?.memories?.[m.key] ?? Array(256).fill(0);
        if (!Array.isArray(data) || data.length !== 256) throw new Error('存储器状态无效。');
        for (const value of data) toBinaryString(value, 8);
        return [m.key, [...data]];
      })
  );
  return {
    cycle: state?.cycle ?? 0,
    ...(Object.keys(memories).length ? { memories } : {}),
    registers: Object.fromEntries(
      session.registers.map((r) => {
        const value = state && Object.hasOwn(state.registers, r.key) ? state.registers[r.key] : 0;
        toBinaryString(value, r.bits);
        return [r.key, value];
      })
    ),
  };
}

function settle(engine: HeadlessCircuit) {
  let events = 0;
  while (engine.hasPendingEvents) {
    void engine.updateGatesNext();
    if (++events > 100000) throw new Error('信号未能稳定，请检查电路。');
  }
}

function readEndpoint(engine: HeadlessCircuit, endpoint: Endpoint): Signal {
  const kind = endpoint.port === 'out' || endpoint.port.startsWith('out') ? 'outputSignals' : 'inputSignals';
  return vectorToSignal(engine.findDeviceByLabel(endpoint.id).get(kind)[endpoint.port]);
}

function mergeSignals(values: Signal[], bits: number): Signal {
  let result = toBinaryString(values[0], bits);
  for (const value of values.slice(1)) {
    const other = toBinaryString(value, bits);
    result = Array.from(result, (bit, i) => (bit === other[i] ? bit : 'X')).join('');
  }
  return vectorToSignal(Vector3vl.fromBin(result.toLowerCase()));
}

function resolveAddresses(value: Signal): number[] {
  if (typeof value === 'number') return [value];
  const pattern = toBinaryString(value, 8);
  return Array.from({ length: 256 }, (_, i) => i).filter((i) =>
    Array.from(i.toString(2).padStart(8, '0')).every((bit, j) => pattern[j] === 'X' || pattern[j] === bit)
  );
}

function readMemory(session: Session, m: Memory, state: RuntimeState): Signal {
  const words = m.words ?? state.memories![m.key];
  return mergeSignals(
    resolveAddresses(readEndpoint(session.engine, m.addr)).map((addr) => words[addr] ?? 0),
    m.bits
  );
}

function settleMemories(session: Session, state: RuntimeState) {
  for (let round = 0; round <= session.memories.length + 1; round += 1) {
    settle(session.engine);
    const updates = session.memories
      .map((m) => ({ m, value: readMemory(session, m, state) }))
      .filter(({ m, value }) => readEndpoint(session.engine, m.q) !== value);
    if (!updates.length) return;
    for (const { m, value } of updates) {
      session.engine.setInput(
        m.q.id,
        Vector3vl.fromBin(toBinaryString(value, m.bits).toLowerCase())
      );
    }
  }
  throw new Error('存储器寻址信号未能稳定。');
}

function applyInputsAndState(
  session: Session,
  circuit: Circuit,
  inputs: Inputs,
  state: RuntimeState
) {
  for (const node of circuit.nodes.filter((n) => n.type === 'INPUT')) {
    const bits = node.bits ?? 1;
    const v = inputs[node.id] ?? 0;
    if (!Number.isInteger(v) || v < 0 || v >= 2 ** bits) {
      throw new Error(`输入 ${node.id} 超出位宽范围。`);
    }
    session.engine.setInput(
      session.references.get(node.id)!.device!,
      Vector3vl.fromBin(v.toString(2).padStart(bits, '0'))
    );
  }
  for (const r of session.registers) {
    session.engine.setInput(
      r.q.id,
      Vector3vl.fromBin(toBinaryString(state.registers[r.key], r.bits).toLowerCase())
    );
  }
  settleMemories(session, state);
}

function readOutputNode(session: Session, node: CircuitNode): Signal {
  return vectorToSignal(session.engine.getOutput(session.references.get(node.id)!.device!));
}

function advance(
  session: Session,
  circuit: Circuit,
  inputs: Inputs,
  state: RuntimeState,
  tick: boolean
): RuntimeState {
  applyInputsAndState(session, circuit, inputs, state);
  if (!tick) return state;

  const registers = Object.fromEntries(
    session.registers.map((r) => {
      const rst = readEndpoint(session.engine, r.rst);
      const d = readEndpoint(session.engine, r.d);
      const next =
        rst === 1
          ? 0
          : rst === 0
            ? d
            : vectorToSignal(
                Vector3vl.fromBin(toBinaryString(d, r.bits).replace(/1/g, 'X').toLowerCase())
              );
      return [r.key, next];
    })
  );

  const memories = Object.fromEntries(
    session.memories
      .filter((m) => m.words === undefined)
      .map((m) => {
        const old = state.memories![m.key];
        const rst = readEndpoint(session.engine, m.rst!);
        const we = readEndpoint(session.engine, m.we!);
        if (rst === 1) return [m.key, Array(256).fill(0)];
        let data = [...old];
        if (we !== 0) {
          const candidates = resolveAddresses(readEndpoint(session.engine, m.addr));
          const d = readEndpoint(session.engine, m.d!);
          for (const addr of candidates) {
            data[addr] = we === 1 && candidates.length === 1 ? d : mergeSignals([old[addr], d], 8);
          }
        }
        if (rst !== 0) data = data.map((value) => mergeSignals([value, 0], 8));
        return [m.key, data];
      })
  );

  const next: RuntimeState = {
    registers,
    cycle: state.cycle + 1,
    ...(Object.keys(memories).length ? { memories } : {}),
  };
  applyInputsAndState(session, circuit, inputs, next);
  return next;
}

function buildSnapshot(
  session: Session,
  circuit: Circuit,
  library: ComponentLibrary,
  state: RuntimeState
): Simulation {
  const values: Record<string, Signal> = {};
  const portValues: Record<string, Signal> = {};
  for (const node of circuit.nodes) {
    const refs = session.references.get(node.id)!;
    for (const [id, endpoints] of Object.entries(refs.inputs)) {
      portValues[`${node.id}:${id}`] = readEndpoint(session.engine, endpoints[0]);
    }
    for (const [id, endpoint] of Object.entries(refs.outputs)) {
      portValues[`${node.id}:${id}`] = readEndpoint(session.engine, endpoint);
    }
    values[node.id] =
      node.type === 'OUTPUT'
        ? readOutputNode(session, node)
        : portValues[`${node.id}:${getPorts(node, library).outputs[0]?.id}`] ?? 'X';
  }
  return {
    values,
    portValues,
    wires: Object.fromEntries(
      circuit.wires.map((w) => [w.id, portValues[`${w.source}:${w.sourceHandle}`]])
    ),
    state: {
      cycle: state.cycle,
      registers: { ...state.registers },
      ...(state.memories
        ? {
            memories: Object.fromEntries(
              Object.entries(state.memories).map(([key, words]) => [key, [...words]])
            ),
          }
        : {}),
    },
  };
}

function checkedSession(circuit: Circuit, library: ComponentLibrary): Session {
  const error = validateCircuit(circuit, library)[0];
  if (error) throw new Error(error);
  return compileDigitalJs(circuit, library);
}

function withProgram(circuit: Circuit, program?: number[]): Circuit {
  if (program === undefined || !levelHasFixedRom(circuit.levelId)) return circuit;
  return {
    ...circuit,
    nodes: circuit.nodes.map((n) => (n.id === 'program' ? { ...n, words: [...program] } : n)),
  };
}

/** Interactive single-step simulation powered by DigitalJS 0.14.2 + 3vl. */
export function simulate(
  circuit: Circuit,
  inputs: Inputs,
  library: ComponentLibrary = {},
  options: { state?: RuntimeState; tick?: boolean; program?: number[] } = {}
): Simulation {
  const active = withProgram(circuit, options.program);
  const session = checkedSession(active, library);
  try {
    const state = advance(
      session,
      active,
      inputs,
      initialRuntime(session, options.state),
      options.tick ?? false
    );
    return {
      ...buildSnapshot(session, active, library, state),
      ...(options.program !== undefined ? { activeProgram: [...options.program] } : {}),
    };
  } finally {
    session.engine.shutdown();
  }
}

/** Reusable DigitalJS session for fast multi-snapshot observation on the same netlist. */
export function createSimulationSession(circuit: Circuit, library: ComponentLibrary) {
  const session = checkedSession(circuit, library);
  return {
    snapshot(inputs: Inputs, state: RuntimeState): Simulation {
      const current = initialRuntime(session, state);
      applyInputsAndState(session, circuit, inputs, current);
      return buildSnapshot(session, circuit, library, current);
    },
    shutdown: () => session.engine.shutdown(),
  };
}

export function replaySequence(
  circuit: Circuit,
  library: ComponentLibrary,
  steps: SimulationStep[],
  program?: number[]
): Simulation {
  const active = withProgram(circuit, program);
  const session = checkedSession(active, library);
  const trace: SimulationFrame[] = [];
  try {
    let state = initialRuntime(session);
    let inputs: Inputs = {};
    if (!steps.length) applyInputsAndState(session, active, inputs, state);
    for (const step of steps) {
      inputs = step.inputs;
      state = advance(session, active, inputs, state, step.tick);
      trace.push({
        cycle: state.cycle,
        inputs: { ...inputs },
        tick: step.tick,
        outputs: Object.fromEntries(
          active.nodes
            .filter((n) => n.type === 'OUTPUT')
            .map((n) => [n.id, readOutputNode(session, n)])
        ),
      });
      if (trace.length > 64) trace.shift();
    }
    return {
      ...buildSnapshot(session, active, library, state),
      trace,
      ...(program !== undefined ? { activeProgram: [...program] } : {}),
    };
  } finally {
    session.engine.shutdown();
  }
}

/**
 * Real gate-level judge for all 14 milestones (L01..L14).
 * Zero fake interpreters or hardcoded passes: every output comes from evaluating the actual netlist.
 */
export function judge(circuit: Circuit, library: ComponentLibrary = {}): TestResult {
  if (isSandboxLevel(circuit.levelId)) {
    const errors = validateCircuit(circuit, library);
    return {
      revision: circuit.revision,
      passed: errors.length === 0,
      rows: [],
      ...(errors.length ? { error: errors[0] } : {}),
    };
  }
  if (isProgrammingLevel(circuit.levelId)) {
    return judgeProgramming(circuit, library);
  }
  try {
    const level = getLogicLevel(circuit.levelId);
    const rows: TestRow[] = [];
    const error = validateCircuit(circuit, library)[0];
    if (error) throw new Error(error);

    const fast = level.mode === 'sequential' ? undefined : compileCombinational(circuit, library);
    const clocked = fast ? undefined : compileSequential(circuit, library);

    function recordRow(
      inputs: Inputs,
      expectedOutputs: Record<string, number>,
      actualOutputs: Record<string, Signal>,
      details: Partial<TestRow> = {}
    ) {
      const mismatches = level.outputPorts
        .filter((p) => actualOutputs[p.id] !== expectedOutputs[p.id])
        .map((p) => p.id);
      const first = level.outputPorts[0].id;
      rows.push({
        inputs,
        expected: expectedOutputs[first],
        actual: actualOutputs[first],
        expectedOutputs,
        actualOutputs,
        mismatches,
        passed: mismatches.length === 0,
        ...details,
      });
    }

    if (level.mode === 'sequential') {
      for (const scenario of testSequences(level.id)) {
        let current = clocked!;
        if (scenario.program !== undefined) {
          const programmed = withProgram(circuit, scenario.program);
          const programError = validateCircuit(programmed, library)[0];
          if (programError) throw new Error(programError);
          current = compileSequential(programmed, library);
        } else {
          current.reset();
        }
        scenario.steps.forEach((step, stepIndex) => {
          const actual = current.step(step.inputs, step.tick);
          recordRow(step.inputs, step.expectedOutputs, actual, {
            scenarioId: scenario.id,
            scenarioLabel: scenario.label,
            stepIndex,
            cycle: current.cycle,
            tick: step.tick,
          });
        });
      }
    } else {
      for (const inputs of testInputs(level.id)) {
        if (fast) {
          recordRow(inputs, level.expectedOutputs(inputs), fast(inputs));
        } else {
          clocked!.reset();
          recordRow(inputs, level.expectedOutputs(inputs), clocked!.step(inputs, false));
        }
      }
    }

    return {
      revision: circuit.revision,
      passed: rows.length > 0 && rows.every((r) => r.passed),
      rows,
      failure: rows.find((r) => !r.passed),
    };
  } catch (e) {
    return { revision: circuit.revision, passed: false, rows: [], error: (e as Error).message };
  }
}
