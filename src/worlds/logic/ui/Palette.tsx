import { useReactFlow } from '@xyflow/react';
import type { DragEvent } from 'react';
import type { Circuit, GateType } from '../engine/contracts.ts';
import { createId } from '../engine/id.ts';
import type { ChipEntry } from '../levels/chips.ts';
import type { CircuitAction, NodeKind } from '../levels/circuitRuntime.ts';
import { DND_MIME, type PaletteDrop } from './CircuitEditor.tsx';
import { GATE_LABEL, GateGlyph } from './GateGlyph.tsx';

const BIT_OPTIONS = [1, 2, 4, 8, 16] as const;
const FIXED_WIDTH: readonly GateType[] = ['ROM', 'RAM'];

/** Finds an empty spot near the middle of the current view. */
function freeSpot(circuit: Circuit, centre: { x: number; y: number }) {
  const taken = (x: number, y: number) => circuit.nodes.some((n) => Math.abs(n.position.x - x) < 150 && Math.abs(n.position.y - y) < 90);
  for (let r = 0; r < 12; r += 1) {
    for (let k = 0; k <= r * 4; k += 1) {
      const angle = (k / Math.max(1, r * 4)) * Math.PI * 2;
      const x = Math.round(centre.x + Math.cos(angle) * r * 120);
      const y = Math.round(centre.y + Math.sin(angle) * r * 80);
      if (!taken(x, y)) return { x, y };
    }
  }
  return centre;
}

export interface PaletteProps {
  readonly circuit: Circuit;
  readonly gates: readonly GateType[];
  readonly chips: readonly ChipEntry[];
  readonly bits: number;
  readonly showBits: boolean;
  readonly onBits: (bits: number) => void;
  readonly disabled: boolean;
  readonly dispatch: (action: CircuitAction) => void;
}

export function Palette({ circuit, gates, chips, bits, showBits, onBits, disabled, dispatch }: PaletteProps) {
  const rf = useReactFlow();
  const add = (part: PaletteDrop) => {
    const el = document.querySelector('[data-testid="logic-canvas"]');
    const rect = el?.getBoundingClientRect();
    const centre = rect ? rf.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }) : { x: 300, y: 200 };
    dispatch({
      type: 'addNode',
      id: createId(part.kind === 'COMPONENT' ? 'chip' : part.kind.toLowerCase()),
      kind: part.kind,
      bits: part.bits,
      componentKey: part.componentKey,
      position: freeSpot(circuit, { x: centre.x - 48, y: centre.y - 30 }),
    });
  };
  const drag = (part: PaletteDrop) => (e: DragEvent) => {
    e.dataTransfer.setData(DND_MIME, JSON.stringify(part));
    e.dataTransfer.effectAllowed = 'copy';
  };
  const gatePart = (g: GateType): PaletteDrop => ({ kind: g as NodeKind, bits: FIXED_WIDTH.includes(g) ? undefined : bits });

  return (
    <div className="lg-palette" data-testid="logic-palette">
      <div className="lg-palette__row" role="toolbar" aria-label="基本元件">
        {gates.map((g) => (
          <button
            key={g}
            type="button"
            className="lg-part"
            draggable={!disabled}
            disabled={disabled}
            onDragStart={drag(gatePart(g))}
            onClick={() => add(gatePart(g))}
            data-testid={`palette-${g}`}
            title={`放一个${GATE_LABEL[g] ?? g}（${g}），也可以拖到电路板上`}
          >
            <GateGlyph type={g} size={26} />
            <span>{GATE_LABEL[g] ?? g}</span>
          </button>
        ))}
        {showBits ? (
          <label className="lg-bits">
            <span className="faint">位宽</span>
            <select value={bits} onChange={(e) => onBits(Number(e.target.value))} disabled={disabled} data-testid="palette-bits" aria-label="新元件的位宽">
              {BIT_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b} 位
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {chips.length > 0 ? (
        <div className="lg-palette__row lg-palette__chips" role="toolbar" aria-label="你的芯片">
          <span className="faint lg-palette__label">你的芯片</span>
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              className="lg-part lg-part--chip"
              data-given={c.given || undefined}
              draggable={!disabled}
              disabled={disabled}
              onDragStart={drag({ kind: 'COMPONENT', componentKey: c.key })}
              onClick={() => add({ kind: 'COMPONENT', componentKey: c.key })}
              data-testid={`palette-chip-${c.key}`}
              title={c.given ? `${c.name}：本关直接提供` : c.from ? `${c.name}：你在 ${c.from} 做过` : c.name}
            >
              {c.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
