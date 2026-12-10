/**
 * Zero-scroll side-by-side interactive labs for:
 * - N01 (M-P Neuron & Linear Separability)
 * - N02 (Activation Functions & Analytical Derivatives)
 * - N03 (MLP Conquers XOR with React Flow wiring)
 * - N04 (Backprop Computation Graph & Gradient Descent)
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  cloneMlpParams,
  evaluateMlp,
  evaluateMlpPoint,
  finiteDiffCheckMlp,
  initMlpParams,
  stepMlpTraining,
  type SmoothHiddenActivation,
} from '../../worlds/ai/engine/autograd.ts';
import { LOGIC_GATE_DATASETS, type LogicGateId } from '../../worlds/ai/engine/datasets.ts';
import {
  applyActivation,
  applyActivationDeriv,
  step,
  type ActivationName,
} from '../../worlds/ai/engine/tensor.ts';
import {
  N03_CANONICAL_EDGES,
  buildEdgeSet,
  evaluateMpGate,
  proveXorLinearInseparability,
  runMlpAutogradTraining,
  type N01State,
  type N02State,
  type N03State,
  type N04State,
} from '../../worlds/ai/levels/neuralLevels.ts';
import { DecisionBoundarySvg, LossCurveSvg } from './Visualizations.tsx';

/* ============================================================================
 * N01 Lab: M-P Neuron & Logic Gates (2-Column 1fr : 1.05fr)
 * ============================================================================ */

export function N01Lab({
  state,
  onChange,
}: {
  readonly state: N01State;
  readonly onChange: (next: N01State) => void;
}) {
  const gate = state.activeGate;
  const p = state.params[gate];
  const evalRes = useMemo(() => evaluateMpGate(gate, p), [gate, p]);
  const xorProof = useMemo(() => proveXorLinearInseparability(), []);

  const updateParam = (field: 'w1' | 'w2' | 'b', val: number) => {
    onChange({
      ...state,
      xorTested: state.xorTested || gate === 'XOR',
      params: {
        ...state.params,
        [gate]: { ...p, [field]: val },
      },
    });
  };

  const handleRunXorProof = () => {
    onChange({
      ...state,
      activeGate: 'XOR',
      xorTested: true,
      params: {
        ...state.params,
        XOR: xorProof.witnessParams,
      },
    });
  };

  const gates: LogicGateId[] = ['AND', 'OR', 'NAND', 'XOR'];

  return (
    <div className="nw-split nw-split-n01">
      {/* Left: Gate Tabs + (w1, w2, b) Sliders + Truth Table */}
      <div className="nw-subcard nw-card-fill">
        <div className="nw-section-title">
          <span>逻辑门目标与神经元参数</span>
          <span className="cw-badge cw-badge-compact cw-badge-neural cw-mono">
            {LOGIC_GATE_DATASETS[gate].formula}
          </span>
        </div>

        <div className="nw-tabs" role="tablist" aria-label="逻辑门选择">
          {gates.map((g) => {
            const gRes = evaluateMpGate(g, state.params[g]);
            const tag =
              g === 'XOR'
                ? state.xorTested
                  ? '已实证'
                  : '不可分'
                : gRes.passed
                  ? '4/4 ✓'
                  : `${gRes.correctCount}/4`;
            return (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={gate === g}
                className="nw-tab"
                data-active={gate === g}
                onClick={() => onChange({ ...state, activeGate: g })}
              >
                {g} <span className="cw-mono">({tag})</span>
              </button>
            );
          })}
        </div>

        <div className="nw-subcard-subtle">
          <div className="nw-section-title">
            <span>{LOGIC_GATE_DATASETS[gate].name}</span>
            <span className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
              y = step({p.w1.toFixed(1)}x₁ + {p.w2.toFixed(1)}x₂ + {p.b.toFixed(1)})
            </span>
          </div>

          <label className="nw-slider-row">
            <span>权重 w₁</span>
            <input
              type="range"
              min={-3}
              max={3}
              step={0.1}
              value={p.w1}
              aria-label="权重 w1"
              onChange={(e) => updateParam('w1', Number(e.target.value))}
            />
            <span className="nw-slider-val">{p.w1.toFixed(1)}</span>
          </label>

          <label className="nw-slider-row">
            <span>权重 w₂</span>
            <input
              type="range"
              min={-3}
              max={3}
              step={0.1}
              value={p.w2}
              aria-label="权重 w2"
              onChange={(e) => updateParam('w2', Number(e.target.value))}
            />
            <span className="nw-slider-val">{p.w2.toFixed(1)}</span>
          </label>

          <label className="nw-slider-row">
            <span>偏置 b</span>
            <input
              type="range"
              min={-3}
              max={3}
              step={0.1}
              value={p.b}
              aria-label="偏置 b"
              onChange={(e) => updateParam('b', Number(e.target.value))}
            />
            <span className="nw-slider-val">{p.b.toFixed(1)}</span>
          </label>
        </div>

        <div className="nw-well-frame" style={{ flex: '0 0 auto' }}>
          <table className="nw-table">
            <thead>
              <tr>
                <th>x₁</th>
                <th>x₂</th>
                <th>z = w₁x₁+w₂x₂+b</th>
                <th>输出 ŷ</th>
                <th>目标 y</th>
                <th>判定</th>
              </tr>
            </thead>
            <tbody>
              {evalRes.rows.map((r, idx) => (
                <tr key={idx}>
                  <td className="cw-mono">{r.x1}</td>
                  <td className="cw-mono">{r.x2}</td>
                  <td className="cw-mono">{r.z.toFixed(2)}</td>
                  <td className="cw-mono">{r.predicted}</td>
                  <td className="cw-mono">{r.target}</td>
                  <td className={r.correct ? 'nw-pass' : 'nw-fail'}>{r.correct ? '✓' : '✗'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="nw-caption" style={{ marginTop: 'auto' }}>
          拖动左侧滑块，右侧 2D 决策直线 w₁x₁ + w₂x₂ + b = 0 将同步旋转平移；琥珀色为 z ≥ 0（输出 1），靛蓝为 z &lt; 0（输出 0）。
        </p>
      </div>

      {/* Right: Live 2D Decision Boundary SVG + XOR Linear Inseparability Proof Box */}
      <div className="nw-subcard nw-card-fill">
        <div className="nw-section-title">
          <span>2D 线性决策超平面（{gate}）</span>
          <span
            className={`cw-badge cw-badge-compact cw-mono ${
              evalRes.passed ? 'cw-badge-success' : 'cw-badge-warning'
            }`}
          >
            {evalRes.correctCount}/{evalRes.totalCount} 命中
          </span>
        </div>

        <div className="nw-svg-stage nw-svg-stage-n01">
          <DecisionBoundarySvg
            points={LOGIC_GATE_DATASETS[gate].points}
            evaluate={(x1, x2) => step(p.w1 * x1 + p.w2 * x2 + p.b)}
            linearLine={p}
            resolution={24}
            title={`${gate} 线性决策平面`}
          />
        </div>

        <div
          className="nw-banner"
          data-kind={state.xorTested ? 'success' : gate === 'XOR' ? 'warning' : undefined}
          data-proof-active={state.xorTested ? 'true' : undefined}
          data-testid="n01-xor-proof-banner"
          style={{ marginTop: 'auto' }}
        >
          <div className="nw-slim-row">
            <strong>XOR 线性不可分证明（单层感知机上限）</strong>
            <button
              type="button"
              className="cw-btn cw-btn-neural cw-btn-xs"
              onClick={handleRunXorProof}
            >
              {state.xorTested ? '重验网格搜索反证' : '运行网格搜索 + 代数反证'}
            </button>
          </div>
          <p style={{ margin: '4px 0 0' }}>{xorProof.algebraicProof}</p>
          <p className="cw-mono" style={{ margin: '3px 0 0', fontWeight: 700 }}>
            {state.xorTested
              ? `✓ 实测最优单直线准确率上限 = ${xorProof.maxAchievable}/${xorProof.total}（已记录验证）`
              : `网格穷举上限 = ${xorProof.maxAchievable}/${xorProof.total} — 切至 XOR 或点击按钮实证`}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * N02 Lab: Activation Functions & Analytical Derivatives (2-Column 0.95fr : 1.15fr)
 * ============================================================================ */

const ACT_META: readonly {
  readonly id: ActivationName;
  readonly label: string;
  readonly colorVar: string;
  readonly formula: string;
}[] = [
  { id: 'step', label: 'Step', colorVar: 'var(--ink-muted)', formula: '1(x≥0)' },
  { id: 'sigmoid', label: 'Sigmoid', colorVar: 'var(--neural-primary)', formula: '1/(1+e⁻ˣ)' },
  { id: 'tanh', label: 'Tanh', colorVar: 'var(--neural-secondary)', formula: 'tanh(x)' },
  { id: 'relu', label: 'ReLU', colorVar: 'var(--computing-primary)', formula: 'max(0,x)' },
];

function ActivationCurvePlot({
  mode,
  visible,
  probeX,
}: {
  readonly mode: 'value' | 'deriv';
  readonly visible: Readonly<Record<ActivationName, boolean>>;
  readonly probeX: number;
}) {
  const width = 360;
  const height = 165;
  const padL = 34;
  const padR = 14;
  const padT = 12;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const xMin = -6;
  const xMax = 6;
  const yMin = mode === 'value' ? -1.4 : -0.2;
  const yMax = mode === 'value' ? 2.6 : 1.3;

  const toX = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
  const toY = (y: number) =>
    padT + (1 - (Math.max(yMin, Math.min(yMax, y)) - yMin) / (yMax - yMin)) * plotH;

  const samples = 120;

  return (
    <svg
      className="nw-svg-panel"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={mode === 'value' ? '激活函数前向输出曲线' : '激活函数解析导数曲线'}
    >
      <rect x={padL} y={padT} width={plotW} height={plotH} rx={4} fill="var(--bg-surface)" stroke="var(--border-subtle)" />
      {/* Saturation zones (|x| >= 4.5) */}
      <rect
        x={toX(-6)}
        y={padT}
        width={toX(-4.5) - toX(-6)}
        height={plotH}
        fill="var(--status-warning)"
        fillOpacity={0.09}
      />
      <rect
        x={toX(4.5)}
        y={padT}
        width={toX(6) - toX(4.5)}
        height={plotH}
        fill="var(--status-warning)"
        fillOpacity={0.09}
      />
      {/* Zero axes */}
      <line x1={toX(0)} y1={padT} x2={toX(0)} y2={padT + plotH} stroke="var(--border-strong)" strokeDasharray="3 3" />
      <line x1={padL} y1={toY(0)} x2={padL + plotW} y2={toY(0)} stroke="var(--border-strong)" strokeDasharray="3 3" />

      {ACT_META.filter((m) => visible[m.id]).map((m) => {
        const pts: string[] = [];
        for (let i = 0; i <= samples; i += 1) {
          const x = xMin + (i / samples) * (xMax - xMin);
          const y = mode === 'value' ? applyActivation(m.id, x) : applyActivationDeriv(m.id, x);
          pts.push(`${toX(x).toFixed(1)},${toY(y).toFixed(1)}`);
        }
        return (
          <polyline
            key={m.id}
            fill="none"
            stroke={m.colorVar}
            strokeWidth={2.2}
            points={pts.join(' ')}
          />
        );
      })}

      {/* Vertical probe line */}
      <line
        x1={toX(probeX)}
        y1={padT}
        x2={toX(probeX)}
        y2={padT + plotH}
        stroke="var(--status-danger)"
        strokeWidth={1.5}
        strokeDasharray="4 2"
      />
      {ACT_META.filter((m) => visible[m.id]).map((m) => {
        const y = mode === 'value' ? applyActivation(m.id, probeX) : applyActivationDeriv(m.id, probeX);
        return (
          <circle
            key={`dot-${m.id}`}
            cx={toX(probeX)}
            cy={toY(y)}
            r={3.5}
            fill={m.colorVar}
          />
        );
      })}

      <text className="cw-mono" x={padL - 4} y={padT + 8} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
        {yMax.toFixed(1)}
      </text>
      <text className="cw-mono" x={padL - 4} y={padT + plotH} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
        {yMin.toFixed(1)}
      </text>
      <text className="cw-mono" x={toX(-6)} y={height - 6} textAnchor="start" fontSize={9} fill="var(--ink-muted)">
        -6
      </text>
      <text className="cw-mono" x={toX(0)} y={height - 6} textAnchor="middle" fontSize={9} fill="var(--ink-muted)">
        0
      </text>
      <text className="cw-mono" x={toX(6)} y={height - 6} textAnchor="end" fontSize={9} fill="var(--ink-muted)">
        +6
      </text>
    </svg>
  );
}

export function N02Lab({
  state,
  onChange,
}: {
  readonly state: N02State;
  readonly onChange: (next: N02State) => void;
}) {
  const toggleAct = (name: ActivationName) => {
    onChange({
      ...state,
      visibleActivations: {
        ...state.visibleActivations,
        [name]: !state.visibleActivations[name],
      },
    });
  };

  const setProbe = (x: number) => {
    onChange({
      ...state,
      probeX: x,
      probeObservedSaturation: state.probeObservedSaturation || Math.abs(x) >= 4.5,
    });
  };

  return (
    <div className="nw-split nw-split-n02">
      {/* Left: Probe x Slider + Live Readout Table + 3 Compact Quiz Questions */}
      <div className="nw-col">
        <div className="nw-subcard nw-card-fit">
          <div className="nw-section-title">
            <span>横轴探针与实时数值</span>
            <div className="nw-tabs">
              {ACT_META.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="nw-tab"
                  data-active={state.visibleActivations[m.id]}
                  onClick={() => toggleAct(m.id)}
                >
                  <span
                    style={{
                      display: 'inline-block',
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      backgroundColor: m.colorVar,
                      marginRight: 4,
                    }}
                  />
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <label className="nw-slider-row">
            <span>探针位置 x</span>
            <input
              type="range"
              min={-6}
              max={6}
              step={0.1}
              value={state.probeX}
              aria-label="激活函数横轴探针 x"
              onChange={(e) => setProbe(Number(e.target.value))}
            />
            <span className="nw-slider-val">x={state.probeX.toFixed(1)}</span>
          </label>

          <table className="nw-table">
            <thead>
              <tr>
                <th>函数</th>
                <th>f({state.probeX.toFixed(1)})</th>
                <th>f'({state.probeX.toFixed(1)})</th>
                <th>梯度状态</th>
              </tr>
            </thead>
            <tbody>
              {ACT_META.map((m) => {
                const fx = applyActivation(m.id, state.probeX);
                const dfx = applyActivationDeriv(m.id, state.probeX);
                const note =
                  m.id === 'step'
                    ? '导数恒 0'
                    : m.id === 'relu'
                      ? state.probeX > 0
                        ? '直通无饱和'
                        : '负区截断 0'
                      : Math.abs(dfx) < 0.02
                        ? '饱和消失！'
                        : '活跃可微';
                return (
                  <tr key={m.id}>
                    <td style={{ fontWeight: 700 }}>{m.label}</td>
                    <td className="cw-mono">{fx.toFixed(3)}</td>
                    <td className="cw-mono">{dfx.toFixed(4)}</td>
                    <td style={{ color: Math.abs(dfx) < 0.02 && m.id !== 'step' && m.id !== 'relu' ? 'var(--status-warning)' : 'var(--ink-secondary)' }}>
                      {note}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>激活特性数学核验题（对照右侧双曲线作答）</span>
          </div>
          <div className="cw-pane-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div className="nw-subcard-subtle">
              <div className="nw-quiz-q">
                1. 输出严格在 (0, 1)，且 |x| ≥ 5 时 f'(x) &lt; 0.01（梯度消失）？
              </div>
              <div className="nw-quiz-options">
                {ACT_META.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="nw-quiz-btn"
                    data-selected={state.saturatedFn === m.id}
                    onClick={() => onChange({ ...state, saturatedFn: m.id })}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="nw-subcard-subtle">
              <div className="nw-quiz-q">
                2. 几乎处处导数为 0，导致 MLP 无法直接执行梯度下降？
              </div>
              <div className="nw-quiz-options">
                {ACT_META.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="nw-quiz-btn"
                    data-selected={state.zeroGradientFn === m.id}
                    onClick={() => onChange({ ...state, zeroGradientFn: m.id })}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="nw-subcard-subtle">
              <div className="nw-quiz-q">
                3. x &gt; 0 时导数恒为 1（无饱和），并在 x = 0 引入非线性折点？
              </div>
              <div className="nw-quiz-options">
                {ACT_META.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="nw-quiz-btn"
                    data-selected={state.nonSaturatingPosFn === m.id}
                    onClick={() => onChange({ ...state, nonSaturatingPosFn: m.id })}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Value Curve + Derivative Curve SVG Simultaneously Visible */}
      <div className="nw-col-grid-2">
        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>前向输出曲线 f(x)</span>
            <span className="cw-badge cw-badge-compact cw-mono">
              探针 x = {state.probeX.toFixed(1)}
            </span>
          </div>
          <div className="nw-svg-stage">
            <ActivationCurvePlot mode="value" visible={state.visibleActivations} probeX={state.probeX} />
          </div>
        </div>

        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>解析导数曲线 f'(x)（反向传播梯度强度）</span>
            <span
              className={`cw-badge cw-badge-compact cw-mono ${
                state.probeObservedSaturation ? 'cw-badge-success' : 'cw-badge-warning'
              }`}
            >
              {state.probeObservedSaturation ? '已观测饱和区 ✓' : '拖至 |x|≥4.5 观测饱和'}
            </span>
          </div>
          <div className="nw-svg-stage">
            <ActivationCurvePlot mode="deriv" visible={state.visibleActivations} probeX={state.probeX} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * N03 Lab: MLP Conquers XOR (2-Column 1.15fr : 0.85fr)
 * ============================================================================ */

export function N03Lab({
  state,
  onChange,
}: {
  readonly state: N03State;
  readonly onChange: (next: N03State) => void;
}) {
  const [leftView, setLeftView] = useState<'canvas' | 'weights'>('canvas');
  const edgeSet = useMemo(() => buildEdgeSet(state.edges), [state.edges]);
  const evalRes = useMemo(
    () => evaluateMlp(state.params, LOGIC_GATE_DATASETS.XOR.points, state.hiddenActivation, edgeSet),
    [state.params, state.hiddenActivation, edgeSet]
  );

  const flowNodes: Node[] = useMemo(
    () => [
      {
        id: 'x0',
        type: 'input',
        position: { x: 16, y: 42 },
        sourcePosition: Position.Right,
        draggable: false,
        data: { label: '输入 x₁' },
      },
      {
        id: 'x1',
        type: 'input',
        position: { x: 16, y: 174 },
        sourcePosition: Position.Right,
        draggable: false,
        data: { label: '输入 x₂' },
      },
      {
        id: 'h0',
        position: { x: 170, y: 42 },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        draggable: false,
        data: { label: `隐藏 h₁ (b=${state.params.bHidden[0].toFixed(1)})` },
      },
      {
        id: 'h1',
        position: { x: 170, y: 174 },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        draggable: false,
        data: { label: `隐藏 h₂ (b=${state.params.bHidden[1].toFixed(1)})` },
      },
      {
        id: 'y0',
        type: 'output',
        position: { x: 356, y: 108 },
        targetPosition: Position.Left,
        draggable: false,
        data: { label: `输出 ŷ (b=${state.params.bOut.toFixed(1)})` },
      },
    ],
    [state.params.bHidden, state.params.bOut]
  );

  const flowEdges: Edge[] = useMemo(
    () =>
      state.edges.map((e) => {
        let weight = 0;
        if (e.source === 'x0' && e.target === 'h0') weight = state.params.wIn[0][0];
        if (e.source === 'x1' && e.target === 'h0') weight = state.params.wIn[0][1];
        if (e.source === 'x0' && e.target === 'h1') weight = state.params.wIn[1][0];
        if (e.source === 'x1' && e.target === 'h1') weight = state.params.wIn[1][1];
        if (e.source === 'h0' && e.target === 'y0') weight = state.params.wOut[0];
        if (e.source === 'h1' && e.target === 'y0') weight = state.params.wOut[1];
        return {
          id: `${e.source}->${e.target}`,
          source: e.source,
          target: e.target,
          label: `w=${weight.toFixed(1)}`,
          markerEnd: { type: MarkerType.ArrowClosed },
          style: {
            stroke: weight >= 0 ? 'var(--neural-primary)' : 'var(--neural-secondary)',
            strokeWidth: Math.min(4.5, 1.5 + Math.abs(weight) * 0.25),
          },
        };
      }),
    [state.edges, state.params]
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      const key = `${conn.source}->${conn.target}`;
      if (state.edges.some((e) => `${e.source}->${e.target}` === key)) return;
      onChange({
        ...state,
        edges: [...state.edges, { source: conn.source, target: conn.target }],
      });
    },
    [state, onChange]
  );

  const handleEdgeClick = useCallback(
    (_evt: React.MouseEvent, edge: Edge) => {
      onChange({
        ...state,
        edges: state.edges.filter((e) => `${e.source}->${e.target}` !== edge.id),
      });
    },
    [state, onChange]
  );

  const toggleCanonicalEdge = (source: string, target: string) => {
    const key = `${source}->${target}`;
    const exists = state.edges.some((e) => `${e.source}->${e.target}` === key);
    onChange({
      ...state,
      edges: exists
        ? state.edges.filter((e) => `${e.source}->${e.target}` !== key)
        : [...state.edges, { source, target }],
    });
  };

  const handleCompleteWiring = () => {
    onChange({ ...state, edges: N03_CANONICAL_EDGES.map((e) => ({ ...e })) });
  };

  const handleFineTune = () => {
    const res = runMlpAutogradTraining(state.params, LOGIC_GATE_DATASETS.XOR.points, {
      hiddenActivation: state.hiddenActivation,
      learningRate: 1.2,
      steps: 120,
      stopAtLoss: 0.015,
      edgeMask: edgeSet,
    });
    onChange({ ...state, params: res.params });
  };

  const updateWIn = (h: number, i: number, val: number) => {
    const next = cloneMlpParams(state.params);
    const wIn = next.wIn.map((row) => row.slice());
    wIn[h][i] = val;
    onChange({ ...state, params: { ...next, wIn } });
  };

  const updateBHidden = (h: number, val: number) => {
    const bHidden = state.params.bHidden.slice();
    bHidden[h] = val;
    onChange({ ...state, params: { ...state.params, bHidden } });
  };

  const updateWOut = (h: number, val: number) => {
    const wOut = state.params.wOut.slice();
    wOut[h] = val;
    onChange({ ...state, params: { ...state.params, wOut } });
  };

  return (
    <div className="nw-split nw-split-n03">
      {/* Left: Full-Height React Flow MLP Wiring Canvas + Compact Edge/Train Toolbar */}
      <div className="nw-subcard nw-card-fill">
        <div className="nw-section-title">
          <div className="nw-tabs">
            <button
              type="button"
              className="nw-tab"
              data-active={leftView === 'canvas'}
              onClick={() => setLeftView('canvas')}
            >
              2→2→1 连线画布 ({state.edges.length}/6)
            </button>
            <button
              type="button"
              className="nw-tab"
              data-active={leftView === 'weights'}
              onClick={() => setLeftView('weights')}
            >
              权重参数微调
            </button>
          </div>

          <div className="nw-header-actions">
            <select
              className="nw-select"
              aria-label="隐藏层激活函数"
              value={state.hiddenActivation}
              onChange={(e) =>
                onChange({ ...state, hiddenActivation: e.target.value as SmoothHiddenActivation })
              }
            >
              <option value="sigmoid">Sigmoid</option>
              <option value="tanh">Tanh</option>
              <option value="relu">ReLU</option>
            </select>
            <button type="button" className="cw-btn cw-btn-xs" onClick={handleCompleteWiring}>
              补全连线
            </button>
            <button type="button" className="cw-btn cw-btn-neural cw-btn-xs" onClick={handleFineTune}>
              反传微调 (+120步)
            </button>
          </div>
        </div>

        {leftView === 'canvas' ? (
          <div className="nw-flow-box" aria-label="MLP 节点连线画布">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              onConnect={handleConnect}
              onEdgeClick={handleEdgeClick}
              fitView
              nodesDraggable={false}
            >
              <Background gap={18} size={1.2} color="var(--grid-dot)" />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
        ) : (
          <div className="cw-pane-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {[0, 1].map((h) => (
              <div key={h} className="nw-subcard-subtle">
                <strong style={{ fontSize: '11.5px' }}>
                  隐藏神经元 h{h + 1}（{h === 0 ? '建议近似 OR' : '建议近似 NAND'}）
                </strong>
                <label className="nw-slider-row">
                  <span>w(x₁→h{h + 1})</span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={state.params.wIn[h][0]}
                    onChange={(e) => updateWIn(h, 0, Number(e.target.value))}
                  />
                  <span className="nw-slider-val">{state.params.wIn[h][0].toFixed(1)}</span>
                </label>
                <label className="nw-slider-row">
                  <span>w(x₂→h{h + 1})</span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={state.params.wIn[h][1]}
                    onChange={(e) => updateWIn(h, 1, Number(e.target.value))}
                  />
                  <span className="nw-slider-val">{state.params.wIn[h][1].toFixed(1)}</span>
                </label>
                <label className="nw-slider-row">
                  <span>偏置 b(h{h + 1})</span>
                  <input
                    type="range"
                    min={-14}
                    max={14}
                    step={0.5}
                    value={state.params.bHidden[h]}
                    onChange={(e) => updateBHidden(h, Number(e.target.value))}
                  />
                  <span className="nw-slider-val">{state.params.bHidden[h].toFixed(1)}</span>
                </label>
              </div>
            ))}

            <div className="nw-subcard-subtle">
              <strong style={{ fontSize: '11.5px' }}>输出神经元 ŷ（建议近似 AND）</strong>
              <label className="nw-slider-row">
                <span>w(h₁→y)</span>
                <input
                  type="range"
                  min={-14}
                  max={14}
                  step={0.5}
                  value={state.params.wOut[0]}
                  onChange={(e) => updateWOut(0, Number(e.target.value))}
                />
                <span className="nw-slider-val">{state.params.wOut[0].toFixed(1)}</span>
              </label>
              <label className="nw-slider-row">
                <span>w(h₂→y)</span>
                <input
                  type="range"
                  min={-14}
                  max={14}
                  step={0.5}
                  value={state.params.wOut[1]}
                  onChange={(e) => updateWOut(1, Number(e.target.value))}
                />
                <span className="nw-slider-val">{state.params.wOut[1].toFixed(1)}</span>
              </label>
              <label className="nw-slider-row">
                <span>偏置 b(y)</span>
                <input
                  type="range"
                  min={-16}
                  max={10}
                  step={0.5}
                  value={state.params.bOut}
                  onChange={(e) =>
                    onChange({ ...state, params: { ...state.params, bOut: Number(e.target.value) } })
                  }
                />
                <span className="nw-slider-val">{state.params.bOut.toFixed(1)}</span>
              </label>
            </div>
          </div>
        )}

        {/* Accessible 6-edge quick toggle bar mirroring React Flow edges */}
        <div className="nw-tabs" aria-label="连边快捷开关">
          {N03_CANONICAL_EDGES.map((e) => {
            const key = `${e.source}->${e.target}`;
            const on = edgeSet.has(key);
            return (
              <button
                key={key}
                type="button"
                className="nw-tab"
                data-active={on}
                onClick={() => toggleCanonicalEdge(e.source, e.target)}
              >
                {e.source}→{e.target} {on ? '✓' : '×'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Live 2D XOR Decision Boundary Heatmap (top) + 4-Row Truth Table & MSE (bottom) */}
      <div className="nw-col">
        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>2D XOR 非线性决策边界</span>
            <span
              className={`cw-badge cw-badge-compact cw-mono ${
                evalRes.loss < 0.05 && evalRes.correctCount === 4
                  ? 'cw-badge-success'
                  : 'cw-badge-neural'
              }`}
            >
              MSE {evalRes.loss.toFixed(4)} · {evalRes.correctCount}/4
            </span>
          </div>
          <div className="nw-svg-stage">
            <DecisionBoundarySvg
              points={LOGIC_GATE_DATASETS.XOR.points}
              evaluate={(x1, x2) =>
                evaluateMlpPoint(state.params, [x1, x2], state.hiddenActivation, edgeSet).prediction
              }
              resolution={24}
              title="MLP XOR 弯曲决策边界"
            />
          </div>
        </div>

        <div className="nw-subcard nw-card-fit">
          <div className="nw-section-title">
            <span>XOR 真值表与隐藏层特征</span>
            <span className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
              目标 MSE &lt; 0.05
            </span>
          </div>
          <table className="nw-table">
            <thead>
              <tr>
                <th>(x₁,x₂)</th>
                <th>h₁</th>
                <th>h₂</th>
                <th>输出 ŷ</th>
                <th>目标</th>
                <th>误差²</th>
              </tr>
            </thead>
            <tbody>
              {evalRes.samples.map((s, idx) => (
                <tr key={idx}>
                  <td className="cw-mono">({s.input[0]},{s.input[1]})</td>
                  <td className="cw-mono">{s.hiddenAct[0].toFixed(2)}</td>
                  <td className="cw-mono">{s.hiddenAct[1].toFixed(2)}</td>
                  <td className="cw-mono">{s.prediction.toFixed(3)}</td>
                  <td className="cw-mono">{s.target}</td>
                  <td className={s.predictedClass === s.target ? 'nw-pass' : 'nw-fail'}>
                    {s.sampleLoss.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * N04 Lab: Loss, Backpropagation & Gradient Descent (2-Column 1.1fr : 0.9fr)
 * ============================================================================ */

export function N04Lab({
  state,
  autoSolveRunning = false,
  onChange,
}: {
  readonly state: N04State;
  readonly autoSolveRunning?: boolean;
  readonly onChange: (next: N04State) => void;
}) {
  const [autoRunning, setAutoRunning] = useState(false);

  // Immediately stop local training timer whenever header Auto-Solve takes control
  useEffect(() => {
    if (autoSolveRunning) {
      setAutoRunning(false);
    }
  }, [autoSolveRunning]);

  const evalRes = useMemo(
    () => evaluateMlp(state.params, LOGIC_GATE_DATASETS.XOR.points, state.activation),
    [state.params, state.activation]
  );

  const fdReport = useMemo(
    () => finiteDiffCheckMlp(state.params, LOGIC_GATE_DATASETS.XOR.points, state.activation),
    [state.params, state.activation]
  );

  const runSteps = useCallback(
    (count: number) => {
      const remaining = Math.max(0, state.stepBudget - state.step);
      const actual = Math.min(count, remaining);
      if (actual <= 0) {
        setAutoRunning(false);
        return;
      }

      if (actual === 1) {
        const res = stepMlpTraining(state.params, LOGIC_GATE_DATASETS.XOR.points, {
          hiddenActivation: state.activation,
          learningRate: state.learningRate,
          stepIndex: state.step + 1,
        });
        onChange({
          ...state,
          step: state.step + 1,
          params: res.nextParams,
          lossHistory: [
            ...state.lossHistory,
            { step: state.step + 1, loss: res.snapshot.loss, accuracy: res.snapshot.accuracy },
          ],
          lastSnapshot: res.snapshot,
        });
        return;
      }

      const trained = runMlpAutogradTraining(state.params, LOGIC_GATE_DATASETS.XOR.points, {
        hiddenActivation: state.activation,
        learningRate: state.learningRate,
        steps: actual,
        startStep: state.step,
      });
      onChange({
        ...state,
        step: trained.finalStep,
        params: trained.params,
        lossHistory: [...state.lossHistory, ...trained.history],
        lastSnapshot: trained.lastSnapshot,
      });
    },
    [state, onChange]
  );

  useEffect(() => {
    if (!autoRunning) return;
    if (state.step >= state.stepBudget || (evalRes.loss < 0.02 && evalRes.correctCount === 4)) {
      setAutoRunning(false);
      return;
    }
    const timer = window.setTimeout(() => {
      runSteps(10);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [autoRunning, state.step, state.stepBudget, evalRes.loss, evalRes.correctCount, runSteps]);

  const handleReset = (hiddenDim = state.hiddenDim, activation = state.activation) => {
    setAutoRunning(false);
    const freshParams = initMlpParams(2, hiddenDim, state.seed);
    const freshEval = evaluateMlp(freshParams, LOGIC_GATE_DATASETS.XOR.points, activation);
    onChange({
      ...state,
      hiddenDim,
      activation,
      step: 0,
      params: freshParams,
      lossHistory: [{ step: 0, loss: freshEval.loss, accuracy: freshEval.accuracy }],
      lastSnapshot: null,
    });
  };

  // Layout coordinates for Backprop Computation Graph SVG
  const hiddenDim = state.params.wIn.length;
  const svgW = 520;
  const svgH = Math.max(210, hiddenDim * 56 + 20);
  const xPos = { inX: 54, hidX: 236, outX: 398, lossX: 482 };
  const inYs = [svgH * 0.34, svgH * 0.66];
  const hidYs = Array.from(
    { length: hiddenDim },
    (_, i) => ((i + 0.5) / hiddenDim) * (svgH - 32) + 16
  );
  const outY = svgH / 2;

  const snapEdges = state.lastSnapshot?.edges ?? [];
  const edgeLookup = new Map(snapEdges.map((e) => [e.id, e]));
  const maxGrad = Math.max(1e-4, state.lastSnapshot?.maxAbsGrad ?? 0.1);

  return (
    <div className="nw-split nw-split-n04">
      {/* Left: Compact lr/Step/Train Controls + Interactive Backprop Computation Graph */}
      <div className="nw-col">
        <div className="nw-subcard nw-card-fit">
          <div className="nw-slim-row">
            <div className="nw-header-actions">
              <button
                type="button"
                className="cw-btn cw-btn-xs"
                disabled={state.step >= state.stepBudget}
                onClick={() => runSteps(1)}
              >
                单步 (+1)
              </button>
              <button
                type="button"
                className="cw-btn cw-btn-xs"
                disabled={state.step >= state.stepBudget}
                onClick={() => runSteps(25)}
              >
                +25 步
              </button>
              <button
                type="button"
                className="cw-btn cw-btn-neural cw-btn-xs"
                disabled={state.step >= state.stepBudget || autoSolveRunning}
                onClick={() => setAutoRunning((v) => !v)}
              >
                {autoRunning ? '暂停训练' : '自动梯度下降'}
              </button>
              <button type="button" className="cw-btn cw-btn-xs" onClick={() => handleReset()}>
                重置权重
              </button>
            </div>

            <div className="nw-header-actions">
              <select
                className="nw-select"
                aria-label="隐藏神经元数"
                value={state.hiddenDim}
                onChange={(e) => handleReset(Number(e.target.value), state.activation)}
              >
                <option value={2}>2 隐藏</option>
                <option value={3}>3 隐藏</option>
                <option value={4}>4 隐藏</option>
              </select>
              <select
                className="nw-select"
                aria-label="隐藏层激活函数"
                value={state.activation}
                onChange={(e) =>
                  handleReset(state.hiddenDim, e.target.value as SmoothHiddenActivation)
                }
              >
                <option value="tanh">Tanh</option>
                <option value="sigmoid">Sigmoid</option>
                <option value="relu">ReLU</option>
              </select>
            </div>
          </div>

          <label className="nw-slider-row">
            <span>学习率 η</span>
            <input
              type="range"
              min={0.01}
              max={2.5}
              step={0.01}
              value={state.learningRate}
              aria-label="学习率"
              onChange={(e) => onChange({ ...state, learningRate: Number(e.target.value) })}
            />
            <span className="nw-slider-val">{state.learningRate.toFixed(2)}</span>
          </label>

          <div className="nw-metric-grid-4">
            <div className="nw-metric-box">
              <span className="nw-metric-label">步数 / 预算</span>
              <span className="nw-metric-value">
                {state.step}/{state.stepBudget}
              </span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">MSE Loss</span>
              <span className="nw-metric-value">{evalRes.loss.toFixed(4)}</span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">XOR 准确率</span>
              <span className="nw-metric-value">
                {evalRes.correctCount}/4 ({Math.round(evalRes.accuracy * 100)}%)
              </span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">有限差分自检</span>
              <span
                className="nw-metric-value"
                style={{ color: fdReport.passed ? 'var(--status-success)' : 'var(--status-danger)' }}
              >
                {fdReport.passed ? `✓ ${fdReport.maxError.toExponential(0)}` : '✗ FAIL'}
              </span>
            </div>
          </div>
        </div>

        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>Autograd 计算图与 ∂L/∂w 反向脉冲（Loss → 权重）</span>
            <span className="cw-badge cw-badge-compact cw-badge-neural cw-mono">
              {state.lastSnapshot
                ? `max |∂L/∂w| = ${state.lastSnapshot.maxAbsGrad.toFixed(4)}`
                : '等待首次反向传播'}
            </span>
          </div>

          <div className="nw-svg-stage">
            <svg
              className="nw-svg-panel"
              viewBox={`0 0 ${svgW} ${svgH}`}
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="神经网络计算图与反向传播梯度流"
            >
              {/* Input -> Hidden edges */}
              {[0, 1].map((i) =>
                hidYs.map((hy, h) => {
                  const id = `x${i}->h${h}`;
                  const info = edgeLookup.get(id);
                  const w = state.params.wIn[h][i];
                  const g = info?.grad ?? 0;
                  const gradRatio = Math.min(1, Math.abs(g) / maxGrad);
                  return (
                    <g key={id}>
                      <line
                        x1={xPos.hidX - 18}
                        y1={hy}
                        x2={xPos.inX + 18}
                        y2={inYs[i]}
                        stroke={w >= 0 ? 'var(--neural-primary)' : 'var(--neural-secondary)'}
                        strokeWidth={1.2 + gradRatio * 3.2}
                        strokeOpacity={0.35 + gradRatio * 0.65}
                        className={state.lastSnapshot ? 'nw-grad-edge-animated' : undefined}
                      />
                      {info && i === 0 ? (
                        <text
                          className="cw-mono"
                          x={(xPos.inX + xPos.hidX) / 2 - 14}
                          y={(inYs[i] + hy) / 2 - 3}
                          fontSize={9}
                          fill="var(--ink-secondary)"
                        >
                          ∂={g.toFixed(3)}
                        </text>
                      ) : null}
                    </g>
                  );
                })
              )}

              {/* Hidden -> Output edges */}
              {hidYs.map((hy, h) => {
                const id = `h${h}->y0`;
                const info = edgeLookup.get(id);
                const w = state.params.wOut[h];
                const g = info?.grad ?? 0;
                const gradRatio = Math.min(1, Math.abs(g) / maxGrad);
                return (
                  <g key={id}>
                    <line
                      x1={xPos.outX - 20}
                      y1={outY}
                      x2={xPos.hidX + 18}
                      y2={hy}
                      stroke={w >= 0 ? 'var(--neural-primary)' : 'var(--neural-secondary)'}
                      strokeWidth={1.5 + gradRatio * 3.6}
                      strokeOpacity={0.4 + gradRatio * 0.6}
                      className={state.lastSnapshot ? 'nw-grad-edge-animated' : undefined}
                    />
                    <text
                      className="cw-mono"
                      x={(xPos.hidX + xPos.outX) / 2}
                      y={(hy + outY) / 2 - 4}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontWeight={600}
                      fill="var(--ink-primary)"
                    >
                      w={w.toFixed(2)}{info ? ` · ∂=${g.toFixed(3)}` : ''}
                    </text>
                  </g>
                );
              })}

              {/* Output -> Loss edge */}
              <line
                x1={xPos.lossX - 22}
                y1={outY}
                x2={xPos.outX + 20}
                y2={outY}
                stroke="var(--status-danger)"
                strokeWidth={2.5}
                className={state.lastSnapshot ? 'nw-grad-edge-animated' : undefined}
              />

              {/* Nodes */}
              {inYs.map((iy, i) => (
                <g key={`in-${i}`}>
                  <circle cx={xPos.inX} cy={iy} r={17} fill="var(--bg-surface)" stroke="var(--border-strong)" strokeWidth={2} />
                  <text x={xPos.inX} y={iy + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--ink-primary)">
                    x{i + 1}
                  </text>
                </g>
              ))}
              {hidYs.map((hy, h) => (
                <g key={`hid-${h}`}>
                  <circle cx={xPos.hidX} cy={hy} r={17} fill="var(--neural-primary-soft)" stroke="var(--neural-primary)" strokeWidth={2} />
                  <text x={xPos.hidX} y={hy + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--neural-primary)">
                    h{h + 1}
                  </text>
                </g>
              ))}
              <g>
                <circle cx={xPos.outX} cy={outY} r={19} fill="var(--neural-secondary-soft)" stroke="var(--neural-secondary)" strokeWidth={2} />
                <text x={xPos.outX} y={outY + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--neural-secondary)">
                  ŷ
                </text>
              </g>
              <g>
                <rect x={xPos.lossX - 22} y={outY - 17} width={44} height={34} rx={7} fill="var(--status-danger-soft)" stroke="var(--status-danger)" strokeWidth={2} />
                <text x={xPos.lossX} y={outY + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--status-danger)">
                  MSE
                </text>
              </g>
            </svg>
          </div>
        </div>
      </div>

      {/* Right: Live Loss Curve SVG (top) + 2D Classification Boundary (bottom) */}
      <div className="nw-col-grid-n04">
        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>实时 Loss 下降轨迹</span>
            <span className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
              目标 &lt; {state.targetLoss}
            </span>
          </div>
          <div className="nw-svg-stage">
            <LossCurveSvg history={state.lossHistory} targetLoss={state.targetLoss} />
          </div>
        </div>

        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>2D XOR 分类决策边界</span>
            <span
              className={`cw-badge cw-badge-compact cw-mono ${
                evalRes.correctCount === 4 ? 'cw-badge-success' : 'cw-badge-warning'
              }`}
            >
              {evalRes.correctCount}/4 命中
            </span>
          </div>
          <div className="nw-svg-stage">
            <DecisionBoundarySvg
              points={LOGIC_GATE_DATASETS.XOR.points}
              evaluate={(x1, x2) => evaluateMlpPoint(state.params, [x1, x2], state.activation).prediction}
              resolution={22}
              title="Autograd 训练后 XOR 决策边界"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
