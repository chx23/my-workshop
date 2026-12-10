export type GateType =
  | 'NAND'
  | 'NOT'
  | 'AND'
  | 'OR'
  | 'XOR'
  | 'XNOR'
  | 'CONST'
  | 'SPLIT'
  | 'JOIN'
  | 'DFF'
  | 'ROM'
  | 'RAM';

export type NodeType = 'INPUT' | 'OUTPUT' | GateType | 'COMPONENT';

export type LogicLevelId =
  | 'L01'
  | 'L02'
  | 'L03'
  | 'L04'
  | 'L05'
  | 'L06'
  | 'L07'
  | 'L08'
  | 'L09'
  | 'L10'
  | 'L11'
  | 'L12'
  | 'L13'
  | 'L14'
  | 'S-LOGIC';

export type Inputs = Record<string, number>;
export type Outputs = Record<string, number>;
export type Signal = number | string;

export interface Port {
  id: string;
  label: string;
  bits: number;
}

export interface CircuitNode {
  id: string;
  type: NodeType;
  label: string;
  alias?: string;
  position: { x: number; y: number };
  bits?: number;
  value?: number;
  componentKey?: string;
  words?: number[];
  programSource?: string;
}

export interface Wire {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

export interface CircuitGraph {
  nodes: CircuitNode[];
  wires: Wire[];
}

export interface Circuit extends CircuitGraph {
  levelId: LogicLevelId;
  revision: number;
}

export interface ComponentDefinition {
  id: string;
  version: number;
  name: string;
  inputs: Port[];
  outputs: Port[];
  graph: CircuitGraph;
  dependencies: string[];
  sourceLevel?: LogicLevelId;
  deleted?: true;
}

export type ComponentLibrary = Record<string, ComponentDefinition>;

export interface RuntimeState {
  registers: Record<string, Signal>;
  cycle: number;
  memories?: Record<string, Signal[]>;
}

export interface SimulationStep {
  inputs: Inputs;
  tick: boolean;
}

export interface TemporalStep extends SimulationStep {
  expectedOutputs: Outputs;
}

export interface TestSequence {
  id: string;
  label: string;
  steps: TemporalStep[];
  program?: number[];
}

export interface SimulationFrame {
  cycle: number;
  inputs: Inputs;
  outputs: Record<string, Signal>;
  tick: boolean;
}

export interface ProgramRunState {
  caseId: string;
  outputs: Signal[];
  instructions: number;
  memory: Signal[];
  stopReason?: 'halt' | 'fault' | 'breakpoint' | 'budget' | 'paused';
}

export interface Simulation {
  values: Record<string, Signal>;
  portValues: Record<string, Signal>;
  wires: Record<string, Signal>;
  state?: RuntimeState;
  trace?: SimulationFrame[];
  activeProgram?: number[];
  program?: ProgramRunState;
}

export interface TestRow {
  inputs: Inputs;
  expected: number;
  actual: Signal;
  passed: boolean;
  expectedOutputs: Outputs;
  actualOutputs: Record<string, Signal>;
  mismatches: string[];
  scenarioId?: string;
  scenarioLabel?: string;
  stepIndex?: number;
  cycle?: number;
  tick?: boolean;
  program?: {
    expectedOutput: number[];
    actualOutput: Signal[];
    reason: string;
  };
}

export interface TestResult {
  revision: number;
  passed: boolean;
  rows: TestRow[];
  failure?: TestRow;
  error?: string;
}

/** Explicit Worker lifecycle state (zero silent hang or fake pass). */
export type WorkerStatus = 'idle' | 'loading' | 'compiling' | 'judging' | 'error';

export interface WorkerHealthState {
  status: WorkerStatus;
  message: string;
  lastError?: string;
  updatedAt: number;
}

/** P1 Persistent Diagnostics types */
export interface BitWidthRejection {
  id: string;
  timestamp: number;
  sourceNodeId: string;
  sourceLabel: string;
  sourceHandle: string;
  sourceBits: number;
  targetNodeId: string;
  targetLabel: string;
  targetHandle: string;
  targetBits: number;
  reason: string;
}

export interface UnconnectedInputPort {
  nodeId: string;
  nodeLabel: string;
  nodeType: NodeType;
  portId: string;
  portLabel: string;
  bits: number;
}

export interface CircuitDiagnostics {
  unconnectedInputs: UnconnectedInputPort[];
  rejectedConnections: BitWidthRejection[];
  validationErrors: string[];
}
