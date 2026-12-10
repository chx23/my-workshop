import {
  Background,
  BackgroundVariant,
  ReactFlow,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { Circuit, ComponentLibrary, Signal } from '../engine/contracts.ts';
import { findUnconnectedInputPorts } from '../engine/diagnostics.ts';
import { createId } from '../engine/id.ts';
import { getPorts } from '../engine/ports.ts';
import type { ProbeSnapshot } from '../engine/probe.ts';
import type { CircuitAction, LogicFocus, NodeKind } from '../levels/circuitRuntime.ts';
import { GateNode, nodeTitle, signalTone, type GateFlowNode } from './GateNode.tsx';

const NODE_TYPES = { gate: GateNode };

export interface PaletteDrop {
  readonly kind: NodeKind;
  readonly bits?: number;
  readonly componentKey?: string;
}

export const DND_MIME = 'application/x-logic-part';

// Stable empties: fresh `{}` / `[]` per render would re-derive nodes and loop through setNodes.
const NO_PORTS: Readonly<Record<string, Signal>> = {};
const NO_IDS: readonly string[] = [];

export interface CircuitEditorProps {
  readonly circuit: Circuit;
  readonly library: ComponentLibrary;
  readonly fixedIds: readonly string[];
  readonly snapshot: ProbeSnapshot | null;
  readonly inputs: Readonly<Record<string, number>>;
  readonly selection: readonly string[];
  readonly fresh: readonly string[];
  readonly focus: LogicFocus | null;
  readonly cone: ReadonlySet<string>;
  readonly readOnly: boolean;
  readonly dispatch: (action: CircuitAction) => void;
}

export function CircuitEditor(props: CircuitEditorProps) {
  const { circuit, library, snapshot, selection, readOnly, dispatch, focus, cone } = props;
  const rf = useReactFlow();
  const ports = snapshot?.ports ?? NO_PORTS;
  const dangling = useMemo(() => {
    try {
      return findUnconnectedInputPorts(circuit, library);
    } catch {
      return [];
    }
  }, [circuit, library]);
  const wrongOutputs = focus?.kind === 'row' ? focus.mismatches : NO_IDS;

  const onInput = useCallback((port: string, value: number) => dispatch({ type: 'setInput', port, value }), [dispatch]);

  const derivedNodes = useMemo<GateFlowNode[]>(() => {
    const arriving = new Map<string, Record<string, Signal>>();
    for (const w of circuit.wires) {
      const rec = arriving.get(w.target) ?? {};
      rec[w.targetHandle] = ports[`${w.source}:${w.sourceHandle}`];
      arriving.set(w.target, rec);
    }
    return circuit.nodes.map((n) => {
      let p: ReturnType<typeof getPorts>;
      try {
        p = getPorts(n, library);
      } catch {
        p = { inputs: [], outputs: [] };
      }
      const values: Record<string, Signal> = {};
      for (const o of p.outputs) values[o.id] = ports[`${n.id}:${o.id}`];
      const fixed = props.fixedIds.includes(n.id);
      return {
        id: n.id,
        type: 'gate' as const,
        position: n.position,
        selected: selection.includes(n.id),
        deletable: !fixed && !readOnly,
        draggable: !readOnly,
        data: {
          node: n,
          title: nodeTitle(n),
          ports: p,
          values,
          arriving: arriving.get(n.id) ?? {},
          dangling: dangling.filter((d) => d.nodeId === n.id).map((d) => d.portId),
          wrong: wrongOutputs.includes(n.id),
          expected: focus?.kind === 'row' ? focus.expected[n.id] : undefined,
          fresh: props.fresh.includes(n.id),
          fixed,
          inputValue: n.type === 'INPUT' ? props.inputs[n.id] ?? 0 : undefined,
          readOnly,
          onInput,
        },
      };
    });
  }, [circuit, library, ports, selection, dangling, wrongOutputs, focus, props.fresh, props.fixedIds, props.inputs, readOnly, onInput]);

  const derivedEdges = useMemo<Edge[]>(
    () =>
      circuit.wires.map((w) => {
        const v = ports[`${w.source}:${w.sourceHandle}`];
        const tone = cone.has(w.id) ? 'bad' : signalTone(v);
        return {
          id: w.id,
          source: w.source,
          sourceHandle: w.sourceHandle,
          target: w.target,
          targetHandle: w.targetHandle,
          type: 'smoothstep',
          className: `lg-wire lg-wire--${tone}`,
          deletable: !readOnly,
        };
      }),
    [circuit.wires, ports, cone, readOnly]
  );

  const [nodes, setNodes] = useState(derivedNodes);
  const [edges, setEdges] = useState(derivedEdges);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  useEffect(() => setNodes(derivedNodes), [derivedNodes]);
  useEffect(() => setEdges(derivedEdges), [derivedEdges]);

  const editorSelect = useRef<string | null>(null);

  const onNodesChange = useCallback(
    (changes: NodeChange<GateFlowNode>[]) => {
      const next = applyNodeChanges(changes, nodesRef.current);
      setNodes(next);
      if (changes.some((c) => c.type === 'select')) {
        const ids = next.filter((n) => n.selected).map((n) => n.id);
        editorSelect.current = ids[0] ?? null;
        dispatch({ type: 'select', ids });
      }
    },
    [dispatch]
  );
  const onEdgesChange = useCallback((changes: EdgeChange[]) => setEdges((es) => applyEdgeChanges(changes, es)), []);

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || !c.sourceHandle || !c.targetHandle) return;
      dispatch({ type: 'connect', id: createId('w'), source: c.source, sourceHandle: c.sourceHandle, target: c.target, targetHandle: c.targetHandle });
    },
    [dispatch]
  );

  // Keep the whole board in view when parts appear or the layout is tidied.
  const layoutKey = `${circuit.nodes.length}:${props.fixedIds.map((id) => {
    const n = circuit.nodes.find((x) => x.id === id);
    return n ? `${n.position.x},${n.position.y}` : '';
  }).join(';')}`;
  useEffect(() => {
    const t = window.setTimeout(() => void rf.fitView({ padding: 0.12, duration: 260, maxZoom: 1.1 }), 30);
    return () => window.clearTimeout(t);
  }, [layoutKey, rf]);

  // A chip clicked in the 3D view: bring it into the editor's view.
  const focusId = selection.length === 1 ? selection[0] : null;
  useEffect(() => {
    if (!focusId || focusId === editorSelect.current) return;
    const n = circuit.nodes.find((x) => x.id === focusId);
    if (n) void rf.setCenter(n.position.x + 60, n.position.y + 40, { zoom: Math.max(rf.getZoom(), 0.9), duration: 320 });
    editorSelect.current = focusId;
  }, [focusId, circuit.nodes, rf]);

  const onDrop = useCallback(
    (e: DragEvent) => {
      const raw = e.dataTransfer.getData(DND_MIME);
      if (!raw || readOnly) return;
      e.preventDefault();
      const part = JSON.parse(raw) as PaletteDrop;
      const pos = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      dispatch({ type: 'addNode', id: createId(part.kind === 'COMPONENT' ? 'chip' : part.kind.toLowerCase()), kind: part.kind, bits: part.bits, componentKey: part.componentKey, position: { x: Math.round(pos.x - 48), y: Math.round(pos.y - 30) } });
    },
    [dispatch, readOnly, rf]
  );

  return (
    <div className="lg-canvas" data-testid="logic-canvas" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStop={(_, node) => dispatch({ type: 'moveNode', id: node.id, position: { x: Math.round(node.position.x), y: Math.round(node.position.y) } })}
        onDelete={({ nodes: ns, edges: es }) => dispatch({ type: 'remove', nodeIds: ns.map((n) => n.id), wireIds: es.map((e) => e.id) })}
        deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
        nodesConnectable={!readOnly}
        elementsSelectable
        minZoom={0.15}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
        colorMode="dark"
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
      </ReactFlow>
    </div>
  );
}
