import { isProgrammingLevel, programmingCases, testSequences } from '../levels/catalog.ts';
import { sessionIdentityKey } from '../levels/referenceCircuits.ts';
import type {
  Circuit,
  ComponentLibrary,
  Inputs,
  RuntimeState,
  Simulation,
  SimulationFrame,
} from '../engine/contracts.ts';
import { createProgrammingRunner } from '../engine/programmingRunner.ts';
import { createSimulationSession, judge, replaySequence, simulate } from '../engine/simulator.ts';

export type WorkerOperation =
  | 'ping'
  | 'simulate'
  | 'judge'
  | 'tick'
  | 'reset'
  | 'replay'
  | 'programStep'
  | 'programRun'
  | 'programCase';

export interface WorkerRequest {
  id: number;
  operation: WorkerOperation;
  circuit?: Circuit;
  inputs?: Inputs;
  library?: ComponentLibrary;
  sessionKey?: string;
  scenarioId?: string;
  stepIndex?: number;
  instruction?: boolean;
  breakpoints?: number[];
  maxCycles?: number;
  caseId?: string;
}

let sessionKey: string | undefined;
let runtime: RuntimeState | undefined;
let trace: SimulationFrame[] = [];
let activeProgram: number[] | undefined;
let programRunner: ReturnType<typeof createProgrammingRunner> | undefined;
let programKey: string | undefined;
let programSnapshot: ReturnType<typeof createSimulationSession> | undefined;

function sameSignals(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

function recordFrame(
  simulation: Simulation,
  circuit: Circuit,
  inputs: Inputs,
  tick: boolean
): Simulation {
  runtime = simulation.state;
  const frame: SimulationFrame = {
    cycle: runtime?.cycle ?? 0,
    inputs: Object.fromEntries(
      circuit.nodes.filter((node) => node.type === 'INPUT').map((node) => [node.id, inputs[node.id] ?? 0])
    ),
    outputs: Object.fromEntries(
      circuit.nodes.filter((node) => node.type === 'OUTPUT').map((node) => [node.id, simulation.values[node.id]])
    ),
    tick,
  };
  const previous = trace.at(-1);
  if (
    tick ||
    !previous ||
    previous.cycle !== frame.cycle ||
    !sameSignals(previous.inputs, frame.inputs) ||
    !sameSignals(previous.outputs, frame.outputs)
  ) {
    trace = [...trace.slice(-63), frame];
  }
  return { ...simulation, trace };
}

function runProgrammingSession(
  request: WorkerRequest,
  circuit: Circuit,
  library: ComponentLibrary
): Simulation {
  const key = sessionIdentityKey(circuit, library, request.sessionKey);
  const available = programmingCases(circuit.levelId);
  if (key !== programKey || !programRunner) {
    const previous = programRunner?.currentCase().id;
    const selected =
      request.caseId ?? (available.some((c) => c.id === previous) ? previous : undefined);
    programSnapshot?.shutdown();
    programRunner = createProgrammingRunner(circuit, library, selected, true);
    programSnapshot = createSimulationSession(circuit, library);
    programKey = key;
    trace = [];
  }
  const runner = programRunner;
  const inputs: Inputs = { E: 1, R: 0, ...request.inputs };

  if (request.operation === 'reset') {
    runner.restart(runner.currentCase().id);
    trace = [];
  } else if (request.operation === 'programCase') {
    if (typeof request.caseId !== 'string') throw new Error('缺少编程测试用例 ID。');
    runner.restart(request.caseId);
    trace = [];
  } else if (request.operation === 'replay') {
    runner.replay(request.scenarioId!, request.stepIndex!);
    trace = [];
  } else if (request.operation === 'tick') {
    runner.step(inputs);
  } else if (request.operation === 'programStep') {
    if (request.instruction === false) runner.step(inputs);
    else runner.instruction(inputs);
  } else if (request.operation === 'programRun') {
    runner.run(inputs, {
      breakpoints: request.breakpoints ?? [],
      maxCycles: request.maxCycles ?? 90,
    });
  }

  const snap = programSnapshot!.snapshot(inputs, runner.state());
  trace = runner.frames();
  return { ...recordFrame(snap, circuit, inputs, false), program: runner.program() };
}

function runSession(request: WorkerRequest): Simulation {
  const circuit = request.circuit;
  if (!circuit) throw new Error('模拟请求缺少电路图。');
  const library = request.library ?? {};

  if (isProgrammingLevel(circuit.levelId)) {
    if (!programRunner) {
      sessionKey = undefined;
      runtime = undefined;
      trace = [];
      activeProgram = undefined;
    }
    return runProgrammingSession(request, circuit, library);
  }

  if (programRunner) {
    programSnapshot?.shutdown();
    programSnapshot = undefined;
    programRunner = undefined;
    programKey = undefined;
    sessionKey = undefined;
    runtime = undefined;
    trace = [];
    activeProgram = undefined;
  }

  const key = sessionIdentityKey(circuit, library, request.sessionKey);
  if (key !== sessionKey || request.operation === 'reset') {
    sessionKey = key;
    runtime = undefined;
    trace = [];
    activeProgram = undefined;
  }

  if (request.operation === 'replay') {
    const scenario = testSequences(circuit.levelId).find((item) => item.id === request.scenarioId);
    const stepIndex = request.stepIndex;
    if (
      !scenario ||
      !Number.isSafeInteger(stepIndex) ||
      stepIndex! < 0 ||
      stepIndex! >= scenario.steps.length
    ) {
      throw new Error('反例场景或步骤索引无效。');
    }
    const sim = replaySequence(
      circuit,
      library,
      scenario.steps.slice(0, stepIndex! + 1),
      scenario.program
    );
    activeProgram = scenario.program ? [...scenario.program] : undefined;
    runtime = sim.state;
    trace = sim.trace?.slice(-64) ?? [];
    return { ...sim, trace };
  }

  const inputs = request.inputs ?? {};
  const tick = request.operation === 'tick';
  const sim = simulate(circuit, inputs, library, {
    state: runtime,
    tick,
    program: activeProgram,
  });
  return recordFrame(sim, circuit, inputs, tick);
}

globalThis.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    let result: unknown;
    if (request.operation === 'ping') {
      result = { ok: true, readyAt: Date.now() };
    } else if (request.operation === 'judge') {
      if (!request.circuit) throw new Error('判题请求缺少电路图。');
      result = judge(request.circuit, request.library ?? {});
    } else if (
      ['simulate', 'tick', 'reset', 'replay', 'programStep', 'programRun', 'programCase'].includes(
        request.operation
      )
    ) {
      result = runSession(request);
    } else {
      throw new Error(`未知仿真线程任务：${String(request.operation)}`);
    }
    globalThis.postMessage({ id: request.id, result });
  } catch (error) {
    globalThis.postMessage({
      id: request.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
