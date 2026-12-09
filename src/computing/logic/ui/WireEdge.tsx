import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react';
import type { Signal } from '../engine/contracts.ts';

export type FlowEdge = Edge<{ value: Signal; failed: boolean; bits?: number }, 'wire'>;

export function WireEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<FlowEdge>) {
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 7,
    offset: 26,
  });

  const val = data?.value ?? 'X';
  const strokeColor = data?.failed
    ? 'var(--status-danger)'
    : typeof val === 'string'
      ? 'var(--signal-unknown)'
      : val > 0
        ? 'var(--signal-high)'
        : 'var(--signal-low)';

  const bits = data?.bits ?? 1;
  const strokeWidth = selected ? 4 : bits > 1 ? 3.2 : 2.2;
  const formatted =
    bits === 16 && typeof val === 'number'
      ? `0x${val.toString(16).toUpperCase().padStart(4, '0')}`
      : String(val);

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{ stroke: strokeColor, strokeWidth }}
        interactionWidth={22}
      />
      <EdgeLabelRenderer>
        <span
          className="lw-wire-badge"
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            color: strokeColor,
            borderColor: selected ? 'var(--computing-secondary)' : undefined,
          }}
        >
          {formatted}
        </span>
      </EdgeLabelRenderer>
    </>
  );
}
