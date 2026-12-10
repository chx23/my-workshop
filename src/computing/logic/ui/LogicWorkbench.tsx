import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Cpu,
  Crosshair,
  FileCode2,
  GitBranch,
  HelpCircle,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Package,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  StepForward,
  Trash2,
  Undo2,
  UnfoldHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  sleepAbortable,
  streamLines,
  useAutoSolveRunner,
  type AutoSolveStep,
  type AutoSolveStepRuntime,
} from '../../../platform/autoSolve.ts';
import { CourseContrastCard } from '../../../platform/components/CourseContrastCard.tsx';
import {
  LessonActionHeader,
  type SubmissionBannerState,
} from '../../../platform/components/LessonActionHeader.tsx';
import { LessonRail } from '../../../platform/components/LessonRail.tsx';
import { WorkbenchLayout } from '../../../platform/components/WorkbenchLayout.tsx';
import type {
  CompletionOrigin,
  TrackWorkbenchProps,
} from '../../../platform/contracts.ts';
import { instructionLabel } from '../../../worlds/logic/engine/architectureSpec.ts';
import { assemble, formatProgramHex, parseProgramHex } from '../../../worlds/logic/engine/assembler.ts';
import { buildLogicAutoSolvePlan } from '../../../worlds/logic/levels/autoSolvePlan.ts';
import { encapsulateSelection, expandComponent } from '../../../worlds/logic/engine/components.ts';
import type {
  BitWidthRejection,
  Circuit,
  ComponentLibrary,
  GateType,
  Inputs,
  LogicLevelId,
  TestResult,
  WorkerStatus,
} from '../../../worlds/logic/engine/contracts.ts';
import {
  analyzeCircuitDiagnostics,
  attemptConnection,
  recordBitWidthRejection,
} from '../../../worlds/logic/engine/diagnostics.ts';
import { autoLayoutCircuit, estimateNodeSize } from '../../../worlds/logic/engine/layout.ts';
import {
  addComponent,
  addGate,
  addSandboxPort,
  createCircuit,
  getPorts,
  removeSelection,
  setNodeAlias,
  setNodeConstValue,
  validateCircuit,
} from '../../../worlds/logic/engine/model.ts';
import { backgroundJudgeTask, useSimulation } from '../../../worlds/logic/runtime/workerClient.ts';
import {
  getLogicLevel,
  isLogicLevelId,
  isProgrammingLevel,
  isSandboxLevel,
  L14_REFERENCE_ASSEMBLY,
  LOGIC_LEVEL_SPECS,
  testInputs,
  testSequences,
} from '../../../worlds/logic/levels/catalog.ts';
import { referenceCircuit, teachingLibrary } from '../../../worlds/logic/levels/referenceCircuits.ts';
import { CircuitNodeView, type FlowNode } from './CircuitNode.tsx';
import { DiagnosticsPanel } from './DiagnosticsPanel.tsx';
import { ProgrammingEditorPanel } from './ProgrammingEditorPanel.tsx';
import { TimingWaveform } from './TimingWaveform.tsx';
import { WireEdge, type FlowEdge } from './WireEdge.tsx';
import './logic.css';

const DRAFT_KEY = 'logic:workspace:v1';
const NODE_TYPES = { circuit: CircuitNodeView };
const EDGE_TYPES = { wire: WireEdge };
const EMPTY_STRING_SET: ReadonlySet<string> = new Set<string>();
const DEFAULT_L14_STUB =
  '; 编写 8 位门级 CPU 汇编：读 RAM[240] → 备份 RAM[242] → 倒数输出 → HLT\n';

type LogicSolvedBy = CompletionOrigin;

interface PersistedLogicDraft {
  circuits?: Partial<Record<LogicLevelId, Circuit>>;
  customLibrary?: ComponentLibrary;
  l14Source?: string;
  solvedBy?: Partial<Record<LogicLevelId, LogicSolvedBy>>;
  /** Legacy provenance fields preserved for backwards compatibility */
  demoLoaded?: Partial<Record<LogicLevelId, boolean>>;
  loadedFromDemo?: boolean | Partial<Record<LogicLevelId, boolean>>;
}

function defaultInputsFor(levelId: LogicLevelId): Inputs {
  const level = getLogicLevel(levelId);
  if (levelId === 'L14') return { E: 1, R: 0 };
  return Object.fromEntries(level.inputPorts.map((p) => [p.id, 0]));
}

function initialCircuitsMap(
  saved?: Partial<Record<LogicLevelId, Circuit>>
): Record<LogicLevelId, Circuit> {
  const map = {} as Record<LogicLevelId, Circuit>;
  for (const spec of LOGIC_LEVEL_SPECS) {
    const candidate = saved?.[spec.id];
    if (
      candidate &&
      candidate.levelId === spec.id &&
      Array.isArray(candidate.nodes) &&
      Array.isArray(candidate.wires)
    ) {
      map[spec.id] = candidate;
    } else {
      map[spec.id] = createCircuit(spec.id);
    }
  }
  return map;
}

function isSolvedByValue(value: unknown): value is LogicSolvedBy {
  return value === 'user' || value === 'auto' || value === 'demo';
}

function parseDraft(raw: unknown): PersistedLogicDraft {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const circuits =
    obj.circuits && typeof obj.circuits === 'object' && !Array.isArray(obj.circuits)
      ? (obj.circuits as Partial<Record<LogicLevelId, Circuit>>)
      : undefined;
  const customLibrary =
    obj.customLibrary && typeof obj.customLibrary === 'object' && !Array.isArray(obj.customLibrary)
      ? (obj.customLibrary as ComponentLibrary)
      : undefined;
  const l14Source = typeof obj.l14Source === 'string' ? obj.l14Source : undefined;

  const solvedBy: Partial<Record<LogicLevelId, LogicSolvedBy>> = {};
  if (obj.solvedBy && typeof obj.solvedBy === 'object' && !Array.isArray(obj.solvedBy)) {
    for (const [key, val] of Object.entries(obj.solvedBy as Record<string, unknown>)) {
      if (isLogicLevelId(key) && isSolvedByValue(val)) {
        solvedBy[key] = val;
      }
    }
  }

  // Backwards compatibility: hydrate legacy demoLoaded / loadedFromDemo flags into solvedBy
  if (obj.demoLoaded && typeof obj.demoLoaded === 'object' && !Array.isArray(obj.demoLoaded)) {
    for (const [key, val] of Object.entries(obj.demoLoaded as Record<string, unknown>)) {
      if (isLogicLevelId(key) && val === true && !solvedBy[key]) {
        solvedBy[key] = 'demo';
      }
    }
  }

  if (obj.loadedFromDemo === true && circuits) {
    for (const key of Object.keys(circuits)) {
      if (isLogicLevelId(key) && !solvedBy[key]) {
        solvedBy[key] = 'demo';
      }
    }
  } else if (
    obj.loadedFromDemo &&
    typeof obj.loadedFromDemo === 'object' &&
    !Array.isArray(obj.loadedFromDemo)
  ) {
    for (const [key, val] of Object.entries(obj.loadedFromDemo as Record<string, unknown>)) {
      if (isLogicLevelId(key) && val === true && !solvedBy[key]) {
        solvedBy[key] = 'demo';
      }
    }
  }

  return {
    circuits,
    customLibrary,
    l14Source,
    solvedBy,
  };
}

function buildDraftPayload(
  circuits: Record<LogicLevelId, Circuit>,
  customLibrary: ComponentLibrary,
  l14Source: string,
  solvedBy: Partial<Record<LogicLevelId, LogicSolvedBy>>
): PersistedLogicDraft {
  const demoLoaded: Partial<Record<LogicLevelId, boolean>> = {};
  for (const [key, origin] of Object.entries(solvedBy)) {
    if (isLogicLevelId(key) && origin === 'demo') {
      demoLoaded[key] = true;
    }
  }
  return {
    circuits,
    customLibrary,
    l14Source,
    solvedBy,
    demoLoaded,
  };
}

function computeProofHash(circuit: Circuit): string {
  const raw = JSON.stringify({
    levelId: circuit.levelId,
    nodes: circuit.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      bits: n.bits,
      componentKey: n.componentKey,
      words: n.words,
      value: n.value,
    })),
    wires: circuit.wires.map((w) => [w.source, w.sourceHandle, w.target, w.targetHandle]),
  });
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `logic-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

const WORKER_STATUS_LABEL: Record<WorkerStatus, string> = {
  idle: 'Worker 就绪',
  loading: 'Worker 启动中',
  compiling: '编译仿真中',
  judging: '真门级判题中',
  error: 'Worker 故障',
};

function LogicWorkbenchInner({
  lessons,
  activeLessonId,
  onSelectLesson,
  unlockMode,
  completions,
  onCompleteLesson,
  getDraft,
  onSaveDraft,
  onNavigateStage,
}: TrackWorkbenchProps) {
  const levelId: LogicLevelId = isLogicLevelId(activeLessonId) ? activeLessonId : 'L01';
  const level = getLogicLevel(levelId);
  const activeLessonMeta = useMemo(
    () => lessons.find((item) => item.id === levelId) ?? lessons[0],
    [lessons, levelId]
  );
  const isProgram = isProgrammingLevel(levelId);
  const isSandbox = isSandboxLevel(levelId);
  const isTemporal = level.mode === 'sequential' || isProgram;

  const baseTeachingLib = useMemo(() => teachingLibrary(), []);
  const initialDraft = useMemo(() => parseDraft(getDraft(DRAFT_KEY)), [getDraft]);

  const [circuits, setCircuits] = useState<Record<LogicLevelId, Circuit>>(() =>
    initialCircuitsMap(initialDraft.circuits)
  );
  const [customLibrary, setCustomLibrary] = useState<ComponentLibrary>(
    () => initialDraft.customLibrary ?? {}
  );
  const [solvedBy, setSolvedBy] = useState<Partial<Record<LogicLevelId, LogicSolvedBy>>>(
    () => initialDraft.solvedBy ?? {}
  );
  const [l14Source, setL14Source] = useState<string>(
    () => initialDraft.l14Source ?? DEFAULT_L14_STUB
  );
  const [l14AsmError, setL14AsmError] = useState('');
  const [l14ViewMode, setL14ViewMode] = useState<'editor' | 'circuit'>('editor');
  const [l14StreamingLine, setL14StreamingLine] = useState(0);
  const [breakpoints, setBreakpoints] = useState<number[]>([]);

  const [inputsByLevel, setInputsByLevel] = useState<Record<LogicLevelId, Inputs>>(() => {
    const map = {} as Record<LogicLevelId, Inputs>;
    for (const spec of LOGIC_LEVEL_SPECS) map[spec.id] = defaultInputsFor(spec.id);
    return map;
  });

  const [history, setHistory] = useState<
    Partial<Record<LogicLevelId, { past: Circuit[]; future: Circuit[] }>>
  >({});
  const [selection, setSelection] = useState<{ nodes: string[]; wires: string[] }>({
    nodes: [],
    wires: [],
  });
  const [measuredByNode, setMeasuredByNode] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [pendingPort, setPendingPort] = useState<{ id: string; handle: string } | null>(null);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [rejectedByLevel, setRejectedByLevel] = useState<
    Partial<Record<LogicLevelId, BitWidthRejection[]>>
  >({});

  const [paletteTab, setPaletteTab] = useState<'gates' | 'teaching' | 'custom'>('gates');
  const [busBits, setBusBits] = useState<number>(4);
  const [bottomTab, setBottomTab] = useState<'cases' | 'waveform'>('cases');
  const [dockSize, setDockSize] = useState<'normal' | 'expanded' | 'collapsed'>('normal');
  const [rightTab, setRightTab] = useState<'diagnostics' | 'contrast' | 'hints'>(() =>
    getLogicLevel(levelId).courseContrast ? 'contrast' : 'diagnostics'
  );
  const [page, setPage] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fitEpoch, setFitEpoch] = useState(0);
  const [notice, setNotice] = useState<{
    kind: 'info' | 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [submissionBanner, setSubmissionBanner] = useState<SubmissionBannerState | null>(null);
  const [hintsShown, setHintsShown] = useState<Partial<Record<LogicLevelId, number>>>({});
  const [judgeResult, setJudgeResult] = useState<TestResult | null>(null);
  const [judgeStatus, setJudgeStatus] = useState<'idle' | 'judging' | 'error'>('idle');
  const [judgeError, setJudgeError] = useState('');
  const [packageModalOpen, setPackageModalOpen] = useState(false);
  const [packageName, setPackageName] = useState('');
  const [romModalOpen, setRomModalOpen] = useState(false);
  const [romDraftText, setRomDraftText] = useState('');
  const [romModalError, setRomModalError] = useState('');

  // Smooth Auto-Solve visual state
  const autoSolve = useAutoSolveRunner([levelId]);
  const [simPaused, setSimPaused] = useState(false);
  const [appearingNodeIds, setAppearingNodeIds] = useState<ReadonlySet<string>>(EMPTY_STRING_SET);
  const [appearingWireIds, setAppearingWireIds] = useState<ReadonlySet<string>>(EMPTY_STRING_SET);

  const judgeAbortRef = useRef<AbortController | null>(null);
  const dragSnapshotRef = useRef<Circuit | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fitTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const flow = useReactFlow<FlowNode, FlowEdge>();

  const circuit = circuits[levelId];
  const inputs = inputsByLevel[levelId];
  const fullLibrary = useMemo(
    () => ({ ...baseTeachingLib, ...customLibrary }),
    [baseTeachingLib, customLibrary]
  );
  const levelHistory = history[levelId] ?? { past: [], future: [] };
  const activeRejections = rejectedByLevel[levelId] ?? [];

  // Live Worker Simulation (paused briefly while Auto-Solve places batches to keep 60fps smooth)
  const simulation = useSimulation(circuit, inputs, fullLibrary, fitEpoch, simPaused);

  // Refs to latest mutable state/controllers for async Auto-Solve callbacks
  const simulationRef = useRef(simulation);
  simulationRef.current = simulation;
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const latestStateRef = useRef({
    circuits,
    customLibrary,
    l14Source,
    solvedBy,
  });
  latestStateRef.current = { circuits, customLibrary, l14Source, solvedBy };

  const clearScheduledFits = useCallback(() => {
    for (const timer of fitTimersRef.current) {
      clearTimeout(timer);
    }
    fitTimersRef.current.clear();
  }, []);

  const scheduleFitView = useCallback((delayMs = 60, padding = 0.22, duration = 220) => {
    const timer = setTimeout(() => {
      fitTimersRef.current.delete(timer);
      void flowRef.current.fitView({ padding, duration });
    }, delayMs);
    fitTimersRef.current.add(timer);
  }, []);

  const effectiveWorkerStatus: WorkerStatus =
    judgeStatus === 'judging'
      ? 'judging'
      : judgeStatus === 'error' || simulation.status === 'error'
        ? 'error'
        : simulation.status;

  const effectiveWorkerError = judgeError || simulation.error;

  // Persistent Diagnostics
  const diagnostics = useMemo(
    () => analyzeCircuitDiagnostics(circuit, fullLibrary, activeRejections),
    [circuit, fullLibrary, activeRejections]
  );

  // Sync draft persistence (debounced)
  const firstMountRef = useRef(true);
  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      onSaveDraft(DRAFT_KEY, buildDraftPayload(circuits, customLibrary, l14Source, solvedBy));
    }, 450);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [circuits, customLibrary, l14Source, solvedBy, onSaveDraft]);

  // Reset transient UI state on level switch
  useEffect(() => {
    judgeAbortRef.current?.abort();
    clearScheduledFits();
    setSimPaused(false);
    setAppearingNodeIds(EMPTY_STRING_SET);
    setAppearingWireIds(EMPTY_STRING_SET);
    setL14StreamingLine(0);
    setJudgeStatus('idle');
    setJudgeError('');
    setJudgeResult(null);
    setSubmissionBanner(null);
    setNotice(null);
    setSelection({ nodes: [], wires: [] });
    setMeasuredByNode({});
    setPendingPort(null);
    setFocusedNodeId(null);
    setPlaying(false);
    setPage(0);
    setBottomTab(level.mode === 'sequential' ? 'waveform' : 'cases');
    setDockSize('normal');
    setRightTab(level.courseContrast ? 'contrast' : 'diagnostics');
    setFitEpoch((n) => n + 1);
    const maxPortBits = Math.max(1, ...level.inputPorts.map((p) => p.bits));
    setBusBits(maxPortBits >= 8 ? 8 : maxPortBits >= 4 ? 4 : 1);
  }, [levelId, level.mode, level.inputPorts, level.courseContrast, clearScheduledFits]);

  // Cleanup on unmount
  useEffect(
    () => () => {
      judgeAbortRef.current?.abort();
      clearScheduledFits();
    },
    [clearScheduledFits]
  );

  // Auto fitView when switching level or requesting fit
  useEffect(() => {
    if (isProgram && l14ViewMode === 'editor') return;
    scheduleFitView(80, 0.22, 200);
  }, [fitEpoch, levelId, isProgram, l14ViewMode, scheduleFitView]);

  // Stop auto-run on worker error or CPU stop reason
  useEffect(() => {
    if (effectiveWorkerError) setPlaying(false);
  }, [effectiveWorkerError]);

  useEffect(() => {
    if (isProgram && !simulation.pending && simulation.program?.stopReason) {
      setPlaying(false);
    }
  }, [isProgram, simulation.pending, simulation.program?.stopReason]);

  const abortAutoSolveForManualEdit = useCallback(() => {
    clearScheduledFits();
    autoSolve.markManualEdit();
    setSimPaused(false);
    setAppearingNodeIds(EMPTY_STRING_SET);
    setAppearingWireIds(EMPTY_STRING_SET);
    setL14StreamingLine(0);
  }, [autoSolve, clearScheduledFits]);

  const commitCircuit = useCallback(
    (next: Circuit, previous = circuit, markUserEdited = true) => {
      judgeAbortRef.current?.abort();
      setJudgeStatus('idle');
      setJudgeError('');
      setSubmissionBanner(null);
      if (markUserEdited) {
        abortAutoSolveForManualEdit();
      }
      setHistory((prev) => ({
        ...prev,
        [levelId]: {
          past: [...(prev[levelId]?.past ?? []), structuredClone(previous)].slice(-60),
          future: [],
        },
      }));
      setCircuits((prev) => ({ ...prev, [levelId]: next }));
      if (markUserEdited && !isProgram) {
        setSolvedBy((prev) =>
          prev[levelId] && prev[levelId] !== 'user' ? { ...prev, [levelId]: 'user' } : prev
        );
      }
      setPendingPort(null);
      setPlaying(false);
    },
    [circuit, levelId, isProgram, abortAutoSolveForManualEdit]
  );

  const handleUndo = useCallback(() => {
    const h = history[levelId];
    if (!h?.past.length) return;
    abortAutoSolveForManualEdit();
    const prev = structuredClone(h.past.at(-1)!);
    prev.revision = circuit.revision + 1;
    setCircuits((all) => ({ ...all, [levelId]: prev }));
    setHistory((all) => ({
      ...all,
      [levelId]: { past: h.past.slice(0, -1), future: [structuredClone(circuit), ...h.future] },
    }));
    setSolvedBy((all) => (all[levelId] && all[levelId] !== 'user' ? { ...all, [levelId]: 'user' } : all));
    setSubmissionBanner(null);
    setPendingPort(null);
  }, [history, levelId, circuit, abortAutoSolveForManualEdit]);

  const handleRedo = useCallback(() => {
    const h = history[levelId];
    if (!h?.future.length) return;
    abortAutoSolveForManualEdit();
    const next = structuredClone(h.future[0]);
    next.revision = circuit.revision + 1;
    setCircuits((all) => ({ ...all, [levelId]: next }));
    setHistory((all) => ({
      ...all,
      [levelId]: { past: [...h.past, structuredClone(circuit)], future: h.future.slice(1) },
    }));
    setSolvedBy((all) => (all[levelId] && all[levelId] !== 'user' ? { ...all, [levelId]: 'user' } : all));
    setSubmissionBanner(null);
    setPendingPort(null);
  }, [history, levelId, circuit, abortAutoSolveForManualEdit]);

  const findVacantPosition = useCallback(
    (width: number, height: number) => {
      const occupied = circuit.nodes.map((node) => {
        let ports = {
          inputs: [] as { id: string; label: string; bits: number }[],
          outputs: [] as { id: string; label: string; bits: number }[],
        };
        try {
          ports = getPorts(node, fullLibrary);
        } catch {
          // ignore
        }
        return { ...node.position, ...estimateNodeSize(node.type, ports) };
      });
      for (let i = 0; i < 200; i += 1) {
        const pos = { x: 290 + (i % 3) * 210, y: 70 + Math.floor(i / 3) * 160 };
        const collides = occupied.some(
          (r) =>
            pos.x < r.x + r.width + 18 &&
            pos.x + width + 18 > r.x &&
            pos.y < r.y + r.height + 18 &&
            pos.y + height + 18 > r.y
        );
        if (!collides) return pos;
      }
      return { x: 320, y: 420 };
    },
    [circuit.nodes, fullLibrary]
  );

  const handleAddGate = (type: GateType) => {
    if (isProgram) return;
    const bits =
      type === 'ROM'
        ? 16
        : type === 'RAM'
          ? 8
          : ['SPLIT', 'JOIN', 'CONST', 'DFF'].includes(type) || busBits > 1
            ? busBits
            : 1;
    const pos = findVacantPosition(
      ['DFF', 'ROM', 'RAM'].includes(type) ? 186 : 136,
      ['SPLIT', 'JOIN'].includes(type) ? Math.max(108, 48 + bits * 26) : 120
    );
    try {
      commitCircuit(addGate(circuit, type, pos, undefined, fullLibrary, bits));
      setNotice(null);
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
  };

  const handleAddComponent = (compKey: string) => {
    if (isProgram) return;
    const pos = findVacantPosition(186, 150);
    try {
      commitCircuit(addComponent(circuit, compKey, pos, fullLibrary));
      setNotice(null);
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
  };

  const handleAddSandboxPort = (direction: 'INPUT' | 'OUTPUT') => {
    if (!isSandbox) return;
    const pos = findVacantPosition(136, 108);
    try {
      const next = addSandboxPort(circuit, direction, busBits, pos, fullLibrary);
      commitCircuit(next);
      if (direction === 'INPUT') {
        const added = next.nodes.at(-1)!;
        setInputsByLevel((prev) => ({
          ...prev,
          [levelId]: { ...prev[levelId], [added.id]: 0 },
        }));
      }
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
  };

  const handleConnectAttempt = useCallback(
    (connection: Connection) => {
      if (isProgram || !connection.sourceHandle || !connection.targetHandle) return;
      const attempt = attemptConnection(
        circuit,
        connection.source,
        connection.sourceHandle,
        connection.target,
        connection.targetHandle,
        fullLibrary
      );
      if (attempt.ok) {
        commitCircuit(attempt.nextCircuit);
        setNotice(null);
      } else {
        if (attempt.bitWidthRejection) {
          setRejectedByLevel((prev) => ({
            ...prev,
            [levelId]: recordBitWidthRejection(prev[levelId] ?? [], attempt.bitWidthRejection!),
          }));
          setRightTab('diagnostics');
        }
        setNotice({ kind: 'error', text: attempt.error });
      }
    },
    [isProgram, circuit, fullLibrary, commitCircuit, levelId]
  );

  const handlePortClick = useCallback(
    (nodeId: string, handle: string, direction: 'input' | 'output') => {
      if (isProgram) return;
      if (direction === 'output') {
        setPendingPort((p) => (p?.id === nodeId && p.handle === handle ? null : { id: nodeId, handle }));
        return;
      }
      if (!pendingPort) {
        setNotice({ kind: 'info', text: '请先点击源节点的输出端口（右侧圆点），再点击目标输入端口。' });
        return;
      }
      handleConnectAttempt({
        source: pendingPort.id,
        sourceHandle: pendingPort.handle,
        target: nodeId,
        targetHandle: handle,
      });
      setPendingPort(null);
    },
    [isProgram, pendingPort, handleConnectAttempt]
  );

  const handleDeleteSelected = useCallback(() => {
    if (isProgram) return;
    const next = removeSelection(circuit, selection.nodes, selection.wires);
    if (next.nodes.length === circuit.nodes.length && next.wires.length === circuit.wires.length) {
      return;
    }
    commitCircuit(next);
    setSelection({ nodes: [], wires: [] });
  }, [isProgram, circuit, selection, commitCircuit]);

  // Keyboard shortcuts for canvas editing (Delete/Backspace, Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z)
  useEffect(() => {
    if (isProgram) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selection.nodes.length > 0 || selection.wires.length > 0) {
          event.preventDefault();
          handleDeleteSelected();
        }
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isProgram,
    selection.nodes.length,
    selection.wires.length,
    handleDeleteSelected,
    handleUndo,
    handleRedo,
  ]);

  const handleAutoLayout = async () => {
    if (autoSolve.status === 'running') {
      handleStopAutoSolve();
    }
    try {
      const arranged = await autoLayoutCircuit(circuit, fullLibrary);
      commitCircuit({ ...arranged, revision: circuit.revision + 1 }, circuit, false);
      setFitEpoch((n) => n + 1);
      setNotice({ kind: 'info', text: '已使用 ELK 自动整理电路布局。' });
    } catch (err) {
      setNotice({ kind: 'error', text: `自动布局失败：${(err as Error).message}` });
    }
  };

  const handleFocusNode = useCallback(
    (nodeId: string) => {
      setFocusedNodeId(nodeId);
      const target = circuit.nodes.find((n) => n.id === nodeId);
      if (target) {
        void flow.setCenter(target.position.x + 80, target.position.y + 60, {
          zoom: 1.15,
          duration: 240,
        });
      }
    },
    [circuit.nodes, flow]
  );

  const handleFocusSelection = () => {
    if (selection.nodes.length === 0) {
      void flow.fitView({ padding: 0.22, duration: 220 });
      return;
    }
    void flow.fitView({
      nodes: selection.nodes.map((id) => ({ id })),
      padding: 0.35,
      duration: 240,
    });
  };

  const handleStopAutoSolve = useCallback(() => {
    clearScheduledFits();
    const wasRunning = autoSolve.status === 'running';
    autoSolve.cancel();
    setSimPaused(false);
    setAppearingNodeIds(EMPTY_STRING_SET);
    setAppearingWireIds(EMPTY_STRING_SET);
    setL14StreamingLine(0);
    if (wasRunning) {
      const nextSolvedBy: Partial<Record<LogicLevelId, LogicSolvedBy>> = {
        ...latestStateRef.current.solvedBy,
        [levelId]: 'auto',
      };
      setSolvedBy(nextSolvedBy);
      onSaveDraft(
        DRAFT_KEY,
        buildDraftPayload(
          latestStateRef.current.circuits,
          latestStateRef.current.customLibrary,
          latestStateRef.current.l14Source,
          nextSolvedBy
        )
      );
    }
  }, [autoSolve, clearScheduledFits, levelId, onSaveDraft]);

  const handleStartAutoSolve = useCallback(() => {
    if (isSandbox) return;

    judgeAbortRef.current?.abort();
    clearScheduledFits();
    setJudgeStatus('idle');
    setJudgeError('');
    setJudgeResult(null);
    setSubmissionBanner(null);
    setNotice(null);
    setPlaying(false);
    setSelection({ nodes: [], wires: [] });
    setPendingPort(null);
    setFocusedNodeId(null);

    const plan = buildLogicAutoSolvePlan(levelId);
    const targetLevelId = levelId;
    const preAutoCircuit = latestStateRef.current.circuits[targetLevelId];
    setHistory((prev) => ({
      ...prev,
      [targetLevelId]: {
        past: [...(prev[targetLevelId]?.past ?? []), structuredClone(preAutoCircuit)].slice(-60),
        future: [],
      },
    }));
    // Mark provenance as 'auto' immediately when Auto-Solve begins mutating workspace
    // so stopping right after the last wire/line can never masquerade as origin='user'.
    const autoMarkedSolvedBy: Partial<Record<LogicLevelId, LogicSolvedBy>> = {
      ...latestStateRef.current.solvedBy,
      [targetLevelId]: 'auto',
    };
    setSolvedBy(autoMarkedSolvedBy);
    let revCursor = preAutoCircuit.revision;
    const placeStepIndices = plan.steps
      .map((s, idx) => (s.kind === 'place_nodes' ? idx : -1))
      .filter((idx) => idx >= 0);
    const lastPlaceStepIdx = placeStepIndices.at(-1) ?? -1;
    const wireStepIndices = plan.steps
      .map((s, idx) => (s.kind === 'connect_wires' ? idx : -1))
      .filter((idx) => idx >= 0);
    const lastWireStepIdx = wireStepIndices.at(-1) ?? -1;

    const pauseAwareSleep = async (
      ms: number,
      signal: AbortSignal,
      runtime?: AutoSolveStepRuntime
    ) => {
      if (signal.aborted || ms <= 0) return;
      if (runtime) {
        await runtime.sleep(ms);
      } else {
        await sleepAbortable(ms, signal);
      }
    };

    if (plan.mode === 'program') {
      setL14ViewMode('editor');
      setSimPaused(false);

      const runnerSteps: AutoSolveStep[] = plan.steps.map((planStep) => ({
        label: planStep.label,
        durationMs: planStep.durationMs,
        run: async (signal: AbortSignal, runtime?: AutoSolveStepRuntime) => {
          await runtime?.waitWhilePaused();
          if (signal.aborted) return;

          if (planStep.kind === 'prepare') {
            revCursor += 1;
            const nextCircuit: Circuit = { ...structuredClone(planStep.circuit), revision: revCursor };
            setL14Source('');
            setL14AsmError('');
            setL14StreamingLine(0);
            setCircuits((prev) => ({ ...prev, [targetLevelId]: nextCircuit }));
            await pauseAwareSleep(planStep.durationMs, signal, runtime);
            return;
          }

          if (planStep.kind === 'stream_assembly') {
            const targetLines = planStep.assemblyLines ?? [];
            const onUpdate = (text: string, activeLine: number) => {
              if (signal.aborted) return;
              setL14Source(text);
              setL14StreamingLine(activeLine);
              if (activeLine === targetLines.length) {
                onSaveDraft(
                  DRAFT_KEY,
                  buildDraftPayload(
                    latestStateRef.current.circuits,
                    latestStateRef.current.customLibrary,
                    text,
                    { ...latestStateRef.current.solvedBy, [targetLevelId]: 'auto' }
                  )
                );
              }
            };
            if (runtime) {
              await runtime.streamLines(targetLines, planStep.durationMs, onUpdate);
            } else {
              await streamLines(targetLines, planStep.durationMs, onUpdate, signal);
            }
            return;
          }

          if (planStep.kind === 'assemble_rom') {
            revCursor += 1;
            const finalSource = plan.finalAssemblySource ?? L14_REFERENCE_ASSEMBLY;
            const nextCircuit: Circuit = { ...structuredClone(planStep.circuit), revision: revCursor };
            setL14Source(finalSource);
            setL14AsmError('');
            setL14StreamingLine(0);
            setCircuits((prev) => ({ ...prev, [targetLevelId]: nextCircuit }));
            setSolvedBy((prev) => ({ ...prev, [targetLevelId]: 'auto' }));
            const nextCircuits = { ...latestStateRef.current.circuits, [targetLevelId]: nextCircuit };
            const nextSolvedBy: Partial<Record<LogicLevelId, LogicSolvedBy>> = {
              ...latestStateRef.current.solvedBy,
              [targetLevelId]: 'auto',
            };
            onSaveDraft(
              DRAFT_KEY,
              buildDraftPayload(
                nextCircuits,
                latestStateRef.current.customLibrary,
                finalSource,
                nextSolvedBy
              )
            );
            await pauseAwareSleep(planStep.durationMs, signal, runtime);
            return;
          }

          if (planStep.kind === 'preview_program') {
            const instCount = Math.max(1, planStep.previewInstructionCount ?? 4);
            const settleMs = Math.min(400, Math.round(planStep.durationMs * 0.16));
            const perInstMs = Math.max(
              160,
              Math.round((planStep.durationMs - settleMs) / instCount)
            );
            await pauseAwareSleep(settleMs, signal, runtime);
            for (let k = 0; k < instCount; k += 1) {
              await runtime?.waitWhilePaused();
              if (signal.aborted) return;
              simulationRef.current.programStep(true);
              await pauseAwareSleep(perInstMs, signal, runtime);
            }
          }
        },
      }));

      autoSolve.start(runnerSteps);
      return;
    }

    // Circuit build plan (L01..L13): pause live worker during topological placement, then illuminate live!
    setSimPaused(true);

    const runnerSteps: AutoSolveStep[] = plan.steps.map((planStep, stepIdx) => ({
      label: planStep.label,
      durationMs: planStep.durationMs,
      run: async (signal: AbortSignal, runtime?: AutoSolveStepRuntime) => {
        await runtime?.waitWhilePaused();
        if (signal.aborted) return;
        revCursor += 1;
        const snapshot: Circuit = { ...structuredClone(planStep.circuit), revision: revCursor };

        if (planStep.kind === 'prepare') {
          setAppearingNodeIds(EMPTY_STRING_SET);
          setAppearingWireIds(EMPTY_STRING_SET);
          setCircuits((prev) => ({ ...prev, [targetLevelId]: snapshot }));
          scheduleFitView(40, 0.22, 220);
          await pauseAwareSleep(planStep.durationMs, signal, runtime);
          return;
        }

        if (planStep.kind === 'place_nodes') {
          setCircuits((prev) => ({ ...prev, [targetLevelId]: snapshot }));
          setAppearingNodeIds(new Set(planStep.appearingNodeIds));
          setAppearingWireIds(EMPTY_STRING_SET);
          if (stepIdx === lastPlaceStepIdx) {
            scheduleFitView(50, 0.2, 260);
          }
          await pauseAwareSleep(planStep.durationMs, signal, runtime);
          return;
        }

        if (planStep.kind === 'connect_wires') {
          setCircuits((prev) => ({ ...prev, [targetLevelId]: snapshot }));
          setAppearingNodeIds(EMPTY_STRING_SET);
          setAppearingWireIds(new Set(planStep.appearingWireIds));
          if (stepIdx === lastWireStepIdx) {
            onSaveDraft(
              DRAFT_KEY,
              buildDraftPayload(
                { ...latestStateRef.current.circuits, [targetLevelId]: snapshot },
                latestStateRef.current.customLibrary,
                latestStateRef.current.l14Source,
                { ...latestStateRef.current.solvedBy, [targetLevelId]: 'auto' }
              )
            );
          }
          await pauseAwareSleep(planStep.durationMs, signal, runtime);
          return;
        }

        if (planStep.kind === 'preview_circuit') {
          setAppearingNodeIds(EMPTY_STRING_SET);
          setAppearingWireIds(EMPTY_STRING_SET);
          setCircuits((prev) => ({ ...prev, [targetLevelId]: snapshot }));
          if (planStep.previewInputs) {
            setInputsByLevel((prev) => ({
              ...prev,
              [targetLevelId]: { ...prev[targetLevelId], ...planStep.previewInputs },
            }));
          }
          setSolvedBy((prev) => ({ ...prev, [targetLevelId]: 'auto' }));
          const nextCircuits = { ...latestStateRef.current.circuits, [targetLevelId]: snapshot };
          const nextSolvedBy: Partial<Record<LogicLevelId, LogicSolvedBy>> = {
            ...latestStateRef.current.solvedBy,
            [targetLevelId]: 'auto',
          };
          onSaveDraft(
            DRAFT_KEY,
            buildDraftPayload(
              nextCircuits,
              latestStateRef.current.customLibrary,
              latestStateRef.current.l14Source,
              nextSolvedBy
            )
          );
          setSimPaused(false);
          setFitEpoch((n) => n + 1);

          if (planStep.previewTick) {
            const tickCount = Math.max(1, planStep.previewTicks ?? 1);
            const settleMs = Math.min(280, Math.round(planStep.durationMs * 0.24));
            const betweenTicksMs = Math.max(
              180,
              Math.round((planStep.durationMs - settleMs) / tickCount)
            );
            await pauseAwareSleep(settleMs, signal, runtime);
            for (let t = 0; t < tickCount; t += 1) {
              await runtime?.waitWhilePaused();
              if (signal.aborted) return;
              simulationRef.current.tick();
              await pauseAwareSleep(betweenTicksMs, signal, runtime);
            }
            return;
          }

          if (planStep.previewFollowupInputs) {
            const firstHalf = Math.round(planStep.durationMs * 0.5);
            const secondHalf = Math.max(0, planStep.durationMs - firstHalf);
            await pauseAwareSleep(firstHalf, signal, runtime);
            await runtime?.waitWhilePaused();
            if (signal.aborted) return;
            setInputsByLevel((prev) => ({
              ...prev,
              [targetLevelId]: { ...prev[targetLevelId], ...planStep.previewFollowupInputs },
            }));
            await pauseAwareSleep(secondHalf, signal, runtime);
            return;
          }

          await pauseAwareSleep(planStep.durationMs, signal, runtime);
        }
      },
    }));

    autoSolve.start(runnerSteps);
  }, [isSandbox, levelId, autoSolve, onSaveDraft, clearScheduledFits, scheduleFitView]);

  const handleLoadSandboxExample = () => {
    if (!isSandbox) return;
    const starter = referenceCircuit('S-LOGIC');
    const next: Circuit = { ...starter, revision: circuit.revision + 1 };
    commitCircuit(next, circuit, false);
    setInputsByLevel((prev) => ({ ...prev, 'S-LOGIC': { A: 1, B: 0, BusA: 5 } }));
    setFitEpoch((n) => n + 1);
    setNotice({ kind: 'info', text: '已载入沙盒示例电路（1 位 XOR + 4 位 NOT 总线）。' });
  };

  const handleResetLevel = () => {
    clearScheduledFits();
    autoSolve.reset();
    setSimPaused(false);
    setAppearingNodeIds(EMPTY_STRING_SET);
    setAppearingWireIds(EMPTY_STRING_SET);
    setL14StreamingLine(0);

    const fresh = createCircuit(levelId);
    fresh.revision = circuit.revision + 1;
    const nextCircuits = { ...circuits, [levelId]: fresh };
    const nextSolvedBy: Partial<Record<LogicLevelId, LogicSolvedBy>> = {
      ...solvedBy,
      [levelId]: 'user',
    };
    const nextL14Source = levelId === 'L14' ? DEFAULT_L14_STUB : l14Source;

    commitCircuit(fresh, circuit, false);
    setSolvedBy(nextSolvedBy);
    setJudgeResult(null);
    setSubmissionBanner(null);
    setInputsByLevel((prev) => ({ ...prev, [levelId]: defaultInputsFor(levelId) }));
    if (levelId === 'L14') {
      setL14Source(nextL14Source);
      setL14AsmError('');
    }
    onSaveDraft(DRAFT_KEY, buildDraftPayload(nextCircuits, customLibrary, nextL14Source, nextSolvedBy));
    setFitEpoch((n) => n + 1);
    setNotice({ kind: 'info', text: `已重置 ${levelId} 至初始空白画布。` });
  };

  const handleJudge = async () => {
    if (isSandbox) {
      const errs = validateCircuit(circuit, fullLibrary);
      setSubmissionBanner(
        errs.length === 0
          ? {
              kind: 'pass',
              title: '沙盒电路结构校验通过',
              detail: '零组合环路，且全部连线位宽合法。',
              metrics: [`${circuit.nodes.length} 元件`, `${circuit.wires.length} 导线`],
            }
          : {
              kind: 'fail',
              title: '沙盒电路校验未通过',
              detail: errs[0],
            }
      );
      return;
    }

    let circuitToJudge = circuit;
    let effectiveOrigin: CompletionOrigin = solvedBy[levelId] ?? 'user';

    if (isProgram) {
      const currentRom = circuit.nodes.find((n) => n.id === 'program');
      if (currentRom && currentRom.programSource !== l14Source) {
        try {
          const assembled = assemble(l14Source);
          setL14AsmError('');
          circuitToJudge = {
            ...circuit,
            revision: circuit.revision + 1,
            nodes: circuit.nodes.map((n) =>
              n.id === 'program'
                ? { ...n, words: assembled.words, programSource: l14Source }
                : n
            ),
          };
          const refWords = assemble(L14_REFERENCE_ASSEMBLY).words;
          const sameAsRef =
            assembled.words.length === refWords.length &&
            assembled.words.every((w, i) => w === refWords[i]);
          effectiveOrigin = sameAsRef && solvedBy.L14 ? solvedBy.L14 : 'user';
          setSolvedBy((prev) => ({ ...prev, L14: effectiveOrigin }));
          commitCircuit(circuitToJudge, circuit, false);
        } catch (err) {
          const msg = (err as Error).message;
          setL14AsmError(msg);
          setSubmissionBanner({
            kind: 'fail',
            title: '汇编错误，无法提交判题',
            detail: msg,
          });
          return;
        }
      }
    }

    judgeAbortRef.current?.abort();
    const controller = new AbortController();
    judgeAbortRef.current = controller;
    setJudgeStatus('judging');
    setJudgeError('');
    setNotice(null);

    try {
      const result = await backgroundJudgeTask(circuitToJudge, fullLibrary, {
        signal: controller.signal,
        timeoutMs: 25000,
      });
      setJudgeResult(result);
      setJudgeStatus('idle');

      if (result.error) {
        setSubmissionBanner({
          kind: 'fail',
          title: `${levelId} 真门级判题未通过`,
          detail: result.error,
        });
        return;
      }

      const totalRows = result.rows.length;
      const passedRows = result.rows.filter((r) => r.passed).length;

      if (result.passed) {
        const originLabel =
          effectiveOrigin === 'auto'
            ? '自动通关'
            : effectiveOrigin === 'demo'
              ? '演示参考'
              : '独立通关';
        onCompleteLesson({
          lessonId: levelId,
          completedAt: new Date().toISOString(),
          origin: effectiveOrigin,
          hintsUsed: hintsShown[levelId] ?? 0,
          proofHash: computeProofHash(circuitToJudge),
          summary: `${totalRows}/${totalRows} 真门级验证通过（${originLabel}）`,
        });
        autoSolve.reset();
        const romWordsCount = circuitToJudge.nodes.find((n) => n.id === 'program')?.words?.length ?? 0;
        setSubmissionBanner({
          kind: 'pass',
          title: `${levelId} 真门级验证通过`,
          detail:
            effectiveOrigin === 'auto'
              ? '已通过真实门级仿真验证，记录为「自动通关」（不会覆盖独立通关证明）。'
              : effectiveOrigin === 'demo'
                ? '已通过真实门级仿真验证，记录为「演示参考」（不会覆盖独立通关证明）。'
                : '已通过真实门级仿真验证，已记录独立通关证明。',
          metrics: [
            `${passedRows}/${totalRows} 真门级验证通过`,
            isProgram
              ? `ROM ${romWordsCount} 字`
              : `${circuitToJudge.nodes.length} 元件 · ${circuitToJudge.wires.length} 导线`,
          ],
        });
      } else {
        const failInfo =
          result.failure?.program?.reason ??
          (result.failure?.mismatches.length
            ? `输出 ${result.failure.mismatches.join(', ')} 与期望不符`
            : '存在未通过的测试用例');
        setSubmissionBanner({
          kind: 'fail',
          title: `${levelId} 真门级判题未通过`,
          detail: failInfo,
          metrics: [`${passedRows}/${totalRows} 通过`, `${totalRows - passedRows} 项失败`],
        });
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      setJudgeStatus('error');
      setJudgeError(msg);
      setSubmissionBanner({
        kind: 'fail',
        title: '判题 Worker 异常',
        detail: msg,
      });
    }
  };

  const handleL14SourceChange = (nextSource: string) => {
    abortAutoSolveForManualEdit();
    setL14Source(nextSource);
    setL14AsmError('');
    setSubmissionBanner(null);
    setSolvedBy((prev) => (prev.L14 && prev.L14 !== 'user' ? { ...prev, L14: 'user' } : prev));
  };

  const handleAssembleL14 = () => {
    try {
      const assembled = assemble(l14Source);
      setL14AsmError('');
      const next: Circuit = {
        ...circuit,
        revision: circuit.revision + 1,
        nodes: circuit.nodes.map((n) =>
          n.id === 'program'
            ? { ...n, words: assembled.words, programSource: l14Source }
            : n
        ),
      };
      const refWords = assemble(L14_REFERENCE_ASSEMBLY).words;
      const sameAsRef =
        assembled.words.length === refWords.length &&
        assembled.words.every((w, i) => w === refWords[i]);
      setSolvedBy((prev) => ({
        ...prev,
        L14: sameAsRef && prev.L14 ? prev.L14 : 'user',
      }));
      commitCircuit(next, circuit, false);
      setNotice({
        kind: 'success',
        text: `汇编成功：共 ${assembled.words.length} 条 16 位机器字已写入真门级 CPU ROM。`,
      });
    } catch (err) {
      setL14AsmError((err as Error).message);
    }
  };

  const handlePackageSelection = () => {
    try {
      const res = encapsulateSelection(circuit, selection.nodes, packageName, fullLibrary);
      setCustomLibrary((prev) => ({ ...prev, [res.key]: res.definition }));
      commitCircuit(res.circuit);
      setPackageModalOpen(false);
      setPackageName('');
      setSelection({ nodes: [], wires: [] });
      setNotice({ kind: 'success', text: `已封装自定义组件「${res.definition.name}」。` });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
  };

  const handleExpandSelected = () => {
    if (selection.nodes.length !== 1) return;
    try {
      const expanded = expandComponent(circuit, selection.nodes[0], fullLibrary);
      commitCircuit(expanded);
      setSelection({ nodes: [], wires: [] });
      setNotice({ kind: 'info', text: '已展开所选组件为底层逻辑门网表。' });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
  };

  // Combinational / Sequential table rows
  const samples = useMemo(() => {
    if (level.mode === 'combinational') return testInputs(levelId);
    return [];
  }, [level.mode, levelId]);

  const sequences = useMemo(() => {
    if (level.mode === 'sequential') return testSequences(levelId);
    return [];
  }, [level.mode, levelId]);

  const sequenceSteps = useMemo(
    () =>
      sequences.flatMap((seq) => {
        let cycle = 0;
        return seq.steps.map((s, idx) => ({
          ...s,
          scenarioId: seq.id,
          scenarioLabel: seq.label,
          stepIndex: idx,
          cycle: (cycle += s.tick ? 1 : 0),
        }));
      }),
    [sequences]
  );

  // Auto-run timer for combinational / sequential / L14
  const stepForward = useCallback(() => {
    if (isProgram) {
      simulation.programRun(breakpoints, 45);
    } else if (isTemporal) {
      simulation.tick();
    } else if (samples.length > 0) {
      const idx = samples.findIndex((row) =>
        level.inputPorts.every((p) => (row[p.id] ?? 0) === (inputs[p.id] ?? 0))
      );
      const next = samples[(idx + 1) % samples.length];
      setInputsByLevel((prev) => ({ ...prev, [levelId]: { ...next } }));
    }
  }, [isProgram, isTemporal, simulation, breakpoints, samples, level.inputPorts, inputs, levelId]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () => {
        if (!simulation.pending && judgeStatus !== 'judging') stepForward();
      },
      isProgram ? 120 : 750
    );
    return () => clearInterval(timer);
  }, [playing, simulation.pending, judgeStatus, stepForward, isProgram]);

  // Input updates
  const handleToggleInput = useCallback(
    (id: string) => {
      setInputsByLevel((prev) => ({
        ...prev,
        [levelId]: { ...prev[levelId], [id]: prev[levelId][id] ? 0 : 1 },
      }));
    },
    [levelId]
  );

  const handleBusInput = useCallback(
    (id: string, value: number) => {
      setInputsByLevel((prev) => ({
        ...prev,
        [levelId]: { ...prev[levelId], [id]: value },
      }));
    },
    [levelId]
  );

  // Build React Flow nodes & edges
  const unconnectedByNode = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const item of diagnostics.unconnectedInputs) {
      map.set(item.nodeId, [...(map.get(item.nodeId) ?? []), item.portId]);
    }
    return map;
  }, [diagnostics.unconnectedInputs]);

  const failedOutputIds = useMemo(
    () =>
      new Set(
        judgeResult?.revision === circuit.revision && judgeResult.failure
          ? judgeResult.failure.mismatches
          : []
      ),
    [judgeResult, circuit.revision]
  );

  const liveSimValues = simPaused ? {} : simulation.values;
  const liveSimPortValues = simPaused ? {} : simulation.portValues;
  const liveSimWires = simPaused ? {} : simulation.wires;

  const flowNodes: FlowNode[] = useMemo(
    () =>
      circuit.nodes.map((node) => {
        let ports = {
          inputs: [] as { id: string; label: string; bits: number }[],
          outputs: [] as { id: string; label: string; bits: number }[],
        };
        try {
          ports = getPorts(node, fullLibrary);
        } catch {
          // missing dep
        }
        const portValues: Record<string, number | string> = {};
        const inputValues: Record<string, number | string> = {};
        for (const p of ports.outputs) {
          portValues[p.id] = liveSimPortValues[`${node.id}:${p.id}`] ?? 'X';
        }
        for (const p of ports.inputs) {
          inputValues[p.id] = liveSimPortValues[`${node.id}:${p.id}`] ?? 'X';
        }
        const value =
          node.type === 'INPUT' ? inputs[node.id] ?? 0 : liveSimValues[node.id] ?? 'X';
        const isFixed =
          !isSandbox && (node.type === 'INPUT' || node.type === 'OUTPUT' || node.id === 'program');
        const dimensions = estimateNodeSize(node.type, ports);
        const measured = measuredByNode[node.id];
        return {
          id: node.id,
          type: 'circuit',
          position: node.position,
          initialWidth: dimensions.width,
          initialHeight: dimensions.height,
          ...(measured ? { measured } : {}),
          selected: selection.nodes.includes(node.id),
          draggable: !isProgram,
          data: {
            kind: node.type,
            label: node.label,
            alias: node.alias,
            value,
            bits: node.bits ?? 1,
            ports,
            portValues,
            inputValues,
            unconnectedPortIds: unconnectedByNode.get(node.id) ?? [],
            pending: pendingPort ? `${pendingPort.id}:${pendingPort.handle}` : null,
            focused: focusedNodeId === node.id,
            failed: failedOutputIds.has(node.id),
            appearing: appearingNodeIds.has(node.id),
            readOnly: isProgram,
            fixed: isFixed,
            onToggle: handleToggleInput,
            onValue: handleBusInput,
            onPort: handlePortClick,
          },
        };
      }),
    [
      circuit.nodes,
      fullLibrary,
      liveSimPortValues,
      liveSimValues,
      inputs,
      isSandbox,
      selection.nodes,
      measuredByNode,
      isProgram,
      unconnectedByNode,
      pendingPort,
      focusedNodeId,
      failedOutputIds,
      appearingNodeIds,
      handleToggleInput,
      handleBusInput,
      handlePortClick,
    ]
  );

  const flowEdges: FlowEdge[] = useMemo(
    () =>
      circuit.wires.map((w) => {
        const src = circuit.nodes.find((n) => n.id === w.source);
        let bits = 1;
        if (src) {
          try {
            bits = getPorts(src, fullLibrary).outputs.find((p) => p.id === w.sourceHandle)?.bits ?? 1;
          } catch {
            // ignore
          }
        }
        return {
          id: w.id,
          type: 'wire',
          source: w.source,
          sourceHandle: w.sourceHandle,
          target: w.target,
          targetHandle: w.targetHandle,
          selected: selection.wires.includes(w.id),
          data: {
            value: liveSimWires[w.id] ?? 'X',
            failed: failedOutputIds.has(w.target),
            bits,
            appearing: appearingWireIds.has(w.id),
          },
        };
      }),
    [
      circuit.wires,
      circuit.nodes,
      fullLibrary,
      selection.wires,
      liveSimWires,
      failedOutputIds,
      appearingWireIds,
    ]
  );

  const handleNodesChange = useCallback(
    (changes: NodeChange<FlowNode>[]) => {
      let moved = false;
      const updated = circuit.nodes.map((node) => {
        const posChange = changes.find(
          (c) => c.type === 'position' && c.id === node.id && c.position
        );
        if (posChange && posChange.type === 'position' && posChange.position) {
          moved = true;
          return { ...node, position: posChange.position };
        }
        return node;
      });
      if (moved) {
        setCircuits((prev) => ({ ...prev, [levelId]: { ...prev[levelId], nodes: updated } }));
      }
      const dimChanges = changes.filter(
        (c): c is Extract<NodeChange<FlowNode>, { type: 'dimensions' }> =>
          c.type === 'dimensions' && Boolean(c.dimensions)
      );
      if (dimChanges.length > 0) {
        setMeasuredByNode((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const dc of dimChanges) {
            if (!dc.dimensions) continue;
            const w = dc.dimensions.width;
            const h = dc.dimensions.height;
            if (w > 0 && h > 0) {
              const cur = prev[dc.id];
              if (!cur || cur.width !== w || cur.height !== h) {
                next[dc.id] = { width: w, height: h };
                changed = true;
              }
            }
          }
          return changed ? next : prev;
        });
      }
      const selChanges = changes.filter((c) => c.type === 'select');
      if (selChanges.length > 0) {
        setSelection((prev) => {
          const nextSet = new Set(prev.nodes);
          for (const sc of selChanges) {
            if (sc.type === 'select') {
              if (sc.selected) nextSet.add(sc.id);
              else nextSet.delete(sc.id);
            }
          }
          return { ...prev, nodes: [...nextSet] };
        });
      }
    },
    [circuit.nodes, levelId]
  );

  const handleEdgesChange = useCallback((changes: EdgeChange<FlowEdge>[]) => {
    const selChanges = changes.filter((c) => c.type === 'select');
    if (selChanges.length > 0) {
      setSelection((prev) => {
        const nextSet = new Set(prev.wires);
        for (const sc of selChanges) {
          if (sc.type === 'select') {
            if (sc.selected) nextSet.add(sc.id);
            else nextSet.delete(sc.id);
          }
        }
        return { ...prev, wires: [...nextSet] };
      });
    }
  }, []);

  // Legal teaching components for current level
  const legalTeachingComponents = useMemo(() => {
    return Object.entries(baseTeachingLib).filter(([compKey]) => {
      try {
        const probe: Circuit = {
          ...createCircuit(levelId),
          nodes: [
            ...createCircuit(levelId).nodes,
            {
              id: '__probe__',
              type: 'COMPONENT',
              label: 'probe',
              componentKey: compKey,
              position: { x: 0, y: 0 },
            },
          ],
        };
        return validateCircuit(probe, baseTeachingLib).length === 0;
      } catch {
        return false;
      }
    });
  }, [baseTeachingLib, levelId]);

  const selectedNode =
    selection.nodes.length === 1
      ? circuit.nodes.find((n) => n.id === selection.nodes[0]) ?? null
      : null;

  const romNode = circuit.nodes.find((n) => n.type === 'ROM');

  // Pagination for truth table / sequence rows
  const totalTableRows = level.mode === 'combinational' ? samples.length : sequenceSteps.length;
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(totalTableRows / pageSize));
  const safePage = Math.min(page, totalPages - 1);

  const handleRetryWorker = () => {
    setJudgeStatus('idle');
    setJudgeError('');
    setNotice({ kind: 'info', text: '正在重启门级仿真 Worker...' });
    simulation.retryWorker();
  };

  // Left Rail extraContent: Gate/Component Palette (or L14 view switcher)
  const railExtraContent = !isProgram ? (
    <div className="lw-rail-palette" aria-label="门级元件库">
      <div className="lw-section-title">
        <span>元件库</span>
        <span className="cw-mono">{busBits}b</span>
      </div>

      <div className="lw-bit-strip" aria-label="元件位宽选择">
        {[1, 2, 4, 8, 16].map((bits) => (
          <button
            key={bits}
            type="button"
            className="lw-bit-btn"
            data-active={busBits === bits}
            onClick={() => setBusBits(bits)}
          >
            {bits}b
          </button>
        ))}
      </div>

      <div className="lw-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={paletteTab === 'gates'}
          className="lw-tab"
          data-active={paletteTab === 'gates'}
          onClick={() => setPaletteTab('gates')}
        >
          逻辑门
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={paletteTab === 'teaching'}
          className="lw-tab"
          data-active={paletteTab === 'teaching'}
          onClick={() => setPaletteTab('teaching')}
        >
          教学模块
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={paletteTab === 'custom'}
          className="lw-tab"
          data-active={paletteTab === 'custom'}
          onClick={() => setPaletteTab('custom')}
        >
          封装({Object.keys(customLibrary).length})
        </button>
      </div>

      {paletteTab === 'gates' ? (
        <>
          <div className="lw-palette-grid">
            {level.allowed.map((gate) => (
              <button
                key={gate}
                type="button"
                className="lw-palette-item"
                onClick={() => handleAddGate(gate)}
                title={`添加 ${gate} 元件`}
              >
                <Plus size={12} aria-hidden="true" />
                <span className="cw-mono">{gate}</span>
              </button>
            ))}
          </div>
          {isSandbox ? (
            <div style={{ display: 'flex', gap: 5, marginTop: 2 }}>
              <button
                type="button"
                className="lw-palette-item"
                style={{ flex: 1 }}
                onClick={() => handleAddSandboxPort('INPUT')}
              >
                <Plus size={12} aria-hidden="true" /> 输入({busBits}b)
              </button>
              <button
                type="button"
                className="lw-palette-item"
                style={{ flex: 1 }}
                onClick={() => handleAddSandboxPort('OUTPUT')}
              >
                <Plus size={12} aria-hidden="true" /> 输出({busBits}b)
              </button>
            </div>
          ) : null}
        </>
      ) : paletteTab === 'teaching' ? (
        <div className="lw-comp-list">
          {legalTeachingComponents.length === 0 ? (
            <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
              本关仅限使用基础门从零构造，暂无前置复用模块。
            </p>
          ) : (
            legalTeachingComponents.map(([compKey, def]) => (
              <button
                key={compKey}
                type="button"
                className="lw-palette-item"
                onClick={() => handleAddComponent(compKey)}
              >
                <Package size={13} aria-hidden="true" />
                <span>{def.name}</span>
              </button>
            ))
          )}
        </div>
      ) : (
        <div className="lw-comp-list">
          {Object.keys(customLibrary).length === 0 ? (
            <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
              在画布中框选多个逻辑门后点击「封装」，即可创建可复用模块。
            </p>
          ) : (
            Object.entries(customLibrary).map(([compKey, def]) => (
              <button
                key={compKey}
                type="button"
                className="lw-palette-item"
                onClick={() => handleAddComponent(compKey)}
              >
                <Package size={13} aria-hidden="true" />
                <span>
                  {def.name} v{def.version}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  ) : (
    <div className="lw-rail-palette" aria-label="L14 视图切换">
      <div className="lw-section-title">L14 视图切换</div>
      <div className="lw-tabs">
        <button
          type="button"
          className="lw-tab"
          data-active={l14ViewMode === 'editor'}
          onClick={() => setL14ViewMode('editor')}
        >
          汇编与监控
        </button>
        <button
          type="button"
          className="lw-tab"
          data-active={l14ViewMode === 'circuit'}
          onClick={() => setL14ViewMode('circuit')}
        >
          透视门级 CPU
        </button>
      </div>
      <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
        使用你亲手搭建的固定 8 位真门级 CPU，所有汇编指令均由真实门级网表逐拍执行。
      </p>
    </div>
  );

  // LEFT SLOT: Standardized LessonRail with Gate Palette in extraContent
  const leftSlot = (
    <LessonRail
      stage="logic"
      lessons={lessons}
      activeLessonId={levelId}
      completions={completions}
      unlockMode={unlockMode}
      onSelectLesson={onSelectLesson}
      extraContent={railExtraContent}
    />
  );

  // CENTER SLOT: Compact LessonActionHeader + Zero-Scroll Cockpit Body (Canvas/L14 + Always-Visible Bottom Dock)
  const centerSlot = (
    <>
      <LessonActionHeader
        lesson={activeLessonMeta}
        completions={completions}
        unlockMode={unlockMode}
        autoSolve={!isSandbox ? autoSolve : undefined}
        onAutoSolve={!isSandbox ? handleStartAutoSolve : undefined}
        onStopAutoSolve={!isSandbox ? handleStopAutoSolve : undefined}
        onReset={handleResetLevel}
        onSubmit={!isSandbox ? () => void handleJudge() : undefined}
        submitLabel={judgeStatus === 'judging' ? '真门级判题中...' : '提交判题'}
        submitBusy={judgeStatus === 'judging'}
        onNextLesson={(target) => onNavigateStage(target.stage, target.lesson.id)}
        statusBadge={
          <span
            className="lw-worker-pill"
            data-status={effectiveWorkerStatus}
            data-testid="worker-status-pill"
          >
            {WORKER_STATUS_LABEL[effectiveWorkerStatus]}
          </span>
        }
        submission={submissionBanner}
        extraActions={
          isSandbox ? (
            <>
              <button
                type="button"
                className="cw-btn cw-btn-sm"
                data-testid="sandbox-load-example-btn"
                onClick={handleLoadSandboxExample}
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>载入示例</span>
              </button>
              <button
                type="button"
                className="cw-btn cw-btn-sm cw-btn-computing"
                data-testid="sandbox-validate-btn"
                onClick={() => void handleJudge()}
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>校验电路</span>
              </button>
            </>
          ) : undefined
        }
      />

      {/* Explicit Worker Error Banner with Retry (never silent hang!) */}
      {effectiveWorkerStatus === 'error' ? (
        <div className="lw-banner" data-kind="error" role="alert" data-testid="worker-error-banner">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <CircleAlert size={14} aria-hidden="true" />
            <strong>仿真线程故障：</strong> {effectiveWorkerError || '未知 Worker 异常'}
          </span>
          <button type="button" className="cw-btn cw-btn-xs" onClick={handleRetryWorker}>
            <RefreshCw size={12} aria-hidden="true" /> 重试 Worker
          </button>
        </div>
      ) : null}

      {/* Secondary Edit / Layout / ROM Notice */}
      {notice ? (
        <div className="lw-banner" data-kind={notice.kind} role="status" data-testid="logic-notice">
          <span className="lw-banner-text">{notice.text}</span>
          <button type="button" className="lw-icon-btn" onClick={() => setNotice(null)}>
            关闭
          </button>
        </div>
      ) : null}

      {/* Zero-Scroll Cockpit Body: L14 Side-by-Side OR Canvas Well + Always-Visible Dock */}
      <div className="cw-cockpit-body">
        {isProgram && l14ViewMode === 'editor' ? (
          <ProgrammingEditorPanel
            source={l14Source}
            onChangeSource={handleL14SourceChange}
            onAssembleAndLoad={handleAssembleL14}
            assembleError={l14AsmError}
            romWords={romNode?.words ?? []}
            simulation={simulation}
            breakpoints={breakpoints}
            onToggleBreakpoint={(addr) =>
              setBreakpoints((prev) =>
                prev.includes(addr) ? prev.filter((a) => a !== addr) : [...prev, addr]
              )
            }
            playing={playing}
            onTogglePlay={() => {
              if (playing) setPlaying(false);
              else {
                simulation.programRun(breakpoints, 45);
                setPlaying(true);
              }
            }}
            onStepCycle={() => simulation.programStep(false)}
            onStepInstruction={() => simulation.programStep(true)}
            onResetRun={() => {
              setPlaying(false);
              simulation.reset();
            }}
            onSelectCase={(caseId) => {
              setPlaying(false);
              simulation.programCase(caseId);
            }}
            judgeResult={judgeResult}
            onNavigateRisc={() => onNavigateStage('risc', 'R01')}
            streamingLine={l14StreamingLine}
            formula={level.formula}
          />
        ) : (
          <>
            <div className="lw-canvas-shell">
              {/* Compact Single-Row Canvas Toolbar with Inline Formula Pill */}
              <div className="lw-toolbar">
                <div className="lw-tool-group lw-tool-group-nowrap">
                  {!isProgram ? (
                    <>
                      <button
                        type="button"
                        className="lw-icon-btn"
                        disabled={!levelHistory.past.length}
                        onClick={handleUndo}
                        title="撤销"
                      >
                        <Undo2 size={12} aria-hidden="true" /> 撤销
                      </button>
                      <button
                        type="button"
                        className="lw-icon-btn"
                        disabled={!levelHistory.future.length}
                        onClick={handleRedo}
                        title="重做"
                      >
                        <Redo2 size={12} aria-hidden="true" /> 重做
                      </button>
                      <button
                        type="button"
                        className="lw-icon-btn"
                        disabled={!selection.nodes.length && !selection.wires.length}
                        onClick={handleDeleteSelected}
                        title="删除选中节点或导线"
                      >
                        <Trash2 size={12} aria-hidden="true" /> 删除
                      </button>
                      <button
                        type="button"
                        className="lw-icon-btn"
                        disabled={selection.nodes.length === 0}
                        onClick={() => {
                          setPackageName('');
                          setPackageModalOpen(true);
                        }}
                        title="将选中的逻辑门封装为可复用组件"
                      >
                        <Package size={12} aria-hidden="true" /> 封装
                      </button>
                      <button
                        type="button"
                        className="lw-icon-btn"
                        disabled={selectedNode?.type !== 'COMPONENT'}
                        onClick={handleExpandSelected}
                        title="展开选中组件"
                      >
                        <UnfoldHorizontal size={12} aria-hidden="true" /> 展开
                      </button>
                    </>
                  ) : null}
                  {romNode && !isProgram ? (
                    <button
                      type="button"
                      className="lw-icon-btn"
                      onClick={() => {
                        setRomDraftText(formatProgramHex(romNode.words ?? []));
                        setRomModalError('');
                        setRomModalOpen(true);
                      }}
                    >
                      <FileCode2 size={12} aria-hidden="true" /> ROM
                    </button>
                  ) : null}
                </div>

                <span
                  className="lw-formula lw-toolbar-formula"
                  title={`${level.goal}\n公式：${level.formula}`}
                >
                  {level.formula}
                </span>

                <div className="lw-tool-group lw-tool-group-nowrap">
                  <button
                    type="button"
                    className="lw-icon-btn"
                    onClick={() => void handleAutoLayout()}
                    title="ELK 自动分层整理电路布局"
                  >
                    <LayoutGrid size={12} aria-hidden="true" /> 自动布局
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn lw-icon-btn-square"
                    onClick={() => void flow.zoomIn({ duration: 150 })}
                    aria-label="放大画布"
                    title="放大画布"
                  >
                    <ZoomIn size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn lw-icon-btn-square"
                    onClick={() => void flow.zoomOut({ duration: 150 })}
                    aria-label="缩小画布"
                    title="缩小画布"
                  >
                    <ZoomOut size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn"
                    onClick={() => void flow.fitView({ padding: 0.22, duration: 200 })}
                    title="适应画布"
                  >
                    <Maximize2 size={12} aria-hidden="true" /> 全览
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn"
                    onClick={handleFocusSelection}
                    title="聚焦选中区域"
                  >
                    <Crosshair size={12} aria-hidden="true" /> 聚焦
                  </button>
                </div>
              </div>

              {/* Selected Node Alias / CONST Inspector */}
              {selectedNode && !isProgram ? (
                <div className="lw-inspector-strip">
                  <span className="cw-mono">
                    选中：<strong>{selectedNode.label}</strong> ({selectedNode.type})
                  </span>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    实例别名:
                    <input
                      type="text"
                      className="lw-inline-input"
                      style={{ width: 112 }}
                      placeholder="如 FA[0]、CELL[0]"
                      value={selectedNode.alias ?? ''}
                      onChange={(e) => {
                        try {
                          commitCircuit(
                            setNodeAlias(circuit, selectedNode.id, e.target.value, fullLibrary),
                            circuit,
                            false
                          );
                        } catch {
                          // ignore transient
                        }
                      }}
                    />
                  </label>
                  {selectedNode.type === 'CONST' ? (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      常量值 (0..{2 ** (selectedNode.bits ?? 1) - 1}):
                      <input
                        type="number"
                        min={0}
                        max={2 ** (selectedNode.bits ?? 1) - 1}
                        className="lw-inline-input"
                        style={{ width: 68 }}
                        value={selectedNode.value ?? 0}
                        onChange={(e) => {
                          const v = Math.max(
                            0,
                            Math.min(
                              2 ** (selectedNode.bits ?? 1) - 1,
                              Math.trunc(Number(e.target.value) || 0)
                            )
                          );
                          try {
                            commitCircuit(setNodeConstValue(circuit, selectedNode.id, v, fullLibrary));
                          } catch {
                            // ignore
                          }
                        }}
                      />
                    </label>
                  ) : null}
                </div>
              ) : null}

              {/* React Flow Canvas Well */}
              <div className="lw-stage-wrap" data-testid="logic-canvas">
                <ReactFlow
                  nodes={flowNodes}
                  edges={flowEdges}
                  nodeTypes={NODE_TYPES}
                  edgeTypes={EDGE_TYPES}
                  onNodesChange={handleNodesChange}
                  onEdgesChange={handleEdgesChange}
                  onConnect={handleConnectAttempt}
                  onNodeDragStart={() => {
                    if (autoSolve.status === 'running') {
                      handleStopAutoSolve();
                    }
                    dragSnapshotRef.current = structuredClone(circuit);
                  }}
                  onNodeDragStop={() => {
                    if (dragSnapshotRef.current) {
                      const prev = dragSnapshotRef.current;
                      dragSnapshotRef.current = null;
                      commitCircuit({ ...circuit, revision: circuit.revision + 1 }, prev, false);
                    }
                  }}
                  onPaneClick={() => {
                    setPendingPort(null);
                    setFocusedNodeId(null);
                  }}
                  fitView
                  minZoom={0.25}
                  maxZoom={2.2}
                  deleteKeyCode={null}
                >
                  <Background
                    variant={BackgroundVariant.Dots}
                    gap={20}
                    size={1.25}
                    color="var(--grid-dot)"
                  />
                </ReactFlow>
              </div>
            </div>

            {/* Always-Visible Bottom Truth Table / Timing Waveform Dock (collapsible / expandable) */}
            <div
              className="lw-bottom-panel"
              data-dock-size={dockSize}
              data-testid="logic-bottom-dock"
            >
              <div className="lw-sim-controls">
                <div className="lw-tool-group lw-tool-group-nowrap">
                  {isTemporal ? (
                    <>
                      <button
                        type="button"
                        className="cw-btn cw-btn-computing cw-btn-xs"
                        onClick={() => simulation.tick()}
                        data-testid="clock-step-btn"
                      >
                        <StepForward size={12} aria-hidden="true" /> 时钟单步 (↑)
                      </button>
                      <button
                        type="button"
                        className="cw-btn cw-btn-xs"
                        onClick={() => setPlaying((p) => !p)}
                      >
                        {playing ? (
                          <Pause size={12} aria-hidden="true" />
                        ) : (
                          <Play size={12} aria-hidden="true" />
                        )}
                        {playing ? '暂停' : '自动运行'}
                      </button>
                      <button
                        type="button"
                        className="cw-btn cw-btn-xs"
                        onClick={() => {
                          setPlaying(false);
                          simulation.reset();
                        }}
                      >
                        <RotateCcw size={12} aria-hidden="true" /> 清零
                      </button>
                      <span className="cw-badge cw-badge-compact cw-mono" data-testid="clock-cycle-badge">
                        Cycle {simulation.state?.cycle ?? 0}
                      </span>
                    </>
                  ) : (
                    <>
                      <button type="button" className="cw-btn cw-btn-xs" onClick={stepForward}>
                        <StepForward size={12} aria-hidden="true" /> 下一组输入
                      </button>
                      <button
                        type="button"
                        className="cw-btn cw-btn-xs"
                        onClick={() => setPlaying((p) => !p)}
                      >
                        {playing ? (
                          <Pause size={12} aria-hidden="true" />
                        ) : (
                          <Play size={12} aria-hidden="true" />
                        )}
                        {playing ? '停止轮播' : '自动遍历'}
                      </button>
                    </>
                  )}
                </div>

                {/* Live CPU telemetry summary on L11 / L13 / L14 */}
                {(levelId === 'L11' || levelId === 'L13' || levelId === 'L14') &&
                typeof liveSimValues.IR === 'number' ? (
                  <span className="cw-badge cw-badge-compact cw-badge-computing cw-mono lw-cpu-telemetry-pill">
                    <Cpu size={11} aria-hidden="true" /> PC={liveSimValues.PC} · IR=
                    {liveSimValues.IR.toString(16).toUpperCase().padStart(4, '0')} (
                    {instructionLabel(liveSimValues.IR)})
                  </span>
                ) : null}

                <div className="lw-tool-group lw-tool-group-nowrap">
                  <div className="lw-tabs lw-tabs-compact">
                    <button
                      type="button"
                      className="lw-tab"
                      data-active={bottomTab === 'cases'}
                      onClick={() => {
                        setBottomTab('cases');
                        if (dockSize === 'collapsed') setDockSize('normal');
                      }}
                    >
                      {isTemporal ? '测试序列' : '真值表'}
                    </button>
                    <button
                      type="button"
                      className="lw-tab"
                      data-active={bottomTab === 'waveform'}
                      onClick={() => {
                        setBottomTab('waveform');
                        if (dockSize === 'collapsed') setDockSize('normal');
                      }}
                    >
                      时序波形
                    </button>
                  </div>
                  <button
                    type="button"
                    className="lw-icon-btn lw-icon-btn-square"
                    data-testid="dock-toggle-expand"
                    aria-label={dockSize === 'expanded' ? '还原观察坞高度' : '放大观察坞高度'}
                    title={dockSize === 'expanded' ? '还原标准高度' : '放大观察坞'}
                    onClick={() => {
                      setDockSize((prev) => (prev === 'expanded' ? 'normal' : 'expanded'));
                      scheduleFitView(120, 0.22, 180);
                    }}
                  >
                    {dockSize === 'expanded' ? (
                      <Minimize2 size={12} aria-hidden="true" />
                    ) : (
                      <Maximize2 size={12} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn lw-icon-btn-square"
                    data-testid="dock-toggle-collapse"
                    aria-label={dockSize === 'collapsed' ? '展开观察坞' : '折叠观察坞'}
                    title={dockSize === 'collapsed' ? '展开真值表/波形坞' : '收起观察坞'}
                    onClick={() => {
                      setDockSize((prev) => (prev === 'collapsed' ? 'normal' : 'collapsed'));
                      scheduleFitView(120, 0.22, 180);
                    }}
                  >
                    {dockSize === 'collapsed' ? (
                      <ChevronUp size={12} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={12} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {dockSize !== 'collapsed' ? (
                <div className="lw-bottom-body">
                  {bottomTab === 'waveform' ? (
                    <TimingWaveform
                      frames={simulation.trace ?? []}
                      inputs={level.inputPorts}
                      outputs={level.outputPorts}
                    />
                  ) : isSandbox ? (
                    <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)', margin: 0 }}>
                      自由沙盒模式：可直接点击画布上的输入开关/数字框观察实时信号，或切换到「时序波形」观察
                      DFF / RAM 随周期变化。
                    </p>
                  ) : level.mode === 'combinational' ? (
                    <div className="lw-table-wrap">
                      <table className="lw-table lw-table-compact">
                        <thead>
                          <tr>
                            {level.inputPorts.map((p) => (
                              <th key={`in-${p.id}`}>{p.id}</th>
                            ))}
                            {level.outputPorts.map((p) => (
                              <th key={`exp-${p.id}`}>期望 {p.id}</th>
                            ))}
                            {judgeResult?.revision === circuit.revision ? <th>判题结果</th> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {samples
                            .slice(safePage * pageSize, safePage * pageSize + pageSize)
                            .map((rowInputs, idx) => {
                              const globalIdx = safePage * pageSize + idx;
                              const exp = level.expectedOutputs(rowInputs);
                              const judgeRow =
                                judgeResult?.revision === circuit.revision
                                  ? judgeResult.rows[globalIdx]
                                  : undefined;
                              const isSelected = level.inputPorts.every(
                                (p) => (rowInputs[p.id] ?? 0) === (inputs[p.id] ?? 0)
                              );
                              return (
                                <tr
                                  key={globalIdx}
                                  data-selected={isSelected}
                                  data-passed={judgeRow ? judgeRow.passed : undefined}
                                  style={{ cursor: 'pointer' }}
                                  onClick={() =>
                                    setInputsByLevel((prev) => ({
                                      ...prev,
                                      [levelId]: { ...rowInputs },
                                    }))
                                  }
                                >
                                  {level.inputPorts.map((p) => (
                                    <td key={`in-${p.id}`}>{rowInputs[p.id]}</td>
                                  ))}
                                  {level.outputPorts.map((p) => (
                                    <td key={`exp-${p.id}`}>{exp[p.id]}</td>
                                  ))}
                                  {judgeResult?.revision === circuit.revision ? (
                                    <td>
                                      {judgeRow?.passed
                                        ? '通过'
                                        : judgeRow
                                          ? `不符 (${judgeRow.mismatches
                                              .map((m) => `${m}=${judgeRow.actualOutputs[m]}`)
                                              .join(', ')})`
                                          : '—'}
                                    </td>
                                  ) : null}
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                      {totalPages > 1 ? (
                        <div className="lw-table-pager">
                          <span className="cw-mono">
                            共 {samples.length} 组 · 第 {safePage + 1} / {totalPages} 页
                          </span>
                          <div className="lw-tool-group">
                            <button
                              type="button"
                              className="lw-icon-btn"
                              disabled={safePage === 0}
                              onClick={() => setPage((p) => Math.max(0, p - 1))}
                            >
                              上一页
                            </button>
                            <button
                              type="button"
                              className="lw-icon-btn"
                              disabled={safePage >= totalPages - 1}
                              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                            >
                              下一页
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="lw-table-wrap">
                      <table className="lw-table lw-table-compact">
                        <thead>
                          <tr>
                            <th>场景</th>
                            <th>沿/步</th>
                            {level.outputPorts.slice(0, 5).map((p) => (
                              <th key={`sexp-${p.id}`}>期望 {p.id}</th>
                            ))}
                            <th>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sequenceSteps
                            .slice(safePage * pageSize, safePage * pageSize + pageSize)
                            .map((s, idx) => {
                              const globalIdx = safePage * pageSize + idx;
                              const judgeRow =
                                judgeResult?.revision === circuit.revision
                                  ? judgeResult.rows[globalIdx]
                                  : undefined;
                              return (
                                <tr key={globalIdx} data-passed={judgeRow ? judgeRow.passed : undefined}>
                                  <td>{s.scenarioLabel}</td>
                                  <td>
                                    {s.tick ? '↑' : '·'}#{s.stepIndex}
                                  </td>
                                  {level.outputPorts.slice(0, 5).map((p) => (
                                    <td key={`sexp-${p.id}`}>{s.expectedOutputs[p.id]}</td>
                                  ))}
                                  <td>
                                    <button
                                      type="button"
                                      className="lw-icon-btn"
                                      onClick={() => {
                                        setInputsByLevel((prev) => ({
                                          ...prev,
                                          [levelId]: { ...s.inputs },
                                        }));
                                        simulation.replay(s.scenarioId, s.stepIndex);
                                      }}
                                    >
                                      回放此步
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                      {totalPages > 1 ? (
                        <div className="lw-table-pager">
                          <span className="cw-mono">
                            共 {sequenceSteps.length} 步 · 第 {safePage + 1} / {totalPages} 页
                          </span>
                          <div className="lw-tool-group">
                            <button
                              type="button"
                              className="lw-icon-btn"
                              disabled={safePage === 0}
                              onClick={() => setPage((p) => Math.max(0, p - 1))}
                            >
                              上一页
                            </button>
                            <button
                              type="button"
                              className="lw-icon-btn"
                              disabled={safePage >= totalPages - 1}
                              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                            >
                              下一页
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>
    </>
  );

  // RIGHT SLOT: Pinned Live Diagnostics & Quick Inject Strip + Clean Tabbed Lower Pane (实时诊断 | 课程对照 | 思路提示)
  const rightSlot = (
    <>
      {/* Pinned Top Strip: Always-Visible Live Diagnostics Badges + Carry vs V 2×2 Quick Inject */}
      <div className="lw-right-pinned">
        <div className="lw-right-status-bar" aria-label="电路实时诊断摘要">
          <button
            type="button"
            className="lw-right-status-title"
            onClick={() => setRightTab('diagnostics')}
            title="点击查看实时诊断详情"
          >
            <Activity size={13} aria-hidden="true" />
            <span>实时状态</span>
          </button>
          <div className="lw-right-status-badges">
            <button
              type="button"
              className={`cw-badge cw-badge-compact lw-badge-btn ${
                diagnostics.unconnectedInputs.length > 0 ? 'cw-badge-warning' : 'cw-badge-success'
              }`}
              data-testid="diag-unconnected-count"
              onClick={() => setRightTab('diagnostics')}
              title="点击定位未连接输入端口"
            >
              悬空 {diagnostics.unconnectedInputs.length}
            </button>
            <button
              type="button"
              className={`cw-badge cw-badge-compact lw-badge-btn ${
                diagnostics.rejectedConnections.length > 0 ? 'cw-badge-warning' : ''
              }`}
              data-testid="diag-mismatch-count"
              onClick={() => setRightTab('diagnostics')}
              title="点击查看位宽不匹配拒绝日志"
            >
              位宽拒绝 {diagnostics.rejectedConnections.length}
            </button>
          </div>
        </div>

        {/* Quick Carry vs V Interactive Presets on L05 and L10 (Crisp 2×2 Grid) */}
        {levelId === 'L05' || levelId === 'L10' ? (
          <section className="lw-quick-inject-card" aria-label="Carry 与溢出 V 快捷实验">
            <div className="lw-section-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <GitBranch size={12} aria-hidden="true" /> Carry vs V 经典边界注入
              </span>
            </div>
            <div className="lw-preset-grid">
              {levelId === 'L05' ? (
                <>
                  <button
                    type="button"
                    className="lw-preset-btn cw-mono"
                    data-active={inputs.A === 7 && inputs.B === 15}
                    onClick={() => setInputsByLevel((p) => ({ ...p, L05: { A: 7, B: 15 } }))}
                  >
                    <strong>7 − (−1)</strong>
                    <span>C=0, V=1</span>
                  </button>
                  <button
                    type="button"
                    className="lw-preset-btn cw-mono"
                    data-active={inputs.A === 0 && inputs.B === 1}
                    onClick={() => setInputsByLevel((p) => ({ ...p, L05: { A: 0, B: 1 } }))}
                  >
                    <strong>0 − 1</strong>
                    <span>C=0, V=0</span>
                  </button>
                  <button
                    type="button"
                    className="lw-preset-btn cw-mono"
                    data-active={inputs.A === 8 && inputs.B === 1}
                    onClick={() => setInputsByLevel((p) => ({ ...p, L05: { A: 8, B: 1 } }))}
                  >
                    <strong>(−8) − 1</strong>
                    <span>C=1, V=1</span>
                  </button>
                  <button
                    type="button"
                    className="lw-preset-btn cw-mono"
                    data-active={inputs.A === 15 && inputs.B === 15}
                    onClick={() => setInputsByLevel((p) => ({ ...p, L05: { A: 15, B: 15 } }))}
                  >
                    <strong>(−1) − (−1)</strong>
                    <span>C=1, V=0</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="lw-preset-btn cw-mono"
                    data-active={inputs.A === 127 && inputs.B === 1 && inputs.Op === 0}
                    onClick={() => setInputsByLevel((p) => ({ ...p, L10: { A: 127, B: 1, Op: 0 } }))}
                  >
                    <strong>127 + 1</strong>
                    <span>C=0, V=1</span>
                  </button>
                  <button
                    type="button"
                    className="lw-preset-btn cw-mono"
                    data-active={inputs.A === 255 && inputs.B === 1 && inputs.Op === 0}
                    onClick={() => setInputsByLevel((p) => ({ ...p, L10: { A: 255, B: 1, Op: 0 } }))}
                  >
                    <strong>255+1 (−1+1)</strong>
                    <span>C=1, V=0</span>
                  </button>
                  <button
                    type="button"
                    className="lw-preset-btn cw-mono"
                    data-active={inputs.A === 128 && inputs.B === 128 && inputs.Op === 0}
                    onClick={() =>
                      setInputsByLevel((p) => ({ ...p, L10: { A: 128, B: 128, Op: 0 } }))
                    }
                  >
                    <strong>−128 + −128</strong>
                    <span>C=1, V=1</span>
                  </button>
                  <button
                    type="button"
                    className="lw-preset-btn cw-mono"
                    data-active={inputs.A === 0 && inputs.B === 1 && inputs.Op === 1}
                    onClick={() => setInputsByLevel((p) => ({ ...p, L10: { A: 0, B: 1, Op: 1 } }))}
                  >
                    <strong>0 − 1</strong>
                    <span>C=1, V=0</span>
                  </button>
                </>
              )}
            </div>
          </section>
        ) : null}
      </div>

      {/* Tabbed Lower Inspector Pane (flex: 1; min-height: 0; internal scroll only) */}
      <div className="lw-right-tabs-shell">
        <div className="lw-tabs lw-right-tablist" role="tablist" aria-label="右侧观察面板切换">
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'diagnostics'}
            className="lw-tab"
            data-active={rightTab === 'diagnostics'}
            data-testid="right-tab-diagnostics"
            onClick={() => setRightTab('diagnostics')}
          >
            实时诊断
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'contrast'}
            className="lw-tab"
            data-active={rightTab === 'contrast'}
            data-testid="right-tab-contrast"
            onClick={() => setRightTab('contrast')}
          >
            课程对照
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'hints'}
            className="lw-tab"
            data-active={rightTab === 'hints'}
            data-testid="right-tab-hints"
            onClick={() => setRightTab('hints')}
          >
            思路提示
          </button>
        </div>

        <div className="cw-pane-scroll lw-right-tab-body" role="tabpanel">
          {rightTab === 'diagnostics' ? (
            <DiagnosticsPanel
              diagnostics={diagnostics}
              onFocusNode={handleFocusNode}
              onClearRejections={() => setRejectedByLevel((prev) => ({ ...prev, [levelId]: [] }))}
              embedded
            />
          ) : rightTab === 'contrast' ? (
            level.courseContrast ? (
              <CourseContrastCard
                title={level.courseContrast.title}
                courseRef={level.courseContrast.courseRef}
                accent="computing"
                leftTitle={level.courseContrast.leftTitle}
                leftBody={
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 16,
                      fontSize: 'var(--text-xs)',
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    {level.courseContrast.leftPoints.map((pt, i) => (
                      <li key={i} style={{ marginBottom: 4 }}>
                        {pt}
                      </li>
                    ))}
                  </ul>
                }
                rightTitle={level.courseContrast.rightTitle}
                rightBody={
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 16,
                      fontSize: 'var(--text-xs)',
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    {level.courseContrast.rightPoints.map((pt, i) => (
                      <li key={i} style={{ marginBottom: 4 }}>
                        {pt}
                      </li>
                    ))}
                  </ul>
                }
                takeaway={level.courseContrast.takeaway}
              />
            ) : (
              <section className="lw-diag-card" aria-label="课程规格与目标">
                <div className="cw-card-header" style={{ alignItems: 'center' }}>
                  <h3
                    className="cw-card-title"
                    style={{ fontSize: 'var(--text-sm)', display: 'flex', alignItems: 'center', gap: 6 }}
                  >
                    <BookOpen size={14} aria-hidden="true" /> {level.chapter}
                  </h3>
                  <span className="cw-badge cw-badge-compact cw-mono">{level.courseRef}</span>
                </div>
                <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
                  {level.goal}
                </p>
                <div className="lw-formula" style={{ width: '100%' }}>
                  {level.formula}
                </div>
                <div className="lw-spec-ports">
                  <div className="lw-section-title">固定端口规格</div>
                  <div className="lw-port-chip-row">
                    {level.inputPorts.map((p) => (
                      <span key={`in-${p.id}`} className="cw-badge cw-badge-compact cw-mono">
                        IN {p.id}:{p.bits}b
                      </span>
                    ))}
                    {level.outputPorts.map((p) => (
                      <span
                        key={`out-${p.id}`}
                        className="cw-badge cw-badge-compact cw-badge-computing cw-mono"
                      >
                        OUT {p.id}:{p.bits}b
                      </span>
                    ))}
                  </div>
                </div>
              </section>
            )
          ) : (
            <section className="lw-diag-card" aria-label="分级提示">
              <div className="cw-card-header" style={{ alignItems: 'center' }}>
                <h3
                  className="cw-card-title"
                  style={{ fontSize: 'var(--text-sm)', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <HelpCircle size={14} aria-hidden="true" /> 分级引导提示
                </h3>
                <button
                  type="button"
                  className="lw-icon-btn"
                  disabled={(hintsShown[levelId] ?? 0) >= level.hints.length}
                  onClick={() =>
                    setHintsShown((prev) => ({
                      ...prev,
                      [levelId]: Math.min(level.hints.length, (prev[levelId] ?? 0) + 1),
                    }))
                  }
                >
                  展开提示 ({hintsShown[levelId] ?? 0}/{level.hints.length})
                </button>
              </div>
              <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
                <strong>目标：</strong>
                {level.goal}
              </p>
              {(hintsShown[levelId] ?? 0) === 0 ? (
                <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
                  独立思考遇到瓶颈时可逐条查看提示。
                </p>
              ) : (
                <ol
                  style={{
                    margin: 0,
                    paddingLeft: 18,
                    fontSize: 'var(--text-xs)',
                    color: 'var(--ink-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  {level.hints.slice(0, hintsShown[levelId] ?? 0).map((hint, idx) => (
                    <li key={idx}>{hint}</li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );

  return (
    <>
      <WorkbenchLayout
        dataWorkbench="logic"
        track="computing"
        left={leftSlot}
        center={centerSlot}
        right={rightSlot}
      />

      {/* Package Custom Component Modal */}
      {packageModalOpen ? (
        <div className="lw-modal-backdrop" onClick={() => setPackageModalOpen(false)}>
          <div
            className="lw-modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="cw-card-title">封装选中电路为可复用组件</h3>
            <p className="cw-card-desc">
              已选中 {selection.nodes.length} 个元件，将为外部连线自动生成输入与输出接口。
            </p>
            <input
              type="text"
              className="lw-inline-input"
              placeholder="输入组件名称（如 HalfAdder）"
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="cw-btn" onClick={() => setPackageModalOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="cw-btn cw-btn-computing"
                disabled={!packageName.trim()}
                onClick={handlePackageSelection}
              >
                确认封装
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ROM Hex Program Editor Modal (L11 / L13) */}
      {romModalOpen && romNode ? (
        <div className="lw-modal-backdrop" onClick={() => setRomModalOpen(false)}>
          <div
            className="lw-modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="cw-card-title">编辑 ROM 指令字（4 位十六进制，每行 1 字）</h3>
            <textarea
              className="lw-asm-textarea"
              spellCheck={false}
              value={romDraftText}
              onChange={(e) => {
                setRomDraftText(e.target.value);
                setRomModalError('');
              }}
            />
            {romModalError ? (
              <div className="lw-diag-item" data-kind="mismatch" role="alert">
                {romModalError}
              </div>
            ) : null}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="cw-btn" onClick={() => setRomModalOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="cw-btn cw-btn-computing"
                onClick={() => {
                  try {
                    const words = parseProgramHex(romDraftText);
                    commitCircuit({
                      ...circuit,
                      revision: circuit.revision + 1,
                      nodes: circuit.nodes.map((n) =>
                        n.id === romNode.id ? { ...n, words } : n
                      ),
                    });
                    setRomModalOpen(false);
                    setNotice({ kind: 'success', text: `已将 ${words.length} 条指令写入 ROM。` });
                  } catch (err) {
                    setRomModalError((err as Error).message);
                  }
                }}
              >
                写入 ROM
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function LogicWorkbench(props: TrackWorkbenchProps) {
  return (
    <ReactFlowProvider>
      <LogicWorkbenchInner {...props} />
    </ReactFlowProvider>
  );
}
