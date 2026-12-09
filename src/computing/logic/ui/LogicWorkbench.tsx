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
  CheckCircle2,
  CircleAlert,
  Cpu,
  Crosshair,
  FileCode2,
  GitBranch,
  HelpCircle,
  LayoutGrid,
  Maximize2,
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
import { CourseContrastCard } from '../../../platform/components/CourseContrastCard.tsx';
import {
  computeTrackProgress,
  isLessonUnlocked,
  type TrackWorkbenchProps,
} from '../../../platform/contracts.ts';
import { instructionLabel } from '../engine/architectureSpec.ts';
import { assemble, formatProgramHex, parseProgramHex } from '../engine/assembler.ts';
import { encapsulateSelection, expandComponent } from '../engine/components.ts';
import type {
  BitWidthRejection,
  Circuit,
  ComponentLibrary,
  GateType,
  Inputs,
  LogicLevelId,
  TestResult,
  WorkerStatus,
} from '../engine/contracts.ts';
import {
  analyzeCircuitDiagnostics,
  attemptConnection,
  recordBitWidthRejection,
} from '../engine/diagnostics.ts';
import { autoLayoutCircuit, estimateNodeSize } from '../engine/layout.ts';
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
} from '../engine/model.ts';
import { backgroundJudgeTask, useSimulation } from '../engine/workerClient.ts';
import {
  getLogicLevel,
  isLogicLevelId,
  isProgrammingLevel,
  isSandboxLevel,
  L14_REFERENCE_ASSEMBLY,
  LOGIC_LEVEL_SPECS,
  testInputs,
  testSequences,
} from '../levels/catalog.ts';
import { referenceCircuit, teachingLibrary } from '../levels/referenceCircuits.ts';
import { CircuitNodeView, type FlowNode } from './CircuitNode.tsx';
import { DiagnosticsPanel } from './DiagnosticsPanel.tsx';
import { ProgrammingEditorPanel } from './ProgrammingEditorPanel.tsx';
import { TimingWaveform } from './TimingWaveform.tsx';
import { WireEdge, type FlowEdge } from './WireEdge.tsx';
import './logic.css';

const DRAFT_KEY = 'logic:workspace:v1';
const NODE_TYPES = { circuit: CircuitNodeView };
const EDGE_TYPES = { wire: WireEdge };

interface PersistedLogicDraft {
  circuits?: Partial<Record<LogicLevelId, Circuit>>;
  customLibrary?: ComponentLibrary;
  l14Source?: string;
  demoLoaded?: Partial<Record<LogicLevelId, boolean>>;
}

function defaultInputsFor(levelId: LogicLevelId): Inputs {
  const level = getLogicLevel(levelId);
  if (levelId === 'L14') return { E: 1, R: 0 };
  return Object.fromEntries(level.inputPorts.map((p) => [p.id, 0]));
}

function initialCircuitsMap(saved?: Partial<Record<LogicLevelId, Circuit>>): Record<LogicLevelId, Circuit> {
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

function parseDraft(raw: unknown): PersistedLogicDraft {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  return {
    circuits:
      obj.circuits && typeof obj.circuits === 'object' && !Array.isArray(obj.circuits)
        ? (obj.circuits as Partial<Record<LogicLevelId, Circuit>>)
        : undefined,
    customLibrary:
      obj.customLibrary && typeof obj.customLibrary === 'object' && !Array.isArray(obj.customLibrary)
        ? (obj.customLibrary as ComponentLibrary)
        : undefined,
    l14Source: typeof obj.l14Source === 'string' ? obj.l14Source : undefined,
    demoLoaded:
      obj.demoLoaded && typeof obj.demoLoaded === 'object' && !Array.isArray(obj.demoLoaded)
        ? (obj.demoLoaded as Partial<Record<LogicLevelId, boolean>>)
        : undefined,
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
  const [demoLoaded, setDemoLoaded] = useState<Partial<Record<LogicLevelId, boolean>>>(
    () => initialDraft.demoLoaded ?? {}
  );
  const [l14Source, setL14Source] = useState<string>(
    () =>
      initialDraft.l14Source ??
      '; 编写 8 位门级 CPU 汇编：读 RAM[240] → 备份 RAM[242] → 倒数输出 → HLT\n'
  );
  const [l14AsmError, setL14AsmError] = useState('');
  const [l14ViewMode, setL14ViewMode] = useState<'editor' | 'circuit'>('editor');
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
  const [pendingPort, setPendingPort] = useState<{ id: string; handle: string } | null>(null);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [rejectedByLevel, setRejectedByLevel] = useState<
    Partial<Record<LogicLevelId, BitWidthRejection[]>>
  >({});

  const [paletteTab, setPaletteTab] = useState<'gates' | 'teaching' | 'custom'>('gates');
  const [busBits, setBusBits] = useState<number>(4);
  const [bottomTab, setBottomTab] = useState<'cases' | 'waveform'>('cases');
  const [page, setPage] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fitEpoch, setFitEpoch] = useState(0);
  const [notice, setNotice] = useState<{ kind: 'info' | 'success' | 'warning' | 'error'; text: string } | null>(
    null
  );
  const [hintsShown, setHintsShown] = useState<Partial<Record<LogicLevelId, number>>>({});
  const [judgeResult, setJudgeResult] = useState<TestResult | null>(null);
  const [judgeStatus, setJudgeStatus] = useState<'idle' | 'judging' | 'error'>('idle');
  const [judgeError, setJudgeError] = useState('');
  const [packageModalOpen, setPackageModalOpen] = useState(false);
  const [packageName, setPackageName] = useState('');
  const [romModalOpen, setRomModalOpen] = useState(false);
  const [romDraftText, setRomDraftText] = useState('');
  const [romModalError, setRomModalError] = useState('');

  const judgeAbortRef = useRef<AbortController | null>(null);
  const dragSnapshotRef = useRef<Circuit | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flow = useReactFlow<FlowNode, FlowEdge>();

  const circuit = circuits[levelId];
  const inputs = inputsByLevel[levelId];
  const fullLibrary = useMemo(
    () => ({ ...baseTeachingLib, ...customLibrary }),
    [baseTeachingLib, customLibrary]
  );
  const levelHistory = history[levelId] ?? { past: [], future: [] };
  const activeRejections = rejectedByLevel[levelId] ?? [];

  // Live Worker Simulation
  const simulation = useSimulation(circuit, inputs, fullLibrary, fitEpoch);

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
      const payload: PersistedLogicDraft = {
        circuits,
        customLibrary,
        l14Source,
        demoLoaded,
      };
      onSaveDraft(DRAFT_KEY, payload);
    }, 450);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [circuits, customLibrary, l14Source, demoLoaded, onSaveDraft]);

  // Reset transient UI state on level switch
  useEffect(() => {
    judgeAbortRef.current?.abort();
    setJudgeStatus('idle');
    setJudgeError('');
    setJudgeResult(null);
    setSelection({ nodes: [], wires: [] });
    setPendingPort(null);
    setFocusedNodeId(null);
    setPlaying(false);
    setPage(0);
    setBottomTab(level.mode === 'sequential' ? 'waveform' : 'cases');
    setFitEpoch((n) => n + 1);
    const maxPortBits = Math.max(1, ...level.inputPorts.map((p) => p.bits));
    setBusBits(maxPortBits >= 8 ? 8 : maxPortBits >= 4 ? 4 : 1);
  }, [levelId, level.mode, level.inputPorts]);

  // Cleanup judge worker on unmount
  useEffect(() => () => judgeAbortRef.current?.abort(), []);

  // Auto fitView when switching level or requesting fit
  useEffect(() => {
    if (isProgram && l14ViewMode === 'editor') return;
    const timer = setTimeout(() => {
      void flow.fitView({ padding: 0.22, duration: 200 });
    }, 80);
    return () => clearTimeout(timer);
  }, [fitEpoch, levelId, isProgram, l14ViewMode, flow]);

  // Stop auto-run on worker error or CPU stop reason
  useEffect(() => {
    if (effectiveWorkerError) setPlaying(false);
  }, [effectiveWorkerError]);

  useEffect(() => {
    if (isProgram && !simulation.pending && simulation.program?.stopReason) {
      setPlaying(false);
    }
  }, [isProgram, simulation.pending, simulation.program?.stopReason]);

  const commitCircuit = useCallback(
    (next: Circuit, previous = circuit, markUserEdited = true) => {
      judgeAbortRef.current?.abort();
      setJudgeStatus('idle');
      setJudgeError('');
      setHistory((prev) => ({
        ...prev,
        [levelId]: {
          past: [...(prev[levelId]?.past ?? []), structuredClone(previous)].slice(-60),
          future: [],
        },
      }));
      setCircuits((prev) => ({ ...prev, [levelId]: next }));
      if (markUserEdited && !isProgram) {
        setDemoLoaded((prev) => (prev[levelId] ? { ...prev, [levelId]: false } : prev));
      }
      setPendingPort(null);
      setPlaying(false);
    },
    [circuit, levelId, isProgram]
  );

  const handleUndo = useCallback(() => {
    const h = history[levelId];
    if (!h?.past.length) return;
    const prev = structuredClone(h.past.at(-1)!);
    prev.revision = circuit.revision + 1;
    setCircuits((all) => ({ ...all, [levelId]: prev }));
    setHistory((all) => ({
      ...all,
      [levelId]: { past: h.past.slice(0, -1), future: [structuredClone(circuit), ...h.future] },
    }));
    setPendingPort(null);
  }, [history, levelId, circuit]);

  const handleRedo = useCallback(() => {
    const h = history[levelId];
    if (!h?.future.length) return;
    const next = structuredClone(h.future[0]);
    next.revision = circuit.revision + 1;
    setCircuits((all) => ({ ...all, [levelId]: next }));
    setHistory((all) => ({
      ...all,
      [levelId]: { past: [...h.past, structuredClone(circuit)], future: h.future.slice(1) },
    }));
    setPendingPort(null);
  }, [history, levelId, circuit]);

  const findVacantPosition = useCallback(
    (width: number, height: number) => {
      const occupied = circuit.nodes.map((node) => {
        let ports = { inputs: [] as { id: string; label: string; bits: number }[], outputs: [] as { id: string; label: string; bits: number }[] };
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
  }, [isProgram, selection.nodes.length, selection.wires.length, handleDeleteSelected, handleUndo, handleRedo]);

  const handleAutoLayout = async () => {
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

  const handleLoadOfficialReference = () => {
    if (unlockMode !== 'demo') return;
    const refCircuit = referenceCircuit(levelId);
    const next: Circuit = { ...refCircuit, revision: circuit.revision + 1 };
    const nextCircuits = { ...circuits, [levelId]: next };
    const nextDemoLoaded = { ...demoLoaded, [levelId]: true };
    const nextL14Source = levelId === 'L14' ? L14_REFERENCE_ASSEMBLY : l14Source;
    commitCircuit(next, circuit, false);
    setDemoLoaded(nextDemoLoaded);
    if (levelId === 'L14') {
      setL14Source(L14_REFERENCE_ASSEMBLY);
      setL14AsmError('');
    }
    // Persist demo provenance immediately so switching views or reloading never loses origin='demo'
    onSaveDraft(DRAFT_KEY, {
      circuits: nextCircuits,
      customLibrary,
      l14Source: nextL14Source,
      demoLoaded: nextDemoLoaded,
    } satisfies PersistedLogicDraft);
    setJudgeResult(null);
    setFitEpoch((n) => n + 1);
    setNotice({
      kind: 'warning',
      text: '已载入官方参考解（演示模式）。请点击“验证通关”运行真门级 Worker 判题。',
    });
  };

  const handleResetLevel = () => {
    const fresh = createCircuit(levelId);
    fresh.revision = circuit.revision + 1;
    const nextCircuits = { ...circuits, [levelId]: fresh };
    const nextDemoLoaded = { ...demoLoaded, [levelId]: false };
    const nextL14Source =
      levelId === 'L14'
        ? '; 编写 8 位门级 CPU 汇编：读 RAM[240] → 备份 RAM[242] → 倒数输出 → HLT\n'
        : l14Source;
    commitCircuit(fresh, circuit, true);
    setDemoLoaded(nextDemoLoaded);
    setJudgeResult(null);
    setInputsByLevel((prev) => ({ ...prev, [levelId]: defaultInputsFor(levelId) }));
    if (levelId === 'L14') {
      setL14Source(nextL14Source);
      setL14AsmError('');
    }
    onSaveDraft(DRAFT_KEY, {
      circuits: nextCircuits,
      customLibrary,
      l14Source: nextL14Source,
      demoLoaded: nextDemoLoaded,
    } satisfies PersistedLogicDraft);
    setFitEpoch((n) => n + 1);
    setNotice({ kind: 'info', text: `已重置 ${levelId} 至初始空白画布。` });
  };

  const handleJudge = async () => {
    if (isSandbox) {
      const errs = validateCircuit(circuit, fullLibrary);
      setNotice(
        errs.length === 0
          ? { kind: 'success', text: '沙盒电路结构校验通过，零环路且全部连线位宽合法！' }
          : { kind: 'error', text: errs[0] }
      );
      return;
    }

    let circuitToJudge = circuit;
    let effectiveDemoOrigin = Boolean(demoLoaded[levelId]);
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
          effectiveDemoOrigin = Boolean(demoLoaded.L14 && sameAsRef);
          setDemoLoaded((prev) => ({ ...prev, L14: effectiveDemoOrigin }));
          commitCircuit(circuitToJudge, circuit, false);
        } catch (err) {
          const msg = (err as Error).message;
          setL14AsmError(msg);
          setNotice({ kind: 'error', text: `汇编错误，无法判题：${msg}` });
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
        setNotice({ kind: 'error', text: `判题未通过：${result.error}` });
        return;
      }

      if (result.passed) {
        const origin = effectiveDemoOrigin ? 'demo' : 'user';
        onCompleteLesson({
          lessonId: levelId,
          completedAt: new Date().toISOString(),
          origin,
          hintsUsed: hintsShown[levelId] ?? 0,
          proofHash: computeProofHash(circuitToJudge),
          summary: `${result.rows.length} 项真门级测试全部通过（${origin === 'demo' ? '演示参考' : '独立通关'}）`,
        });
        setNotice({
          kind: 'success',
          text:
            origin === 'demo'
              ? `${levelId} 真门级判题通过（${result.rows.length}/${result.rows.length}）！已记录为“演示参考”通关（不会覆盖个人通关证明）。`
              : `${levelId} 真门级判题全部通过（${result.rows.length}/${result.rows.length}）！已记录独立通关证明。`,
        });
      } else {
        const failInfo = result.failure?.program?.reason ??
          (result.failure?.mismatches.length
            ? `输出 ${result.failure.mismatches.join(', ')} 与期望不符`
            : '存在未通过的测试用例');
        setNotice({
          kind: 'error',
          text: `真门级判题未通过：${failInfo}（共 ${result.rows.filter((r) => !r.passed).length}/${result.rows.length} 项失败）。`,
        });
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      setJudgeStatus('error');
      setJudgeError(msg);
      setNotice({ kind: 'error', text: `判题 Worker 异常：${msg}` });
    }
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
      setDemoLoaded((prev) => ({
        ...prev,
        L14: Boolean(prev.L14 && sameAsRef),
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

  const flowNodes: FlowNode[] = useMemo(
    () =>
      circuit.nodes.map((node) => {
        let ports = { inputs: [] as { id: string; label: string; bits: number }[], outputs: [] as { id: string; label: string; bits: number }[] };
        try {
          ports = getPorts(node, fullLibrary);
        } catch {
          // missing dep
        }
        const portValues: Record<string, number | string> = {};
        const inputValues: Record<string, number | string> = {};
        for (const p of ports.outputs) {
          portValues[p.id] = simulation.portValues[`${node.id}:${p.id}`] ?? 'X';
        }
        for (const p of ports.inputs) {
          inputValues[p.id] = simulation.portValues[`${node.id}:${p.id}`] ?? 'X';
        }
        const value =
          node.type === 'INPUT'
            ? inputs[node.id] ?? 0
            : simulation.values[node.id] ?? 'X';
        const isFixed =
          !isSandbox && (node.type === 'INPUT' || node.type === 'OUTPUT' || node.id === 'program');
        return {
          id: node.id,
          type: 'circuit',
          position: node.position,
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
      simulation.portValues,
      simulation.values,
      inputs,
      isSandbox,
      selection.nodes,
      isProgram,
      unconnectedByNode,
      pendingPort,
      focusedNodeId,
      failedOutputIds,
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
            value: simulation.wires[w.id] ?? 'X',
            failed: failedOutputIds.has(w.target),
            bits,
          },
        };
      }),
    [circuit.wires, circuit.nodes, fullLibrary, selection.wires, simulation.wires, failedOutputIds]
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

  const progress = useMemo(() => computeTrackProgress(lessons, completions), [lessons, completions]);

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

  return (
    <div className="lw-shell" data-workbench="logic">
      {/* LEFT PANE: Milestones + Gate/Component Palette */}
      <aside className="lw-pane" aria-label="门级关卡与元件面板">
        <div className="lw-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="cw-badge cw-badge-computing">Computing · Stage 1</span>
            <span className="cw-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>
              {progress.completed}/{progress.total}
            </span>
          </div>
          <div className="cw-progress-track">
            <div
              className="cw-progress-fill cw-progress-fill-computing"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="lw-lesson-scroll" role="list">
            {lessons.map((lesson) => {
              const unlocked = isLessonUnlocked(lesson, completions, unlockMode);
              const rec = completions[lesson.id];
              return (
                <button
                  key={lesson.id}
                  type="button"
                  className="lw-lesson-btn"
                  disabled={!unlocked}
                  data-active={lesson.id === levelId}
                  onClick={() => onSelectLesson(lesson.id)}
                  title={`${lesson.id} ${lesson.title}`}
                >
                  <span className="lw-lesson-title">
                    <strong className="cw-mono">{lesson.id}</strong> {lesson.title}
                  </span>
                  {rec ? (
                    <span
                      className={`cw-badge ${rec.origin === 'user' ? 'cw-badge-success' : 'cw-badge-warning'}`}
                    >
                      {rec.origin === 'user' ? '已通' : '演示'}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Palette (Hidden on fixed-CPU L14) */}
        {!isProgram ? (
          <div className="lw-section" style={{ flex: 1 }}>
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
                className="lw-tab"
                data-active={paletteTab === 'gates'}
                onClick={() => setPaletteTab('gates')}
              >
                逻辑门
              </button>
              <button
                type="button"
                role="tab"
                className="lw-tab"
                data-active={paletteTab === 'teaching'}
                onClick={() => setPaletteTab('teaching')}
              >
                教学模块
              </button>
              <button
                type="button"
                role="tab"
                className="lw-tab"
                data-active={paletteTab === 'custom'}
                onClick={() => setPaletteTab('custom')}
              >
                自封装({Object.keys(customLibrary).length})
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
                      <Plus size={12} />
                      <span className="cw-mono">{gate}</span>
                    </button>
                  ))}
                </div>
                {isSandbox ? (
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <button
                      type="button"
                      className="lw-palette-item"
                      style={{ flex: 1 }}
                      onClick={() => handleAddSandboxPort('INPUT')}
                    >
                      <Plus size={12} /> 输入({busBits}b)
                    </button>
                    <button
                      type="button"
                      className="lw-palette-item"
                      style={{ flex: 1 }}
                      onClick={() => handleAddSandboxPort('OUTPUT')}
                    >
                      <Plus size={12} /> 输出({busBits}b)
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
                      <Package size={13} />
                      <span>{def.name}</span>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <div className="lw-comp-list">
                {Object.keys(customLibrary).length === 0 ? (
                  <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
                    在画布中框选多个逻辑门后点击“封装组件”，即可创建可复用模块。
                  </p>
                ) : (
                  Object.entries(customLibrary).map(([compKey, def]) => (
                    <button
                      key={compKey}
                      type="button"
                      className="lw-palette-item"
                      onClick={() => handleAddComponent(compKey)}
                    >
                      <Package size={13} />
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
          <div className="lw-section">
            <div className="lw-section-title">L14 视图切换</div>
            <div className="lw-tabs">
              <button
                type="button"
                className="lw-tab"
                data-active={l14ViewMode === 'editor'}
                onClick={() => setL14ViewMode('editor')}
              >
                汇编与运行监控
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
              本关使用你亲手搭建的固定 8 位真门级 CPU（不可修改硬件电路），所有汇编指令均由门级网表逐拍执行。
            </p>
          </div>
        )}
      </aside>

      {/* CENTER PANE: Header + Worker Banner + Canvas/L14 + Live Sim Bottom */}
      <section className="lw-center">
        <header className="lw-header-bar">
          <div className="lw-header-top">
            <div className="lw-header-meta">
              <h1 className="lw-header-title">
                <span className="cw-badge cw-badge-computing cw-mono">{level.id}</span>
                <span>{level.title}</span>
                <span className="cw-badge">{level.courseRef}</span>
                <span
                  className="lw-worker-pill"
                  data-status={effectiveWorkerStatus}
                  data-testid="worker-status-pill"
                >
                  {WORKER_STATUS_LABEL[effectiveWorkerStatus]}
                </span>
              </h1>
              <p className="lw-header-goal">{level.goal}</p>
              <span className="lw-formula">{level.formula}</span>
            </div>

            <div className="lw-header-actions">
              {unlockMode === 'demo' && !isSandbox ? (
                <button
                  type="button"
                  className="cw-btn cw-btn-demo"
                  data-testid="load-reference-btn"
                  onClick={handleLoadOfficialReference}
                >
                  <Sparkles size={14} /> 载入官方参考解
                </button>
              ) : null}
              <button
                type="button"
                className="cw-btn cw-btn-computing"
                data-testid="judge-circuit-btn"
                disabled={judgeStatus === 'judging'}
                onClick={() => void handleJudge()}
              >
                <CheckCircle2 size={14} />
                {isSandbox ? '校验电路' : judgeStatus === 'judging' ? '真门级判题中...' : '验证通关'}
              </button>
              <button type="button" className="cw-btn" onClick={handleResetLevel} title="重置当前关卡">
                <RotateCcw size={14} /> 重置
              </button>
            </div>
          </div>
        </header>

        {/* Explicit Worker Error Banner with Retry (never silent hang!) */}
        {effectiveWorkerStatus === 'error' ? (
          <div className="lw-banner" data-kind="error" role="alert" data-testid="worker-error-banner">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <CircleAlert size={15} />
              <strong>仿真线程故障：</strong> {effectiveWorkerError || '未知 Worker 异常'}
            </span>
            <button type="button" className="cw-btn" onClick={handleRetryWorker}>
              <RefreshCw size={13} /> 重试 Worker
            </button>
          </div>
        ) : null}

        {/* User Feedback Notice */}
        {notice ? (
          <div className="lw-banner" data-kind={notice.kind} role="status" data-testid="logic-notice">
            <span>{notice.text}</span>
            <button type="button" className="lw-icon-btn" onClick={() => setNotice(null)}>
              关闭
            </button>
          </div>
        ) : null}

        {/* L14 Editor OR React Flow Gate Canvas */}
        {isProgram && l14ViewMode === 'editor' ? (
          <ProgrammingEditorPanel
            source={l14Source}
            onChangeSource={setL14Source}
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
          />
        ) : (
          <>
            {/* Canvas Toolbar */}
            <div className="lw-toolbar">
              <div className="lw-tool-group">
                {!isProgram ? (
                  <>
                    <button
                      type="button"
                      className="lw-icon-btn"
                      disabled={!levelHistory.past.length}
                      onClick={handleUndo}
                      title="撤销"
                    >
                      <Undo2 size={13} /> 撤销
                    </button>
                    <button
                      type="button"
                      className="lw-icon-btn"
                      disabled={!levelHistory.future.length}
                      onClick={handleRedo}
                      title="重做"
                    >
                      <Redo2 size={13} /> 重做
                    </button>
                    <button
                      type="button"
                      className="lw-icon-btn"
                      disabled={!selection.nodes.length && !selection.wires.length}
                      onClick={handleDeleteSelected}
                      title="删除选中节点或导线"
                    >
                      <Trash2 size={13} /> 删除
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
                      <Package size={13} /> 封装
                    </button>
                    <button
                      type="button"
                      className="lw-icon-btn"
                      disabled={selectedNode?.type !== 'COMPONENT'}
                      onClick={handleExpandSelected}
                      title="展开选中组件"
                    >
                      <UnfoldHorizontal size={13} /> 展开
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
                    <FileCode2 size={13} /> 编辑 ROM
                  </button>
                ) : null}
              </div>

              <div className="lw-tool-group">
                <button
                  type="button"
                  className="lw-icon-btn"
                  onClick={() => void handleAutoLayout()}
                  title="ELK 自动分层整理电路布局"
                >
                  <LayoutGrid size={13} /> 自动布局
                </button>
                <button
                  type="button"
                  className="lw-icon-btn"
                  onClick={() => void flow.zoomIn({ duration: 150 })}
                  aria-label="放大画布"
                >
                  <ZoomIn size={13} />
                </button>
                <button
                  type="button"
                  className="lw-icon-btn"
                  onClick={() => void flow.zoomOut({ duration: 150 })}
                  aria-label="缩小画布"
                >
                  <ZoomOut size={13} />
                </button>
                <button
                  type="button"
                  className="lw-icon-btn"
                  onClick={() => void flow.fitView({ padding: 0.22, duration: 200 })}
                  title="适应画布"
                >
                  <Maximize2 size={13} /> 全览
                </button>
                <button
                  type="button"
                  className="lw-icon-btn"
                  onClick={handleFocusSelection}
                  title="聚焦选中区域"
                >
                  <Crosshair size={13} /> 聚焦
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
                    style={{ width: 120 }}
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
                      style={{ width: 72 }}
                      value={selectedNode.value ?? 0}
                      onChange={(e) => {
                        const v = Math.max(
                          0,
                          Math.min(2 ** (selectedNode.bits ?? 1) - 1, Math.trunc(Number(e.target.value) || 0))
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

            {/* React Flow Canvas */}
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
                <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--grid-dot)" />
              </ReactFlow>
            </div>

            {/* Bottom Live Simulation / Truth Table / Waveform Bar */}
            <div className="lw-bottom-panel">
              <div className="lw-sim-controls">
                <div className="lw-tool-group">
                  {isTemporal ? (
                    <>
                      <button
                        type="button"
                        className="cw-btn cw-btn-computing"
                        onClick={() => simulation.tick()}
                        data-testid="clock-step-btn"
                      >
                        <StepForward size={14} /> 时钟单步 (↑)
                      </button>
                      <button
                        type="button"
                        className="cw-btn"
                        onClick={() => setPlaying((p) => !p)}
                      >
                        {playing ? <Pause size={14} /> : <Play size={14} />}
                        {playing ? '暂停' : '自动运行'}
                      </button>
                      <button
                        type="button"
                        className="cw-btn"
                        onClick={() => {
                          setPlaying(false);
                          simulation.reset();
                        }}
                      >
                        <RotateCcw size={14} /> 清零状态
                      </button>
                      <span className="cw-badge cw-mono" data-testid="clock-cycle-badge">
                        Cycle {simulation.state?.cycle ?? 0}
                      </span>
                    </>
                  ) : (
                    <>
                      <button type="button" className="cw-btn" onClick={stepForward}>
                        <StepForward size={14} /> 下一组输入
                      </button>
                      <button
                        type="button"
                        className="cw-btn"
                        onClick={() => setPlaying((p) => !p)}
                      >
                        {playing ? <Pause size={14} /> : <Play size={14} />}
                        {playing ? '停止轮播' : '自动遍历'}
                      </button>
                    </>
                  )}
                </div>

                {/* Live CPU telemetry summary on L11 / L13 / L14 */}
                {(levelId === 'L11' || levelId === 'L13' || levelId === 'L14') &&
                typeof simulation.values.IR === 'number' ? (
                  <span className="cw-badge cw-badge-computing cw-mono">
                    <Cpu size={12} /> PC={simulation.values.PC} · IR=
                    {simulation.values.IR.toString(16).toUpperCase().padStart(4, '0')} (
                    {instructionLabel(simulation.values.IR)})
                  </span>
                ) : null}

                <div className="lw-tabs" style={{ width: 190 }}>
                  <button
                    type="button"
                    className="lw-tab"
                    data-active={bottomTab === 'cases'}
                    onClick={() => setBottomTab('cases')}
                  >
                    {isTemporal ? '测试序列' : '真值表'}
                  </button>
                  <button
                    type="button"
                    className="lw-tab"
                    data-active={bottomTab === 'waveform'}
                    onClick={() => setBottomTab('waveform')}
                  >
                    时序波形
                  </button>
                </div>
              </div>

              {bottomTab === 'waveform' ? (
                <TimingWaveform
                  frames={simulation.trace ?? []}
                  inputs={level.inputPorts}
                  outputs={level.outputPorts}
                />
              ) : isSandbox ? (
                <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
                  自由沙盒模式：可直接点击画布上的输入开关/数字框观察实时信号，或切换到“时序波形”观察 DFF / RAM 随周期变化。
                </p>
              ) : level.mode === 'combinational' ? (
                <div className="lw-table-wrap">
                  <table className="lw-table">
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
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginTop: 6,
                        fontSize: 'var(--text-xs)',
                      }}
                    >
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
                  <table className="lw-table">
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
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginTop: 6,
                        fontSize: 'var(--text-xs)',
                      }}
                    >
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
          </>
        )}
      </section>

      {/* RIGHT PANE: Hints, P1 Diagnostics Panel, P1 Course Contrast Cards */}
      <aside className="lw-pane lw-pane-right" aria-label="诊断、提示与课程对照">
        {/* Quick Carry vs V Interactive Presets on L05 and L10 */}
        {levelId === 'L05' || levelId === 'L10' ? (
          <section className="lw-diag-card" aria-label="Carry 与溢出 V 快捷实验">
            <div className="lw-section-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <GitBranch size={13} /> Carry vs V 经典边界一键注入
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {levelId === 'L05' ? (
                <>
                  <button
                    type="button"
                    className="lw-icon-btn cw-mono"
                    onClick={() => setInputsByLevel((p) => ({ ...p, L05: { A: 7, B: 15 } }))}
                  >
                    7 − (−1) [C=0, V=1]
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn cw-mono"
                    onClick={() => setInputsByLevel((p) => ({ ...p, L05: { A: 0, B: 1 } }))}
                  >
                    0 − 1 [C=0, V=0]
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn cw-mono"
                    onClick={() => setInputsByLevel((p) => ({ ...p, L05: { A: 8, B: 1 } }))}
                  >
                    (−8) − 1 [C=1, V=1]
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn cw-mono"
                    onClick={() => setInputsByLevel((p) => ({ ...p, L05: { A: 15, B: 15 } }))}
                  >
                    (−1) − (−1) [C=1, V=0]
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="lw-icon-btn cw-mono"
                    onClick={() => setInputsByLevel((p) => ({ ...p, L10: { A: 127, B: 1, Op: 0 } }))}
                  >
                    127 + 1 [C=0, V=1]
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn cw-mono"
                    onClick={() => setInputsByLevel((p) => ({ ...p, L10: { A: 255, B: 1, Op: 0 } }))}
                  >
                    255 + 1 / −1+1 [C=1, V=0]
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn cw-mono"
                    onClick={() => setInputsByLevel((p) => ({ ...p, L10: { A: 128, B: 128, Op: 0 } }))}
                  >
                    −128 + −128 [C=1, V=1]
                  </button>
                  <button
                    type="button"
                    className="lw-icon-btn cw-mono"
                    onClick={() => setInputsByLevel((p) => ({ ...p, L10: { A: 0, B: 1, Op: 1 } }))}
                  >
                    0 − 1 [C=1, V=0]
                  </button>
                </>
              )}
            </div>
          </section>
        ) : null}

        {/* P1 Persistent Diagnostics Panel */}
        <DiagnosticsPanel
          diagnostics={diagnostics}
          onFocusNode={handleFocusNode}
          onClearRejections={() =>
            setRejectedByLevel((prev) => ({ ...prev, [levelId]: [] }))
          }
        />

        {/* P1 Course Contrast Card (L05, L06, L10, L11, L13, L14) */}
        {level.courseContrast ? (
          <CourseContrastCard
            title={level.courseContrast.title}
            courseRef={level.courseContrast.courseRef}
            accent="computing"
            leftTitle={level.courseContrast.leftTitle}
            leftBody={
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>
                {level.courseContrast.leftPoints.map((pt, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>
                    {pt}
                  </li>
                ))}
              </ul>
            }
            rightTitle={level.courseContrast.rightTitle}
            rightBody={
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>
                {level.courseContrast.rightPoints.map((pt, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>
                    {pt}
                  </li>
                ))}
              </ul>
            }
            takeaway={level.courseContrast.takeaway}
          />
        ) : null}

        {/* Progressive Hints */}
        <section className="lw-diag-card" aria-label="分级提示">
          <div className="cw-card-header" style={{ alignItems: 'center' }}>
            <h3
              className="cw-card-title"
              style={{ fontSize: 'var(--text-sm)', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <HelpCircle size={15} /> 分级引导提示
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
      </aside>

      {/* Package Custom Component Modal */}
      {packageModalOpen ? (
        <div className="lw-modal-backdrop" onClick={() => setPackageModalOpen(false)}>
          <div className="lw-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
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
          <div className="lw-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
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
    </div>
  );
}

export function LogicWorkbench(props: TrackWorkbenchProps) {
  return (
    <ReactFlowProvider>
      <LogicWorkbenchInner {...props} />
    </ReactFlowProvider>
  );
}
