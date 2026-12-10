import type {
  Circuit,
  CircuitGraph,
  CircuitNode,
  ComponentLibrary,
  Inputs,
  LogicLevelId,
  Wire,
} from '../engine/contracts.ts';
import { estimateNodeSize } from '../engine/layout.ts';
import { createCircuit, getPorts } from '../engine/model.ts';
import {
  getLogicLevel,
  isProgrammingLevel,
  L14_REFERENCE_ASSEMBLY,
} from './catalog.ts';
import {
  programmingMachine,
  referenceCircuit,
  teachingLibrary,
} from './referenceCircuits.ts';

export type LogicAutoSolveStageKind =
  | 'prepare'
  | 'place_nodes'
  | 'connect_wires'
  | 'preview_circuit'
  | 'stream_assembly'
  | 'assemble_rom'
  | 'preview_program';

export interface LogicAutoSolveStepSpec {
  readonly kind: LogicAutoSolveStageKind;
  readonly label: string;
  readonly durationMs: number;
  /** Full circuit snapshot after this step completes (always valid & monotonically built). */
  readonly circuit: Circuit;
  /** Node IDs newly placed in this step for pop-in highlight animation. */
  readonly appearingNodeIds: readonly string[];
  /** Wire IDs newly connected in this step for signal-pulse highlight animation. */
  readonly appearingWireIds: readonly string[];
  /** Optional illustrative inputs applied during live preview step. */
  readonly previewInputs?: Inputs;
  /** Optional second probe inputs applied mid-preview so students see 0/1 transitions live. */
  readonly previewFollowupInputs?: Inputs;
  /** Whether to trigger a real rising-edge clock tick on the preview step. */
  readonly previewTick?: boolean;
  /** Number of visible rising-edge clock ticks on sequential preview steps (defaults to 1 when previewTick is true). */
  readonly previewTicks?: number;
  /** For L14 assembly streaming: lines fed into streamLines(). */
  readonly assemblyLines?: readonly string[];
  /** For L14 assembly steps: complete assembly source at the end of this step. */
  readonly assemblySource?: string;
  /** For L14 preview step: number of visible instructions to step on the gate-level CPU. */
  readonly previewInstructionCount?: number;
}

export interface LogicAutoSolvePlan {
  readonly levelId: LogicLevelId;
  readonly mode: 'circuit' | 'program';
  readonly requiredLibrary: ComponentLibrary;
  readonly steps: readonly LogicAutoSolveStepSpec[];
  readonly finalCircuit: Circuit;
  readonly finalAssemblySource?: string;
  readonly totalDurationMs: number;
}

export interface LogicAutoSolveFinalState {
  readonly levelId: LogicLevelId;
  readonly circuit: Circuit;
  readonly library: ComponentLibrary;
  readonly assemblySource?: string;
}

const PREVIEW_CONFIG: Partial<
  Record<
    LogicLevelId,
    { inputs: Inputs; followupInputs?: Inputs; tick?: boolean; ticks?: number }
  >
> = {
  L01: { inputs: { A: 0 }, followupInputs: { A: 1 } },
  L02: { inputs: { A: 1, B: 1 } },
  L03: { inputs: { A1: 1, B1: 0, A4: 5, B4: 10, S: 1 } },
  L04: { inputs: { A: 6, B: 7, Cin: 1 } },
  L05: { inputs: { A: 7, B: 15 } },
  L06: { inputs: { D: 1, E: 1, R: 0 }, tick: true, ticks: 2 },
  L07: { inputs: { D: 42, RegE: 1, CntE: 1, Down: 0, R: 0 }, tick: true, ticks: 2 },
  L08: { inputs: { D: 9, E: 1, R: 0 }, tick: true, ticks: 2 },
  L09: { inputs: { Addr: 1, D: 11, W: 1, R: 0 }, tick: true, ticks: 2 },
  L10: { inputs: { A: 127, B: 1, Op: 0 } },
  L11: { inputs: { E: 1, Jump: 0, Target: 0, R: 0 }, tick: true, ticks: 2 },
  L12: { inputs: { Instruction: 0x2000, Z: 0, E: 1, Stop: 0, R: 0 }, tick: true, ticks: 2 },
  L13: { inputs: { E: 1, R: 0 }, tick: true, ticks: 2 },
  'S-LOGIC': { inputs: { A: 1, B: 0, BusA: 5 } },
};

/** Collects the exact transitive teachingLibrary closure required by `graph`. */
function collectRequiredLibrary(
  graph: CircuitGraph,
  bank: ComponentLibrary
): ComponentLibrary {
  const needed = new Set<string>();
  const visit = (sub: CircuitGraph) => {
    for (const node of sub.nodes) {
      if (node.type === 'COMPONENT' && node.componentKey && !needed.has(node.componentKey)) {
        const def = bank[node.componentKey];
        if (!def) continue;
        needed.add(node.componentKey);
        visit(def.graph);
      }
    }
  };
  visit(graph);
  return Object.fromEntries(
    [...needed].sort().map((compKey) => [compKey, structuredClone(bank[compKey])])
  );
}

/** Detects whether a node contains clocked state (DFF / RAM / sequential subcomponent). */
function isStateHolderNode(
  node: CircuitNode,
  library: ComponentLibrary,
  memo = new Map<string, boolean>()
): boolean {
  if (node.type === 'DFF' || node.type === 'RAM') return true;
  if (node.type !== 'COMPONENT' || !node.componentKey) return false;
  if (memo.has(node.componentKey)) return memo.get(node.componentKey)!;
  memo.set(node.componentKey, false);
  const def = library[node.componentKey];
  if (!def) return false;
  const sequential = def.graph.nodes.some((child) => isStateHolderNode(child, library, memo));
  memo.set(node.componentKey, sequential);
  return sequential;
}

function nodeCaption(node: CircuitNode): string {
  return node.alias ? `${node.alias}(${node.type === 'COMPONENT' ? node.label : node.type})` : node.label;
}

interface TopologicalResult {
  readonly fixedNodes: CircuitNode[];
  readonly layers: CircuitNode[][];
  readonly nodeLayer: Map<string, number>;
}

/**
 * Computes deterministic Kahn/BFS topological layers from fixed INPUT/ROM sources
 * through intermediate gates/components to OUTPUT sinks.
 * Handles sequential clock-edge feedback cycles (L06, L07, L13) by breaking cycles
 * cleanly at state-holding boundaries (DFF / RAM / sequential components).
 */
function computeTopologicalLayers(
  circuit: Circuit,
  library: ComponentLibrary
): TopologicalResult {
  const level = getLogicLevel(circuit.levelId);
  const fixedRomId = level.fixedRomId;
  const isFixed = (n: CircuitNode) =>
    n.type === 'INPUT' || n.type === 'OUTPUT' || (Boolean(fixedRomId) && n.id === fixedRomId);

  const fixedNodes = circuit.nodes.filter(isFixed);
  const placeableNodes = circuit.nodes.filter((n) => !isFixed(n));
  const placeableSet = new Set(placeableNodes.map((n) => n.id));
  const orderIndex = new Map(placeableNodes.map((n, idx) => [n.id, idx]));

  // Build effective directed edges among placeable nodes (forwarding across fixed ROM if present)
  const upstreamByNode = new Map<string, Set<string>>();
  const downstreamByNode = new Map<string, Set<string>>();
  for (const node of placeableNodes) {
    upstreamByNode.set(node.id, new Set());
    downstreamByNode.set(node.id, new Set());
  }

  const fixedRomDrivers = new Set<string>();
  if (fixedRomId) {
    for (const wire of circuit.wires) {
      if (wire.target === fixedRomId && placeableSet.has(wire.source)) {
        fixedRomDrivers.add(wire.source);
      }
    }
  }

  const addDep = (src: string, dst: string) => {
    if (src === dst || !placeableSet.has(src) || !placeableSet.has(dst)) return;
    upstreamByNode.get(dst)!.add(src);
    downstreamByNode.get(src)!.add(dst);
  };

  for (const wire of circuit.wires) {
    if (placeableSet.has(wire.source) && placeableSet.has(wire.target)) {
      addDep(wire.source, wire.target);
    } else if (fixedRomId && wire.source === fixedRomId && placeableSet.has(wire.target)) {
      for (const driver of fixedRomDrivers) {
        addDep(driver, wire.target);
      }
    }
  }

  const inDegree = new Map<string, number>();
  for (const node of placeableNodes) {
    inDegree.set(node.id, upstreamByNode.get(node.id)!.size);
  }

  const nodeById = new Map(placeableNodes.map((n) => [n.id, n]));
  const unplaced = new Set(placeableNodes.map((n) => n.id));
  const layers: CircuitNode[][] = [];
  const stateMemo = new Map<string, boolean>();

  while (unplaced.size > 0) {
    let frontier = [...unplaced]
      .filter((id) => (inDegree.get(id) ?? 0) === 0)
      .sort((a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0));

    if (frontier.length === 0) {
      // Sequential feedback loop: break cycle deterministically at state-holding boundaries
      const remaining = [...unplaced].sort(
        (a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0)
      );
      const stateHolders = remaining.filter((id) =>
        isStateHolderNode(nodeById.get(id)!, library, stateMemo)
      );
      const candidates = stateHolders.length > 0 ? stateHolders : remaining;
      const minDeg = Math.min(...candidates.map((id) => inDegree.get(id) ?? 0));
      frontier = candidates.filter((id) => (inDegree.get(id) ?? 0) === minDeg);
    }

    const layerNodes = frontier.map((id) => nodeById.get(id)!);
    layers.push(layerNodes);

    for (const id of frontier) {
      unplaced.delete(id);
    }
    for (const id of frontier) {
      for (const nextId of downstreamByNode.get(id) ?? []) {
        if (unplaced.has(nextId)) {
          inDegree.set(nextId, Math.max(0, (inDegree.get(nextId) ?? 0) - 1));
        }
      }
    }
  }

  const nodeLayer = new Map<string, number>();
  for (const node of fixedNodes) {
    if (node.type === 'INPUT') {
      nodeLayer.set(node.id, 0);
    } else if (node.type === 'OUTPUT') {
      nodeLayer.set(node.id, layers.length + 1);
    }
  }
  layers.forEach((layer, idx) => {
    for (const node of layer) {
      nodeLayer.set(node.id, idx + 1);
    }
  });
  if (fixedRomId) {
    const driverLayers = [...fixedRomDrivers].map((id) => nodeLayer.get(id) ?? 0);
    const maxDriver = driverLayers.length > 0 ? Math.max(...driverLayers) : 0;
    nodeLayer.set(fixedRomId, maxDriver + 0.5);
  }

  return { fixedNodes, layers, nodeLayer };
}

/**
 * Applies crisp left-to-right column positions derived from topological layers
 * for non-CPU circuits (L01..L10, L12, S-LOGIC), while preserving the hand-crafted
 * CPU architecture layout on L11 / L13 / L14.
 */
function applyCleanTopologicalLayout(
  circuit: Circuit,
  topo: TopologicalResult,
  library: ComponentLibrary
): Circuit {
  if (circuit.levelId === 'L11' || circuit.levelId === 'L13' || circuit.levelId === 'L14') {
    return structuredClone(circuit);
  }

  const inputs = topo.fixedNodes.filter((n) => n.type === 'INPUT');
  const outputs = topo.fixedNodes.filter((n) => n.type === 'OUTPUT');
  const columns: CircuitNode[][] = [inputs, ...topo.layers, outputs].filter(
    (col) => col.length > 0
  );

  const sizeOf = (node: CircuitNode) => {
    try {
      return estimateNodeSize(node.type, getPorts(node, library));
    } catch {
      return { width: 136, height: 108 };
    }
  };

  const vGap = 32;
  const hGap = 86;
  const colHeights = columns.map((col) =>
    col.reduce((sum, node) => sum + sizeOf(node).height, 0) + Math.max(0, col.length - 1) * vGap
  );
  const maxHeight = Math.max(120, ...colHeights);

  const positions = new Map<string, { x: number; y: number }>();
  let cursorX = 48;

  columns.forEach((col, colIndex) => {
    const colWidth = Math.max(...col.map((node) => sizeOf(node).width));
    let cursorY = Math.max(48, Math.round(48 + (maxHeight - colHeights[colIndex]) / 2));
    for (const node of col) {
      const sz = sizeOf(node);
      positions.set(node.id, {
        x: Math.round(cursorX + (colWidth - sz.width) / 2),
        y: Math.round(cursorY),
      });
      cursorY += sz.height + vGap;
    }
    cursorX += colWidth + hGap;
  });

  return {
    ...structuredClone(circuit),
    nodes: circuit.nodes.map((node) => ({
      ...structuredClone(node),
      position: positions.get(node.id) ?? { ...node.position },
    })),
  };
}

function batchTopologicalNodes(layers: readonly CircuitNode[][]): CircuitNode[][] {
  const flat = layers.flat();
  const total = flat.length;
  if (total === 0) return [];

  const maxBatchSize = total <= 4 ? 1 : total <= 10 ? 2 : 3;

  // First try respecting layer boundaries
  const byLayer: CircuitNode[][] = [];
  for (const layer of layers) {
    for (let i = 0; i < layer.length; i += maxBatchSize) {
      byLayer.push(layer.slice(i, i + maxBatchSize));
    }
  }

  // Keep total node steps brisk (<= 7 batches) while preserving strict topological order
  if (byLayer.length <= 7) {
    return byLayer;
  }

  const packed: CircuitNode[][] = [];
  for (let i = 0; i < flat.length; i += maxBatchSize) {
    packed.push(flat.slice(i, i + maxBatchSize));
  }
  return packed;
}

function batchSignalFlowWires(
  wires: readonly Wire[],
  nodeLayer: ReadonlyMap<string, number>
): Wire[][] {
  if (wires.length === 0) return [];

  const indexed = wires.map((wire, index) => ({ wire, index }));
  indexed.sort((a, b) => {
    const srcDiff = (nodeLayer.get(a.wire.source) ?? 0) - (nodeLayer.get(b.wire.source) ?? 0);
    if (srcDiff !== 0) return srcDiff;
    const dstDiff = (nodeLayer.get(a.wire.target) ?? 0) - (nodeLayer.get(b.wire.target) ?? 0);
    if (dstDiff !== 0) return dstDiff;
    return a.index - b.index;
  });

  const sorted = indexed.map((item) => item.wire);
  const count = sorted.length;
  const targetBatches =
    count <= 4 ? count : count <= 7 ? 4 : count <= 22 ? 5 : 6;

  const batches: Wire[][] = [];
  let offset = 0;
  for (let b = 0; b < targetBatches && offset < count; b += 1) {
    const remainingItems = count - offset;
    const remainingBatches = targetBatches - b;
    const size = Math.ceil(remainingItems / remainingBatches);
    batches.push(sorted.slice(offset, offset + size));
    offset += size;
  }
  return batches;
}

function buildProgramAutoSolvePlan(levelId: LogicLevelId): LogicAutoSolvePlan {
  const bank = teachingLibrary();
  const starterCpu = programmingMachine(levelId);
  const finalCircuit = referenceCircuit(levelId);
  const requiredLibrary = collectRequiredLibrary(finalCircuit, bank);
  const assemblyLines = L14_REFERENCE_ASSEMBLY.split('\n');
  const streamDurationMs = Math.max(4200, assemblyLines.length * 180);

  const steps: LogicAutoSolveStepSpec[] = [
    {
      kind: 'prepare',
      label: '复位固定门级 8 位 CPU 并清空 ROM 指令槽',
      durationMs: 500,
      circuit: structuredClone(starterCpu),
      appearingNodeIds: [],
      appearingWireIds: [],
      assemblySource: '',
    },
    {
      kind: 'stream_assembly',
      label: `逐行流式编写 ${assemblyLines.length} 行门级 CPU 倒数循环汇编程序`,
      durationMs: streamDurationMs,
      circuit: structuredClone(starterCpu),
      appearingNodeIds: [],
      appearingWireIds: [],
      assemblyLines,
      assemblySource: L14_REFERENCE_ASSEMBLY,
    },
    {
      kind: 'assemble_rom',
      label: '汇编为 8 条 16 位机器字并烧录至真门级 CPU ROM',
      durationMs: 900,
      circuit: structuredClone(finalCircuit),
      appearingNodeIds: ['program'],
      appearingWireIds: [],
      assemblySource: L14_REFERENCE_ASSEMBLY,
    },
    {
      kind: 'preview_program',
      label: '在真门级 CPU 上逐条预览执行（LOAD 240 → STORE 242 → MOVI B,1 → OUT）',
      durationMs: 2600,
      circuit: structuredClone(finalCircuit),
      appearingNodeIds: [],
      appearingWireIds: [],
      assemblySource: L14_REFERENCE_ASSEMBLY,
      previewInstructionCount: 4,
    },
  ];

  const totalDurationMs = steps.reduce((sum, s) => sum + s.durationMs, 0);
  return {
    levelId,
    mode: 'program',
    requiredLibrary,
    steps,
    finalCircuit: structuredClone(finalCircuit),
    finalAssemblySource: L14_REFERENCE_ASSEMBLY,
    totalDurationMs,
  };
}

/**
 * Pure builder producing a smooth, topologically-ordered Auto-Solve animation plan
 * for every graded gate-level lesson `L01..L14` (plus `S-LOGIC` starter example).
 */
export function buildLogicAutoSolvePlan(levelId: LogicLevelId): LogicAutoSolvePlan {
  if (isProgrammingLevel(levelId)) {
    return buildProgramAutoSolvePlan(levelId);
  }

  const level = getLogicLevel(levelId);
  const bank = teachingLibrary();
  const rawReference = referenceCircuit(levelId);
  const requiredLibrary = collectRequiredLibrary(rawReference, bank);
  const rawTopo = computeTopologicalLayers(rawReference, requiredLibrary);
  const targetCircuit = applyCleanTopologicalLayout(rawReference, rawTopo, requiredLibrary);
  const topo = computeTopologicalLayers(targetCircuit, requiredLibrary);

  const nodeBatches = batchTopologicalNodes(topo.layers);
  const wireBatches = batchSignalFlowWires(targetCircuit.wires, topo.nodeLayer);

  // Human-readable 1x teaching cadence (~6.0s-11.0s at 1x; 0.5x lecture mode; 2x brisk mode)
  const middleStepCount = Math.max(1, nodeBatches.length + wireBatches.length);
  const prepareMs = middleStepCount <= 4 ? 550 : 520;
  const placeMs =
    middleStepCount <= 5 ? 900 : middleStepCount <= 7 ? 860 : middleStepCount <= 11 ? 800 : 750;
  const wireMs =
    middleStepCount <= 5 ? 800 : middleStepCount <= 7 ? 760 : middleStepCount <= 11 ? 700 : 660;
  const previewMs = middleStepCount <= 4 ? 2150 : middleStepCount <= 7 ? 1300 : 1150;

  const steps: LogicAutoSolveStepSpec[] = [];
  const placedNodes: CircuitNode[] = topo.fixedNodes.map((n) => structuredClone(n));
  const placedWires: Wire[] = [];
  const nodeLabelMap = new Map(targetCircuit.nodes.map((n) => [n.id, nodeCaption(n)]));

  const makeSnapshot = (rev: number): Circuit => ({
    levelId,
    revision: rev,
    nodes: placedNodes.map((n) => structuredClone(n)),
    wires: placedWires.map((w) => structuredClone(w)),
  });

  // Stage 1: Clear non-fixed nodes/wires & install required teaching library closure
  const depCount = Object.keys(requiredLibrary).length;
  steps.push({
    kind: 'prepare',
    label:
      depCount > 0
        ? `保留固定端口、清理画布，并准备 ${depCount} 个前置教学模块依赖`
        : '保留固定输入/输出端口，清理画布准备拓扑搭门',
    durationMs: prepareMs,
    circuit: makeSnapshot(0),
    appearingNodeIds: [],
    appearingWireIds: [],
  });

  // Stage 2: Place gates/components in smooth topological batches (1-3 per batch)
  nodeBatches.forEach((batch, idx) => {
    for (const node of batch) {
      placedNodes.push(structuredClone(node));
    }
    const names = batch.map((n) => nodeCaption(n)).join('、');
    steps.push({
      kind: 'place_nodes',
      label: `拓扑放置元件（${idx + 1}/${nodeBatches.length}）：${names}`,
      durationMs: placeMs,
      circuit: makeSnapshot(steps.length),
      appearingNodeIds: batch.map((n) => n.id),
      appearingWireIds: [],
    });
  });

  // Stage 3: Connect wires in signal-flow order until 100% electrically identical to referenceCircuit
  wireBatches.forEach((batch, idx) => {
    for (const wire of batch) {
      placedWires.push(structuredClone(wire));
    }
    const first = batch[0];
    const fromName = nodeLabelMap.get(first.source) ?? first.source;
    const toName = nodeLabelMap.get(first.target) ?? first.target;
    const suffix = batch.length > 1 ? ` 等 ${batch.length} 条信号线` : '';
    steps.push({
      kind: 'connect_wires',
      label: `按信号流连线（${idx + 1}/${wireBatches.length}）：${fromName} → ${toName}${suffix}`,
      durationMs: wireMs,
      circuit: makeSnapshot(steps.length),
      appearingNodeIds: [],
      appearingWireIds: batch.map((w) => w.id),
    });
  });

  // Ensure final circuit matches targetCircuit's exact node/wire sets
  const finalSnapshot = makeSnapshot(steps.length);
  const preview = PREVIEW_CONFIG[levelId];
  const isSeq = level.mode === 'sequential';

  // Stage 4: Live simulation / clock edge preview so 0/1 signals illuminate
  steps.push({
    kind: 'preview_circuit',
    label: isSeq
      ? '注入示例信号并推进时钟上升沿，点亮实时 0/1 电平与时序波形'
      : preview?.followupInputs
        ? '注入示例输入并实时切换电平，验证 0/1 输出翻转'
        : '注入示例输入并启动真门级仿真，点亮实时 0/1 电平',
    durationMs: previewMs,
    circuit: finalSnapshot,
    appearingNodeIds: [],
    appearingWireIds: [],
    ...(preview
      ? {
          previewInputs: { ...preview.inputs },
          ...(preview.followupInputs
            ? { previewFollowupInputs: { ...preview.followupInputs } }
            : {}),
          previewTick: Boolean(preview.tick),
          ...(preview.ticks ? { previewTicks: preview.ticks } : {}),
        }
      : {}),
  });

  const totalDurationMs = steps.reduce((sum, s) => sum + s.durationMs, 0);
  return {
    levelId,
    mode: 'circuit',
    requiredLibrary,
    steps,
    finalCircuit: structuredClone(finalSnapshot),
    totalDurationMs,
  };
}

/**
 * Pure helper executing `buildLogicAutoSolvePlan(levelId)` to completion and returning
 * the resulting circuit, required library closure, and optional assembly source
 * so tests can directly run real `judge()` on every plan's output.
 */
export function applyLogicAutoSolveFinalState(levelId: LogicLevelId): LogicAutoSolveFinalState {
  const plan = buildLogicAutoSolvePlan(levelId);
  const lastStep = plan.steps.at(-1);
  return {
    levelId,
    circuit: structuredClone(lastStep ? lastStep.circuit : createCircuit(levelId)),
    library: structuredClone(plan.requiredLibrary),
    ...(plan.finalAssemblySource !== undefined
      ? { assemblySource: plan.finalAssemblySource }
      : {}),
  };
}
