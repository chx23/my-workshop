/**
 * Interactive labs for N05 (Token/Embedding/PE), N06 (Self-Attention QKV),
 * N07 (Transformer Block Assembly with React Flow & ResNet ablation),
 * N08 (Mini-GPT Autoregressive Inference Lab), and S-NEURAL free sandbox.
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
} from '../engine/attention.ts';
import {
  evaluateMlp,
  evaluateMlpPoint,
  initMlpParams,
  type MlpParams,
  type SmoothHiddenActivation,
} from '../engine/autograd.ts';
import {
  ATTENTION_SCENARIOS,
  CIRCLE_DATASET,
  LOGIC_GATE_DATASETS,
  MINI_GPT_PROMPTS,
  type AttentionScenarioId,
  type LogicGateId,
} from '../engine/datasets.ts';
import {
  MINI_GPT_CONFIG,
  MINI_GPT_VOCAB,
  MINI_GPT_WEIGHTS,
  TOKEN_CATEGORIES,
  TOKEN_TO_ID,
  detokenize,
  findNearestTokenNeighbors,
  forwardMiniGpt,
  generateNextToken,
  projectEmbeddingsTo2D,
  tokenize,
  type TokenCategory,
} from '../engine/miniTransformer.ts';
import {
  addVec,
  cosineSimilarity,
  createRng,
  sinusoidalPositionalEncoding,
} from '../engine/tensor.ts';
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
} from '../levels.ts';
import {
  AttentionArcsSvg,
  AttentionMatrixHeatmap,
  DecisionBoundarySvg,
  LossCurveSvg,
  ProbabilityBarChart,
} from './Visualizations.tsx';

/* ============================================================================
 * N05 Lab: Tokenization, Embedding & Positional Encoding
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
      <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--ink-secondary)' }}>
        {label}
      </div>
      <div className="nw-well-frame">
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
  const svgH = 240;
  const toSx = (x: number) => 24 + ((x - minX) / (maxX - minX)) * (svgW - 48);
  const toSy = (y: number) => 20 + (1 - (y - minY) / (maxY - minY)) * (svgH - 40);

  const presets = [
    'CPU 包含 ALU 与 内存',
    '编译器 将 代码 翻译 为 汇编',
    'Transformer 通过 注意力 预测 下一个 Token',
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {/* Tokenizer & Embedding Heatmap */}
      <div className="nw-subcard">
        <div className="nw-section-title">
          <span>双语分词器（64 词 CS/AI 词表）与 16 维词向量热力图</span>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-xs)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={state.enablePositionalEncoding}
              onChange={(e) =>
                onChange({ ...state, enablePositionalEncoding: e.target.checked })
              }
            />
            叠加正弦位置编码（Sinusoidal PE）
          </label>
        </div>

        <div className="nw-tabs">
          {presets.map((txt) => (
            <button
              key={txt}
              type="button"
              className="nw-tab"
              data-active={state.inputText === txt}
              onClick={() => onChange({ ...state, inputText: txt })}
            >
              {txt}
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
                #{id} · p{pos}
              </span>
            </button>
          ))}
        </div>

        <VectorHeatmapRow
          label={`词元「${MINI_GPT_VOCAB[state.selectedTokenId]}」16 维向量${state.enablePositionalEncoding ? ' + PE(pos=2)' : '（纯 Embedding）'}`}
          values={selectedWithPe}
        />
      </div>

      {/* 2D Semantic Space + Cosine Neighbors */}
      <div className="nw-grid-asymmetric">
        <div className="nw-subcard">
          <div className="nw-section-title">
            <span>2D 语义嵌入空间投影（点击词元查看近邻）</span>
          </div>
          <svg
            className="nw-svg-panel"
            viewBox={`0 0 ${svgW} ${svgH}`}
            role="img"
            aria-label="词向量二维语义聚类投影图"
          >
            <rect
              x={16}
              y={12}
              width={svgW - 32}
              height={svgH - 24}
              rx={6}
              fill="var(--bg-surface)"
              stroke="var(--border-subtle)"
            />
            <line x1={24} y1={svgH / 2} x2={svgW - 24} y2={svgH / 2} stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <line x1={svgW / 2} y1={20} x2={svgW / 2} y2={svgH - 20} stroke="var(--border-subtle)" strokeDasharray="3 3" />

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
                    r={isSel ? 6.5 : isCmp ? 5.5 : 4}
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
          <div className="nw-token-strip" style={{ fontSize: 'var(--text-xs)' }}>
            {(['hardware', 'software', 'neural', 'connector'] as const).map((cat) => (
              <span key={cat} className="cw-badge" style={{ color: CATEGORY_COLOR[cat] }}>
                ● {CATEGORY_LABEL[cat]}
              </span>
            ))}
          </div>
        </div>

        <div className="nw-subcard">
          <div className="nw-section-title">
            <span>余弦相似度与最近邻探索</span>
            <span className="cw-badge cw-badge-neural cw-mono">
              cos = {pairCos.toFixed(4)}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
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
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>vs</span>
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

          <table className="nw-table">
            <thead>
              <tr>
                <th>「{MINI_GPT_VOCAB[state.selectedTokenId]}」Top-5 近邻</th>
                <th>语义类别</th>
                <th>余弦相似度</th>
              </tr>
            </thead>
            <tbody>
              {neighbors.map((n) => (
                <tr key={n.tokenId}>
                  <td style={{ fontWeight: 700 }}>{n.token}</td>
                  <td>{CATEGORY_LABEL[n.category]}</td>
                  <td className="cw-mono">{n.similarity.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Position differentiation proof */}
          <div className="nw-subcard-subtle">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 'var(--text-xs)' }}>
                同词不同位对比：「神经元」(pos=0) vs 「神经元」(pos=4)
              </strong>
              <button
                type="button"
                className="cw-btn cw-btn-neural"
                disabled={!state.enablePositionalEncoding}
                onClick={() => onChange({ ...state, peVerified: true })}
              >
                {state.peVerified ? '已验证位置区分 ✓' : '验证位置区分'}
              </button>
            </div>
            <div className="cw-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>
              未加 PE 余弦相似度 = {peStats.cosWithoutPe.toFixed(4)} → 叠加 Sinusoidal PE 后 ={' '}
              <strong>{peStats.cosWithPe.toFixed(4)}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Semantic Matching Tasks */}
      <div className="nw-subcard">
        <h3 className="nw-section-title">语义近邻匹配验证任务</h3>
        <div className="nw-grid-2">
          <div className="nw-subcard-subtle">
            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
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
            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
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
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * N06 Lab: Self-Attention Workshop (Q / K / V, Causal Mask, Dual-Head Arcs)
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {/* Scenario & Causal Mask Bar */}
      <div className="nw-subcard">
        <div className="nw-section-title">
          <span>双头自注意力矩阵流：Softmax(Q·Kᵀ / √d_k + M_causal) · V</span>
          <label
            className="cw-btn cw-btn-sm nw-mask-toggle"
            data-masked={state.causalMask}
          >
            <input
              type="checkbox"
              checked={state.causalMask}
              onChange={(e) => onChange({ ...state, causalMask: e.target.checked })}
            />
            Causal Mask 因果遮罩：{state.causalMask ? '已开启' : '未开启（存在未来泄露！）'}
          </label>
        </div>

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

        <div className="nw-metric-grid">
          <div className="nw-metric-box">
            <span className="nw-metric-label">缩放因子 1/√d_k</span>
            <span className="nw-metric-value">
              1/√{activeHead.dK} = {activeHead.scale.toFixed(2)}
            </span>
          </div>
          <div className="nw-metric-box">
            <span className="nw-metric-label">上三角权重和 (j &gt; i)</span>
            <span
              className="nw-metric-value"
              style={{ color: upperSum === 0 ? 'var(--status-success)' : 'var(--status-danger)' }}
            >
              {upperSum.toFixed(4)}
            </span>
          </div>
          <div className="nw-metric-box">
            <span className="nw-metric-label">当前查看头</span>
            <span className="nw-metric-value">Head {state.selectedHead}</span>
          </div>
          <div className="nw-metric-box">
            <span className="nw-metric-label">当前查询词元</span>
            <span className="nw-metric-value">
              [{state.selectedQueryIdx}] {scenario.tokens[state.selectedQueryIdx]}
            </span>
          </div>
        </div>
      </div>

      {/* Attention Arcs Visualizer */}
      <div className="nw-subcard">
        <div className="nw-section-title">
          <span>词元间注意力连线弧（点击底部任意词元切换 Query）</span>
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
        </div>

        <AttentionArcsSvg
          tokens={scenario.tokens}
          weights={activeHead.weights}
          selectedQueryIdx={state.selectedQueryIdx}
          onSelectQuery={(idx) => onChange({ ...state, selectedQueryIdx: idx })}
          accent={state.selectedHead === 0 ? 'indigo' : 'amber'}
        />
      </div>

      {/* Step-by-step Matrix Inspector + Identification Challenge */}
      <div className="nw-grid-asymmetric">
        <div className="nw-subcard">
          <div className="nw-section-title">
            <span>逐阶段矩阵热力图（Head {state.selectedHead}）</span>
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
        </div>

        <div className="nw-subcard">
          <h3 className="nw-section-title">多头指代归因挑战</h3>
          <p className="cw-card-desc" style={{ fontSize: 'var(--text-xs)' }}>
            {scenario.description}
          </p>

          <div className="nw-subcard-subtle">
            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
              1. 哪一个注意力头主要负责将代词「{scenario.tokens[scenario.pronounIndex]}」指向主语「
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
            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
              2. 在该指代头下，代词「{scenario.tokens[scenario.pronounIndex]}」分配了最高注意力权重的来源词是？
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
    </div>
  );
}

/* ============================================================================
 * N07 Lab: Transformer Block Assembly (React Flow + ResNet Ablation)
 * ============================================================================ */

const BLOCK_NODES: Node[] = [
  { id: 'input', type: 'input', position: { x: 20, y: 145 }, sourcePosition: Position.Right, draggable: false, data: { label: 'Input h' } },
  { id: 'ln1', position: { x: 145, y: 65 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'LayerNorm 1' } },
  { id: 'mha', position: { x: 280, y: 65 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'Causal MHA (2H)' } },
  { id: 'add1', position: { x: 440, y: 145 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'Residual Add 1 (+)' } },
  { id: 'ln2', position: { x: 145, y: 245 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'LayerNorm 2' } },
  { id: 'ffn', position: { x: 285, y: 245 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'FFN (ReLU)' } },
  { id: 'add2', position: { x: 440, y: 245 }, sourcePosition: Position.Right, targetPosition: Position.Left, draggable: false, data: { label: 'Residual Add 2 (+)' } },
  { id: 'output', type: 'output', position: { x: 600, y: 245 }, targetPosition: Position.Left, draggable: false, data: { label: "Output h'" } },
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <div className="nw-subcard">
        <div className="nw-section-title">
          <span>Pre-LN Transformer Block 装配画布（补齐两条 ResNet 残差旁路）</span>
          <span
            className={`cw-badge cw-mono ${
              Number.isFinite(exec.maxAbsDiff) && exec.maxAbsDiff < 1e-5
                ? 'cw-badge-success'
                : 'cw-badge-warning'
            }`}
          >
            Max |Δ| = {Number.isFinite(exec.maxAbsDiff) ? exec.maxAbsDiff.toExponential(2) : '未连通'}
          </span>
        </div>

        <div className="nw-flow-box nw-flow-box-tall" aria-label="Transformer Block 拼装画布">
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
                {isRes ? '★ 残差 ' : ''}
                {e.source} → {e.target} {on ? '✓' : '×'}
              </button>
            );
          })}
        </div>

        {exec.errors.length > 0 ? (
          <div className="nw-banner" data-kind="warning">
            <strong>实时拓扑与张量诊断：</strong> {exec.errors.join('；')}
          </div>
        ) : (
          <div className="nw-banner" data-kind="success">
            <strong>真实前向验证通过：</strong>你的装配图输出张量与官方 Pre-LN Transformer Block 最大误差 ={' '}
            <span className="cw-mono">{exec.maxAbsDiff.toExponential(2)}</span> (&lt; 1e-5)！
          </div>
        )}
      </div>

      {/* ResNet Residual Ablation Comparison (Ch10 p117) */}
      <div className="nw-subcard">
        <div className="nw-section-title">
          <span>ResNet 残差消融实测（Ch10 p117：堆叠 6 层观察移除残差后的信号退化）</span>
          <button
            type="button"
            className="cw-btn cw-btn-neural"
            onClick={() => onChange({ ...state, ablationChecked: true })}
          >
            {state.ablationChecked ? '已记录消融对比 ✓' : '运行残差消融对比'}
          </button>
        </div>

        <table className="nw-table">
          <thead>
            <tr>
              <th>堆叠深度</th>
              <th>有残差：与输入余弦保真度</th>
              <th>无残差：与输入余弦保真度</th>
              <th>有残差 ‖h‖₂</th>
              <th>无残差 ‖h‖₂</th>
            </tr>
          </thead>
          <tbody>
            {ablation.map((row) => (
              <tr key={row.layerDepth}>
                <td className="cw-mono">Layer ×{row.layerDepth}</td>
                <td className="cw-mono nw-pass">{row.withResCosToInput.toFixed(4)}</td>
                <td className="cw-mono nw-fail">{row.withoutResCosToInput.toFixed(4)}</td>
                <td className="cw-mono">{row.withResNorm.toFixed(3)}</td>
                <td className="cw-mono">{row.withoutResNorm.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
 * N08 Lab: Mini-GPT Autoregressive Inference Lab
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {/* Prompt Selection & Autoregressive Strip */}
      <div className="nw-subcard">
        <div className="nw-section-title">
          <span>2 层 2 头 Mini-GPT 自回归推理台（d=16, d_ff=32, V=64, 100% 真实矩阵计算）</span>
          <span className="cw-badge cw-badge-neural cw-mono">
            {activeIds.length} / {MINI_GPT_CONFIG.maxSeqLen} Tokens
          </span>
        </div>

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

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            className="nw-input"
            style={{ flex: '1 1 240px' }}
            value={state.promptText}
            aria-label="Mini-GPT 提示前缀"
            onChange={(e) => handleSelectPrompt(e.target.value)}
          />
          <button
            type="button"
            className="cw-btn cw-btn-neural"
            disabled={activeIds.length >= MINI_GPT_CONFIG.maxSeqLen}
            onClick={() => handleStepGenerate(1)}
          >
            单步生成 (+1)
          </button>
          <button
            type="button"
            className="cw-btn"
            disabled={activeIds.length >= MINI_GPT_CONFIG.maxSeqLen}
            onClick={() => handleStepGenerate(3)}
          >
            连续生成 (+3)
          </button>
          <button
            type="button"
            className="cw-btn"
            onClick={() => onChange({ ...state, generatedIds: promptTok.tokenIds.slice() })}
          >
            清空续写
          </button>
        </div>

        <div className="nw-well-strip">
          <div className="nw-token-strip" aria-label="自回归生成词元序列">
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
              <span className="cw-badge cw-badge-warning cw-mono">
                下词预测 → 「{liveForward.nextToken}」
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Sampling Sliders + Probability Distribution */}
      <div className="nw-grid-asymmetric">
        <div className="nw-subcard">
          <div className="nw-section-title">
            <span>采样策略控制（Temperature / Top-K / Top-P）</span>
            <span className="cw-badge cw-mono">
              {liveForward.sample.mode === 'greedy' ? 'Greedy Argmax' : `H=${liveForward.sample.entropy.toFixed(2)}b`}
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
            <span>随机种子 Seed</span>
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

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="cw-btn" onClick={handleRunGreedyExp}>
              运行低温贪心实验 (T≤0.05)
            </button>
            <button type="button" className="cw-btn cw-btn-neural" onClick={handleRunHighTempExp}>
              运行高温采样实验 (T≥1.3)
            </button>
          </div>

          <div className="nw-metric-grid">
            <div className="nw-metric-box">
              <span className="nw-metric-label">低温贪心记录</span>
              <span className="nw-metric-value" style={{ fontSize: 'var(--text-xs)' }}>
                {state.greedyRecord
                  ? `${state.greedyRecord.nextToken} (H=0.00)`
                  : '待运行'}
              </span>
            </div>
            <div className="nw-metric-box">
              <span className="nw-metric-label">高温采样记录</span>
              <span className="nw-metric-value" style={{ fontSize: 'var(--text-xs)' }}>
                {state.highTempRecord
                  ? `${state.highTempRecord.keptCount}词 · H=${state.highTempRecord.entropy.toFixed(2)}b`
                  : '待运行'}
              </span>
            </div>
          </div>
        </div>

        <div className="nw-subcard">
          <div className="nw-section-title">
            <span>Next-Token Logits 与过滤概率分布（Top-8）</span>
            <span className="cw-mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>
              保留 {liveForward.sample.keptIndices.length} 候选
            </span>
          </div>
          <ProbabilityBarChart
            candidates={liveForward.topCandidates}
            selectedTokenId={liveForward.nextTokenId}
            limit={8}
          />
        </div>
      </div>

      {/* Layer / Head Attention Arcs + Attribution Check */}
      <div className="nw-subcard">
        <div className="nw-section-title">
          <span>逐层逐头因果自注意力透视与归因实验</span>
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
                  L{l} · H{h}
                </button>
              ))
            )}
          </div>
        </div>

        <AttentionArcsSvg
          tokens={liveForward.tokens}
          weights={activeLayerAttn}
          selectedQueryIdx={liveForward.tokens.length - 1}
          accent={state.inspectLayer === 1 ? 'indigo' : 'amber'}
        />

        <div className="nw-subcard-subtle">
          <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
            归因检验：在当前提示语的 Layer {state.inspectLayer} · Head {state.inspectHead} 中，末尾词元「
            {attrOracle.queryToken}」对哪个词元分配了最高注意力权重？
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
  );
}

/* ============================================================================
 * S-NEURAL: Free Sandbox (Mini-GPT Playground + MLP 2D Lab)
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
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

      {mode === 'gpt' ? (
        <>
          <div className="nw-subcard">
            <div className="nw-section-title">
              <span>自由提示构建与逐词生成</span>
              <span className="cw-mono" style={{ fontSize: 'var(--text-xs)' }}>
                {detokenize(seqIds)}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="nw-input"
                style={{ flex: '1 1 240px' }}
                value={prompt}
                aria-label="沙盒提示输入"
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setSeqIds(tokenize(e.target.value).tokenIds.slice());
                }}
              />
              <button
                type="button"
                className="cw-btn cw-btn-neural"
                disabled={seqIds.length >= MINI_GPT_CONFIG.maxSeqLen}
                onClick={stepGpt}
              >
                生成下一个 Token
              </button>
              <button
                type="button"
                className="cw-btn"
                onClick={() => setSeqIds(tokenize(prompt).tokenIds.slice())}
              >
                重置序列
              </button>
            </div>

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

          <div className="nw-grid-2">
            <div className="nw-subcard">
              <h3 className="nw-section-title">采样参数</h3>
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
            <div className="nw-subcard">
              <h3 className="nw-section-title">实时概率分布</h3>
              <ProbabilityBarChart candidates={gptForward.topCandidates} selectedTokenId={gptForward.nextTokenId} limit={7} />
            </div>
          </div>

          <div className="nw-subcard">
            <div className="nw-section-title">
              <span>全层注意力热力图</span>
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
        </>
      ) : (
        <div className="nw-grid-asymmetric">
          <div className="nw-subcard">
            <div className="nw-section-title">
              <span>MLP 自由配置</span>
              <span className="cw-mono" style={{ fontSize: 'var(--text-xs)' }}>
                Step {mlpStep} · Loss {mlpEval.loss.toFixed(4)}
              </span>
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
                  {ds === 'CIRCLE' ? '同心圆 (Circle)' : ds}
                </button>
              ))}
            </div>
            <label className="nw-slider-row">
              <span>学习率 η</span>
              <input type="range" min={0.05} max={2.0} step={0.05} value={lr} onChange={(e) => setLr(Number(e.target.value))} />
              <span className="nw-slider-val">{lr.toFixed(2)}</span>
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="cw-btn cw-btn-neural" onClick={() => trainMlp(40)}>
                训练 +40 步
              </button>
              <button type="button" className="cw-btn" onClick={() => trainMlp(120)}>
                训练 +120 步
              </button>
              <button type="button" className="cw-btn" onClick={() => resetMlp()}>
                重置
              </button>
            </div>
            <LossCurveSvg history={mlpHistory} targetLoss={0.05} />
          </div>

          <div className="nw-subcard">
            <div className="nw-section-title">
              <span>实时二维分类边界</span>
              <span className="cw-badge cw-badge-neural cw-mono">
                {mlpEval.correctCount}/{mlpEval.totalCount} ({Math.round(mlpEval.accuracy * 100)}%)
              </span>
            </div>
            <DecisionBoundarySvg
              points={activeDataset}
              evaluate={(x1, x2) => evaluateMlpPoint(mlpParams, [x1, x2], activation).prediction}
              resolution={24}
              title="自由实验 MLP 决策边界"
            />
          </div>
        </div>
      )}
    </div>
  );
}
