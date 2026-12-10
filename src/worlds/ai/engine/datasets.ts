/**
 * Pedagogical datasets for M-P Neuron / MLP classification (N01-N04),
 * bilingual Self-Attention disambiguation scenarios (N06),
 * and curated Mini-GPT CS/AI prompts (N08 / S-NEURAL).
 */

import type { MultiHeadAttentionWeights } from './attention.ts';
import type { MlpDatasetPoint } from './autograd.ts';

export type LogicGateId = 'AND' | 'OR' | 'NAND' | 'XOR';

export interface LogicGateDataset {
  readonly id: LogicGateId;
  readonly name: string;
  readonly formula: string;
  readonly linearlySeparable: boolean;
  readonly points: readonly MlpDatasetPoint[];
}

export const LOGIC_GATE_DATASETS: Readonly<Record<LogicGateId, LogicGateDataset>> = {
  AND: {
    id: 'AND',
    name: '与门（AND）',
    formula: 'y = x₁ ∧ x₂',
    linearlySeparable: true,
    points: [
      { input: [0, 0], target: 0, label: '(0,0)→0' },
      { input: [0, 1], target: 0, label: '(0,1)→0' },
      { input: [1, 0], target: 0, label: '(1,0)→0' },
      { input: [1, 1], target: 1, label: '(1,1)→1' },
    ],
  },
  OR: {
    id: 'OR',
    name: '或门（OR）',
    formula: 'y = x₁ ∨ x₂',
    linearlySeparable: true,
    points: [
      { input: [0, 0], target: 0, label: '(0,0)→0' },
      { input: [0, 1], target: 1, label: '(0,1)→1' },
      { input: [1, 0], target: 1, label: '(1,0)→1' },
      { input: [1, 1], target: 1, label: '(1,1)→1' },
    ],
  },
  NAND: {
    id: 'NAND',
    name: '与非门（NAND）',
    formula: 'y = ¬(x₁ ∧ x₂)',
    linearlySeparable: true,
    points: [
      { input: [0, 0], target: 1, label: '(0,0)→1' },
      { input: [0, 1], target: 1, label: '(0,1)→1' },
      { input: [1, 0], target: 1, label: '(1,0)→1' },
      { input: [1, 1], target: 0, label: '(1,1)→0' },
    ],
  },
  XOR: {
    id: 'XOR',
    name: '异或门（XOR）',
    formula: 'y = x₁ ⊕ x₂',
    linearlySeparable: false,
    points: [
      { input: [0, 0], target: 0, label: '(0,0)→0' },
      { input: [0, 1], target: 1, label: '(0,1)→1' },
      { input: [1, 0], target: 1, label: '(1,0)→1' },
      { input: [1, 1], target: 0, label: '(1,1)→0' },
    ],
  },
};

export const NOT_GATE_DATASET: readonly { readonly x: number; readonly target: 0 | 1 }[] = [
  { x: 0, target: 1 },
  { x: 1, target: 0 },
];

/**
 * Deterministic 2D concentric circle dataset in [0, 1] x [0, 1]
 * (non-linearly separable, solvable by a 2-layer MLP with >= 3 hidden neurons).
 */
export const CIRCLE_DATASET: readonly MlpDatasetPoint[] = (() => {
  const pts: MlpDatasetPoint[] = [];
  // Inner ring (class 1): radius 0.16 around (0.5, 0.5)
  for (let i = 0; i < 8; i += 1) {
    const theta = (i / 8) * Math.PI * 2;
    const x = Number((0.5 + 0.16 * Math.cos(theta)).toFixed(4));
    const y = Number((0.5 + 0.16 * Math.sin(theta)).toFixed(4));
    pts.push({ input: [x, y], target: 1, label: `inner-${i}` });
  }
  // Outer ring (class 0): radius 0.44 around (0.5, 0.5)
  for (let i = 0; i < 8; i += 1) {
    const theta = ((i + 0.5) / 8) * Math.PI * 2;
    const x = Number((0.5 + 0.44 * Math.cos(theta)).toFixed(4));
    const y = Number((0.5 + 0.44 * Math.sin(theta)).toFixed(4));
    pts.push({ input: [x, y], target: 0, label: `outer-${i}` });
  }
  return pts;
})();

/* ============================================================================
 * Self-Attention Bilingual Disambiguation Scenarios (N06)
 * dModel = 8, numHeads = 2, dHead = 4
 * Head 0: Coreference / Subject-Pronoun Head (pronoun "它" -> subject token 0)
 * Head 1: Local Context / Object-Verb Syntax Head (attends to preceding noun/verb)
 * ============================================================================ */

export type AttentionScenarioId = 'cpu-alu' | 'neuron-weight' | 'model-token';

export interface AttentionScenario {
  readonly id: AttentionScenarioId;
  readonly title: string;
  readonly description: string;
  readonly tokens: readonly string[];
  readonly pronounIndex: number;
  readonly antecedentIndex: number;
  readonly corefHeadIndex: 0 | 1;
  readonly syntaxHeadIndex: 0 | 1;
  readonly headLabels: readonly [string, string];
  readonly embeddings: readonly (readonly number[])[];
  readonly weights: MultiHeadAttentionWeights;
}

/**
 * Shared interpretable 8x8 projection matrices for 2-head (dHead=4) attention:
 * Feature layout of x[t] (length 8):
 *   [0]: subject_entity   (high on token 0)
 *   [1]: pronoun_marker   (high on token 3 "它")
 *   [2]: target_object    (high on token 5)
 *   [3]: action_verb      (high on tokens 1, 4)
 *   [4]: local_noun_prev  (high on token 2)
 *   [5]: pos_sin          (sin(t * 0.55))
 *   [6]: pos_cos          (cos(t * 0.55))
 *   [7]: clause_boundary  (high on tokens 3, 4)
 */
const SHARED_ATTN_WEIGHTS: MultiHeadAttentionWeights = {
  // W_Q: maps feature space -> [Head0_Q(0..3), Head1_Q(4..7)]
  wQ: [
    // dim 0 (subject_entity) queries target_object in Head0 (shows future leakage if unmasked!)
    [0.4, 0.0, 1.5, 0.0,   0.3, 0.0, 0.0, 0.0],
    // dim 1 (pronoun_marker "它") strongly queries subject_entity slot 0 in Head0,
    // and queries local_noun_prev slot 4 in Head1
    [1.8, 0.0, 0.0, 0.0,   1.6, 0.0, 0.0, 0.0],
    // dim 2 (target_object) queries subject + action in Head0, verb in Head1
    [0.9, 0.0, 0.4, 1.1,   0.0, 0.0, 0.0, 1.5],
    // dim 3 (action_verb) queries target_object in Head0 and local_noun in Head1
    [0.4, 0.0, 1.3, 0.2,   1.2, 0.0, 0.0, 0.0],
    // dim 4 (local_noun_prev) queries verb in Head0 & Head1
    [0.2, 0.0, 0.0, 0.9,   0.2, 0.0, 0.0, 1.2],
    // dim 5 (pos_sin) slight positional query in Head1
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.8, 0.0, 0.0],
    // dim 6 (pos_cos) slight positional query in Head1
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.0, 0.8, 0.0],
    // dim 7 (clause_boundary)
    [0.2, 0.0, 0.0, 0.0,   0.4, 0.0, 0.0, 0.3],
  ],
  // W_K: maps feature space -> [Head0_K(0..3), Head1_K(4..7)]
  wK: [
    // dim 0 (subject_entity) writes into Head0 key slot 0
    [1.9, 0.0, 0.0, 0.0,   -0.2, 0.0, 0.0, 0.0],
    // dim 1 (pronoun_marker) writes weakly into Head0 slot 1
    [0.0, 0.8, 0.0, 0.0,   0.2, 0.0, 0.0, 0.2],
    // dim 2 (target_object) writes into Head0 key slot 2
    [0.0, 0.0, 1.8, 0.0,   0.0, 0.0, 0.0, 0.3],
    // dim 3 (action_verb) writes into Head0 slot 3 and Head1 slot 7
    [0.0, 0.0, 0.0, 1.4,   0.0, 0.0, 0.0, 1.6],
    // dim 4 (local_noun_prev) writes into Head1 key slot 4
    [0.0, 0.0, 0.3, 0.0,   1.9, 0.0, 0.0, 0.0],
    // dim 5 (pos_sin)
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.8, 0.0, 0.0],
    // dim 6 (pos_cos)
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.0, 0.8, 0.0],
    // dim 7 (clause_boundary)
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.0, 0.0, 0.4],
  ],
  // W_V: clean orthogonal-ish value projection
  wV: [
    [0.9, 0.1, 0.0, 0.0,   0.2, 0.0, 0.0, 0.0],
    [0.0, 0.8, 0.2, 0.0,   0.0, 0.3, 0.0, 0.0],
    [0.0, 0.0, 0.9, 0.1,   0.0, 0.0, 0.3, 0.0],
    [0.1, 0.0, 0.0, 0.9,   0.0, 0.0, 0.0, 0.4],
    [0.0, 0.0, 0.1, 0.0,   0.9, 0.1, 0.0, 0.0],
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.7, 0.1, 0.0],
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.0, 0.7, 0.1],
    [0.0, 0.1, 0.0, 0.0,   0.1, 0.0, 0.0, 0.8],
  ],
  // W_O: combines Head 0 + Head 1 outputs back to dModel = 8
  wO: [
    [0.8, 0.0, 0.1, 0.0,   0.0, 0.0, 0.0, 0.0],
    [0.0, 0.8, 0.0, 0.1,   0.0, 0.0, 0.0, 0.0],
    [0.1, 0.0, 0.8, 0.0,   0.0, 0.0, 0.0, 0.0],
    [0.0, 0.1, 0.0, 0.8,   0.0, 0.0, 0.0, 0.0],
    [0.0, 0.0, 0.0, 0.0,   0.8, 0.1, 0.0, 0.0],
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.8, 0.1, 0.0],
    [0.0, 0.0, 0.0, 0.0,   0.0, 0.0, 0.8, 0.1],
    [0.0, 0.0, 0.0, 0.0,   0.1, 0.0, 0.0, 0.8],
  ],
};

function makeScenarioEmbeddings(variantBias: number): number[][] {
  const posSin = (t: number) => Number(Math.sin(t * 0.55).toFixed(3));
  const posCos = (t: number) => Number(Math.cos(t * 0.55).toFixed(3));
  return [
    // 0: Subject (e.g. CPU / 神经元 / 模型)
    [1.45 + variantBias, 0.0, 0.1, 0.0, 0.0, posSin(0), posCos(0), 0.0],
    // 1: Verb 1 (e.g. 读取 / 计算 / 读入)
    [0.0, 0.0, 0.0, 1.25, 0.1, posSin(1), posCos(1), 0.0],
    // 2: Local Noun 1 (e.g. 指令 / 损失 / 句子)
    [0.0, 0.0, 0.25, 0.0, 1.45, posSin(2), posCos(2), 0.0],
    // 3: Pronoun ("它")
    [0.0, 1.45, 0.0, 0.0, 0.0, posSin(3), posCos(3), 0.8],
    // 4: Verb 2 (e.g. 调用 / 更新 / 预测)
    [0.0, 0.0, 0.0, 1.35, 0.0, posSin(4), posCos(4), 0.6],
    // 5: Target Object (e.g. ALU / 权重 / Token)
    [0.1, 0.0, 1.45, 0.0, 0.2, posSin(5), posCos(5), 0.0],
  ];
}

export const ATTENTION_SCENARIOS: Readonly<Record<AttentionScenarioId, AttentionScenario>> = {
  'cpu-alu': {
    id: 'cpu-alu',
    title: '硬件指代消解：CPU 读取 指令 它 调用 ALU',
    description: '观察代词「它」如何通过自注意力跨过中间词元锁定真正主语「CPU」，同时另一头关注邻近宾语「指令」。',
    tokens: ['CPU', '读取', '指令', '它', '调用', 'ALU'],
    pronounIndex: 3,
    antecedentIndex: 0,
    corefHeadIndex: 0,
    syntaxHeadIndex: 1,
    headLabels: ['Head 0 · 指代归因头（主语锁定）', 'Head 1 · 局部语法头（邻近动宾）'],
    embeddings: makeScenarioEmbeddings(0.0),
    weights: SHARED_ATTN_WEIGHTS,
  },
  'neuron-weight': {
    id: 'neuron-weight',
    title: '反向传播指代：神经元 计算 损失 它 更新 权重',
    description: '验证同一套多头注意力机制在深度学习语境下将「它」准确指向「神经元」。',
    tokens: ['神经元', '计算', '损失', '它', '更新', '权重'],
    pronounIndex: 3,
    antecedentIndex: 0,
    corefHeadIndex: 0,
    syntaxHeadIndex: 1,
    headLabels: ['Head 0 · 指代归因头（主语锁定）', 'Head 1 · 局部语法头（邻近动宾）'],
    embeddings: makeScenarioEmbeddings(0.08),
    weights: SHARED_ATTN_WEIGHTS,
  },
  'model-token': {
    id: 'model-token',
    title: '自回归语言建模：GPT 读入 语境 它 预测 Token',
    description: '对比开启/关闭 Causal Mask 时「GPT」能否偷看未来词元「Token」。',
    tokens: ['GPT', '读入', '语境', '它', '预测', 'Token'],
    pronounIndex: 3,
    antecedentIndex: 0,
    corefHeadIndex: 0,
    syntaxHeadIndex: 1,
    headLabels: ['Head 0 · 指代归因头（主语锁定）', 'Head 1 · 局部语法头（邻近动宾）'],
    embeddings: makeScenarioEmbeddings(-0.05),
    weights: SHARED_ATTN_WEIGHTS,
  },
};

/* ============================================================================
 * Curated Mini-GPT CS / AI Prompts (N08 & S-NEURAL)
 * ============================================================================ */

export interface MiniGptPromptPreset {
  readonly id: string;
  readonly label: string;
  readonly prompt: string;
  readonly expectedTopCandidates: readonly string[];
  readonly explanation: string;
}

export const MINI_GPT_PROMPTS: readonly MiniGptPromptPreset[] = [
  {
    id: 'transformer-attn',
    label: 'Transformer 预测机制',
    prompt: 'Transformer 通过 注意力 预测',
    expectedTopCandidates: ['下一个', 'Token'],
    explanation: '自回归大语言模型通过因果自注意力聚合上下文，逐个预测「下一个」「Token」。',
  },
  {
    id: 'cpu-alu',
    label: 'CPU 核心组成',
    prompt: 'CPU 包含 ALU 与',
    expectedTopCandidates: ['寄存器', '内存', '总线'],
    explanation: '对应计算主线第 2 章：CPU 内部由 ALU、寄存器、控制器与总线协同工作。',
  },
  {
    id: 'nand-complete',
    label: 'NAND 布尔完备',
    prompt: 'NAND 门 可以 构造',
    expectedTopCandidates: ['NOT', 'AND', 'XOR', 'CPU'],
    explanation: '对应计算主线 L01–L02：与非门具有布尔完备性，可组合出任意逻辑门与 CPU。',
  },
  {
    id: 'compiler-translate',
    label: '编译器翻译流水线',
    prompt: '编译器 将 代码 翻译 为',
    expectedTopCandidates: ['汇编', '指令', '机器码'],
    explanation: '对应计算主线 Mini-C：编译器经词法、语法树将高级代码翻译为汇编与机器码。',
  },
  {
    id: 'recursion-stack',
    label: '递归与硬件栈',
    prompt: '递归 函数 使用 栈',
    expectedTopCandidates: ['保存', '地址', '变量'],
    explanation: '对应 Ch4/Ch5 与 CS-RISC R05：每次递归调用在硬件栈上保存返回地址与局部变量。',
  },
  {
    id: 'backprop-update',
    label: '反向传播更新参数',
    prompt: '神经元 通过 反向传播 更新',
    expectedTopCandidates: ['权重', '偏置', '梯度'],
    explanation: '对应 N04：利用链式法则计算梯度并沿负梯度方向更新神经元权重与偏置。',
  },
  {
    id: 'residual-gradient',
    label: '残差连接与梯度消失',
    prompt: '残差 连接 防止 梯度',
    expectedTopCandidates: ['消失'],
    explanation: '对应 Ch10 p117 ResNet 与 N07：恒等残差旁路提供梯度直通高速公路，缓解梯度消失。',
  },
  {
    id: 'mlp-xor',
    label: 'MLP 攻克 XOR',
    prompt: 'MLP 通过 隐藏层 解决',
    expectedTopCandidates: ['XOR'],
    explanation: '对应 N03：多层感知机通过非线性隐藏层弯曲特征空间，攻克 XOR 线性不可分问题。',
  },
];
