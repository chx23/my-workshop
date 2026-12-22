import type { GradeResult } from '../../../platform/contracts.ts';
import type {
  Circuit,
  CircuitNode,
  ComponentLibrary,
  GateType,
  Inputs,
  LogicLevelId,
  RuntimeState,
  Signal,
  TestRow,
  Wire,
} from '../engine/contracts.ts';
import { createCircuit, validateCircuit } from '../engine/model.ts';
import { packageSelection } from '../engine/packaging.ts';
import { getPorts } from '../engine/ports.ts';
import { createProbe, type CircuitProbe, type ProbeSnapshot } from '../engine/probe.ts';
import { getLogicLevel, testSequences, type LogicLevelSpec } from './catalog.ts';
import { levelLibrary } from './chips.ts';
import { EXPERIMENTS, referenceAnswer, runExperiment } from './experiments.ts';

/**
 * Shared, React-free runtime for every circuit-building logic lesson (L01–L13, S-LOGIC).
 * The 2D editor, the 3D chip view and auto-solve scripts all go through this one reducer.
 */

export interface WaveFrame {
  readonly cycle: number;
  readonly inputs: Inputs;
  readonly outputs: Readonly<Record<string, Signal>>;
}

export interface CircuitState {
  readonly levelId: LogicLevelId;
  readonly circuit: Circuit;
  /** Chips the player packaged in this lesson. */
  readonly custom: ComponentLibrary;
  /** Values on the INPUT pins (the player's probe). */
  readonly inputs: Inputs;
  /** Register / memory contents for clocked circuits; null = freshly reset. */
  readonly clock: RuntimeState | null;
  /** Clock edges applied since the last reset, for the waveform. */
  readonly trace: readonly WaveFrame[];
  readonly selection: readonly string[];
  /** Last rejected edit, shown in the editor until the next successful edit. */
  readonly error: string | null;
  /** Bumps on every clock edge; scenes key one-shot effects on it. */
  readonly tick: number;
  /** Nodes added by the most recent action (pop-in highlight). */
  readonly fresh: readonly string[];
  /** The player's guess for this lesson's question. Not kept in the draft. */
  readonly guess: Guess | null;
}

export interface Guess {
  readonly choice: number;
  /** What the player's own board answered; null until it can be run. */
  readonly got: number | null;
  /** What the reference circuit answers to the same steps. */
  readonly truth: number | null;
}

export type NodeKind = GateType | 'COMPONENT';

export type CircuitAction =
  | { readonly type: 'reset' }
  | {
      readonly type: 'addNode';
      readonly id: string;
      readonly kind: NodeKind;
      readonly position: { readonly x: number; readonly y: number };
      readonly bits?: number;
      readonly componentKey?: string;
      readonly value?: number;
      readonly alias?: string;
    }
  | { readonly type: 'moveNode'; readonly id: string; readonly position: { readonly x: number; readonly y: number } }
  | { readonly type: 'arrange'; readonly positions: Readonly<Record<string, { readonly x: number; readonly y: number }>> }
  | {
      readonly type: 'connect';
      readonly id: string;
      readonly source: string;
      readonly sourceHandle: string;
      readonly target: string;
      readonly targetHandle: string;
    }
  | { readonly type: 'remove'; readonly nodeIds: readonly string[]; readonly wireIds: readonly string[] }
  | { readonly type: 'setConst'; readonly id: string; readonly value: number }
  | { readonly type: 'setAlias'; readonly id: string; readonly alias: string }
  | { readonly type: 'setInput'; readonly port: string; readonly value: number }
  | { readonly type: 'setInputs'; readonly inputs: Inputs }
  | { readonly type: 'clock' }
  | { readonly type: 'resetClock' }
  | { readonly type: 'select'; readonly ids: readonly string[] }
  | {
      readonly type: 'package';
      readonly nodeIds: readonly string[];
      readonly name: string;
      readonly key: string;
      readonly instanceId: string;
      readonly inputNames?: readonly string[];
      readonly outputNames?: readonly string[];
    }
  /** Commits to an answer. A board that can already be run shows its own at once. */
  | { readonly type: 'guess'; readonly choice: number }
  | { readonly type: 'reveal' }
  | { readonly type: 'forgetGuess' }
  | { readonly type: 'dismissError' };

export const TRACE_LIMIT = 24;

/* ---------------- library & probe ---------------- */

const mergedLibraries = new WeakMap<object, { levelId: LogicLevelId; lib: ComponentLibrary }>();

/** Lesson chips plus the player's own; identity-stable per `custom` object so memo/probe caches hold. */
export function fullLibrary(state: Pick<CircuitState, 'levelId' | 'custom'>): ComponentLibrary {
  const base = levelLibrary(state.levelId);
  if (Object.keys(state.custom).length === 0) return base;
  const hit = mergedLibraries.get(state.custom);
  if (hit && hit.levelId === state.levelId) return hit.lib;
  const lib = { ...base, ...state.custom };
  mergedLibraries.set(state.custom, { levelId: state.levelId, lib });
  return lib;
}

export function isClocked(levelId: LogicLevelId): boolean {
  const mode = getLogicLevel(levelId).mode;
  return mode === 'sequential' || mode === 'sandbox';
}

export function defaultInputs(spec: LogicLevelSpec): Inputs {
  return Object.fromEntries(spec.inputPorts.map((p) => [p.id, 0]));
}

/** Inputs for every INPUT pin currently on the board (sandbox may add pins). */
function boardInputs(state: Pick<CircuitState, 'circuit' | 'inputs'>): Inputs {
  const out: Inputs = {};
  for (const n of state.circuit.nodes) if (n.type === 'INPUT') out[n.id] = state.inputs[n.id] ?? 0;
  return out;
}

const probeCache = new WeakMap<Circuit, { lib: ComponentLibrary; probe: CircuitProbe | null; error: string | null }>();

/** Compiled probe for this circuit (cached per immutable circuit object). */
export function probeOf(circuit: Circuit, lib: ComponentLibrary): { probe: CircuitProbe | null; error: string | null } {
  const hit = probeCache.get(circuit);
  if (hit && hit.lib === lib) return hit;
  let entry: { lib: ComponentLibrary; probe: CircuitProbe | null; error: string | null };
  try {
    entry = { lib, probe: createProbe(circuit, lib), error: null };
  } catch (e) {
    entry = { lib, probe: null, error: e instanceof Error ? e.message : String(e) };
  }
  probeCache.set(circuit, entry);
  return entry;
}

const snapCache = new WeakMap<CircuitState, ProbeSnapshot | null>();

/** Live values for the state's own inputs and register contents (null if the circuit is invalid). */
export function liveSnapshot(state: CircuitState): ProbeSnapshot | null {
  if (snapCache.has(state)) return snapCache.get(state)!;
  const { probe } = probeOf(state.circuit, fullLibrary(state));
  const snap = probe ? probe.evaluate(boardInputs(state), state.clock) : null;
  snapCache.set(state, snap);
  return snap;
}

/* ---------------- state creation & drafts ---------------- */

export interface CircuitDraftV3 {
  readonly v: 3;
  readonly circuit: Circuit;
  readonly custom?: ComponentLibrary;
  readonly inputs?: Inputs;
}

export function starterState(levelId: LogicLevelId): CircuitState {
  const spec = getLogicLevel(levelId);
  return {
    levelId,
    circuit: createCircuit(levelId),
    custom: {},
    inputs: defaultInputs(spec),
    clock: null,
    trace: [],
    selection: [],
    error: null,
    tick: 0,
    fresh: [],
    guess: null,
  };
}

export function createCircuitState(levelId: LogicLevelId, draft?: unknown): CircuitState {
  const base = starterState(levelId);
  const d = parseCircuitDraft(draft, levelId);
  if (!d) return base;
  return { ...base, circuit: d.circuit, custom: d.custom ?? {}, inputs: { ...base.inputs, ...(d.inputs ?? {}) } };
}

export function parseCircuitDraft(raw: unknown, levelId: LogicLevelId): CircuitDraftV3 | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 3 || !r.circuit || typeof r.circuit !== 'object') return null;
  const circuit = r.circuit as Circuit;
  if (circuit.levelId !== levelId) return null;
  const custom = r.custom && typeof r.custom === 'object' && !Array.isArray(r.custom) ? (r.custom as ComponentLibrary) : {};
  try {
    if (validateCircuit(circuit, { ...levelLibrary(levelId), ...custom }).length > 0) return null;
  } catch {
    return null;
  }
  const inputs: Inputs = {};
  if (r.inputs && typeof r.inputs === 'object') {
    for (const [k, v] of Object.entries(r.inputs as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 65536) inputs[k] = v;
    }
  }
  return { v: 3, circuit, custom, inputs };
}

export function serializeCircuitDraft(state: CircuitState): CircuitDraftV3 {
  return { v: 3, circuit: state.circuit, custom: state.custom, inputs: state.inputs };
}


/** L02 keeps its own nodes and definitions. A previous library is shared only if the merged circuit still validates. */
export function inheritL01(previous: unknown, current: unknown): unknown {
  const chips = parseCircuitDraft(previous, 'L01')?.custom;
  if (!chips || !Object.keys(chips).length) return current;
  const here = current == null ? serializeCircuitDraft(starterState('L02')) : parseCircuitDraft(current, 'L02');
  if (!here) return current;
  const merged = { ...here, custom: { ...chips, ...here.custom } };
  return parseCircuitDraft(merged, 'L02') ?? current;
}

/* ---------------- reducer ---------------- */

function commit(state: CircuitState, circuit: Circuit, custom: ComponentLibrary = state.custom, fresh: readonly string[] = []): CircuitState {
  const lib = custom === state.custom ? fullLibrary(state) : { ...levelLibrary(state.levelId), ...custom };
  const error = validateCircuit(circuit, lib)[0];
  if (error) return { ...state, error, fresh: [] };
  const alive = new Set(circuit.nodes.map((n) => n.id));
  return {
    ...state,
    circuit,
    custom,
    error: null,
    fresh,
    selection: state.selection.filter((id) => alive.has(id)),
  };
}

function bump(c: Circuit, nodes: CircuitNode[], wires: Wire[]): Circuit {
  return { ...c, revision: c.revision + 1, nodes, wires };
}

function pushFrame(state: CircuitState, snap: ProbeSnapshot, inputs: Inputs): WaveFrame[] {
  const frame: WaveFrame = { cycle: snap.state.cycle, inputs, outputs: snap.outputs };
  return [...state.trace, frame].slice(-TRACE_LIMIT);
}

/** Whether this lesson's question can be put to the board as it is now. */
export function canReveal(state: CircuitState): boolean {
  const exp = EXPERIMENTS[state.levelId];
  const { probe } = probeOf(state.circuit, fullLibrary(state));
  return Boolean(exp && probe && exp.read(runExperiment(probe, exp, state.inputs)) >= 0);
}

/** Runs the question on the player's own board, step by step through the ordinary actions. */
function reveal(state: CircuitState): CircuitState {
  const exp = EXPERIMENTS[state.levelId];
  if (!exp || !state.guess || !canReveal(state)) return state;
  const got = exp.read(runExperiment(probeOf(state.circuit, fullLibrary(state)).probe!, exp, state.inputs));
  let next: CircuitState = isClocked(state.levelId) ? { ...state, clock: null, trace: [] } : state;
  for (const step of exp.steps) {
    next = reduceCircuit(next, { type: 'setInputs', inputs: step.inputs });
    for (let i = 0; i < (step.ticks ?? 0); i += 1) next = reduceCircuit(next, { type: 'clock' });
  }
  return { ...next, guess: { choice: state.guess.choice, got, truth: referenceAnswer(state.levelId) } };
}

export function reduceCircuit(state: CircuitState, action: CircuitAction): CircuitState {
  const c = state.circuit;
  switch (action.type) {
    case 'reset': {
      const fresh = starterState(state.levelId);
      const custom = state.levelId === 'L02' ? Object.fromEntries(Object.entries(state.custom).filter(([, def]) => def.sourceLevel === 'L01')) : fresh.custom;
      return { ...fresh, custom, tick: state.tick };
    }
    case 'addNode': {
      if (c.nodes.some((n) => n.id === action.id)) return { ...state, error: '元件 ID 重复。' };
      const kind = action.kind;
      const bits = kind === 'ROM' ? 16 : kind === 'RAM' ? 8 : action.bits ?? 1;
      const node: CircuitNode =
        kind === 'COMPONENT'
          ? {
              id: action.id,
              type: 'COMPONENT',
              label: fullLibrary(state)[action.componentKey ?? '']?.name ?? '芯片',
              componentKey: action.componentKey,
              position: { ...action.position },
            }
          : {
              id: action.id,
              type: kind,
              label: kind,
              bits,
              position: { ...action.position },
              ...(kind === 'CONST' ? { value: action.value ?? 1 } : {}),
              ...(kind === 'ROM' ? { words: [] } : {}),
            };
      if (action.alias) (node as { alias?: string }).alias = action.alias;
      return commit(state, bump(c, [...c.nodes, node], c.wires), state.custom, [action.id]);
    }
    case 'moveNode': {
      const nodes = c.nodes.map((n) => (n.id === action.id ? { ...n, position: { ...action.position } } : n));
      return { ...state, circuit: { ...c, nodes }, fresh: [] };
    }
    case 'arrange': {
      const nodes = c.nodes.map((n) => (action.positions[n.id] ? { ...n, position: { ...action.positions[n.id] } } : n));
      return { ...state, circuit: { ...c, nodes }, fresh: [] };
    }
    case 'connect': {
      if (c.wires.some((w) => w.id === action.id)) return { ...state, error: '导线 ID 重复。' };
      const { id, source, sourceHandle, target, targetHandle } = action;
      const lib = fullLibrary(state);
      const from = c.nodes.find((n) => n.id === source);
      const to = c.nodes.find((n) => n.id === target);
      if (!from || !to) return { ...state, error: '导线两端的元件不存在。' };
      const out = getPorts(from, lib).outputs.find((p) => p.id === sourceHandle);
      const inp = getPorts(to, lib).inputs.find((p) => p.id === targetHandle);
      if (!out || !inp) return { ...state, error: '导线要从输出端口连到输入端口。' };
      if (out.bits !== inp.bits) return { ...state, error: `位宽对不上：${out.bits} 位的输出不能接到 ${inp.bits} 位的输入。` };
      if (c.wires.some((w) => w.target === target && w.targetHandle === targetHandle)) {
        return { ...state, error: '这个输入已经接了一根线，先删掉旧线再接。' };
      }
      return commit(state, bump(c, c.nodes, [...c.wires, { id, source, sourceHandle, target, targetHandle }]));
    }
    case 'remove': {
      const fixed = createCircuit(state.levelId).nodes.map((n) => n.id);
      const sandbox = state.levelId === 'S-LOGIC';
      const drop = new Set(action.nodeIds.filter((id) => sandbox ? id !== 'program' : !fixed.includes(id)));
      const wires = new Set(action.wireIds);
      if (drop.size === 0 && wires.size === 0) return state;
      const next = bump(
        c,
        c.nodes.filter((n) => !drop.has(n.id)),
        c.wires.filter((w) => !wires.has(w.id) && !drop.has(w.source) && !drop.has(w.target))
      );
      return commit(state, next);
    }
    case 'setConst': {
      const nodes = c.nodes.map((n) => (n.id === action.id && n.type === 'CONST' ? { ...n, value: action.value } : n));
      return commit(state, bump(c, nodes, c.wires));
    }
    case 'setAlias': {
      const alias = action.alias.trim().slice(0, 60);
      const nodes = c.nodes.map((n) => (n.id === action.id ? { ...n, alias: alias || undefined } : n));
      return { ...state, circuit: { ...c, nodes } };
    }
    case 'setInput': {
      const node = c.nodes.find((n) => n.id === action.port && n.type === 'INPUT');
      if (!node) return state;
      const max = 2 ** (node.bits ?? 1) - 1;
      const value = Math.max(0, Math.min(max, Math.trunc(action.value)));
      return { ...state, inputs: { ...state.inputs, [action.port]: value } };
    }
    case 'setInputs': {
      let next = state;
      for (const [port, value] of Object.entries(action.inputs)) next = reduceCircuit(next, { type: 'setInput', port, value });
      return next;
    }
    case 'clock': {
      const { probe, error } = probeOf(c, fullLibrary(state));
      if (!probe) return { ...state, error: error ?? '电路还不能运行。' };
      const inputs = boardInputs(state);
      const snap = probe.evaluate(inputs, state.clock, true);
      return { ...state, clock: snap.state, trace: pushFrame(state, snap, inputs), tick: state.tick + 1, error: null };
    }
    case 'resetClock':
      return { ...state, clock: null, trace: [], tick: state.tick + 1 };
    case 'select': {
      const alive = new Set(c.nodes.map((n) => n.id));
      const ids = action.ids.filter((id) => alive.has(id));
      if (ids.length === state.selection.length && ids.every((id, i) => id === state.selection[i])) return state;
      return { ...state, selection: ids };
    }
    case 'package': {
      try {
        const res = packageSelection(c, fullLibrary(state), action);
        const custom = { ...state.custom, [action.key]: res.definition };
        const next = commit(state, res.circuit, custom, [action.instanceId]);
        return next.error ? next : { ...next, selection: [action.instanceId] };
      } catch (e) {
        return { ...state, error: e instanceof Error ? e.message : String(e) };
      }
    }
    case 'guess':
      return reveal({ ...state, guess: { choice: action.choice, got: null, truth: null } });
    case 'reveal':
      return state.guess && state.guess.got === null ? reveal(state) : state;
    case 'forgetGuess':
      return { ...state, guess: null };
    case 'dismissError':
      return { ...state, error: null };
    default:
      return state;
  }
}

/* ---------------- grading ---------------- */

export type LogicFocus =
  | { readonly kind: 'invalid'; readonly message: string }
  | {
      readonly kind: 'row';
      readonly inputs: Inputs;
      readonly expected: Readonly<Record<string, number>>;
      readonly actual: Readonly<Record<string, Signal>>;
      readonly mismatches: readonly string[];
      /** For clocked lessons: which stimulus sequence and step. */
      readonly scenarioId?: string;
      readonly stepIndex?: number;
    };

export function formatSignal(v: Signal | undefined, bits = 1): string {
  if (v === undefined) return '?';
  if (typeof v === 'string') return v.includes('X') && !/[01]/.test(v) ? 'X（没接上）' : v;
  return bits >= 8 ? `${v}` : String(v);
}

export function formatInputs(inputs: Inputs): string {
  return Object.entries(inputs)
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');
}

function describeRow(row: TestRow, spec: LogicLevelSpec): string {
  const wrong = row.mismatches
    .map((port) => {
      const bits = spec.outputPorts.find((p) => p.id === port)?.bits ?? 1;
      return `${port} 应为 ${row.expectedOutputs[port]}，实际 ${formatSignal(row.actualOutputs[port], bits)}`;
    })
    .join('；');
  const when = row.scenarioLabel !== undefined ? `「${row.scenarioLabel}」第 ${(row.stepIndex ?? 0) + 1} 步（${row.tick ? '时钟上升沿' : '不打时钟'}，${formatInputs(row.inputs)}）` : `输入 ${formatInputs(row.inputs)} 时`;
  return `${when}：${wrong}`;
}

const referenceSize = new Map<LogicLevelId, number>();

/** Element count of the lesson's scripted solution, set by each level for star rating. */
export function registerReferenceSize(levelId: LogicLevelId, count: number) {
  referenceSize.set(levelId, count);
}

export function partCount(circuit: Circuit): number {
  return circuit.nodes.filter((n) => n.type !== 'INPUT' && n.type !== 'OUTPUT' && n.id !== 'program').length;
}

/**
 * Real gate-level judge over the lesson's truth table / clocked sequences.
 * The judge (compiled evaluator cross-checked against DigitalJS) is loaded on demand so
 * digitaljs/jquery/jointjs stay out of the lesson chunk; the verdict is computed by the
 * very same `judge` on the very same inputs.
 */
export async function gradeCircuit(state: CircuitState): Promise<GradeResult> {
  const spec = getLogicLevel(state.levelId);
  const lib = fullLibrary(state);
  const { judge } = await import('../engine/simulator.ts');
  const result = judge(state.circuit, lib);
  const parts = partCount(state.circuit);
  const metrics = [
    { label: '元件', value: String(parts) },
    { label: '导线', value: String(state.circuit.wires.length) },
  ];
  if (spec.mode === 'sandbox') {
    return {
      passed: result.passed,
      summary: result.passed ? '电路合法，可以随意实验' : result.error ?? '电路有错误',
      checks: [{ label: '电路结构合法', passed: result.passed, detail: result.error }],
      metrics,
    };
  }
  if (result.error || result.rows.length === 0) {
    const message = result.error ?? '电路还不能运行。';
    return {
      passed: false,
      summary: `电路还不能判题：${message}`,
      checks: [{ label: '电路结构', passed: false, detail: message }],
      metrics,
      focus: { kind: 'invalid', message } satisfies LogicFocus,
    };
  }
  const passedRows = result.rows.filter((r) => r.passed).length;
  const checks = [];
  if (spec.mode === 'sequential') {
    for (const seq of testSequences(state.levelId)) {
      const rows = result.rows.filter((r) => r.scenarioId === seq.id);
      const bad = rows.find((r) => !r.passed);
      checks.push({ label: seq.label, passed: !bad, detail: bad ? describeRow(bad, spec) : `${rows.length} 步全部对上` });
    }
  } else {
    for (const port of spec.outputPorts) {
      const bad = result.rows.find((r) => r.mismatches.includes(port.id));
      checks.push({
        label: `输出 ${port.id}`,
        passed: !bad,
        detail: bad ? describeRow({ ...bad, mismatches: [port.id] }, spec) : `${result.rows.length} 组输入全部正确`,
      });
    }
  }
  const failure = result.failure;
  let stars: number | undefined;
  if (result.passed) {
    const ref = referenceSize.get(state.levelId);
    stars = ref === undefined ? 3 : parts <= ref ? 3 : parts <= Math.ceil(ref * 1.5) ? 2 : 1;
  }
  const unit = spec.mode === 'sequential' ? '步' : '组输入';
  return {
    passed: result.passed,
    summary: result.passed ? `全部 ${result.rows.length} ${unit}都对上了` : `对上 ${passedRows} / ${result.rows.length} ${unit}，第一处错误：${describeRow(failure!, spec)}`,
    checks,
    stars,
    metrics: [...metrics, { label: spec.mode === 'sequential' ? '时序步' : '测试输入', value: String(result.rows.length) }],
    focus: failure
      ? ({
          kind: 'row',
          inputs: failure.inputs,
          expected: failure.expectedOutputs,
          actual: failure.actualOutputs,
          mismatches: failure.mismatches,
          scenarioId: failure.scenarioId,
          stepIndex: failure.stepIndex,
        } satisfies LogicFocus)
      : undefined,
  };
}

/** Snapshot that reproduces the first counterexample of a failed grade (for scene / editor). */
export function focusSnapshot(state: CircuitState, focus: LogicFocus | undefined): ProbeSnapshot | null {
  if (!focus || focus.kind !== 'row') return null;
  const lib = fullLibrary(state);
  if (focus.scenarioId !== undefined && focus.stepIndex !== undefined) {
    const seq = testSequences(state.levelId).find((s) => s.id === focus.scenarioId);
    if (!seq) return null;
    const program = seq.program;
    const circuit = program
      ? { ...state.circuit, nodes: state.circuit.nodes.map((n) => (n.id === 'program' ? { ...n, words: [...program] } : n)) }
      : state.circuit;
    return probeOf(circuit, lib).probe?.replay(seq.steps, focus.stepIndex) ?? null;
  }
  return probeOf(state.circuit, lib).probe?.evaluate(focus.inputs, null) ?? null;
}

/** Wires that feed a set of OUTPUT pins (backwards cone over the top-level graph). */
export function feedingCone(circuit: Circuit, outputIds: readonly string[]): Set<string> {
  const cone = new Set<string>();
  const seen = new Set<string>();
  const stack = [...outputIds];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const w of circuit.wires) {
      if (w.target === id) {
        cone.add(w.id);
        stack.push(w.source);
      }
    }
  }
  return cone;
}
