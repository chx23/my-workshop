/**
 * Shared SVG / visual data components for the Neural Track.
 * All colors strictly derive from DESIGN.md CSS custom properties (theme.css).
 */

import type { MlpDatasetPoint } from '../engine/autograd.ts';
import type { TokenCandidate } from '../engine/miniTransformer.ts';
import type { LossHistoryPoint } from '../levels.ts';

export interface DecisionBoundarySvgProps {
  readonly points: readonly MlpDatasetPoint[];
  /** Evaluates P(y=1 | x1, x2) in [0, 1] at any 2D coordinate. */
  readonly evaluate: (x1: number, x2: number) => number;
  /** Optional linear boundary w1*x1 + w2*x2 + b = 0 for N01. */
  readonly linearLine?: { readonly w1: number; readonly w2: number; readonly b: number };
  readonly resolution?: number;
  readonly title?: string;
}

export function DecisionBoundarySvg({
  points,
  evaluate,
  linearLine,
  resolution = 22,
  title = '二维决策边界',
}: DecisionBoundarySvgProps) {
  const pad = 32;
  const size = 240;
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
    // Deduplicate near-identical corner hits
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
      className="nw-svg-panel"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={title}
    >
      {/* Heatmap cells */}
      {cells.map((cell, idx) => {
        const isPos = cell.prob >= 0.5;
        const strength = Math.min(0.42, Math.abs(cell.prob - 0.5) * 0.8 + 0.06);
        return (
          <rect
            key={idx}
            x={cell.x}
            y={cell.y}
            width={cellW + 0.4}
            height={cellW + 0.4}
            fill={isPos ? 'var(--neural-primary)' : 'var(--neural-secondary)'}
            fillOpacity={strength}
          />
        );
      })}

      {/* Plot border & axes */}
      <rect
        x={pad}
        y={pad}
        width={plotSize}
        height={plotSize}
        fill="none"
        stroke="var(--border-strong)"
        strokeWidth={1}
      />
      <line
        x1={toSvgX(0)}
        y1={pad}
        x2={toSvgX(0)}
        y2={pad + plotSize}
        stroke="var(--border-subtle)"
        strokeDasharray="3 3"
      />
      <line
        x1={pad}
        y1={toSvgY(0)}
        x2={pad + plotSize}
        y2={toSvgY(0)}
        stroke="var(--border-subtle)"
        strokeDasharray="3 3"
      />

      {/* Axis labels */}
      <text x={toSvgX(0)} y={size - 10} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
        0
      </text>
      <text x={toSvgX(1)} y={size - 10} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
        1
      </text>
      <text x={size - 12} y={size - 10} textAnchor="end" fontSize={10} fill="var(--ink-secondary)">
        x₁
      </text>
      <text x={14} y={toSvgY(0) + 3} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
        0
      </text>
      <text x={14} y={toSvgY(1) + 3} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
        1
      </text>
      <text x={14} y={pad - 8} textAnchor="middle" fontSize={10} fill="var(--ink-secondary)">
        x₂
      </text>

      {/* Linear decision boundary (N01) */}
      {lineSegment ? (
        <line
          x1={lineSegment.x1}
          y1={lineSegment.y1}
          x2={lineSegment.x2}
          y2={lineSegment.y2}
          stroke="var(--ink-primary)"
          strokeWidth={2}
          strokeDasharray="6 4"
        />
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
              r={8}
              fill={pt.target === 1 ? 'var(--neural-primary)' : 'var(--neural-secondary)'}
              stroke={ok ? 'var(--status-success)' : 'var(--status-danger)'}
              strokeWidth={2.5}
            />
            <text
              x={cx}
              y={cy + 3.5}
              textAnchor="middle"
              fontSize={9}
              fontWeight={700}
              fill="var(--bg-surface)"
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
}

export function LossCurveSvg({ history, targetLoss }: LossCurveSvgProps) {
  const width = 340;
  const height = 160;
  const padL = 42;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxStep = Math.max(10, history[history.length - 1]?.step ?? 10);
  const maxLoss = Math.max(0.35, ...history.map((p) => p.loss));

  const toX = (s: number) => padL + (s / maxStep) * plotW;
  const toY = (l: number) => padT + (1 - Math.min(l, maxLoss) / maxLoss) * plotH;

  const polyline = history.map((pt) => `${toX(pt.step).toFixed(1)},${toY(pt.loss).toFixed(1)}`).join(' ');
  const targetY = toY(targetLoss);

  return (
    <svg
      className="nw-svg-panel"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="训练损失函数下降曲线"
    >
      <rect
        x={padL}
        y={padT}
        width={plotW}
        height={plotH}
        fill="none"
        stroke="var(--border-subtle)"
      />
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
      <text x={padL + 4} y={targetY - 4} fontSize={9} fill="var(--status-success)">
        目标 Loss = {targetLoss}
      </text>

      {history.length > 1 ? (
        <polyline
          fill="none"
          stroke="var(--neural-primary)"
          strokeWidth={2.2}
          points={polyline}
        />
      ) : null}

      {history.length > 0 ? (
        <circle
          cx={toX(history[history.length - 1].step)}
          cy={toY(history[history.length - 1].loss)}
          r={4}
          fill="var(--neural-primary)"
        />
      ) : null}

      {/* Axis labels */}
      <text x={padL - 5} y={padT + 6} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
        {maxLoss.toFixed(2)}
      </text>
      <text x={padL - 5} y={padT + plotH} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
        0.00
      </text>
      <text x={padL} y={height - 8} textAnchor="start" fontSize={9} fill="var(--ink-muted)">
        Step 0
      </text>
      <text x={padL + plotW} y={height - 8} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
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
}

export function AttentionArcsSvg({
  tokens,
  weights,
  selectedQueryIdx,
  onSelectQuery,
  accent = 'indigo',
}: AttentionArcsSvgProps) {
  const n = Math.max(1, tokens.length);
  const width = Math.max(420, n * 76);
  const height = 162;
  const marginX = 38;
  const spacing = n > 1 ? (width - marginX * 2) / (n - 1) : 0;
  const baseY = 122;

  const clampedQuery = Math.max(0, Math.min(n - 1, selectedQueryIdx));
  const row = weights[clampedQuery] ?? [];
  const strokeVar = accent === 'amber' ? 'var(--neural-primary)' : 'var(--neural-secondary)';

  return (
    <svg
      className="nw-svg-panel"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="词元间自注意力连线弧"
    >
      {/* Attention arcs from selectedQueryIdx to each key j */}
      {row.map((w, j) => {
        if (w <= 0.005) return null;
        const x1 = marginX + clampedQuery * spacing;
        const x2 = marginX + j * spacing;
        const dist = Math.abs(clampedQuery - j);
        const arcH = dist === 0 ? 34 : Math.min(92, 26 + dist * 16);
        const cx = (x1 + x2) / 2;
        const cy = baseY - arcH;
        const d =
          dist === 0
            ? `M ${x1 - 8} ${baseY - 14} C ${x1 - 24} ${baseY - 58}, ${x1 + 24} ${baseY - 58}, ${x1 + 8} ${baseY - 14}`
            : `M ${x1} ${baseY - 14} Q ${cx} ${cy - 18} ${x2} ${baseY - 14}`;
        return (
          <g key={j}>
            <path
              d={d}
              fill="none"
              stroke={strokeVar}
              strokeWidth={1 + w * 5.5}
              strokeOpacity={Math.max(0.18, Math.min(0.95, w + 0.15))}
              strokeLinecap="round"
            />
            {w >= 0.12 ? (
              <text
                x={dist === 0 ? x1 : cx}
                y={dist === 0 ? baseY - 55 : (baseY - 14 + cy - 18) / 2 - 7}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill={strokeVar}
              >
                {(w * 100).toFixed(0)}%
              </text>
            ) : null}
          </g>
        );
      })}

      {/* Token pills along bottom */}
      {tokens.map((tok, i) => {
        const cx = marginX + i * spacing;
        const isQuery = i === clampedQuery;
        const weightVal = row[i] ?? 0;
        return (
          <g
            key={`${tok}-${i}`}
            style={{ cursor: onSelectQuery ? 'pointer' : 'default' }}
            onClick={() => onSelectQuery?.(i)}
          >
            <rect
              x={cx - 32}
              y={baseY - 12}
              width={64}
              height={26}
              rx={7}
              fill={isQuery ? strokeVar : 'var(--bg-surface)'}
              stroke={isQuery ? strokeVar : 'var(--border-strong)'}
              strokeWidth={isQuery ? 2 : 1}
            />
            <text
              x={cx}
              y={baseY + 5}
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              fill={isQuery ? 'var(--bg-surface)' : 'var(--ink-primary)'}
            >
              {tok.length > 7 ? `${tok.slice(0, 6)}…` : tok}
            </text>
            <text
              x={cx}
              y={baseY + 28}
              textAnchor="middle"
              fontSize={9}
              fill="var(--ink-muted)"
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
}

export function AttentionMatrixHeatmap({
  tokens,
  matrix,
  mode,
  activeRow,
  onSelectRow,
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
    <div style={{ overflowX: 'auto' }}>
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
              onClick={() => onSelectRow?.(i)}
              style={{
                cursor: onSelectRow ? 'pointer' : 'default',
                outline: activeRow === i ? '2px solid var(--neural-primary)' : undefined,
              }}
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
                  ? 'var(--bg-surface-subtle)'
                  : val >= 0
                    ? `color-mix(in srgb, var(--neural-secondary) ${Math.round(intensity * 52)}%, var(--bg-surface))`
                    : `color-mix(in srgb, var(--neural-primary) ${Math.round(intensity * 45)}%, var(--bg-surface))`;
                return (
                  <td
                    key={`cell-${i}-${j}`}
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
}

export function ProbabilityBarChart({
  candidates,
  selectedTokenId,
  limit = 8,
}: ProbabilityBarChartProps) {
  const top = candidates.slice(0, limit);
  return (
    <div className="nw-prob-list" aria-label="候选词元 Logits 与采样概率分布">
      <div className="nw-prob-row" style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>
        <span>词元</span>
        <span>过滤采样分布（浅色=原始Softmax）</span>
        <span style={{ textAlign: 'right' }}>采样概率</span>
        <span style={{ textAlign: 'right' }}>Logit</span>
      </div>
      {top.map((c) => {
        const isChosen = c.tokenId === selectedTokenId;
        return (
          <div
            key={c.tokenId}
            className="nw-prob-row"
            style={{
              fontWeight: isChosen ? 700 : 500,
              color: isChosen ? 'var(--neural-primary)' : 'var(--ink-primary)',
            }}
          >
            <span className="cw-mono" title={c.token}>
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
            <span className="cw-mono" style={{ textAlign: 'right', color: 'var(--ink-secondary)' }}>
              {c.logit.toFixed(2)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
