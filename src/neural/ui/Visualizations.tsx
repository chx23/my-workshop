/**
 * Shared SVG / visual data components for the Neural Track.
 * All colors strictly derive from DESIGN.md v2 CSS custom properties (theme.css).
 * Responsive `preserveAspectRatio="xMidYMid meet"` ensures zero clipping in
 * `1440x900` and `1280x800` zero-scroll desktop cockpit layouts.
 */

import { useId } from 'react';
import type { MlpDatasetPoint } from '../../worlds/ai/engine/autograd.ts';
import type { TokenCandidate } from '../../worlds/ai/engine/miniTransformer.ts';
import type { LossHistoryPoint } from '../../worlds/ai/levels/neuralLevels.ts';

export interface DecisionBoundarySvgProps {
  readonly points: readonly MlpDatasetPoint[];
  /** Evaluates P(y=1 | x1, x2) in [0, 1] at any 2D coordinate. */
  readonly evaluate: (x1: number, x2: number) => number;
  /** Optional linear boundary w1*x1 + w2*x2 + b = 0 for N01. */
  readonly linearLine?: { readonly w1: number; readonly w2: number; readonly b: number };
  readonly resolution?: number;
  readonly title?: string;
  readonly className?: string;
}

export function DecisionBoundarySvg({
  points,
  evaluate,
  linearLine,
  resolution = 22,
  title = '二维决策边界',
  className,
}: DecisionBoundarySvgProps) {
  const pad = 28;
  const size = 248;
  const plotSize = size - pad * 2;
  const minCoord = -0.25;
  const maxCoord = 1.25;
  const span = maxCoord - minCoord;

  const toSvgX = (x: number) => pad + ((x - minCoord) / span) * plotSize;
  const toSvgY = (y: number) => pad + ((maxCoord - y) / span) * plotSize;

  const cellW = plotSize / resolution;
  const cells: Array<{ x: number; y: number; prob: number }> = [];
  for (let row = 0; row < resolution; row += 1) {
    const yCoord = maxCoord - ((row + 0.5) / resolution) * span;
    for (let col = 0; col < resolution; col += 1) {
      const xCoord = minCoord + ((col + 0.5) / resolution) * span;
      cells.push({
        x: pad + col * cellW,
        y: pad + row * cellW,
        prob: evaluate(xCoord, yCoord),
      });
    }
  }

  // Compute clipped line segment for w1*x1 + w2*x2 + b = 0 inside [minCoord, maxCoord]^2
  let lineSegment: { x1: number; y1: number; x2: number; y2: number } | null = null;
  if (linearLine) {
    const { w1, w2, b } = linearLine;
    const intersections: Array<[number, number]> = [];
    const eps = 1e-6;
    if (Math.abs(w2) > eps) {
      for (const xEdge of [minCoord, maxCoord]) {
        const yVal = -(w1 * xEdge + b) / w2;
        if (yVal >= minCoord - eps && yVal <= maxCoord + eps) {
          intersections.push([xEdge, Math.max(minCoord, Math.min(maxCoord, yVal))]);
        }
      }
    }
    if (Math.abs(w1) > eps) {
      for (const yEdge of [minCoord, maxCoord]) {
        const xVal = -(w2 * yEdge + b) / w1;
        if (xVal >= minCoord - eps && xVal <= maxCoord + eps) {
          intersections.push([Math.max(minCoord, Math.min(maxCoord, xVal)), yEdge]);
        }
      }
    }
    const unique: Array<[number, number]> = [];
    for (const pt of intersections) {
      if (!unique.some((u) => Math.hypot(u[0] - pt[0], u[1] - pt[1]) < 1e-3)) {
        unique.push(pt);
      }
    }
    if (unique.length >= 2) {
      lineSegment = {
        x1: toSvgX(unique[0][0]),
        y1: toSvgY(unique[0][1]),
        x2: toSvgX(unique[1][0]),
        y2: toSvgY(unique[1][1]),
      };
    }
  }

  return (
    <svg
      className={className ? `nw-svg-panel ${className}` : 'nw-svg-panel'}
      viewBox={`0 0 ${size} ${size}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={title}
    >
      {/* Plot surface inset */}
      <rect
        x={pad}
        y={pad}
        width={plotSize}
        height={plotSize}
        rx={4}
        fill="var(--bg-surface)"
      />

      {/* Heatmap cells */}
      {cells.map((cell, idx) => {
        const isPos = cell.prob >= 0.5;
        const strength = Math.min(0.42, Math.abs(cell.prob - 0.5) * 0.8 + 0.06);
        return (
          <rect
            key={idx}
            x={cell.x}
            y={cell.y}
            width={cellW + 0.45}
            height={cellW + 0.45}
            fill={isPos ? 'var(--neural-primary)' : 'var(--neural-secondary)'}
            fillOpacity={strength}
          />
        );
      })}

      {/* Subtle reference grid at 0, 0.5, 1 */}
      {[0, 0.5, 1].map((tick) => (
        <g key={`grid-${tick}`}>
          <line
            x1={toSvgX(tick)}
            y1={pad}
            x2={toSvgX(tick)}
            y2={pad + plotSize}
            stroke="var(--border-strong)"
            strokeOpacity={tick === 0.5 ? 0.3 : 0.55}
            strokeDasharray={tick === 0.5 ? '2 3' : '3 3'}
          />
          <line
            x1={pad}
            y1={toSvgY(tick)}
            x2={pad + plotSize}
            y2={toSvgY(tick)}
            stroke="var(--border-strong)"
            strokeOpacity={tick === 0.5 ? 0.3 : 0.55}
            strokeDasharray={tick === 0.5 ? '2 3' : '3 3'}
          />
        </g>
      ))}

      {/* Plot border */}
      <rect
        x={pad}
        y={pad}
        width={plotSize}
        height={plotSize}
        rx={4}
        fill="none"
        stroke="var(--border-strong)"
        strokeWidth={1.2}
      />

      {/* Axis labels */}
      <text className="cw-mono" x={toSvgX(0)} y={size - 8} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
        0
      </text>
      <text className="cw-mono" x={toSvgX(1)} y={size - 8} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
        1
      </text>
      <text x={size - 10} y={size - 8} textAnchor="end" fontSize={10} fontWeight={600} fill="var(--ink-secondary)">
        x₁
      </text>
      <text className="cw-mono" x={14} y={toSvgY(0) + 3} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
        0
      </text>
      <text className="cw-mono" x={14} y={toSvgY(1) + 3} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
        1
      </text>
      <text x={14} y={pad - 7} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--ink-secondary)">
        x₂
      </text>

      {/* Linear decision boundary (N01) with crisp contrast halo */}
      {lineSegment ? (
        <g>
          <line
            x1={lineSegment.x1}
            y1={lineSegment.y1}
            x2={lineSegment.x2}
            y2={lineSegment.y2}
            stroke="var(--bg-surface)"
            strokeWidth={4.4}
            strokeOpacity={0.78}
            strokeLinecap="round"
          />
          <line
            x1={lineSegment.x1}
            y1={lineSegment.y1}
            x2={lineSegment.x2}
            y2={lineSegment.y2}
            stroke="var(--ink-primary)"
            strokeWidth={2.2}
            strokeDasharray="6 4"
            strokeLinecap="round"
          />
        </g>
      ) : null}

      {/* Sample data points */}
      {points.map((pt, idx) => {
        const cx = toSvgX(pt.input[0]);
        const cy = toSvgY(pt.input[1]);
        const pred = evaluate(pt.input[0], pt.input[1]) >= 0.5 ? 1 : 0;
        const ok = pred === pt.target;
        return (
          <g key={idx}>
            <circle
              cx={cx}
              cy={cy}
              r={10.5}
              fill="none"
              stroke={ok ? 'var(--status-success)' : 'var(--status-danger)'}
              strokeOpacity={0.32}
              strokeWidth={2}
            />
            <circle
              cx={cx}
              cy={cy}
              r={8}
              fill={pt.target === 1 ? 'var(--neural-primary)' : 'var(--neural-secondary)'}
              stroke={ok ? 'var(--status-success)' : 'var(--status-danger)'}
              strokeWidth={2.2}
            />
            <text
              className="cw-mono"
              x={cx}
              y={cy + 3.5}
              textAnchor="middle"
              fontSize={9.5}
              fontWeight={700}
              fill={pt.target === 1 ? 'var(--on-accent-neural)' : 'var(--bg-surface)'}
            >
              {pt.target}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export interface LossCurveSvgProps {
  readonly history: readonly LossHistoryPoint[];
  readonly targetLoss: number;
  readonly className?: string;
}

export function LossCurveSvg({ history, targetLoss, className }: LossCurveSvgProps) {
  const gradId = useId();
  const width = 348;
  const height = 164;
  const padL = 42;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxStep = Math.max(10, history[history.length - 1]?.step ?? 10);
  const maxLoss = Math.max(0.35, ...history.map((p) => p.loss));

  const toX = (s: number) => padL + (s / maxStep) * plotW;
  const toY = (l: number) => padT + (1 - Math.min(l, maxLoss) / maxLoss) * plotH;

  const polyline = history.map((pt) => `${toX(pt.step).toFixed(1)},${toY(pt.loss).toFixed(1)}`).join(' ');
  const areaPoints =
    history.length > 1
      ? `${toX(history[0].step).toFixed(1)},${(padT + plotH).toFixed(1)} ${polyline} ${toX(
          history[history.length - 1].step
        ).toFixed(1)},${(padT + plotH).toFixed(1)}`
      : '';
  const targetY = toY(targetLoss);
  const latest = history[history.length - 1];

  return (
    <svg
      className={className ? `nw-svg-panel ${className}` : 'nw-svg-panel'}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="训练损失函数下降曲线"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--neural-primary)" stopOpacity={0.28} />
          <stop offset="100%" stopColor="var(--neural-primary)" stopOpacity={0.02} />
        </linearGradient>
      </defs>

      <rect
        x={padL}
        y={padT}
        width={plotW}
        height={plotH}
        rx={4}
        fill="var(--bg-surface)"
        stroke="var(--border-subtle)"
      />

      {/* Subtle horizontal gridlines */}
      {[0.25, 0.5, 0.75].map((frac) => {
        const y = padT + frac * plotH;
        return (
          <line
            key={`hgrid-${frac}`}
            x1={padL}
            y1={y}
            x2={padL + plotW}
            y2={y}
            stroke="var(--border-subtle)"
            strokeDasharray="2 3"
          />
        );
      })}

      {/* Target loss threshold */}
      <line
        x1={padL}
        y1={targetY}
        x2={padL + plotW}
        y2={targetY}
        stroke="var(--status-success)"
        strokeDasharray="5 3"
        strokeWidth={1.5}
      />
      <text className="cw-mono" x={padL + 6} y={Math.max(padT + 10, targetY - 4)} fontSize={9} fontWeight={600} fill="var(--status-success)">
        目标 Loss &lt; {targetLoss}
      </text>

      {history.length > 1 ? (
        <>
          <polygon points={areaPoints} fill={`url(#${gradId})`} />
          <polyline
            fill="none"
            stroke="var(--neural-primary)"
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polyline}
          />
        </>
      ) : null}

      {latest ? (
        <g>
          <circle
            cx={toX(latest.step)}
            cy={toY(latest.loss)}
            r={7}
            fill="var(--neural-primary)"
            fillOpacity={0.22}
          />
          <circle
            cx={toX(latest.step)}
            cy={toY(latest.loss)}
            r={3.8}
            fill="var(--neural-primary)"
            stroke="var(--bg-surface)"
            strokeWidth={1.4}
          />
        </g>
      ) : null}

      {/* Latest value badge */}
      {latest ? (
        <g>
          <rect
            x={padL + plotW - 92}
            y={padT + 5}
            width={86}
            height={18}
            rx={4}
            fill="var(--bg-well)"
            stroke="var(--border-subtle)"
          />
          <text
            className="cw-mono"
            x={padL + plotW - 49}
            y={padT + 17}
            textAnchor="middle"
            fontSize={9}
            fontWeight={700}
            fill={latest.loss < targetLoss ? 'var(--status-success)' : 'var(--ink-primary)'}
          >
            MSE {latest.loss.toFixed(4)}
          </text>
        </g>
      ) : null}

      {/* Axis labels */}
      <text className="cw-mono" x={padL - 6} y={padT + 7} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
        {maxLoss.toFixed(2)}
      </text>
      <text className="cw-mono" x={padL - 6} y={padT + plotH} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
        0.00
      </text>
      <text className="cw-mono" x={padL} y={height - 7} textAnchor="start" fontSize={9} fill="var(--ink-muted)">
        Step 0
      </text>
      <text className="cw-mono" x={padL + plotW} y={height - 7} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
        Step {maxStep}
      </text>
    </svg>
  );
}

export interface AttentionArcsSvgProps {
  readonly tokens: readonly string[];
  /** T x T attention weights matrix */
  readonly weights: readonly (readonly number[])[];
  readonly selectedQueryIdx: number;
  readonly onSelectQuery?: (idx: number) => void;
  readonly accent?: 'indigo' | 'amber';
  readonly compact?: boolean;
  readonly className?: string;
}

export function AttentionArcsSvg({
  tokens,
  weights,
  selectedQueryIdx,
  onSelectQuery,
  accent = 'indigo',
  compact = false,
  className,
}: AttentionArcsSvgProps) {
  const n = Math.max(1, tokens.length);
  const width = Math.max(400, n * (compact ? 68 : 74));
  const height = compact ? 132 : 164;
  const marginX = 36;
  const spacing = n > 1 ? (width - marginX * 2) / (n - 1) : 0;
  const baseY = compact ? 95 : 122;

  const clampedQuery = Math.max(0, Math.min(n - 1, selectedQueryIdx));
  const row = weights[clampedQuery] ?? [];
  const strokeVar = accent === 'amber' ? 'var(--neural-primary)' : 'var(--neural-secondary)';
  const onActiveInk = accent === 'amber' ? 'var(--on-accent-neural)' : 'var(--bg-surface)';

  let peakIdx = -1;
  let peakWeight = 0;
  for (let j = 0; j < row.length; j += 1) {
    if (row[j] > peakWeight) {
      peakWeight = row[j];
      peakIdx = j;
    }
  }

  return (
    <svg
      className={className ? `nw-svg-panel ${className}` : 'nw-svg-panel'}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="词元间自注意力连线弧"
    >
      {/* Subtle baseline */}
      <line
        x1={marginX}
        y1={baseY + 1}
        x2={width - marginX}
        y2={baseY + 1}
        stroke="var(--border-subtle)"
        strokeDasharray="3 3"
      />

      {/* Attention arcs from selectedQueryIdx to each key j */}
      {row.map((w, j) => {
        if (w <= 0.005) return null;
        const x1 = marginX + clampedQuery * spacing;
        const x2 = marginX + j * spacing;
        const dist = Math.abs(clampedQuery - j);
        const maxArc = compact ? 68 : 90;
        const arcH = dist === 0 ? (compact ? 28 : 34) : Math.min(maxArc, (compact ? 22 : 26) + dist * (compact ? 12 : 15));
        const cx = (x1 + x2) / 2;
        const cy = baseY - arcH;
        const d =
          dist === 0
            ? `M ${x1 - 7} ${baseY - 12} C ${x1 - 22} ${baseY - (compact ? 48 : 56)}, ${x1 + 22} ${baseY - (compact ? 48 : 56)}, ${x1 + 7} ${baseY - 12}`
            : `M ${x1} ${baseY - 12} Q ${cx} ${cy - 14} ${x2} ${baseY - 12}`;
        const labelX = dist === 0 ? x1 : cx;
        const labelY = dist === 0 ? baseY - (compact ? 46 : 54) : (baseY - 12 + cy - 14) / 2 - 3;

        return (
          <g key={j}>
            <path
              className="nw-attn-arc"
              d={d}
              fill="none"
              stroke={strokeVar}
              strokeWidth={1.1 + w * 5.2}
              strokeOpacity={Math.max(0.18, Math.min(0.95, w + 0.16))}
              strokeLinecap="round"
            />
            {w >= 0.12 ? (
              <g>
                <rect
                  x={labelX - 17}
                  y={labelY - 10}
                  width={34}
                  height={14}
                  rx={4}
                  fill="var(--bg-surface)"
                  stroke={strokeVar}
                  strokeOpacity={0.45}
                  strokeWidth={1}
                />
                <text
                  className="cw-mono"
                  x={labelX}
                  y={labelY}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight={700}
                  fill={strokeVar}
                >
                  {(w * 100).toFixed(0)}%
                </text>
              </g>
            ) : null}
          </g>
        );
      })}

      {/* Token pills along bottom */}
      {tokens.map((tok, i) => {
        const cx = marginX + i * spacing;
        const isQuery = i === clampedQuery;
        const isPeak = i === peakIdx && peakWeight >= 0.25 && !isQuery;
        const weightVal = row[i] ?? 0;
        const pillW = compact ? 58 : 64;
        const pillH = compact ? 23 : 25;
        return (
          <g
            key={`${tok}-${i}`}
            className="nw-svg-token"
            style={{ cursor: onSelectQuery ? 'pointer' : 'default' }}
            onClick={() => onSelectQuery?.(i)}
          >
            <rect
              x={cx - pillW / 2}
              y={baseY - pillH / 2}
              width={pillW}
              height={pillH}
              rx={6}
              fill={isQuery ? strokeVar : 'var(--bg-surface)'}
              stroke={isQuery || isPeak ? strokeVar : 'var(--border-strong)'}
              strokeWidth={isQuery || isPeak ? 2 : 1}
            />
            <text
              x={cx}
              y={baseY + 3.5}
              textAnchor="middle"
              fontSize={compact ? 10 : 11}
              fontWeight={700}
              fill={isQuery ? onActiveInk : 'var(--ink-primary)'}
            >
              {tok.length > 6 ? `${tok.slice(0, 5)}…` : tok}
            </text>
            <text
              className="cw-mono"
              x={cx}
              y={baseY + (compact ? 25 : 27)}
              textAnchor="middle"
              fontSize={8.5}
              fontWeight={isPeak ? 700 : 500}
              fill={isPeak ? strokeVar : 'var(--ink-muted)'}
            >
              [{i}] {(weightVal * 100).toFixed(0)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export interface AttentionMatrixHeatmapProps {
  readonly tokens: readonly string[];
  readonly matrix: readonly (readonly number[])[];
  readonly mode: 'weights' | 'scores';
  readonly activeRow?: number;
  readonly onSelectRow?: (idx: number) => void;
  readonly className?: string;
}

export function AttentionMatrixHeatmap({
  tokens,
  matrix,
  mode,
  activeRow,
  onSelectRow,
  className,
}: AttentionMatrixHeatmapProps) {
  let maxAbs = 1;
  if (mode === 'scores') {
    maxAbs = 0.001;
    for (const row of matrix) {
      for (const v of row) {
        if (Number.isFinite(v) && Math.abs(v) > maxAbs) {
          maxAbs = Math.abs(v);
        }
      }
    }
  }

  return (
    <div className={className ? `nw-well-frame nw-heatmap-well ${className}` : 'nw-well-frame nw-heatmap-well'}>
      <table className="nw-heatmap-table">
        <thead>
          <tr>
            <th>Q \ K</th>
            {tokens.map((tok, j) => (
              <th key={`col-${j}`} title={tok}>
                {tok.length > 5 ? `${tok.slice(0, 4)}…` : tok}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr
              key={`row-${i}`}
              className="nw-heatmap-row"
              data-active={activeRow === i ? 'true' : undefined}
              onClick={() => onSelectRow?.(i)}
              style={{ cursor: onSelectRow ? 'pointer' : 'default' }}
            >
              <th title={tokens[i]}>
                {tokens[i]?.length > 5 ? `${tokens[i].slice(0, 4)}…` : tokens[i]}
              </th>
              {row.map((val, j) => {
                const isNegInf = val === -Infinity;
                const intensity = isNegInf
                  ? 0
                  : mode === 'weights'
                    ? Math.max(0, Math.min(1, val))
                    : Math.max(0, Math.min(1, Math.abs(val) / maxAbs));
                const bg = isNegInf
                  ? 'var(--bg-well)'
                  : val >= 0
                    ? `color-mix(in srgb, var(--neural-secondary) ${Math.round(intensity * 54)}%, var(--bg-surface))`
                    : `color-mix(in srgb, var(--neural-primary) ${Math.round(intensity * 46)}%, var(--bg-surface))`;
                return (
                  <td
                    key={`cell-${i}-${j}`}
                    className="nw-heatmap-cell"
                    style={{
                      backgroundColor: bg,
                      color: isNegInf ? 'var(--ink-muted)' : 'var(--ink-primary)',
                      fontWeight: mode === 'weights' && val >= 0.35 ? 700 : 400,
                    }}
                  >
                    {isNegInf ? '−∞' : val.toFixed(2)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface ProbabilityBarChartProps {
  readonly candidates: readonly TokenCandidate[];
  readonly selectedTokenId: number;
  readonly limit?: number;
  readonly fullHeight?: boolean;
  readonly className?: string;
}

export function ProbabilityBarChart({
  candidates,
  selectedTokenId,
  limit = 8,
  fullHeight = false,
  className,
}: ProbabilityBarChartProps) {
  const top = candidates.slice(0, limit);
  const wellClasses = [
    'nw-well-frame',
    fullHeight ? 'nw-prob-well-full' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={wellClasses}>
      <div
        className={fullHeight ? 'nw-prob-list nw-prob-list-full' : 'nw-prob-list'}
        aria-label="候选词元 Logits 与采样概率分布"
      >
        <div className="nw-prob-row nw-prob-header">
          <span>词元</span>
          <span>过滤分布（浅底 = 原始 Softmax）</span>
          <span style={{ textAlign: 'right' }}>概率</span>
          <span style={{ textAlign: 'right' }}>Logit</span>
        </div>
        {top.map((c) => {
          const isChosen = c.tokenId === selectedTokenId;
          return (
            <div
              key={c.tokenId}
              className="nw-prob-row nw-prob-item"
              data-chosen={isChosen ? 'true' : undefined}
            >
              <span className="cw-mono nw-prob-token" title={c.token}>
                {isChosen ? '▸ ' : ''}
                {c.token}
              </span>
              <div className="nw-prob-track">
                <div
                  className="nw-prob-bar-raw"
                  style={{ width: `${Math.min(100, c.rawProb * 100)}%` }}
                />
                <div
                  className="nw-prob-bar-filtered"
                  style={{ width: `${Math.min(100, c.filteredProb * 100)}%` }}
                />
              </div>
              <span className="cw-mono" style={{ textAlign: 'right' }}>
                {(c.filteredProb * 100).toFixed(1)}%
              </span>
              <span className="cw-mono nw-prob-logit">
                {c.logit.toFixed(2)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
