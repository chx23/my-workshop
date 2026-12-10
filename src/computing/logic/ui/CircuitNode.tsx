import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import { Combine, Hash, Lightbulb, LockKeyhole, MemoryStick, Package, Power, Split } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GateType, NodeType, Port, Signal } from '../../../worlds/logic/engine/contracts.ts';
import { estimateNodeSize } from '../../../worlds/logic/engine/layout.ts';

export interface CircuitNodeData extends Record<string, unknown> {
  kind: NodeType;
  label: string;
  alias?: string;
  value: Signal;
  bits: number;
  ports: { inputs: Port[]; outputs: Port[] };
  portValues: Record<string, Signal>;
  inputValues: Record<string, Signal>;
  unconnectedPortIds: string[];
  pending: string | null;
  focused: boolean;
  failed: boolean;
  appearing?: boolean;
  readOnly?: boolean;
  fixed?: boolean;
  onToggle: (id: string) => void;
  onValue: (id: string, value: number) => void;
  onPort: (id: string, handle: string, direction: 'input' | 'output') => void;
}

export type FlowNode = Node<CircuitNodeData, 'circuit'>;

export function portTop(index: number, total: number): number {
  if (total <= 1) return 60;
  if (total === 2) return 48 + index * 30;
  return 44 + index * 26;
}

function signalState(value: Signal): 'high' | 'low' | 'unknown' {
  if (typeof value === 'string') return 'unknown';
  return value > 0 ? 'high' : 'low';
}

export function GateSymbol({ type, small = false }: { type: GateType; small?: boolean }) {
  if (type === 'DFF' || type === 'ROM' || type === 'RAM') {
    return (
      <MemoryStick
        size={small ? 14 : 22}
        aria-label={type === 'DFF' ? 'DFF 触发器' : `${type} 存储器`}
      />
    );
  }
  if (type === 'SPLIT' || type === 'JOIN' || type === 'CONST') {
    const Icon = type === 'SPLIT' ? Split : type === 'JOIN' ? Combine : Hash;
    return <Icon size={small ? 14 : 20} aria-label={type} />;
  }
  const orShape = type === 'OR' || type === 'XOR' || type === 'XNOR';
  return (
    <svg
      className={small ? 'lw-gate-symbol small' : 'lw-gate-symbol'}
      viewBox="0 0 100 64"
      aria-label={`${type} 逻辑门`}
    >
      {type === 'NOT' ? (
        <>
          <path d="M18 8 L18 56 L67 32 Z" />
          <circle cx="73" cy="32" r="6" />
          <path d="M5 32 H18 M79 32 H95" />
        </>
      ) : (
        <>
          <path
            d={
              orShape
                ? 'M20 8 Q40 32 20 56 Q64 56 78 32 Q64 8 20 8 Z'
                : 'M24 8 H47 A24 24 0 0 1 47 56 H24 Z'
            }
          />
          {(type === 'XOR' || type === 'XNOR') && <path d="M12 8 Q32 32 12 56" />}
          {(type === 'NAND' || type === 'XNOR') && <circle cx="83" cy="32" r="5" />}
          <path d="M5 20 H24 M5 44 H24 M88 32 H96" />
        </>
      )}
    </svg>
  );
}

function BusInputControl({ id, data }: { id: string; data: CircuitNodeData }) {
  const value = typeof data.value === 'number' ? data.value : 0;
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const apply = (text: string) => {
    setDraft(text);
    if (!text) return;
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) return;
    const bounded = Math.min(2 ** data.bits - 1, Math.max(0, Math.trunc(parsed)));
    if (bounded !== parsed) setDraft(String(bounded));
    data.onValue(id, bounded);
  };

  return (
    <div className="lw-bus-input nodrag nopan">
      <input
        type={data.readOnly ? 'text' : 'number'}
        min={0}
        max={2 ** data.bits - 1}
        aria-label={`输入 ${id}`}
        readOnly={data.readOnly}
        value={data.readOnly ? String(data.value) : draft}
        onChange={(e) => apply(e.target.value)}
        onBlur={() => {
          if (!data.readOnly) {
            const safe = draft.trim() === '' ? '0' : draft;
            apply(safe);
          }
        }}
      />
      <span className="lw-bus-bin">
        {typeof data.value === 'number'
          ? `${data.value.toString(2).padStart(data.bits, '0')}₂`
          : data.value}
      </span>
    </div>
  );
}

export function CircuitNodeView({ id, data, selected }: NodeProps<FlowNode>) {
  const isInput = data.kind === 'INPUT';
  const isOutput = data.kind === 'OUTPUT';
  const dimensions = estimateNodeSize(data.kind, data.ports);
  const updateNodeInternals = useUpdateNodeInternals();
  const displayBits = isOutput ? data.ports.inputs[0]?.bits ?? data.bits : data.ports.outputs[0]?.bits ?? data.bits;
  const displayValue =
    displayBits === 16 && typeof data.value === 'number'
      ? `0x${data.value.toString(16).toUpperCase().padStart(4, '0')}`
      : displayBits === 16 && typeof data.value === 'string'
        ? 'X'
        : String(data.value);
  const state = signalState(data.value);

  const portSignature = `${data.kind}:${data.ports.inputs
    .map((p) => `${p.id}:${p.bits}`)
    .join(',')}>${data.ports.outputs.map((p) => `${p.id}:${p.bits}`).join(',')}`;

  useEffect(() => {
    updateNodeInternals(id);
  }, [id, portSignature, updateNodeInternals]);

  const showPortLabels = (total: number) =>
    total > 2 || ['COMPONENT', 'DFF', 'ROM', 'RAM', 'SPLIT', 'JOIN'].includes(data.kind);

  const renderPort = (port: Port, direction: 'input' | 'output', index: number, total: number) => {
    const val =
      direction === 'output'
        ? data.portValues[port.id] ?? data.value
        : data.inputValues[port.id] ?? 'X';
    const isDangling = direction === 'input' && data.unconnectedPortIds.includes(port.id);
    const isPending = data.pending === `${id}:${port.id}`;
    return (
      <Handle
        key={port.id}
        id={port.id}
        type={direction === 'input' ? 'target' : 'source'}
        position={direction === 'input' ? Position.Left : Position.Right}
        style={{ top: portTop(index, total) }}
        data-state={signalState(val)}
        data-testid={`port-${id}-${port.id}`}
        className={`lw-handle ${isPending ? 'lw-handle-pending' : ''} ${isDangling ? 'lw-handle-dangling' : ''}`}
        aria-label={`${data.label} ${direction === 'input' ? '输入' : '输出'} ${port.label} (${port.bits} bit)`}
        title={`${port.label} (${port.bits}-bit)${isDangling ? ' · 未连接' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          data.onPort(id, port.id, direction);
        }}
      >
        {showPortLabels(total) ? (
          <span className={`lw-port-tag ${direction}`}>{port.label}</span>
        ) : null}
      </Handle>
    );
  };

  return (
    <div
      style={dimensions}
      className={`lw-node ${selected ? 'lw-selected' : ''} ${data.focused ? 'lw-focused' : ''} ${data.failed ? 'lw-failed' : ''} ${state === 'high' ? 'lw-signal-high' : ''}`}
      data-node-id={id}
      data-kind={data.kind}
      data-appearing={data.appearing ? 'true' : undefined}
    >
      <div className="lw-node-header">
        <span className="lw-node-title" title={data.label}>
          {data.alias ? <span className="lw-node-alias">{data.alias}</span> : data.label}
        </span>
        <span className="lw-node-bits">
          {data.fixed ? <LockKeyhole size={10} style={{ verticalAlign: 'middle', marginRight: 2 }} /> : null}
          {data.kind === 'COMPONENT' ? '组件' : `${displayBits}b`}
        </span>
      </div>

      <div className="lw-node-body">
        {isInput ? (
          data.bits === 1 ? (
            <button
              type="button"
              className="lw-input-switch nodrag nopan"
              aria-label={`输入 ${id}`}
              aria-pressed={data.value === 1}
              disabled={data.readOnly}
              onClick={() => data.onToggle(id)}
            >
              <Power size={13} />
              <span>{data.value}</span>
            </button>
          ) : (
            <BusInputControl id={id} data={data} />
          )
        ) : isOutput ? (
          <div className="lw-lamp" data-state={state}>
            <Lightbulb size={18} strokeWidth={2} />
            <strong data-testid={`output-${id}`}>{displayValue}</strong>
          </div>
        ) : (
          <>
            {data.kind === 'COMPONENT' ? (
              <Package size={20} />
            ) : (
              <GateSymbol type={data.kind as GateType} />
            )}
            <span className="lw-signal-readout" data-state={state}>
              {displayValue}
            </span>
          </>
        )}
      </div>

      {data.ports.inputs.map((p, i) => renderPort(p, 'input', i, data.ports.inputs.length))}
      {data.ports.outputs.map((p, i) => renderPort(p, 'output', i, data.ports.outputs.length))}
    </div>
  );
}
