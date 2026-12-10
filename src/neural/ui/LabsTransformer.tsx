/**
 * Zero-scroll side-by-side interactive labs for:
 * - N05 (Tokenization, Embedding Heatmap & Positional Encoding)
 * - N06 (Self-Attention Q/K/V, Causal Mask, Dual-Head Arcs & Stepwise Matrix)
 * - N07 (Pre-LN Transformer Block Assembly, LayerNorm Stats & ResNet Ablation)
 * - N08 (Mini-GPT Autoregressive Inference, Sampling & Layer/Head Attribution)
 * - S-NEURAL (Free Mini-GPT + MLP 2D Sandbox)
 */

import { useCallback, useMemo, useState } from 'react';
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
  multiHeadSelfAttention,
  upperTriangleAttentionSum,
} from '../../worlds/ai/engine/attention.ts';
import {
  evaluateMlp,
  evaluateMlpPoint,
  initMlpParams,
  type MlpParams,
  type SmoothHiddenActivation,
} from '../../worlds/ai/engine/autograd.ts';
import {
  ATTENTION_SCENARIOS,
  CIRCLE_DATASET,
  LOGIC_GATE_DATASETS,
  MINI_GPT_PROMPTS,
  type AttentionScenarioId,
  type LogicGateId,
} from '../../worlds/ai/engine/datasets.ts';
import {
  MINI_GPT_CONFIG,
  MINI_GPT_VOCAB,
  MINI_GPT_WEIGHTS,
  TOKEN_CATEGORIES,
  TOKEN_TO_ID,
  detokenize,
  findNearestTokenNeighbors,
  generateNextToken,
  projectEmbeddingsTo2D,
  tokenize,
  type TokenCategory,
} from '../../worlds/ai/engine/miniTransformer.ts';
import {
  addVec,
  cosineSimilarity,
  createRng,
  layerNorm,
  sinusoidalPositionalEncoding,
  vecNorm,
} from '../../worlds/ai/engine/tensor.ts';
import {
  N05_ATTN_CANDIDATES,
  N05_CPU_CANDIDATES,
  N07_CANONICAL_EDGES,
  buildEdgeSet,
  evaluatePeDifferentiation,
  executeTransformerBlockGraph,
  getN08AttributionOracle,
  runMlpAutogradTraining,
  runResidualAblation,
  type LossHistoryPoint,
  type N05State,
  type N06State,
  type N07State,
  type N08State,
} from '../../worlds/ai/levels/neuralLevels.ts';
import {
  AttentionArcsSvg,
  AttentionMatrixHeatmap,
  DecisionBoundarySvg,
  LossCurveSvg,
  ProbabilityBarChart,
} from './Visualizations.tsx';

/* ============================================================================
 * N05 Lab: Tokenization, Embedding & Positional Encoding (0.95fr : 1.05fr)
 * ============================================================================ */

const CATEGORY_COLOR: Readonly<Record<TokenCategory, string>> = {
  special: 'var(--ink-muted)',
  hardware: 'var(--computing-primary)',
  software: 'var(--computing-secondary)',
  neural: 'var(--neural-primary)',
  connector: 'var(--neural-secondary)',
};

const CATEGORY_LABEL: Readonly<Record<TokenCategory, string>> = {
  special: '控制符',
  hardware: '硬件/逻辑',
  software: '编译/算法',
  neural: '神经网络/LLM',
  connector: '连接/谓词',
};

function VectorHeatmapRow({
  label,
  values,
}: {
  readonly label: string;
  readonly values: readonly number[];
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--ink-secondary)' }}>
        {label}
      </div>
      <div className="nw-well-frame" style={{ padding: 4 }}>
        <div className="nw-embed-grid">
          {values.map((v, dim) => {
            const intensity = Math.min(1, Math.abs(v) / 1.4);
            const bg =
              v >= 0
                ? `color-mix(in srgb, var(--neural-primary) ${Math.round(intensity * 55)}%, var(--bg-surface))`
                : `color-mix(in srgb, var(--neural-secondary) ${Math.round(intensity * 55)}%, var(--bg-surface))`;
            return (
              <div
                key={dim}
                className="nw-embed-cell"
                style={{ backgroundColor: bg }}
                title={`dim[${dim}] = ${v.toFixed(4)}`}
              >
                {v.toFixed(1)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function N05Lab({
  state,
  onChange,
}: {
  readonly state: N05State;
  readonly onChange: (next: N05State) => void;
}) {
  const tokenized = useMemo(() => tokenize(state.inputText, { addBos: false }), [state.inputText]);
  const projected = useMemo(() => projectEmbeddingsTo2D(), []);
  const neighbors = useMemo(
    () => findNearestTokenNeighbors(state.selectedTokenId, 5),
    [state.selectedTokenId]
  );
  const peStats = useMemo(() => evaluatePeDifferentiation('神经元'), []);

  const selVec = MINI_GPT_WEIGHTS.tokenEmbedding[state.selectedTokenId] ?? MINI_GPT_WEIGHTS.tokenEmbedding[3];
  const cmpVec = MINI_GPT_WEIGHTS.tokenEmbedding[state.compareTokenId] ?? MINI_GPT_WEIGHTS.tokenEmbedding[4];
  const pairCos = cosineSimilarity(selVec, cmpVec);

  const selectedWithPe = useMemo(
    () =>
      state.enablePositionalEncoding
        ? addVec(selVec, sinusoidalPositionalEncoding(2, MINI_GPT_CONFIG.dModel))
        : selVec,
    [selVec, state.enablePositionalEncoding]
  );

  // Bounds for 2D scatter plot
  const xs = projected.map((p) => p.x);
  const ys = projected.map((p) => p.y);
  const minX = Math.min(...xs) - 0.35;
  const maxX = Math.max(...xs) + 0.35;
  const minY = Math.min(...ys) - 0.35;
  const maxY = Math.max(...ys) + 0.35;
  const svgW = 360;
  const svgH = 220;
  const toSx = (x: number) => 22 + ((x - minX) / (maxX - minX)) * (svgW - 44);
  const toSy = (y: number) => 18 + (1 - (y - minY) / (maxY - minY)) * (svgH - 36);

  const presets = [
    'CPU 包含 ALU 与 内存',
    '编译器 将 代码 翻译 为 汇编',
    'Transformer 通过 注意力 预测 下一个 Token',
  ];

  return (
    <div className="nw-split nw-split-n05">
      {/* Left: Prompt/Token Selector + PE Toggle + Semantic Quiz */}
      <div className="nw-col">
        <div className="nw-subcard nw-card-fit">
          <div className="nw-section-title">
            <span>双语分词器（64 词表）与位置编码</span>
            <label
              className="cw-btn cw-btn-xs nw-mask-toggle"
              data-masked={state.enablePositionalEncoding}
            >
              <input
                type="checkbox"
                checked={state.enablePositionalEncoding}
                onChange={(e) =>
                  onChange({ ...state, enablePositionalEncoding: e.target.checked })
                }
              />
              Sinusoidal PE：{state.enablePositionalEncoding ? '已叠加' : '关闭'}
            </label>
          </div>

          <div className="nw-tabs">
            {presets.map((txt, idx) => (
              <button
                key={txt}
                type="button"
                className="nw-tab"
                data-active={state.inputText === txt}
                onClick={() => onChange({ ...state, inputText: txt })}
                title={txt}
              >
                {idx === 0 ? '硬件例句' : idx === 1 ? '编译例句' : 'Transformer 例句'}
              </button>
            ))}
          </div>

          <input
            type="text"
            className="nw-input"
            value={state.inputText}
            aria-label="输入中英文 CS 句子进行分词"
            onChange={(e) => onChange({ ...state, inputText: e.target.value })}
          />

          <div className="nw-well-strip">
            <div className="nw-token-strip" aria-label="分词胶囊序列">
              {tokenized.tokenIds.map((id, pos) => (
                <button
                  key={`${id}-${pos}`}
                  type="button"
                  className="nw-token-pill"
                  data-selected={id === state.selectedTokenId}
                  onClick={() => onChange({ ...state, selectedTokenId: id })}
                >
                  <span>{MINI_GPT_VOCAB[id]}</span>
                  <span className="nw-token-id">
                    #{id}·p{pos}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Position differentiation proof */}
          <div className="nw-subcard-subtle">
            <div className="nw-slim-row">
              <strong style={{ fontSize: '11.5px' }}>
                同词不同位：「神经元」p0 vs p4
              </strong>
              <button
                type="button"
                className="cw-btn cw-btn-neural cw-btn-xs"
                disabled={!state.enablePositionalEncoding}
                onClick={() => onChange({ ...state, peVerified: true })}
              >
                {state.peVerified ? '已验证位置区分 ✓' : '验证位置区分'}
              </button>
            </div>
            <div className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
              未加 PE cos = {peStats.cosWithoutPe.toFixed(4)} → 叠加 Sinusoidal PE ={' '}
              <strong style={{ color: 'var(--ink-primary)' }}>{peStats.cosWithPe.toFixed(4)}</strong>
            </div>
          </div>
        </div>

        {/* Semantic Matching Quiz */}
        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>语义近邻匹配验证任务</span>
          </div>
          <div className="cw-pane-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="nw-subcard-subtle">
              <div className="nw-quiz-q">
                1. 在 16 维词向量空间中，与「CPU」余弦相似度最高的是？
              </div>
              <div className="nw-quiz-options">
                {N05_CPU_CANDIDATES.map((cand) => (
                  <button
                    key={cand}
                    type="button"
                    className="nw-quiz-btn"
                    data-selected={state.matchCpuChoice === cand}
                    onClick={() => onChange({ ...state, matchCpuChoice: cand })}
                  >
                    {cand}
                  </button>
                ))}
              </div>
            </div>

            <div className="nw-subcard-subtle">
              <div className="nw-quiz-q">
                2. 与「注意力」余弦相似度最高（同属 LLM 核心簇）的是？
              </div>
              <div className="nw-quiz-options">
                {N05_ATTN_CANDIDATES.map((cand) => (
                  <button
                    key={cand}
                    type="button"
                    className="nw-quiz-btn"
                    data-selected={state.matchAttnChoice === cand}
                    onClick={() => onChange({ ...state, matchAttnChoice: cand })}
                  >
                    {cand}
                  </button>
                ))}
              </div>
            </div>

            <div className="nw-subcard-subtle">
              <div className="nw-metric-label">
                「{MINI_GPT_VOCAB[state.selectedTokenId]}」Top-5 语义近邻（余弦相似度）
              </div>
              <div className="nw-token-strip">
                {neighbors.map((n) => (
                  <button
                    key={n.tokenId}
                    type="button"
                    className="nw-token-pill"
                    data-selected={n.tokenId === state.compareTokenId}
                    onClick={() => onChange({ ...state, compareTokenId: n.tokenId })}
                  >
                    <span>{n.token}</span>
                    <span className="nw-token-id">{n.similarity.toFixed(3)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Embedding Vector Heatmap (top) + 2D Semantic Projection & Cosine Similarity (bottom) */}
      <div className="nw-col">
        <div className="nw-subcard nw-card-fit">
          <div className="nw-section-title">
            <span>16 维词向量热力图与余弦相似度</span>
            <span className="cw-badge cw-badge-compact cw-badge-neural cw-mono">
              cos = {pairCos.toFixed(4)}
            </span>
          </div>

          <VectorHeatmapRow
            label={`词元「${MINI_GPT_VOCAB[state.selectedTokenId]}」16 维向量${state.enablePositionalEncoding ? ' + PE(pos=2)' : '（纯 Embedding）'}`}
            values={selectedWithPe}
          />

          <div className="nw-slim-row">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <select
                className="nw-select"
                aria-label="主词元"
                value={state.selectedTokenId}
                onChange={(e) => onChange({ ...state, selectedTokenId: Number(e.target.value) })}
              >
                {MINI_GPT_VOCAB.slice(3).map((tok, i) => (
                  <option key={tok} value={i + 3}>
                    {tok}
                  </option>
                ))}
              </select>
              <span style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>vs</span>
              <select
                className="nw-select"
                aria-label="对比词元"
                value={state.compareTokenId}
                onChange={(e) => onChange({ ...state, compareTokenId: Number(e.target.value) })}
              >
                {MINI_GPT_VOCAB.slice(3).map((tok, i) => (
                  <option key={tok} value={i + 3}>
                    {tok}
                  </option>
                ))}
              </select>
            </div>
            <span className="nw-caption">琥珀=正值 · 靛蓝=负值</span>
          </div>
        </div>

        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>2D 语义嵌入空间投影（点击点选主词元）</span>
            <div className="nw-token-strip">
              {(['hardware', 'software', 'neural', 'connector'] as const).map((cat) => (
                <span key={cat} className="cw-badge cw-badge-compact" style={{ color: CATEGORY_COLOR[cat] }}>
                  ● {CATEGORY_LABEL[cat]}
                </span>
              ))}
            </div>
          </div>

          <div className="nw-svg-stage">
            <svg
              className="nw-svg-panel"
              viewBox={`0 0 ${svgW} ${svgH}`}
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="词向量二维语义聚类投影图"
            >
              <rect
                x={14}
                y={10}
                width={svgW - 28}
                height={svgH - 20}
                rx={6}
                fill="var(--bg-surface)"
                stroke="var(--border-subtle)"
              />
              <line x1={22} y1={svgH / 2} x2={svgW - 22} y2={svgH / 2} stroke="var(--border-subtle)" strokeDasharray="3 3" />
              <line x1={svgW / 2} y1={18} x2={svgW / 2} y2={svgH - 18} stroke="var(--border-subtle)" strokeDasharray="3 3" />

              {projected.map((pt) => {
                const cx = toSx(pt.x);
                const cy = toSy(pt.y);
                const isSel = pt.tokenId === state.selectedTokenId;
                const isCmp = pt.tokenId === state.compareTokenId;
                const showLabel =
                  isSel ||
                  isCmp ||
                  ['CPU', 'ALU', 'NAND', '寄存器', '编译器', '递归', '栈', '神经元', '梯度', '注意力', 'Transformer', 'Token'].includes(
                    pt.token
                  );
                return (
                  <g
                    key={pt.tokenId}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onChange({ ...state, selectedTokenId: pt.tokenId })}
                  >
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSel ? 6.5 : isCmp ? 5.5 : 3.8}
                      fill={CATEGORY_COLOR[pt.category]}
                      fillOpacity={isSel || isCmp ? 1 : 0.72}
                      stroke={isSel ? 'var(--ink-primary)' : 'none'}
                      strokeWidth={2}
                    />
                    {showLabel ? (
                      <text
                        x={cx + 6}
                        y={cy + 3}
                        fontSize={isSel ? 10 : 8.5}
                        fontWeight={isSel ? 700 : 500}
                        fill="var(--ink-primary)"
                      >
                        {pt.token}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * N06 Lab: Self-Attention Workshop (Slim Top Bar + 2-Column 1.05fr : 0.95fr)
 * ============================================================================ */

type MatrixStageTab = 'weights' | 'masked' | 'scaled' | 'raw';

export function N06Lab({
  state,
  onChange,
}: {
  readonly state: N06State;
  readonly onChange: (next: N06State) => void;
}) {
  const [matrixStage, setMatrixStage] = useState<MatrixStageTab>('weights');
  const scenario = ATTENTION_SCENARIOS[state.scenarioId];

  const mha = useMemo(
    () => multiHeadSelfAttention(scenario.embeddings, scenario.weights, 2, state.causalMask),
    [scenario, state.causalMask]
  );

  const activeHead = mha.heads[state.selectedHead];
  const upperSum = upperTriangleAttentionSum(activeHead.weights);

  const displayMatrix =
    matrixStage === 'weights'
      ? activeHead.weights
      : matrixStage === 'masked'
        ? activeHead.maskedScores
        : matrixStage === 'scaled'
          ? activeHead.scaledScores
          : activeHead.rawScores;

  const scenarioKeys: AttentionScenarioId[] = ['cpu-alu', 'neuron-weight', 'model-token'];

  return (
    <div className="nw-lab-root">
      {/* Top Slim Bar: Prompt Tabs + Causal Mask Toggle + Head Selector + Upper Triangle Sum Pill */}
      <div className="nw-slim-bar">
        <div className="nw-slim-row">
          <div className="nw-tabs">
            {scenarioKeys.map((sid) => (
              <button
                key={sid}
                type="button"
                className="nw-tab"
                data-active={state.scenarioId === sid}
                onClick={() =>
                  onChange({
                    ...state,
                    scenarioId: sid,
                    selectedQueryIdx: ATTENTION_SCENARIOS[sid].pronounIndex,
                  })
                }
              >
                {ATTENTION_SCENARIOS[sid].tokens.join(' ')}
              </button>
            ))}
          </div>

          <label
            className="cw-btn cw-btn-xs nw-mask-toggle"
            data-masked={state.causalMask}
          >
            <input
              type="checkbox"
              checked={state.causalMask}
              onChange={(e) => onChange({ ...state, causalMask: e.target.checked })}
            />
            Causal Mask：{state.causalMask ? '已开启' : '未开启（未来泄露！）'}
          </label>
        </div>

        <div className="nw-slim-row">
          <div className="nw-tabs">
            {([0, 1] as const).map((h) => (
              <button
                key={h}
                type="button"
                className="nw-tab"
                data-accent={h === 0 ? 'indigo' : undefined}
                data-active={state.selectedHead === h}
                onClick={() => onChange({ ...state, selectedHead: h })}
              >
                {scenario.headLabels[h]}
              </button>
            ))}
          </div>

          <div className="nw-header-actions">
            <div className="nw-metric-box nw-metric-pill">
              <span className="nw-metric-label">1/√d_k</span>
              <span className="nw-metric-value">{activeHead.scale.toFixed(2)}</span>
            </div>
            <div className="nw-metric-box nw-metric-pill">
              <span className="nw-metric-label">上三角权重和</span>
              <span
                className="nw-metric-value"
                style={{ color: upperSum === 0 ? 'var(--status-success)' : 'var(--status-danger)' }}
              >
                {upperSum.toFixed(4)}
              </span>
            </div>
            <div className="nw-metric-box nw-metric-pill">
              <span className="nw-metric-label">Query</span>
              <span className="nw-metric-value">
                [{state.selectedQueryIdx}] {scenario.tokens[state.selectedQueryIdx]}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Split: Left = Arcs + Quiz; Right = Stepwise Q·K^T / ÷√d_k / +Mask / Softmax Heatmap */}
      <div className="nw-split nw-split-n06">
        <div className="nw-col">
          <div className="nw-subcard nw-card-fill">
            <div className="nw-section-title">
              <span>词元间注意力连线弧（点击词元切换 Query）</span>
              <span className="cw-badge cw-badge-compact cw-badge-neural-secondary cw-mono">
                Head {state.selectedHead}
              </span>
            </div>
            <div className="nw-svg-stage">
              <AttentionArcsSvg
                tokens={scenario.tokens}
                weights={activeHead.weights}
                selectedQueryIdx={state.selectedQueryIdx}
                onSelectQuery={(idx) => onChange({ ...state, selectedQueryIdx: idx })}
                accent={state.selectedHead === 0 ? 'indigo' : 'amber'}
              />
            </div>
          </div>

          <div className="nw-subcard nw-card-fit">
            <div className="nw-section-title">
              <span>多头指代归因挑战</span>
            </div>
            <p className="nw-caption">{scenario.description}</p>

            <div className="nw-subcard-subtle">
              <div className="nw-quiz-q">
                1. 哪个头负责将代词「{scenario.tokens[scenario.pronounIndex]}」指向主语「
                {scenario.tokens[scenario.antecedentIndex]}」？
              </div>
              <div className="nw-quiz-options">
                {([0, 1] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    className="nw-quiz-btn"
                    data-selected={state.identifiedCorefHead === h}
                    onClick={() => onChange({ ...state, identifiedCorefHead: h })}
                  >
                    Head {h}
                  </button>
                ))}
              </div>
            </div>

            <div className="nw-subcard-subtle">
              <div className="nw-quiz-q">
                2. 在该指代头下，代词「{scenario.tokens[scenario.pronounIndex]}」峰值关注来源词是？
              </div>
              <div className="nw-quiz-options">
                {scenario.tokens.map((tok, idx) => (
                  <button
                    key={`${tok}-${idx}`}
                    type="button"
                    className="nw-quiz-btn"
                    data-selected={state.identifiedAntecedentIdx === idx}
                    onClick={() => onChange({ ...state, identifiedAntecedentIdx: idx })}
                  >
                    [{idx}] {tok}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Step-by-step Q·K^T / ÷√d_k / +Mask / Softmax Matrix Heatmap */}
        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>矩阵热力图（Head {state.selectedHead}）</span>
            <div className="nw-tabs">
              {(
                [
                  ['raw', '1. Q·Kᵀ'],
                  ['scaled', '2. ÷√d_k'],
                  ['masked', '3. +Mask'],
                  ['weights', '4. Softmax'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  className="nw-tab"
                  data-accent="indigo"
                  data-active={matrixStage === tab}
                  onClick={() => setMatrixStage(tab)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <AttentionMatrixHeatmap
            tokens={scenario.tokens}
            matrix={displayMatrix}
            mode={matrixStage === 'weights' ? 'weights' : 'scores'}
            activeRow={state.selectedQueryIdx}
            onSelectRow={(idx) => onChange({ ...state, selectedQueryIdx: idx })}
          />

          <p className="nw-caption">
            点击任意行或左侧词元同步高亮 Query；开启 Causal Mask 后，右上角未来位置（j &gt; i）在 +Mask 阶段置为 −∞，Softmax 后严格归零（0.00）。
          </p>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * N07 Lab: Transformer Block Assembly (2-Column 1.15fr : 0.85fr)
 * ============================================================================ */

const BLOCK_NODES: Node[] = [
  { id: 'input', type: 'input', position: { x: 10, y: 120 }, sourcePosition: Position.Right, draggable: false, data: { label: 'Input h' } },
  { id: 'ln1', position: { x: 120, y: 40 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'LayerNorm 1' } },
  { id: 'mha', position: { x: 245, y: 40 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'Causal MHA' } },
  { id: 'add1', position: { x: 380, y: 120 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'Residual Add 1 (+)' } },
  { id: 'ln2', position: { x: 120, y: 210 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'LayerNorm 2' } },
  { id: 'ffn', position: { x: 245, y: 210 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'FFN (ReLU)' } },
  { id: 'add2', position: { x: 380, y: 210 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'Residual Add 2 (+)' } },
  { id: 'output', type: 'output', position: { x: 525, y: 210 }, targetPosition: Position.Left, draggable: false, data: { label: "Output h'" } },
];

export function N07Lab({
  state,
  onChange,
}: {
  readonly state: N07State;
  readonly onChange: (next: N07State) => void;
}) {
  const exec = useMemo(() => executeTransformerBlockGraph(state.edges), [state.edges]);
  const ablation = useMemo(() => runResidualAblation(6), []);
  const edgeSet = useMemo(() => buildEdgeSet(state.edges), [state.edges]);

  // Real LayerNorm & output tensor statistics derived from the actual block output
  const tensorStats = useMemo(() => {
    const sampleVec = (exec.userOutput ?? exec.refOutput)[exec.refOutput.length - 1] ?? [];
    const refVec = exec.refOutput[exec.refOutput.length - 1] ?? [];
    const normed = sampleVec.length > 0 ? layerNorm(sampleVec) : [];
    const mean = normed.length > 0 ? normed.reduce((a, b) => a + b, 0) / normed.length : 0;
    const variance =
      normed.length > 0
        ? normed.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / normed.length
        : 0;
    return {
      lnMean: mean,
      lnStd: Math.sqrt(Math.max(0, variance)),
      outNorm: exec.userOutput ? vecNorm(sampleVec) : null,
      refNorm: vecNorm(refVec),
    };
  }, [exec]);

  const flowEdges: Edge[] = useMemo(
    () =>
      state.edges.map((e) => {
        const isRes =
          (e.source === 'input' && e.target === 'add1') ||
          (e.source === 'add1' && e.target === 'add2');
        return {
          id: `${e.source}->${e.target}`,
          source: e.source,
          target: e.target,
          label: isRes ? 'Residual (+x)' : undefined,
          animated: isRes,
          markerEnd: { type: MarkerType.ArrowClosed },
          style: {
            stroke: isRes ? 'var(--neural-primary)' : 'var(--neural-secondary)',
            strokeWidth: isRes ? 2.8 : 2,
          },
        };
      }),
    [state.edges]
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

  const toggleEdge = (source: string, target: string) => {
    const key = `${source}->${target}`;
    const exists = state.edges.some((e) => `${e.source}->${e.target}` === key);
    onChange({
      ...state,
      edges: exists
        ? state.edges.filter((e) => `${e.source}->${e.target}` !== key)
        : [...state.edges, { source, target }],
    });
  };

  const equivPassed = Number.isFinite(exec.maxAbsDiff) && exec.maxAbsDiff < 1e-5;
  const residualCount = (exec.hasResidual1 ? 1 : 0) + (exec.hasResidual2 ? 1 : 0);

  return (
    <div className="nw-split nw-split-n07">
      {/* Left: Full-Height Transformer Block Assembly Canvas */}
      <div className="nw-subcard nw-card-fill">
        <div className="nw-section-title">
          <span>Pre-LN Transformer Block 装配画布</span>
          <span
            className={`cw-badge cw-badge-compact cw-mono ${
              equivPassed ? 'cw-badge-success' : 'cw-badge-warning'
            }`}
          >
            Max |Δ| = {Number.isFinite(exec.maxAbsDiff) ? exec.maxAbsDiff.toExponential(2) : '未连通'}
          </span>
        </div>

        <div className="nw-flow-box" aria-label="Transformer Block 拼装画布">
          <ReactFlow
            nodes={BLOCK_NODES}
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

        <div className="nw-tabs" aria-label="Block 连线快捷切换">
          {N07_CANONICAL_EDGES.map((e) => {
            const key = `${e.source}->${e.target}`;
            const on = edgeSet.has(key);
            const isRes = key === 'input->add1' || key === 'add1->add2';
            return (
              <button
                key={key}
                type="button"
                className="nw-tab"
                data-accent={isRes ? undefined : 'indigo'}
                data-active={on}
                onClick={() => toggleEdge(e.source, e.target)}
              >
                {isRes ? '★ ' : ''}
                {e.source}→{e.target} {on ? '✓' : '×'}
              </button>
            );
          })}
        </div>

        {exec.errors.length > 0 ? (
          <div className="nw-banner" data-kind="warning">
            <strong>实时拓扑诊断：</strong> {exec.errors.join('；')}
          </div>
        ) : (
          <div className="nw-banner" data-kind="success">
            <strong>真实前向验证通过：</strong>装配图输出与参考 Block 误差{' '}
            <span className="cw-mono">{exec.maxAbsDiff.toExponential(2)}</span> (&lt; 1e-5)
          </div>
        )}
      </div>

      {/* Right: Forward Numerical Error + LayerNorm Stats + Residual Skip Ablation Comparison */}
      <div className="nw-col">
        <div className="nw-subcard nw-card-fit">
          <div className="nw-section-title">
            <span>前向数值误差与 LayerNorm 统计</span>
            <span
              className={`cw-badge cw-badge-compact cw-mono ${
                exec.topologyValid ? 'cw-badge-success' : 'cw-badge-warning'
              }`}
            >
              {exec.topologyValid ? 'DAG 有效' : '待补全'}
            </span>
          </div>

          <div className="nw-metric-grid-3">
            <div className="nw-metric-box">
              <span className="nw-metric-label">前向误差 Max|Δ|</span>
              <span
                className="nw-metric-value"
                style={{ color: equivPassed ? 'var(--status-success)' : 'var(--status-warning)' }}
              >
                {Number.isFinite(exec.maxAbsDiff) ? exec.maxAbsDiff.toExponential(1) : '—'}
              </span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">ResNet 残差旁路</span>
              <span
                className="nw-metric-value"
                style={{ color: residualCount === 2 ? 'var(--status-success)' : 'var(--status-warning)' }}
              >
                {residualCount}/2 连通
              </span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">输出范数 ‖h'‖₂</span>
              <span className="nw-metric-value">
                {tensorStats.outNorm !== null ? tensorStats.outNorm.toFixed(2) : '—'} / {tensorStats.refNorm.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="nw-metric-grid-2">
            <div className="nw-metric-box">
              <span className="nw-metric-label">LayerNorm 归一化均值 μ</span>
              <span className="nw-metric-value">{tensorStats.lnMean.toFixed(4)}</span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">LayerNorm 归一化标准差 σ</span>
              <span className="nw-metric-value">{tensorStats.lnStd.toFixed(4)}</span>
            </div>
          </div>
        </div>

        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>ResNet 残差信号消融（6 层 · Ch10 p117）</span>
            <button
              type="button"
              className="cw-btn cw-btn-neural cw-btn-xs"
              onClick={() => onChange({ ...state, ablationChecked: true })}
            >
              {state.ablationChecked ? '已记录对比 ✓' : '运行消融对比'}
            </button>
          </div>

          <div className="cw-pane-scroll">
            <table className="nw-table">
              <thead>
                <tr>
                  <th>深度</th>
                  <th>有残差 cos</th>
                  <th>无残差 cos</th>
                  <th>保真对比</th>
                  <th>‖h‖₂ 有/无</th>
                </tr>
              </thead>
              <tbody>
                {ablation.map((row) => {
                  const wRes = Math.max(4, Math.min(100, Math.round(Math.max(0, row.withResCosToInput) * 100)));
                  const wNo = Math.max(4, Math.min(100, Math.round(Math.max(0, row.withoutResCosToInput) * 100)));
                  return (
                    <tr key={row.layerDepth}>
                      <td className="cw-mono">×{row.layerDepth}</td>
                      <td className="cw-mono nw-pass">{row.withResCosToInput.toFixed(3)}</td>
                      <td className="cw-mono nw-fail">{row.withoutResCosToInput.toFixed(3)}</td>
                      <td>
                        <div className="nw-ablation-bar-wrap" title={`有残差 ${row.withResCosToInput.toFixed(3)} vs 无残差 ${row.withoutResCosToInput.toFixed(3)}`}>
                          <div className="nw-ablation-track">
                            <div className="nw-ablation-fill-res" style={{ width: `${wRes}%` }} />
                          </div>
                          <div className="nw-ablation-track">
                            <div className="nw-ablation-fill-nores" style={{ width: `${wNo}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="cw-mono">
                        {row.withResNorm.toFixed(1)}/{row.withoutResNorm.toFixed(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="nw-caption" style={{ marginTop: 'auto' }}>
            绿条=带残差旁路 (+x) 表示保真度；红条=移除残差后深层信号快速退化失真。
          </p>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * N08 Lab: Mini-GPT Autoregressive Inference (Top Ribbon + 0.95fr : 1.05fr)
 * ============================================================================ */

export function N08Lab({
  state,
  onChange,
}: {
  readonly state: N08State;
  readonly onChange: (next: N08State) => void;
}) {
  const promptTok = useMemo(() => tokenize(state.promptText), [state.promptText]);
  const activeIds = state.generatedIds.length > 0 ? state.generatedIds : promptTok.tokenIds;

  const liveForward = useMemo(
    () =>
      generateNextToken(activeIds, {
        temperature: state.temperature,
        topK: state.topK,
        topP: state.topP,
        rng: createRng(state.seed + activeIds.length),
      }),
    [activeIds, state.temperature, state.topK, state.topP, state.seed]
  );

  const attrOracle = useMemo(
    () => getN08AttributionOracle(promptTok.tokenIds, state.inspectLayer, state.inspectHead),
    [promptTok.tokenIds, state.inspectLayer, state.inspectHead]
  );

  const handleSelectPrompt = (prompt: string) => {
    const tok = tokenize(prompt);
    onChange({
      ...state,
      promptText: prompt,
      generatedIds: tok.tokenIds.slice(),
      attributionChoice: '',
    });
  };

  const handleStepGenerate = (count: number) => {
    const seq = activeIds.slice();
    const limit = Math.min(count, MINI_GPT_CONFIG.maxSeqLen - seq.length);
    for (let i = 0; i < limit; i += 1) {
      const res = generateNextToken(seq, {
        temperature: state.temperature,
        topK: state.topK,
        topP: state.topP,
        rng: createRng(state.seed + seq.length),
      });
      seq.push(res.nextTokenId);
    }
    onChange({ ...state, generatedIds: seq });
  };

  const handleRunGreedyExp = () => {
    const t = Math.min(state.temperature, 0.05);
    const res = generateNextToken(promptTok.tokenIds, {
      temperature: t,
      topK: state.topK,
      topP: state.topP,
      rng: createRng(state.seed),
    });
    onChange({
      ...state,
      temperature: t,
      greedyRecord: {
        temperature: t,
        promptIds: promptTok.tokenIds,
        nextToken: res.nextToken,
        topProb: res.probs[res.nextTokenId],
        entropy: res.sample.entropy,
      },
    });
  };

  const handleRunHighTempExp = () => {
    const t = Math.max(state.temperature, 1.5);
    const k = Math.max(state.topK, 6);
    const p = Math.max(state.topP, 0.98);
    const res = generateNextToken(promptTok.tokenIds, {
      temperature: t,
      topK: k,
      topP: p,
      rng: createRng(state.seed),
    });
    onChange({
      ...state,
      temperature: t,
      topK: k,
      topP: p,
      highTempRecord: {
        temperature: t,
        topK: k,
        topP: p,
        promptIds: promptTok.tokenIds,
        nextToken: res.nextToken,
        keptCount: res.sample.keptIndices.length,
        entropy: res.sample.entropy,
      },
    });
  };

  const activeLayerAttn =
    liveForward.layerAttentions[state.inspectLayer][state.inspectHead];
  const top1Prob = liveForward.topCandidates[0]?.filteredProb ?? 0;

  return (
    <div className="nw-lab-root">
      {/* Top Compact Prompt & Generated Token Ribbon (+1 / +3 / 清空 inline) */}
      <div className="nw-slim-bar">
        <div className="nw-slim-row">
          <div className="nw-tabs">
            {MINI_GPT_PROMPTS.slice(0, 6).map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="nw-tab"
                data-active={state.promptText === preset.prompt}
                onClick={() => handleSelectPrompt(preset.prompt)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <span className="cw-badge cw-badge-compact cw-badge-neural cw-mono">
            {activeIds.length}/{MINI_GPT_CONFIG.maxSeqLen} Tokens
          </span>
        </div>

        <div className="nw-slim-row" style={{ flexWrap: 'nowrap' }}>
          <input
            type="text"
            className="nw-input"
            style={{ flex: '1 1 auto' }}
            value={state.promptText}
            aria-label="Mini-GPT 提示前缀"
            onChange={(e) => handleSelectPrompt(e.target.value)}
          />
          <button
            type="button"
            className="cw-btn cw-btn-neural cw-btn-xs"
            disabled={activeIds.length >= MINI_GPT_CONFIG.maxSeqLen}
            onClick={() => handleStepGenerate(1)}
          >
            +1
          </button>
          <button
            type="button"
            className="cw-btn cw-btn-xs"
            disabled={activeIds.length >= MINI_GPT_CONFIG.maxSeqLen}
            onClick={() => handleStepGenerate(3)}
          >
            +3
          </button>
          <button
            type="button"
            className="cw-btn cw-btn-xs"
            onClick={() => onChange({ ...state, generatedIds: promptTok.tokenIds.slice() })}
          >
            清空
          </button>
        </div>

        <div className="nw-well-strip">
          <div className="nw-token-strip-scroll" aria-label="自回归生成词元序列">
            {activeIds.map((id, idx) => {
              const isGen = idx >= promptTok.tokenIds.length;
              return (
                <span key={`${id}-${idx}`} className="nw-token-pill" data-generated={isGen}>
                  <span>{MINI_GPT_VOCAB[id]}</span>
                  <span className="nw-token-id">#{id}</span>
                </span>
              );
            })}
            {activeIds.length < MINI_GPT_CONFIG.maxSeqLen ? (
              <span className="cw-badge cw-badge-compact cw-badge-warning cw-mono">
                下词预测 → 「{liveForward.nextToken}」
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Main 2-Column Split: Left = Sliders + Attribution Picker; Right = Full-Height Top-8 Logits & Softmax Bars */}
      <div className="nw-split nw-split-n08">
        <div className="nw-col">
          {/* Top-Left: Temperature / Top-K / Top-P Sliders + Greedy/High-Temp Buttons */}
          <div className="nw-subcard nw-card-fit">
            <div className="nw-section-title">
              <span>采样控制（Temperature / Top-K / Top-P）</span>
              <span className="cw-badge cw-badge-compact cw-mono">
                {liveForward.sample.mode === 'greedy'
                  ? 'Greedy'
                  : `H=${liveForward.sample.entropy.toFixed(2)}b`}
              </span>
            </div>

            <label className="nw-slider-row">
              <span>Temperature</span>
              <input
                type="range"
                min={0}
                max={2.0}
                step={0.05}
                value={state.temperature}
                aria-label="采样温度 Temperature"
                onChange={(e) => onChange({ ...state, temperature: Number(e.target.value) })}
              />
              <span className="nw-slider-val">{state.temperature.toFixed(2)}</span>
            </label>

            <label className="nw-slider-row">
              <span>Top-K 截断</span>
              <input
                type="range"
                min={1}
                max={16}
                step={1}
                value={state.topK}
                aria-label="Top-K 截断"
                onChange={(e) => onChange({ ...state, topK: Number(e.target.value) })}
              />
              <span className="nw-slider-val">K={state.topK}</span>
            </label>

            <label className="nw-slider-row">
              <span>Top-P 核采样</span>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={state.topP}
                aria-label="Top-P 核采样"
                onChange={(e) => onChange({ ...state, topP: Number(e.target.value) })}
              />
              <span className="nw-slider-val">P={state.topP.toFixed(2)}</span>
            </label>

            <label className="nw-slider-row">
              <span>随机种子</span>
              <input
                type="range"
                min={1}
                max={99}
                step={1}
                value={state.seed}
                aria-label="确定性随机种子"
                onChange={(e) => onChange({ ...state, seed: Number(e.target.value) })}
              />
              <span className="nw-slider-val">#{state.seed}</span>
            </label>

            <div className="nw-slim-row">
              <button type="button" className="cw-btn cw-btn-xs" onClick={handleRunGreedyExp}>
                低温贪心 (T≤0.05)
              </button>
              <button type="button" className="cw-btn cw-btn-neural cw-btn-xs" onClick={handleRunHighTempExp}>
                高温采样 (T≥1.3)
              </button>
            </div>

            <div className="nw-metric-grid-2">
              <div className="nw-metric-box">
                <span className="nw-metric-label">低温贪心记录</span>
                <span className="nw-metric-value" style={{ fontSize: '11px' }}>
                  {state.greedyRecord ? `${state.greedyRecord.nextToken} (H=0.00)` : '待运行'}
                </span>
              </div>
              <div className="nw-metric-box">
                <span className="nw-metric-label">高温采样记录</span>
                <span className="nw-metric-value" style={{ fontSize: '11px' }}>
                  {state.highTempRecord
                    ? `${state.highTempRecord.keptCount}词 · H=${state.highTempRecord.entropy.toFixed(2)}b`
                    : '待运行'}
                </span>
              </div>
            </div>
          </div>

          {/* Bottom-Left: Layer/Head Attention Attribution Picker */}
          <div className="nw-subcard nw-card-fill">
            <div className="nw-section-title">
              <span>层/头注意力归因</span>
              <div className="nw-tabs">
                {([0, 1] as const).map((l) =>
                  ([0, 1] as const).map((h) => (
                    <button
                      key={`${l}-${h}`}
                      type="button"
                      className="nw-tab"
                      data-accent="indigo"
                      data-active={state.inspectLayer === l && state.inspectHead === h}
                      onClick={() =>
                        onChange({
                          ...state,
                          inspectLayer: l,
                          inspectHead: h,
                          attributionChoice: '',
                        })
                      }
                    >
                      L{l}·H{h}
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="nw-svg-stage">
              <AttentionArcsSvg
                tokens={liveForward.tokens}
                weights={activeLayerAttn}
                selectedQueryIdx={liveForward.tokens.length - 1}
                accent={state.inspectLayer === 1 ? 'indigo' : 'amber'}
                compact
              />
            </div>

            <div className="nw-subcard-subtle" style={{ flexShrink: 0 }}>
              <div className="nw-quiz-q">
                归因（L{state.inspectLayer}·H{state.inspectHead}）：末尾词「{attrOracle.queryToken}」峰值关注？
              </div>
              <div className="nw-quiz-options">
                {attrOracle.tokens.map((tok, idx) => (
                  <button
                    key={`${tok}-${idx}`}
                    type="button"
                    className="nw-quiz-btn"
                    data-selected={state.attributionChoice === tok}
                    onClick={() => onChange({ ...state, attributionChoice: tok })}
                  >
                    [{idx}] {tok} ({(attrOracle.weightsRow[idx] * 100).toFixed(0)}%)
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Full-Height Top-8 Logits & Softmax Probability Bar Chart */}
        <div className="nw-subcard nw-card-fill">
          <div className="nw-section-title">
            <span>Top-8 Logits 与 Softmax 概率分布</span>
            <span className="cw-badge cw-badge-compact cw-badge-neural cw-mono">
              保留 {liveForward.sample.keptIndices.length} 候选
            </span>
          </div>

          <ProbabilityBarChart
            candidates={liveForward.topCandidates}
            selectedTokenId={liveForward.nextTokenId}
            limit={8}
            fullHeight
          />

          <div className="nw-metric-grid-3" style={{ flexShrink: 0 }}>
            <div className="nw-metric-box">
              <span className="nw-metric-label">Top-1 采样概率</span>
              <span className="nw-metric-value">{(top1Prob * 100).toFixed(1)}%</span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">分布熵 H</span>
              <span className="nw-metric-value">{liveForward.sample.entropy.toFixed(2)} bits</span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">当前采样模式</span>
              <span className="nw-metric-value">
                {liveForward.sample.mode === 'greedy' ? 'Greedy' : `K=${state.topK} P=${state.topP.toFixed(2)}`}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * S-NEURAL: Clean 2-Column Tabbed Free Sandbox (100% Height)
 * ============================================================================ */

export function NeuralSandboxLab() {
  const [mode, setMode] = useState<'gpt' | 'mlp'>('gpt');

  // Mini-GPT Sandbox state
  const [prompt, setPrompt] = useState('CPU 包含 ALU 与');
  const [seqIds, setSeqIds] = useState<number[]>(() => tokenize('CPU 包含 ALU 与').tokenIds.slice());
  const [temp, setTemp] = useState(0.8);
  const [topK, setTopK] = useState(6);
  const [topP, setTopP] = useState(0.92);
  const [seed, setSeed] = useState(7);
  const [layer, setLayer] = useState<0 | 1>(1);
  const [head, setHead] = useState<0 | 1>(0);

  // MLP Sandbox state
  const [datasetId, setDatasetId] = useState<LogicGateId | 'CIRCLE'>('CIRCLE');
  const [hiddenDim, setHiddenDim] = useState(4);
  const [activation, setActivation] = useState<SmoothHiddenActivation>('tanh');
  const [lr, setLr] = useState(0.9);
  const [mlpParams, setMlpParams] = useState<MlpParams>(() => initMlpParams(2, 4, 101));
  const [mlpStep, setMlpStep] = useState(0);
  const [mlpHistory, setMlpHistory] = useState<LossHistoryPoint[]>(() => {
    const p0 = initMlpParams(2, 4, 101);
    const e0 = evaluateMlp(p0, CIRCLE_DATASET, 'tanh');
    return [{ step: 0, loss: e0.loss, accuracy: e0.accuracy }];
  });

  const activeDataset =
    datasetId === 'CIRCLE' ? CIRCLE_DATASET : LOGIC_GATE_DATASETS[datasetId].points;

  const gptForward = useMemo(
    () =>
      generateNextToken(seqIds, {
        temperature: temp,
        topK,
        topP,
        rng: createRng(seed + seqIds.length),
      }),
    [seqIds, temp, topK, topP, seed]
  );

  const mlpEval = useMemo(
    () => evaluateMlp(mlpParams, activeDataset, activation),
    [mlpParams, activeDataset, activation]
  );

  const appendVocabToken = (tok: string) => {
    const nextPrompt = prompt.trim() ? `${prompt.trim()} ${tok}` : tok;
    setPrompt(nextPrompt);
    setSeqIds(tokenize(nextPrompt).tokenIds.slice());
  };

  const stepGpt = () => {
    if (seqIds.length >= MINI_GPT_CONFIG.maxSeqLen) return;
    setSeqIds([...seqIds, gptForward.nextTokenId]);
  };

  const resetMlp = (
    nextDataset: LogicGateId | 'CIRCLE' = datasetId,
    nextHidden = hiddenDim,
    nextAct = activation
  ) => {
    setDatasetId(nextDataset);
    setHiddenDim(nextHidden);
    setActivation(nextAct);
    const fresh = initMlpParams(2, nextHidden, 101 + nextHidden);
    const ds = nextDataset === 'CIRCLE' ? CIRCLE_DATASET : LOGIC_GATE_DATASETS[nextDataset].points;
    const e0 = evaluateMlp(fresh, ds, nextAct);
    setMlpParams(fresh);
    setMlpStep(0);
    setMlpHistory([{ step: 0, loss: e0.loss, accuracy: e0.accuracy }]);
  };

  const trainMlp = (steps: number) => {
    const res = runMlpAutogradTraining(mlpParams, activeDataset, {
      hiddenActivation: activation,
      learningRate: lr,
      steps,
      startStep: mlpStep,
    });
    setMlpParams(res.params);
    setMlpStep(res.finalStep);
    setMlpHistory((prev) => [...prev, ...res.history]);
  };

  return (
    <div className="nw-lab-root">
      <div className="nw-slim-bar">
        <div className="nw-slim-row">
          <div className="nw-tabs">
            <button
              type="button"
              className="nw-tab"
              data-active={mode === 'gpt'}
              onClick={() => setMode('gpt')}
            >
              Mini-GPT 64 词自由提示推理台
            </button>
            <button
              type="button"
              className="nw-tab"
              data-active={mode === 'mlp'}
              onClick={() => setMode('mlp')}
            >
              MLP 二维分类自由实验台（含同心圆）
            </button>
          </div>
          <span className="cw-badge cw-badge-compact cw-mono">
            {mode === 'gpt'
              ? `${seqIds.length}/${MINI_GPT_CONFIG.maxSeqLen} Tokens`
              : `Step ${mlpStep} · Loss ${mlpEval.loss.toFixed(4)}`}
          </span>
        </div>
      </div>

      {mode === 'gpt' ? (
        <div className="nw-split nw-split-equal">
          {/* Left: Prompt Builder + 64-Vocab Picker + Sampling Sliders */}
          <div className="nw-col">
            <div className="nw-subcard nw-card-fill">
              <div className="nw-section-title">
                <span>自由提示构建与 64 词表快捷拼装</span>
                <span className="cw-mono" style={{ fontSize: '10.5px', color: 'var(--ink-secondary)' }}>
                  {detokenize(seqIds)}
                </span>
              </div>

              <div className="nw-slim-row" style={{ flexWrap: 'nowrap' }}>
                <input
                  type="text"
                  className="nw-input"
                  style={{ flex: '1 1 auto' }}
                  value={prompt}
                  aria-label="沙盒提示输入"
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    setSeqIds(tokenize(e.target.value).tokenIds.slice());
                  }}
                />
                <button
                  type="button"
                  className="cw-btn cw-btn-neural cw-btn-xs"
                  disabled={seqIds.length >= MINI_GPT_CONFIG.maxSeqLen}
                  onClick={stepGpt}
                >
                  生成 +1
                </button>
                <button
                  type="button"
                  className="cw-btn cw-btn-xs"
                  onClick={() => setSeqIds(tokenize(prompt).tokenIds.slice())}
                >
                  重置
                </button>
              </div>

              <div className="nw-well-frame cw-pane-scroll" style={{ flex: '1 1 0', minHeight: 0 }}>
                <div className="nw-token-strip" aria-label="64词表快捷点选">
                  {MINI_GPT_VOCAB.slice(3, 39).map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      className="nw-token-pill"
                      style={{ borderColor: CATEGORY_COLOR[TOKEN_CATEGORIES[TOKEN_TO_ID.get(tok) ?? 3]] }}
                      onClick={() => appendVocabToken(tok)}
                    >
                      {tok}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="nw-subcard nw-card-fit">
              <div className="nw-section-title">
                <span>采样参数控制</span>
                <span className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
                  下词 → 「{gptForward.nextToken}」
                </span>
              </div>
              <label className="nw-slider-row">
                <span>Temperature</span>
                <input type="range" min={0} max={2} step={0.05} value={temp} onChange={(e) => setTemp(Number(e.target.value))} />
                <span className="nw-slider-val">{temp.toFixed(2)}</span>
              </label>
              <label className="nw-slider-row">
                <span>Top-K</span>
                <input type="range" min={1} max={16} step={1} value={topK} onChange={(e) => setTopK(Number(e.target.value))} />
                <span className="nw-slider-val">{topK}</span>
              </label>
              <label className="nw-slider-row">
                <span>Top-P</span>
                <input type="range" min={0.1} max={1} step={0.05} value={topP} onChange={(e) => setTopP(Number(e.target.value))} />
                <span className="nw-slider-val">{topP.toFixed(2)}</span>
              </label>
              <label className="nw-slider-row">
                <span>Seed</span>
                <input type="range" min={1} max={99} step={1} value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
                <span className="nw-slider-val">#{seed}</span>
              </label>
            </div>
          </div>

          {/* Right: Live Probability Bar Chart (top) + Attention Heatmap (bottom) */}
          <div className="nw-col">
            <div className="nw-subcard nw-card-fit">
              <div className="nw-section-title">
                <span>实时候选概率分布（Top-7）</span>
              </div>
              <ProbabilityBarChart
                candidates={gptForward.topCandidates}
                selectedTokenId={gptForward.nextTokenId}
                limit={7}
              />
            </div>

            <div className="nw-subcard nw-card-fill">
              <div className="nw-section-title">
                <span>全层因果注意力热力图</span>
                <div className="nw-tabs">
                  {([0, 1] as const).map((l) =>
                    ([0, 1] as const).map((h) => (
                      <button
                        key={`${l}-${h}`}
                        type="button"
                        className="nw-tab"
                        data-accent="indigo"
                        data-active={layer === l && head === h}
                        onClick={() => {
                          setLayer(l);
                          setHead(h);
                        }}
                      >
                        L{l}·H{h}
                      </button>
                    ))
                  )}
                </div>
              </div>
              <AttentionMatrixHeatmap
                tokens={gptForward.tokens}
                matrix={gptForward.layerAttentions[layer][head]}
                mode="weights"
                activeRow={gptForward.tokens.length - 1}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="nw-split nw-split-n05">
          {/* Left: Dataset/Hyperparams Controls + Loss Curve */}
          <div className="nw-col">
            <div className="nw-subcard nw-card-fit">
              <div className="nw-section-title">
                <span>MLP 自由配置</span>
                <div className="nw-header-actions">
                  <button type="button" className="cw-btn cw-btn-neural cw-btn-xs" onClick={() => trainMlp(40)}>
                    +40 步
                  </button>
                  <button type="button" className="cw-btn cw-btn-xs" onClick={() => trainMlp(120)}>
                    +120 步
                  </button>
                  <button type="button" className="cw-btn cw-btn-xs" onClick={() => resetMlp()}>
                    重置
                  </button>
                </div>
              </div>

              <div className="nw-tabs">
                {(['XOR', 'CIRCLE', 'AND', 'OR', 'NAND'] as const).map((ds) => (
                  <button
                    key={ds}
                    type="button"
                    className="nw-tab"
                    data-active={datasetId === ds}
                    onClick={() => resetMlp(ds, hiddenDim, activation)}
                  >
                    {ds === 'CIRCLE' ? '同心圆' : ds}
                  </button>
                ))}
              </div>

              <label className="nw-slider-row">
                <span>学习率 η</span>
                <input type="range" min={0.05} max={2.0} step={0.05} value={lr} onChange={(e) => setLr(Number(e.target.value))} />
                <span className="nw-slider-val">{lr.toFixed(2)}</span>
              </label>

              <div className="nw-header-actions">
                <select
                  className="nw-select"
                  value={hiddenDim}
                  onChange={(e) => resetMlp(datasetId, Number(e.target.value), activation)}
                >
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} 隐藏神经元
                    </option>
                  ))}
                </select>
                <select
                  className="nw-select"
                  value={activation}
                  onChange={(e) =>
                    resetMlp(datasetId, hiddenDim, e.target.value as SmoothHiddenActivation)
                  }
                >
                  <option value="tanh">Tanh</option>
                  <option value="sigmoid">Sigmoid</option>
                  <option value="relu">ReLU</option>
                </select>
              </div>
            </div>

            <div className="nw-subcard nw-card-fill">
              <div className="nw-section-title">
                <span>训练 Loss 下降曲线</span>
                <span className="cw-mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
                  MSE = {mlpEval.loss.toFixed(4)}
                </span>
              </div>
              <div className="nw-svg-stage">
                <LossCurveSvg history={mlpHistory} targetLoss={0.05} />
              </div>
            </div>
          </div>

          {/* Right: Live 2D Classification Decision Boundary */}
          <div className="nw-subcard nw-card-fill">
            <div className="nw-section-title">
              <span>实时二维分类决策边界</span>
              <span className="cw-badge cw-badge-compact cw-badge-neural cw-mono">
                {mlpEval.correctCount}/{mlpEval.totalCount} ({Math.round(mlpEval.accuracy * 100)}%)
              </span>
            </div>
            <div className="nw-svg-stage">
              <DecisionBoundarySvg
                points={activeDataset}
                evaluate={(x1, x2) => evaluateMlpPoint(mlpParams, [x1, x2], activation).prediction}
                resolution={24}
                title="自由实验 MLP 决策边界"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
