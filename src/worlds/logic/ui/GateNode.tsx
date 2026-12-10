import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import { memo, useEffect, useState } from 'react';
import type { CircuitNode, Port, Signal } from '../engine/contracts.ts';
import { GATE_LABEL, GateGlyph } from './GateGlyph.tsx';

export interface GateNodeData extends Record<string, unknown> {
  readonly node: CircuitNode;
  readonly title: string;
  readonly ports: { readonly inputs: readonly Port[]; readonly outputs: readonly Port[] };
  /** Output port id → value. */
  readonly values: Readonly<Record<string, Signal>>;
  /** Input port id → value arriving on it. */
  readonly arriving: Readonly<Record<string, Signal>>;
  readonly dangling: readonly string[];
  readonly wrong: boolean;
  readonly expected?: number;
  readonly fresh: boolean;
  readonly fixed: boolean;
  readonly inputValue?: number;
  readonly readOnly: boolean;
  readonly onInput: (port: string, value: number) => void;
}

export type GateFlowNode = Node<GateNodeData, 'gate'>;

export const PORT_GAP = 18;
const HEAD = 26;

export function nodeBox(node: CircuitNode, ports: { inputs: readonly Port[]; outputs: readonly Port[] }) {
  const wide = node.type === 'COMPONENT' || node.type === 'DFF' || node.type === 'ROM' || node.type === 'RAM';
  const n = Math.max(ports.inputs.length, ports.outputs.length, 1);
  return { width: wide ? 150 : node.type === 'INPUT' || node.type === 'OUTPUT' ? 112 : 96, height: Math.max(62, HEAD + 14 + n * PORT_GAP) };
}

export function signalTone(v: Signal | undefined): 'hi' | 'lo' | 'x' {
  if (v === undefined || typeof v === 'string') return 'x';
  return v !== 0 ? 'hi' : 'lo';
}

export function showValue(v: Signal | undefined, bits: number): string {
  if (v === undefined) return '·';
  if (typeof v === 'string') return v.includes('0') || v.includes('1') ? v : 'X';
  if (bits === 16) return `0x${v.toString(16).toUpperCase().padStart(4, '0')}`;
  return String(v);
}

function BusField({ value, bits, onChange, disabled, label }: { value: number; bits: number; onChange: (v: number) => void; disabled: boolean; label: string }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const max = 2 ** bits - 1;
  return (
    <input
      className="lg-bus nodrag nopan mono"
      type="number"
      min={0}
      max={max}
      value={draft}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== '' && Number.isFinite(n)) onChange(Math.max(0, Math.min(max, Math.trunc(n))));
      }}
      onBlur={() => setDraft(String(value))}
    />
  );
}

function GateNodeView({ id, data, selected }: NodeProps<GateFlowNode>) {
  const { node, ports } = data;
  const box = nodeBox(node, ports);
  const update = useUpdateNodeInternals();
  const signature = `${ports.inputs.map((p) => p.id).join(',')}|${ports.outputs.map((p) => p.id).join(',')}`;
  useEffect(() => update(id), [id, signature, update]);
  const bits = node.type === 'OUTPUT' ? ports.inputs[0]?.bits ?? 1 : ports.outputs[0]?.bits ?? node.bits ?? 1;
  const main = node.type === 'OUTPUT' ? data.arriving.in : data.values[ports.outputs[0]?.id ?? 'out'];
  const labelled = node.type === 'COMPONENT' || ports.inputs.length > 2 || ports.outputs.length > 1 || node.type === 'DFF' || node.type === 'RAM' || node.type === 'ROM';
  const top = (i: number) => HEAD + 10 + i * PORT_GAP;

  return (
    <div
      className="lg-node"
      style={{ width: box.width, height: box.height }}
      data-kind={node.type}
      data-tone={signalTone(main)}
      data-selected={selected || undefined}
      data-wrong={data.wrong || undefined}
      data-fresh={data.fresh || undefined}
      data-testid={`node-${id}`}
    >
      <div className="lg-node__head">
        <span className="lg-node__title" title={data.title}>
          {data.title}
        </span>
        <span className="lg-node__meta mono">{node.type === 'COMPONENT' ? '' : `${bits}b`}</span>
      </div>
      <div className="lg-node__body">
        {node.type === 'INPUT' ? (
          bits === 1 ? (
            <button
              type="button"
              className="lg-switch nodrag nopan"
              aria-pressed={data.inputValue === 1}
              disabled={data.readOnly}
              data-testid={`input-${id}`}
              onClick={() => data.onInput(id, data.inputValue === 1 ? 0 : 1)}
            >
              {data.inputValue ?? 0}
            </button>
          ) : (
            <BusField value={data.inputValue ?? 0} bits={bits} disabled={data.readOnly} label={`输入 ${id}`} onChange={(v) => data.onInput(id, v)} />
          )
        ) : node.type === 'OUTPUT' ? (
          <span className="lg-lamp mono" data-tone={signalTone(main)} data-testid={`output-${id}`}>
            {showValue(main, bits)}
            {data.wrong && data.expected !== undefined ? <small> 应为 {data.expected}</small> : null}
          </span>
        ) : (
          <>
            <GateGlyph type={node.type} size={node.type === 'COMPONENT' ? 30 : 40} />
            {node.type === 'CONST' ? <span className="lg-node__value mono">{node.value ?? 0}</span> : null}
          </>
        )}
      </div>
      {ports.inputs.map((p, i) => (
        <Handle
          key={`i-${p.id}`}
          id={p.id}
          type="target"
          position={Position.Left}
          style={{ top: top(i) }}
          className="lg-port"
          data-tone={signalTone(data.arriving[p.id])}
          data-dangling={data.dangling.includes(p.id) || undefined}
          title={`${p.label}（${p.bits} 位）${data.dangling.includes(p.id) ? '，还没接线' : ''}`}
        >
          {labelled ? <span className="lg-port__tag lg-port__tag--in">{p.label.replace(' (LSB)', '')}</span> : null}
        </Handle>
      ))}
      {ports.outputs.map((p, i) => (
        <Handle
          key={`o-${p.id}`}
          id={p.id}
          type="source"
          position={Position.Right}
          style={{ top: top(i) }}
          className="lg-port"
          data-tone={signalTone(data.values[p.id])}
          title={`${p.label}（${p.bits} 位）= ${showValue(data.values[p.id], p.bits)}`}
        >
          {labelled ? <span className="lg-port__tag lg-port__tag--out">{p.label.replace(' (LSB)', '')}</span> : null}
        </Handle>
      ))}
    </div>
  );
}

export const GateNode = memo(GateNodeView);

export function nodeTitle(node: CircuitNode): string {
  if (node.alias) return node.alias;
  if (node.type === 'INPUT' || node.type === 'OUTPUT') return node.id;
  if (node.type === 'COMPONENT') return node.label;
  return GATE_LABEL[node.type] ?? node.type;
}
