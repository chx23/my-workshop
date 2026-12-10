import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react';
import type { Signal } from '../../../worlds/logic/engine/contracts.ts';

export type FlowEdge = Edge<
  { value: Signal; failed: boolean; bits?: number; appearing?: boolean },
  'wire'
>;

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
  const appearing = Boolean(data?.appearing);
  const signalState = data?.failed
    ? 'failed'
    : typeof val === 'string'
      ? 'unknown'
      : val > 0
        ? 'high'
        : 'low';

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
        className={`lw-wire-path${appearing ? ' lw-wire-appearing' : ''}`}
        style={{
          stroke: appearing ? 'var(--autosolve-accent)' : strokeColor,
          strokeWidth: appearing ? strokeWidth + 0.8 : strokeWidth,
        }}
        interactionWidth={22}
      />
      {appearing ? (
        <path
          d={path}
          fill="none"
          className="lw-wire-pulse-overlay"
          data-appearing="true"
        />
      ) : null}
      <EdgeLabelRenderer>
        <span
          className="lw-wire-badge"
          data-state={signalState}
          data-appearing={appearing ? 'true' : undefined}
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            color: appearing ? 'var(--autosolve-accent)' : strokeColor,
            borderColor: selected
              ? 'var(--computing-secondary)'
              : appearing
                ? 'var(--autosolve-accent-border)'
                : undefined,
          }}
        >
          {formatted}
        </span>
      </EdgeLabelRenderer>
    </>
  );
}
