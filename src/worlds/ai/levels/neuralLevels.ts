/**
 * Neural Track (N01..N08 + S-NEURAL) level definitions, state schemas,
 * real mathematical/topological/convergence graders, reference solutions,
 * and Tsinghua CS course contrast cards.
 */

import {
  feedForwardNetwork,
  multiHeadSelfAttention,
  preLnTransformerBlock,
  upperTriangleAttentionSum,
  type TransformerBlockWeights,
} from '../engine/attention.ts';
import {
  cloneMlpParams,
  edgeKey,
  evaluateMlp,
  initMlpParams,
  stepMlpTraining,
  type MlpDatasetPoint,
  type MlpParams,
  type MlpStepSnapshot,
  type SmoothHiddenActivation,
} from '../engine/autograd.ts';
import {
  ATTENTION_SCENARIOS,
  LOGIC_GATE_DATASETS,
  type AttentionScenarioId,
  type LogicGateId,
} from '../engine/datasets.ts';
import {
  MINI_GPT_CONFIG,
  MINI_GPT_VOCAB,
  MINI_GPT_WEIGHTS,
  TOKEN_TO_ID,
  forwardMiniGpt,
  generateNextToken,
  tokenize,
} from '../engine/miniTransformer.ts';
import {
  addVec,
  applyActivation,
  applyActivationDeriv,
  cosineSimilarity,
  createRng,
  layerNorm,
  reluDeriv,
  sigmoid,
  sigmoidDeriv,
  sinusoidalPositionalEncoding,
  step,
  stepDeriv,
  vecNorm,
  type ActivationName,
} from '../engine/tensor.ts';

export type GradedNeuralLevelId =
  | 'N01'
  | 'N02'
  | 'N03'
  | 'N04'
  | 'N05'
  | 'N06'
  | 'N07'
  | 'N08';

export type NeuralLevelId = GradedNeuralLevelId | 'S-NEURAL';

export const GRADED_NEURAL_LEVEL_IDS: readonly GradedNeuralLevelId[] = [
  'N01',
  'N02',
  'N03',
  'N04',
  'N05',
  'N06',
  'N07',
  'N08',
];

export interface CheckItem {
  readonly id: string;
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface GradeResult {
  readonly passed: boolean;
  readonly score: number;
  readonly summary: string;
  readonly checks: readonly CheckItem[];
  readonly metrics?: Readonly<Record<string, number | string>>;
}

export interface CourseContrastSpec {
  readonly title: string;
  readonly courseRef: string;
  readonly leftTitle: string;
  readonly leftBody: string;
  readonly rightTitle: string;
  readonly rightBody: string;
  readonly takeaway: string;
}

export interface NeuralLevelGuide {
  readonly id: NeuralLevelId;
  readonly goal: string;
  readonly steps: readonly string[];
  readonly hint: string;
  readonly contrast: CourseContrastSpec;
}

export const NEURAL_LEVEL_GUIDES: Readonly<Record<NeuralLevelId, NeuralLevelGuide>> = {
  N01: {
    id: 'N01',
    goal: '用单个 M-P 神经元 y = step(w₁x₁ + w₂x₂ + b) 分别实现 AND、OR、NAND 逻辑门（4/4 真值表全对），并实证单条直线无法分割 XOR。',
    steps: [
      '依次切换到 AND、OR、NAND 标签页，拖动 w₁、w₂、b 滑块，使右侧 2D 决策直线将 0/1 样本完全分离。',
      '切换到「XOR（线性不可分）」标签，尝试拖动直线或点击「线性不可分证明」，记录单层感知机的理论局限。',
      '点击「提交判题」验证 3 个逻辑门真值表与 XOR 实验记录。',
    ],
    hint: 'AND 可取 w₁=1, w₂=1, b=-1.5；OR 可取 w₁=1, w₂=1, b=-0.5；NAND 取反号 w₁=-1, w₂=-1, b=1.5。',
    contrast: {
      title: '物理逻辑门（主线一 L01）vs M-P 神经元（Ch10 1943）',
      courseRef: 'Ch1 / Ch10 感知机',
      leftTitle: '计算主线：硬连线晶体管 NAND',
      leftBody: '通过固定电平与物理开关构造布尔函数，输入到输出由确定性硬件门电路完成。',
      rightTitle: '智能主线：可调权重阈值神经元',
      rightBody: '1943 年 McCulloch-Pitts 模型用同一公式 step(w₁x₁+w₂x₂+b)，仅改变参数即可切换 AND/OR/NAND。',
      takeaway: '但单个 M-P 神经元只能画一条直线（线性超平面），永远无法将对角分布的 XOR 四点分开——这引出了隐藏层（MLP）。',
    },
  },
  N02: {
    id: 'N02',
    goal: '同屏对比 Step / Sigmoid / Tanh / ReLU 的函数值与解析导数曲线，定位梯度消失饱和区并完成激活特性检验。',
    steps: [
      '拖动横轴探针 x 至 |x| ≥ 4.5 的饱和区，实时观察 Sigmoid 导数趋近 0 而 ReLU 正半轴导数恒为 1。',
      '依据下方实时数学求值表，完成 3 项激活函数特性辨析题。',
      '点击「提交判题」完成真实导数特征核验。',
    ],
    hint: 'Step 几乎处处导数为 0；Sigmoid 输出在 (0,1) 且 |x|≥5 时导数 < 0.01；ReLU 在 x>0 时导数恒为 1。',
    contrast: {
      title: '阶跃阈值（不可微）vs 平滑/分段非线性激活',
      courseRef: 'Ch10 激活函数',
      leftTitle: '阶跃函数 Step（课件经典感知机）',
      leftBody: '除原点外导数处处为 0，梯度无法通过链式法则向隐藏层回传。',
      rightTitle: 'Sigmoid / Tanh / ReLU',
      rightBody: '引入可微非线性使多层网络不再坍缩为线性变换；ReLU 在正区间恒定导数 1，极大缓解深层梯度消失。',
      takeaway: '没有非线性激活函数，再多层矩阵相乘 W₂(W₁x) 都等价于单层线性变换，依然攻不破 XOR！',
    },
  },
  N03: {
    id: 'N03',
    goal: '在 React Flow 节点画布中搭建 2→2→1 多层感知机（MLP），调节权重或真实反向传播微调，使 XOR 4/4 全对且 MSE Loss < 0.05。',
    steps: [
      '在节点画布中连线补齐输入 (x₁, x₂) → 隐藏层 (h₁, h₂) → 输出 (y) 的全部通路（未连线的边权重等效为 0）。',
      '调节隐藏层与输出层参数（或点击「真实反向传播微调」），观察二维决策边界如何弯曲包抄 XOR 对角点。',
      '确保 XOR 4/4 全对且 MSE Loss < 0.05 后点击「提交判题」。',
    ],
    hint: '可把 h₁ 设为 OR 神经元（w=[8,8], b=-3.5），h₂ 设为 NAND 神经元（w=[-8,-8], b=12），输出层做 AND（w=[9,9], b=-13.5），恰好对应 XOR = OR ∧ NAND！',
    contrast: {
      title: '德摩根组合 XOR（L02）vs 隐藏层特征映射 XOR（MLP）',
      courseRef: 'Ch1 L02 / Ch10 MLP',
      leftTitle: '数字电路：XOR = (x₁∨x₂) ∧ ¬(x₁∧x₂)',
      leftBody: '在门级电路里，我们串联 OR 门、NAND 门再接入 AND 门实现异或。',
      rightTitle: 'MLP：h₁=OR, h₂=NAND → y=AND(h₁,h₂)',
      rightBody: '隐藏层两个神经元先将原平面映射到可分的新特征空间，输出层再用一条直线完成完美切割！',
      takeaway: '深度神经网络的本质，是让隐藏层自动学习“把线性不可分问题掰直”的特征表示。',
    },
  },
  N04: {
    id: 'N04',
    goal: '基于纯 TypeScript 自动微分计算图实时观察每条边 ∂L/∂w 梯度回传，调节学习率在 300 步内训练 MLP 收敛至 XOR Loss < 0.05。',
    steps: [
      '点击「单步前向+反向」观察输出误差如何沿链式法则逆流回传至每条权重边（∂L/∂w 脉冲）。',
      '默认学习率 0.02 过小导致收敛极慢；尝试调大至 0.6–1.5，点击「自动训练」观察 Loss 曲线快速跌破 0.05。',
      '右侧同时运行中心有限差分数值梯度检验（|解析 - 数值| < 1e-4），确认 Autograd 精确无误后提交判题。',
    ],
    hint: '将学习率调到 0.8–1.2（隐藏层 4 个 Tanh 神经元），约 80–160 步即可稳定降至 Loss < 0.03 且 4/4 全对。',
    contrast: {
      title: '手工调参（N03）vs 链式法则自动微分（Backprop）',
      courseRef: 'Ch10 反向传播',
      leftTitle: '手动配权重',
      leftBody: '对 9 个参数还能靠数学直觉手配，但面对现代大模型数十亿参数完全不可能人工设定。',
      rightTitle: '反向传播 + 梯度下降',
      rightBody: '一次反向遍历拓扑计算图即可同时求得所有权重的 ∂L/∂w，再按 w ← w − η·∂L/∂w 自动迭代降低损失。',
      takeaway: '数值有限差分检验（|analytic - numeric| < 1e-4）是验证反向传播推导正确的黄金标准。',
    },
  },
  N05: {
    id: 'N05',
    goal: '探索中文/英文 CS 词表分词、16 维词向量热力图与 2D 语义投影，完成语义近邻匹配并验证正弦位置编码对同词不同位置的区分作用。',
    steps: [
      '在输入框切换或编辑双语句子，点击 2D 语义投影中的词元点，对比硬件/软件/神经网络三类词向量簇的余弦相似度。',
      '完成下方 2 组语义最近邻匹配选择题。',
      '开启「叠加正弦位置编码（Sinusoidal PE）」开关，观察同一词元「神经元」在位置 0 与位置 4 的余弦相似度由 1.000 显著下降并点击验证。',
    ],
    hint: '「CPU」与「ALU」同属硬件核心簇（余弦相似度 > 0.9）；「注意力」与「Transformer」同属 LLM 簇（> 0.9）；开启 PE 后点击「验证位置区分」。',
    contrast: {
      title: 'ASCII/补码编码（Ch1）vs 语义稠密嵌入 Embedding（Ch10）',
      courseRef: 'Ch1 数据表示 / Ch10 表示学习',
      leftTitle: '离散符号编码（ASCII / One-Hot）',
      leftBody: '任意两个不同词的编码彼此正交，距离相等，无法表达「CPU 与 ALU 比 CPU 与注意力更相关」。',
      rightTitle: 'Embedding + Sinusoidal PE',
      rightBody: '每个 Token 映射到连续 16 维几何空间，余弦夹角刻画语义相近度；叠加 sin/cos 位置向量注入词序信息。',
      takeaway: '把离散语言变成连续几何向量，是神经网络能够对文本执行矩阵微积分的第一步。',
    },
  },
  N06: {
    id: 'N06',
    goal: '走通 Q·Kᵀ/√d_k → Causal Mask → Softmax → ×V 完整矩阵流，消除未来词元泄露，并识别双头自注意力中的指代归因头。',
    steps: [
      '先在 Causal Mask 关闭时观察矩阵右上角（j > i）：主语「CPU」竟然偷看到了未来的「ALU」！',
      '开启「Causal Mask（因果遮罩）」开关，确认所有 j > i 权重严格清零（上三角和 = 0.0000）。',
      '点击代词「它」，在 Head 0 与 Head 1 之间切换观察弧线粗细，识别哪一个头将「它」高权重指向主语「CPU」。',
    ],
    hint: '开启 Causal Mask，选择 Head 0（指代归因头），代词「它」对位置 0「CPU」的注意力权重超过 70%。',
    contrast: {
      title: '顺序循环扫描（RNN）vs 全局并行寻址（Self-Attention）',
      courseRef: 'Ch10 Transformer',
      leftTitle: '固定局部窗口 / 顺序状态',
      leftBody: '长距离指代（「CPU … 它 … ALU」）必须步步传递隐藏状态，信息易衰减。',
      rightTitle: 'Q/K/V 动态加权检索',
      rightBody: '每个词元发出 Query 与所有历史 Key 点积匹配，一步直连主语；Causal Mask 屏蔽 j>i 保证自回归因果律。',
      takeaway: '除以 √d_k 防止高维点积方差爆炸导致 Softmax 梯度饱和，多头机制让不同头分工捕捉指代与局部语法。',
    },
  },
  N07: {
    id: 'N07',
    goal: '在模块画布中完整装配 Pre-LN Transformer Block（补齐两条 ResNet 残差旁路），通过拓扑合法性与真实张量前向数值等价验证（误差 < 1e-5）。',
    steps: [
      '检查画布中缺失的连线：在 React Flow 中拖动连接两条关键残差旁路「Input → Residual Add 1」与「Residual Add 1 → Residual Add 2」（以及主干缺口）。',
      '点击「运行残差消融对比」，观察堆叠 6 层时移除残差旁路造成的表示坍缩与退化。',
      '确认右侧实时张量前向误差 Max |Δ| < 1e-5 后点击「提交判题」。',
    ],
    hint: 'Pre-LN 标准拓扑共 9 条有向边：主干 Input→LN1→MHA→Add1→LN2→FFN→Add2→Output，外加两条残差旁路 Input→Add1 与 Add1→Add2。',
    contrast: {
      title: '深层网络退化 vs ResNet 残差旁路（Ch10 p117）',
      courseRef: 'Ch10 p117 ResNet',
      leftTitle: '无残差直连堆叠 y = F(x)',
      leftBody: '每层变换反复挤压表示空间，信号相关性快速衰减、反向梯度逐层连乘易消失。',
      rightTitle: '残差高速公路 y = x + F(LN(x))',
      rightBody: '呼应课件第 10 章 p117 ResNet 思想：恒等跳跃连接让梯度与原始特征无损直通，支撑百层 GPT 稳定训练。',
      takeaway: '从 ResNet 到现代 Transformer，Pre-LN + Residual Add 已成为深度学习最核心的架构积木。',
    },
  },
  N08: {
    id: 'N08',
    goal: '在纯前端 2 层 2 头 Mini-GPT 上完成真实自回归推理：对比低温贪心与高温采样熵差、连续生成 ≥2 个词元，并完成注意力归因检验。',
    steps: [
      '先将 Temperature 调至 ≤ 0.05（贪心模式），点击「运行低温贪心实验」记录确定性 Top-1 预测。',
      '将 Temperature 调至 ≥ 1.1（高温采样），点击「运行高温采样实验」对比过滤后概率分布与香农熵变化。',
      '点击「单步生成」至少 2 次观察自回归拼接，并在底部注意力归因面板选出当前 Layer/Head 中最后词元权重最高的来源词。',
    ],
    hint: '先在 T=0.0 运行贪心实验，再调到 T=1.3 运行高温实验，点击两次「单步生成」，最后对照注意力热力图/弧线选出峰值词元即可通关！',
    contrast: {
      title: '确定性图灵机/CPU（主线一）vs 概率自回归大模型（主线二）',
      courseRef: '全书总结 · 双主线合流',
      leftTitle: '计算系统主线（NAND → CPU → Mini-C）',
      leftBody: '严格遵循指令集与精确控制流，输入相同则每拍寄存器与内存演化 100% 确定。',
      rightTitle: '智能计算主线（M-P → Backprop → Mini-GPT）',
      rightBody: '用 6,464 个静态浮点权重执行真实矩阵乘法，输出词表概率分布并经 Temperature/Top-K/Top-P 采样生成语言。',
      takeaway: '大模型推理的底层依然运行在由 NAND 与 ALU 构成的硬件矩阵乘法之上——两条主线在计算机科学之巅合而为一！',
    },
  },
  'S-NEURAL': {
    id: 'S-NEURAL',
    goal: '自由实验沙盒：无限制探索 2 层 2 头 Mini-GPT 任意词表提示推理，或自由训练多层感知机拟合 XOR / 同心圆二维数据集。',
    steps: [
      '在「Mini-GPT 推理台」自由点击 64 词表芯片拼接提示语，调节 Temperature / Top-K / Top-P / Seed 逐词生成。',
      '切换到「MLP 分类实验台」，在 XOR 与同心圆数据集上自由调节隐藏神经元数量、激活函数与学习率。',
    ],
    hint: '沙盒模式无通关门槛，可随时切换数据集与超参数观察真实张量变化。',
    contrast: {
      title: '从 1 个神经元到 2 层 Transformer',
      courseRef: '自由实验沙盒',
      leftTitle: '小规模可微分类器（MLP）',
      leftBody: '在二维平面上直观呈现决策边界弯曲与梯度下降轨迹。',
      rightTitle: '因果语言模型（Mini-GPT）',
      rightBody: '在 16 维语义空间中叠加双层多头因果注意力，实时展示 Next-Token 预测机制。',
      takeaway: '尝试改变随机种子与温度参数，体会确定性计算与随机核采样的平衡。',
    },
  },
};

/* ============================================================================
 * N01: M-P Neuron & Logic Gates
 * ============================================================================ */

export interface MpNeuronParams {
  readonly w1: number;
  readonly w2: number;
  readonly b: number;
}

export interface N01State {
  readonly activeGate: LogicGateId;
  readonly params: Readonly<Record<LogicGateId, MpNeuronParams>>;
  readonly xorTested: boolean;
}

export interface GateEvalRow {
  readonly x1: number;
  readonly x2: number;
  readonly z: number;
  readonly predicted: 0 | 1;
  readonly target: 0 | 1;
  readonly correct: boolean;
}

export interface GateEvalResult {
  readonly gate: LogicGateId;
  readonly rows: readonly GateEvalRow[];
  readonly correctCount: number;
  readonly totalCount: number;
  readonly passed: boolean;
}

export function evaluateMpGate(gate: LogicGateId, p: MpNeuronParams): GateEvalResult {
  const ds = LOGIC_GATE_DATASETS[gate];
  const rows: GateEvalRow[] = ds.points.map((pt) => {
    const [x1, x2] = pt.input;
    const z = p.w1 * x1 + p.w2 * x2 + p.b;
    const predicted = step(z) as 0 | 1;
    const correct = predicted === pt.target;
    return { x1, x2, z, predicted, target: pt.target, correct };
  });
  const correctCount = rows.filter((r) => r.correct).length;
  return {
    gate,
    rows,
    correctCount,
    totalCount: rows.length,
    passed: correctCount === rows.length,
  };
}

/**
 * Exhaustive numerical search proving a single linear hyperplane cannot classify
 * all 4 XOR points (returns best achievable accuracy <= 3/4 and witness params).
 */
export function proveXorLinearInseparability(): {
  readonly maxAchievable: number;
  readonly total: number;
  readonly witnessParams: MpNeuronParams;
  readonly algebraicProof: string;
} {
  let bestCount = 0;
  let witness: MpNeuronParams = { w1: 1, w2: 1, b: -0.5 };
  for (let w1 = -2; w1 <= 2; w1 += 0.5) {
    for (let w2 = -2; w2 <= 2; w2 += 0.5) {
      for (let b = -2.5; b <= 2.5; b += 0.5) {
        const res = evaluateMpGate('XOR', { w1, w2, b });
        if (res.correctCount > bestCount) {
          bestCount = res.correctCount;
          witness = { w1, w2, b };
        }
      }
    }
  }
  return {
    maxAchievable: bestCount,
    total: 4,
    witnessParams: witness,
    algebraicProof:
      '反证法：若存在单条直线满足 XOR，则需 b < 0 (0,0)、w₁+b ≥ 0 (1,0)、w₂+b ≥ 0 (0,1)、w₁+w₂+b < 0 (1,1)。将中间两式相加得 w₁+w₂+2b ≥ 0，与首尾两式相加 w₁+w₂+2b < 0 矛盾！',
  };
}

export function createN01InitialState(): N01State {
  return {
    activeGate: 'AND',
    params: {
      AND: { w1: 0.4, w2: 0.4, b: 0.2 },
      OR: { w1: 0.3, w2: -0.2, b: -0.6 },
      NAND: { w1: 0.5, w2: 0.5, b: -0.5 },
      XOR: { w1: 1.0, w2: 1.0, b: -0.5 },
    },
    xorTested: false,
  };
}

export function createN01ReferenceSolution(): N01State {
  return {
    activeGate: 'AND',
    params: {
      AND: { w1: 1.0, w2: 1.0, b: -1.5 },
      OR: { w1: 1.0, w2: 1.0, b: -0.5 },
      NAND: { w1: -1.0, w2: -1.0, b: 1.5 },
      XOR: { w1: 1.0, w2: 1.0, b: -0.5 },
    },
    xorTested: true,
  };
}

export function gradeN01(state: N01State): GradeResult {
  const andRes = evaluateMpGate('AND', state.params.AND);
  const orRes = evaluateMpGate('OR', state.params.OR);
  const nandRes = evaluateMpGate('NAND', state.params.NAND);
  const xorRes = evaluateMpGate('XOR', state.params.XOR);

  const checks: CheckItem[] = [
    {
      id: 'n01-and',
      label: 'AND 真值表 4/4',
      passed: andRes.passed,
      detail: `${andRes.correctCount}/4 正确 (w₁=${state.params.AND.w1.toFixed(1)}, w₂=${state.params.AND.w2.toFixed(1)}, b=${state.params.AND.b.toFixed(1)})`,
    },
    {
      id: 'n01-or',
      label: 'OR 真值表 4/4',
      passed: orRes.passed,
      detail: `${orRes.correctCount}/4 正确 (w₁=${state.params.OR.w1.toFixed(1)}, w₂=${state.params.OR.w2.toFixed(1)}, b=${state.params.OR.b.toFixed(1)})`,
    },
    {
      id: 'n01-nand',
      label: 'NAND 真值表 4/4',
      passed: nandRes.passed,
      detail: `${nandRes.correctCount}/4 正确 (w₁=${state.params.NAND.w1.toFixed(1)}, w₂=${state.params.NAND.w2.toFixed(1)}, b=${state.params.NAND.b.toFixed(1)})`,
    },
    {
      id: 'n01-xor',
      label: 'XOR 线性不可分实证',
      passed: state.xorTested && xorRes.correctCount <= 3,
      detail: state.xorTested
        ? `已实证单神经元最高仅 ${xorRes.correctCount}/4（线性不可分）`
        : '请切至 XOR 标签并完成线性不可分验证实验',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? 'M-P 神经元完美复现 AND/OR/NAND，并从几何与代数上实证 XOR 线性不可分！'
      : `已完成 ${passedCount}/${checks.length} 项：请检查未通过的逻辑门或 XOR 验证。`,
    checks,
  };
}

/* ============================================================================
 * N02: Activation Functions Lab
 * ============================================================================ */

export interface N02State {
  readonly visibleActivations: Readonly<Record<ActivationName, boolean>>;
  readonly probeX: number;
  readonly probeObservedSaturation: boolean;
  readonly saturatedFn: ActivationName | '';
  readonly zeroGradientFn: ActivationName | '';
  readonly nonSaturatingPosFn: ActivationName | '';
}

export function createN02InitialState(): N02State {
  return {
    visibleActivations: { step: true, sigmoid: true, tanh: true, relu: true },
    probeX: 0.5,
    probeObservedSaturation: false,
    saturatedFn: '',
    zeroGradientFn: '',
    nonSaturatingPosFn: '',
  };
}

export function createN02ReferenceSolution(): N02State {
  return {
    visibleActivations: { step: true, sigmoid: true, tanh: true, relu: true },
    probeX: 5.0,
    probeObservedSaturation: true,
    saturatedFn: 'sigmoid',
    zeroGradientFn: 'step',
    nonSaturatingPosFn: 'relu',
  };
}

export function gradeN02(state: N02State): GradeResult {
  const probeAtSat = state.probeObservedSaturation || Math.abs(state.probeX) >= 4.5;

  // Verify answers mathematically via real activation & derivative functions
  const satPassed =
    state.saturatedFn !== '' &&
    applyActivation(state.saturatedFn, -5) > 0 &&
    applyActivation(state.saturatedFn, 5) < 1 &&
    applyActivationDeriv(state.saturatedFn, 5) > 0 &&
    applyActivationDeriv(state.saturatedFn, 5) < 0.01;

  const zeroGradPassed =
    state.zeroGradientFn !== '' &&
    applyActivationDeriv(state.zeroGradientFn, -2) === 0 &&
    applyActivationDeriv(state.zeroGradientFn, 0.5) === 0 &&
    applyActivationDeriv(state.zeroGradientFn, 2) === 0 &&
    stepDeriv(0.5) === 0;

  const reluLikePassed =
    state.nonSaturatingPosFn !== '' &&
    applyActivationDeriv(state.nonSaturatingPosFn, 5) === 1 &&
    applyActivationDeriv(state.nonSaturatingPosFn, 0.5) === 1 &&
    applyActivationDeriv(state.nonSaturatingPosFn, -2) === 0 &&
    reluDeriv(5) === 1;

  const checks: CheckItem[] = [
    {
      id: 'n02-probe',
      label: '探针观测梯度饱和区 (|x| ≥ 4.5)',
      passed: probeAtSat,
      detail: probeAtSat
        ? `已在 x=${state.probeX.toFixed(1)} 观测到 σ'(5)=${sigmoidDeriv(5).toFixed(5)} vs ReLU'(5)=${reluDeriv(5).toFixed(1)}`
        : `当前探针 x=${state.probeX.toFixed(1)}，请拖动探针至 |x| ≥ 4.5 观测饱和现象`,
    },
    {
      id: 'n02-sat',
      label: '识别 (0,1) 有界且 |x|≥5 梯度饱和函数',
      passed: satPassed,
      detail: satPassed
        ? `验证通过：${state.saturatedFn}(5)=${sigmoid(5).toFixed(4)}, 导数=${sigmoidDeriv(5).toFixed(5)} < 0.01`
        : '请选择输出落在 (0,1) 且在 |x|≥5 时导数趋近 0 的平滑激活函数',
    },
    {
      id: 'n02-step',
      label: '识别几乎处处导数为 0（无法梯度下降）的函数',
      passed: zeroGradPassed,
      detail: zeroGradPassed
        ? `验证通过：${state.zeroGradientFn}'(x) 在非零点恒等于 0`
        : '请选择阶跃不可微、导数几乎处处为 0 的激活函数',
    },
    {
      id: 'n02-relu',
      label: '识别正半轴恒定导数 1 且 x=0 具非线性折点的函数',
      passed: reluLikePassed,
      detail: reluLikePassed
        ? `验证通过：${state.nonSaturatingPosFn}'(+5)=1, (-2)=0，有效缓解正区间梯度消失`
        : '请选择正半轴导数恒为 1、负半轴截断为 0 的激活函数',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? '激活函数值与解析导数特性全部通过数学核验！'
      : `已完成 ${passedCount}/${checks.length} 项激活特性核验。`,
    checks,
  };
}

/* ============================================================================
 * N03: MLP Conquers XOR (React Flow Node Wiring + Real Forward Evaluation)
 * ============================================================================ */

export interface SimpleEdge {
  readonly source: string;
  readonly target: string;
}

export interface N03State {
  readonly edges: readonly SimpleEdge[];
  readonly hiddenActivation: SmoothHiddenActivation;
  readonly params: MlpParams;
}

export const N03_CANONICAL_EDGES: readonly SimpleEdge[] = [
  { source: 'x0', target: 'h0' },
  { source: 'x1', target: 'h0' },
  { source: 'x0', target: 'h1' },
  { source: 'x1', target: 'h1' },
  { source: 'h0', target: 'y0' },
  { source: 'h1', target: 'y0' },
];

export function buildEdgeSet(edges: readonly SimpleEdge[]): Set<string> {
  return new Set(edges.map((e) => edgeKey(e.source, e.target)));
}

export function createN03InitialState(): N03State {
  // Starts with incomplete wiring (missing h1->y0 and x1->h1) and untuned weights
  return {
    edges: [
      { source: 'x0', target: 'h0' },
      { source: 'x1', target: 'h0' },
      { source: 'x0', target: 'h1' },
      { source: 'h0', target: 'y0' },
    ],
    hiddenActivation: 'sigmoid',
    params: {
      wIn: [
        [2.0, 2.0],
        [-2.0, -2.0],
      ],
      bHidden: [-1.0, 2.5],
      wOut: [1.5, 1.5],
      bOut: -2.0,
    },
  };
}

export function createN03ReferenceSolution(): N03State {
  // Canonical pedagogical XOR = AND(OR(x0, x1), NAND(x0, x1))
  return {
    edges: N03_CANONICAL_EDGES.map((e) => ({ ...e })),
    hiddenActivation: 'sigmoid',
    params: {
      wIn: [
        [8.0, 8.0],   // h0 ≈ OR(x0, x1)
        [-8.0, -8.0], // h1 ≈ NAND(x0, x1)
      ],
      bHidden: [-3.5, 12.0],
      wOut: [9.0, 9.0], // y0 ≈ AND(h0, h1)
      bOut: -13.5,
    },
  };
}

export function gradeN03(state: N03State): GradeResult {
  const edgeSet = buildEdgeSet(state.edges);
  const xorPoints = LOGIC_GATE_DATASETS.XOR.points;

  const h0Wired = edgeSet.has('x0->h0') && edgeSet.has('x1->h0') && edgeSet.has('h0->y0');
  const h1Wired = edgeSet.has('x0->h1') && edgeSet.has('x1->h1') && edgeSet.has('h1->y0');
  const hasDirectShortcut = edgeSet.has('x0->y0') || edgeSet.has('x1->y0');
  const topologyValid = h0Wired && h1Wired && !hasDirectShortcut;

  const evalRes = evaluateMlp(state.params, xorPoints, state.hiddenActivation, edgeSet);
  const accuracyPassed = evalRes.correctCount === 4;
  const lossPassed = Number.isFinite(evalRes.loss) && evalRes.loss < 0.05;

  const checks: CheckItem[] = [
    {
      id: 'n03-topology',
      label: '2→2→1 隐藏层拓扑连线完整',
      passed: topologyValid,
      detail: topologyValid
        ? 'x₁/x₂ 完整接入 h₁/h₂ 并汇入输出 y（共 6 条有效权重连边）'
        : `拓扑未完整：h₁完整=${h0Wired ? '是' : '否'}，h₂完整=${h1Wired ? '是' : '否'}`,
    },
    {
      id: 'n03-acc',
      label: 'XOR 真值表分类 4/4 全对',
      passed: accuracyPassed,
      detail: `当前分类准确率 ${evalRes.correctCount}/4 (${Math.round(evalRes.accuracy * 100)}%)`,
    },
    {
      id: 'n03-loss',
      label: '真实前向 MSE Loss < 0.05',
      passed: lossPassed,
      detail: `当前 MSE Loss = ${evalRes.loss.toFixed(5)}（目标 < 0.05000）`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? `MLP 成功弯曲决策边界攻克 XOR！（4/4 全对，MSE=${evalRes.loss.toFixed(5)}）`
      : `已完成 ${passedCount}/${checks.length} 项：请补全节点连线并微调参数使 MSE < 0.05。`,
    checks,
    metrics: {
      loss: Number(evalRes.loss.toFixed(6)),
      accuracy: evalRes.accuracy,
    },
  };
}

/* ============================================================================
 * N04: Loss, Backpropagation & Gradient Descent (Real Autograd Training)
 * ============================================================================ */

export interface LossHistoryPoint {
  readonly step: number;
  readonly loss: number;
  readonly accuracy: number;
}

export interface N04State {
  readonly hiddenDim: number;
  readonly activation: SmoothHiddenActivation;
  readonly learningRate: number;
  readonly seed: number;
  readonly stepBudget: number;
  readonly targetLoss: number;
  readonly step: number;
  readonly params: MlpParams;
  readonly lossHistory: readonly LossHistoryPoint[];
  readonly lastSnapshot: MlpStepSnapshot | null;
}

export const N04_STEP_BUDGET = 300;
export const N04_TARGET_LOSS = 0.05;

export function runMlpAutogradTraining(
  startParams: MlpParams,
  dataset: readonly MlpDatasetPoint[],
  options: {
    readonly hiddenActivation: SmoothHiddenActivation;
    readonly learningRate: number;
    readonly steps: number;
    readonly startStep?: number;
    readonly stopAtLoss?: number;
    readonly edgeMask?: ReadonlySet<string>;
  }
): {
  readonly params: MlpParams;
  readonly finalStep: number;
  readonly history: LossHistoryPoint[];
  readonly lastSnapshot: MlpStepSnapshot | null;
} {
  let params = cloneMlpParams(startParams);
  let stepIdx = options.startStep ?? 0;
  const history: LossHistoryPoint[] = [];
  let lastSnapshot: MlpStepSnapshot | null = null;

  const safeSteps = Math.max(0, Math.min(options.steps, 600));
  for (let i = 0; i < safeSteps; i += 1) {
    stepIdx += 1;
    const res = stepMlpTraining(params, dataset, {
      hiddenActivation: options.hiddenActivation,
      learningRate: options.learningRate,
      stepIndex: stepIdx,
      edgeMask: options.edgeMask,
    });
    params = res.nextParams;
    lastSnapshot = res.snapshot;
    history.push({
      step: stepIdx,
      loss: res.snapshot.loss,
      accuracy: res.snapshot.accuracy,
    });
    if (
      options.stopAtLoss !== undefined &&
      res.snapshot.loss < options.stopAtLoss &&
      res.snapshot.accuracy === 1
    ) {
      break;
    }
  }

  return { params, finalStep: stepIdx, history, lastSnapshot };
}

export function createN04InitialState(seed = 42): N04State {
  const params = initMlpParams(2, 4, seed);
  const initialEval = evaluateMlp(params, LOGIC_GATE_DATASETS.XOR.points, 'tanh');
  return {
    hiddenDim: 4,
    activation: 'tanh',
    learningRate: 0.02, // intentionally low initial LR to prompt experimentation
    seed,
    stepBudget: N04_STEP_BUDGET,
    targetLoss: N04_TARGET_LOSS,
    step: 0,
    params,
    lossHistory: [{ step: 0, loss: initialEval.loss, accuracy: initialEval.accuracy }],
    lastSnapshot: null,
  };
}

export function createN04ReferenceSolution(): N04State {
  const seed = 42;
  const initialParams = initMlpParams(2, 4, seed);
  const initialEval = evaluateMlp(initialParams, LOGIC_GATE_DATASETS.XOR.points, 'tanh');
  const trained = runMlpAutogradTraining(initialParams, LOGIC_GATE_DATASETS.XOR.points, {
    hiddenActivation: 'tanh',
    learningRate: 1.0,
    steps: N04_STEP_BUDGET,
    startStep: 0,
    stopAtLoss: 0.02,
  });
  return {
    hiddenDim: 4,
    activation: 'tanh',
    learningRate: 1.0,
    seed,
    stepBudget: N04_STEP_BUDGET,
    targetLoss: N04_TARGET_LOSS,
    step: trained.finalStep,
    params: trained.params,
    lossHistory: [
      { step: 0, loss: initialEval.loss, accuracy: initialEval.accuracy },
      ...trained.history,
    ],
    lastSnapshot: trained.lastSnapshot,
  };
}

export function gradeN04(state: N04State): GradeResult {
  const xorPoints = LOGIC_GATE_DATASETS.XOR.points;
  const evalRes = evaluateMlp(state.params, xorPoints, state.activation);

  const finiteParams =
    state.params.wIn.every((row) => row.every((v) => Number.isFinite(v))) &&
    state.params.bHidden.every((v) => Number.isFinite(v)) &&
    state.params.wOut.every((v) => Number.isFinite(v)) &&
    Number.isFinite(state.params.bOut);

  const ranAutograd = state.step > 0 && state.lastSnapshot !== null;
  const withinBudget = state.step > 0 && state.step <= state.stepBudget;
  const converged = finiteParams && evalRes.loss < state.targetLoss;
  const accurate = evalRes.correctCount === 4;

  const checks: CheckItem[] = [
    {
      id: 'n04-budget',
      label: `使用真实 Autograd 在 ${state.stepBudget} 步预算内训练`,
      passed: ranAutograd && withinBudget,
      detail: ranAutograd
        ? `已执行 ${state.step} / ${state.stepBudget} 步反向传播更新`
        : '尚未执行真实反向传播训练步进',
    },
    {
      id: 'n04-loss',
      label: `独立复验 MSE Loss < ${state.targetLoss}`,
      passed: converged,
      detail: `当前实测 MSE Loss = ${evalRes.loss.toFixed(5)}`,
    },
    {
      id: 'n04-acc',
      label: 'XOR 分类准确率 4/4',
      passed: accurate,
      detail: `${evalRes.correctCount}/4 样本预测正确`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? `真实反向传播在 ${state.step} 步内成功收敛！（MSE=${evalRes.loss.toFixed(5)}，4/4 全对）`
      : `已完成 ${passedCount}/${checks.length} 项：请调大合适学习率并执行 Autograd 训练直至 Loss < ${state.targetLoss}。`,
    checks,
    metrics: {
      step: state.step,
      loss: Number(evalRes.loss.toFixed(6)),
      accuracy: evalRes.accuracy,
    },
  };
}

/* ============================================================================
 * N05: Tokenization, Embedding & Positional Encoding
 * ============================================================================ */

export interface N05State {
  readonly inputText: string;
  readonly selectedTokenId: number;
  readonly compareTokenId: number;
  readonly enablePositionalEncoding: boolean;
  readonly peVerified: boolean;
  readonly matchCpuChoice: string;
  readonly matchAttnChoice: string;
}

export const N05_CPU_CANDIDATES = ['ALU', '注意力', '递归', '消失'] as const;
export const N05_ATTN_CANDIDATES = ['Transformer', 'NAND', '栈', '汇编'] as const;

export function evaluatePeDifferentiation(token = '神经元'): {
  readonly cosWithoutPe: number;
  readonly cosWithPe: number;
  readonly vectorPos0: readonly number[];
  readonly vectorPos4: readonly number[];
} {
  const id = TOKEN_TO_ID.get(token) ?? 29;
  const emb = MINI_GPT_WEIGHTS.tokenEmbedding[id];
  const pe0 = sinusoidalPositionalEncoding(0, MINI_GPT_CONFIG.dModel);
  const pe4 = sinusoidalPositionalEncoding(4, MINI_GPT_CONFIG.dModel);
  const v0 = addVec(emb, pe0);
  const v4 = addVec(emb, pe4);
  return {
    cosWithoutPe: cosineSimilarity(emb, emb),
    cosWithPe: cosineSimilarity(v0, v4),
    vectorPos0: v0,
    vectorPos4: v4,
  };
}

function closestCandidateByRealEmbedding(queryToken: string, candidates: readonly string[]): {
  readonly bestToken: string;
  readonly bestSim: number;
} {
  const qId = TOKEN_TO_ID.get(queryToken) ?? 3;
  const qVec = MINI_GPT_WEIGHTS.tokenEmbedding[qId];
  let bestToken = candidates[0];
  let bestSim = -Infinity;
  for (const cand of candidates) {
    const cId = TOKEN_TO_ID.get(cand);
    if (cId === undefined) continue;
    const sim = cosineSimilarity(qVec, MINI_GPT_WEIGHTS.tokenEmbedding[cId]);
    if (sim > bestSim) {
      bestSim = sim;
      bestToken = cand;
    }
  }
  return { bestToken, bestSim };
}

export function createN05InitialState(): N05State {
  return {
    inputText: 'CPU 包含 ALU 与 内存',
    selectedTokenId: TOKEN_TO_ID.get('CPU') ?? 3,
    compareTokenId: TOKEN_TO_ID.get('ALU') ?? 4,
    enablePositionalEncoding: false,
    peVerified: false,
    matchCpuChoice: '',
    matchAttnChoice: '',
  };
}

export function createN05ReferenceSolution(): N05State {
  const bestCpu = closestCandidateByRealEmbedding('CPU', N05_CPU_CANDIDATES).bestToken;
  const bestAttn = closestCandidateByRealEmbedding('注意力', N05_ATTN_CANDIDATES).bestToken;
  return {
    inputText: 'Transformer 通过 注意力 预测 下一个 Token',
    selectedTokenId: TOKEN_TO_ID.get('CPU') ?? 3,
    compareTokenId: TOKEN_TO_ID.get('ALU') ?? 4,
    enablePositionalEncoding: true,
    peVerified: true,
    matchCpuChoice: bestCpu,
    matchAttnChoice: bestAttn,
  };
}

export function gradeN05(state: N05State): GradeResult {
  const cpuOracle = closestCandidateByRealEmbedding('CPU', N05_CPU_CANDIDATES);
  const attnOracle = closestCandidateByRealEmbedding('注意力', N05_ATTN_CANDIDATES);
  const peStats = evaluatePeDifferentiation('神经元');

  const cpuPassed = state.matchCpuChoice === cpuOracle.bestToken;
  const attnPassed = state.matchAttnChoice === attnOracle.bestToken;
  const peMathDistinct = peStats.cosWithoutPe > 0.9999 && peStats.cosWithPe < 0.85;
  const pePassed = state.enablePositionalEncoding && state.peVerified && peMathDistinct;

  const checks: CheckItem[] = [
    {
      id: 'n05-cpu',
      label: '语义近邻匹配 1：与「CPU」余弦相似度最高词元',
      passed: cpuPassed,
      detail: cpuPassed
        ? `正确！cos(CPU, ${cpuOracle.bestToken}) = ${cpuOracle.bestSim.toFixed(4)}`
        : '请查看 2D 嵌入投影与余弦相似度，选出与「CPU」最相近的词元',
    },
    {
      id: 'n05-attn',
      label: '语义近邻匹配 2：与「注意力」余弦相似度最高词元',
      passed: attnPassed,
      detail: attnPassed
        ? `正确！cos(注意力, ${attnOracle.bestToken}) = ${attnOracle.bestSim.toFixed(4)}`
        : '请选出与「注意力」在嵌入空间中最相近的词元',
    },
    {
      id: 'n05-pe',
      label: '正弦位置编码区分同词不同位置',
      passed: pePassed,
      detail: pePassed
        ? `验证通过：未加 PE 余弦=${peStats.cosWithoutPe.toFixed(3)}，加 PE 后 pos0 vs pos4 降至 ${peStats.cosWithPe.toFixed(3)}`
        : '请开启「叠加正弦位置编码 (PE)」开关并点击「验证位置区分」',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? 'Token 嵌入几何聚类与正弦位置编码区分实验全部验证通过！'
      : `已完成 ${passedCount}/${checks.length} 项语义嵌入与位置编码任务。`,
    checks,
    metrics: {
      cosWithoutPe: Number(peStats.cosWithoutPe.toFixed(4)),
      cosWithPe: Number(peStats.cosWithPe.toFixed(4)),
    },
  };
}

/* ============================================================================
 * N06: Self-Attention Workshop (Q / K / V, Causal Mask, Dual-Head Disambiguation)
 * ============================================================================ */

export interface N06State {
  readonly scenarioId: AttentionScenarioId;
  readonly causalMask: boolean;
  readonly selectedHead: 0 | 1;
  readonly selectedQueryIdx: number;
  readonly identifiedCorefHead: 0 | 1 | null;
  readonly identifiedAntecedentIdx: number | null;
}

export function createN06InitialState(): N06State {
  return {
    scenarioId: 'cpu-alu',
    causalMask: false, // starts OFF so user sees future leakage first!
    selectedHead: 0,
    selectedQueryIdx: 3, // pronoun "它"
    identifiedCorefHead: null,
    identifiedAntecedentIdx: null,
  };
}

export function createN06ReferenceSolution(): N06State {
  return {
    scenarioId: 'cpu-alu',
    causalMask: true,
    selectedHead: 0,
    selectedQueryIdx: 3,
    identifiedCorefHead: 0,
    identifiedAntecedentIdx: 0,
  };
}

export function gradeN06(state: N06State): GradeResult {
  const scenario = ATTENTION_SCENARIOS[state.scenarioId];
  const mha = multiHeadSelfAttention(scenario.embeddings, scenario.weights, 2, state.causalMask);

  // Check strict upper-triangle zeroing and row sums across BOTH heads
  let maxUpperWeight = 0;
  let maxRowSumErr = 0;
  for (let h = 0; h < 2; h += 1) {
    const W = mha.weights[h];
    const upper = upperTriangleAttentionSum(W);
    if (upper > maxUpperWeight) maxUpperWeight = upper;
    for (const row of W) {
      const sum = row.reduce((a, b) => a + b, 0);
      const err = Math.abs(sum - 1);
      if (err > maxRowSumErr) maxRowSumErr = err;
    }
  }

  const maskPassed = state.causalMask && maxUpperWeight === 0 && maxRowSumErr < 1e-6;

  // Dynamically determine which head gives highest attention from pronoun to antecedent
  const pIdx = scenario.pronounIndex;
  const aIdx = scenario.antecedentIndex;
  const head0AntecedentWeight = mha.weights[0][pIdx][aIdx];
  const head1AntecedentWeight = mha.weights[1][pIdx][aIdx];
  const trueCorefHead: 0 | 1 = head0AntecedentWeight >= head1AntecedentWeight ? 0 : 1;

  const headPassed =
    state.identifiedCorefHead === trueCorefHead &&
    mha.weights[trueCorefHead][pIdx][aIdx] > 0.5;

  // Verify peak attended token in the true coref head
  const corefRow = mha.weights[trueCorefHead][pIdx];
  let truePeakIdx = 0;
  for (let j = 1; j < corefRow.length; j += 1) {
    if (corefRow[j] > corefRow[truePeakIdx]) {
      truePeakIdx = j;
    }
  }
  const antecedentPassed = state.identifiedAntecedentIdx === truePeakIdx;

  const checks: CheckItem[] = [
    {
      id: 'n06-mask',
      label: '开启 Causal Mask 且上三角权重严格为 0',
      passed: maskPassed,
      detail: maskPassed
        ? `验证通过：双头上三角权重和 = 0.0000，每行 Softmax 和误差 = ${maxRowSumErr.toExponential(1)}`
        : state.causalMask
          ? `检测到异常上三角权重 ${maxUpperWeight.toFixed(4)}`
          : `Causal Mask 未开启！当前上三角未来泄露权重和 = ${maxUpperWeight.toFixed(4)}`,
    },
    {
      id: 'n06-head',
      label: `识别代词「${scenario.tokens[pIdx]}」主语指代归因头`,
      passed: headPassed,
      detail: headPassed
        ? `正确！Head ${trueCorefHead} 分配给「${scenario.tokens[aIdx]}」权重 ${(mha.weights[trueCorefHead][pIdx][aIdx] * 100).toFixed(1)}%（对比另一头 ${(mha.weights[1 - trueCorefHead][pIdx][aIdx] * 100).toFixed(1)}%）`
        : '请对比 Head 0 与 Head 1 在代词「它」上的连线弧，选出主语指代头',
    },
    {
      id: 'n06-target',
      label: `定位指代头中「${scenario.tokens[pIdx]}」的峰值关注词元`,
      passed: antecedentPassed,
      detail: antecedentPassed
        ? `正确！峰值指向位置 ${truePeakIdx}「${scenario.tokens[truePeakIdx]}」（权重 ${(corefRow[truePeakIdx] * 100).toFixed(1)}%）`
        : `请选择在指代头中获得「${scenario.tokens[pIdx]}」最高注意力的来源词元`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? '自注意力 Q/K/V 矩阵流、因果遮罩零泄露与多头指代归因全部验证通过！'
      : `已完成 ${passedCount}/${checks.length} 项自注意力验证挑战。`,
    checks,
    metrics: {
      upperTriangleSum: Number(maxUpperWeight.toFixed(6)),
      corefWeight: Number(mha.weights[trueCorefHead][pIdx][aIdx].toFixed(4)),
    },
  };
}

/* ============================================================================
 * N07: Transformer Block Assembly (Topology + Real Numerical Equivalence)
 * ============================================================================ */

export type BlockNodeId =
  | 'input'
  | 'ln1'
  | 'mha'
  | 'add1'
  | 'ln2'
  | 'ffn'
  | 'add2'
  | 'output';

export const BLOCK_NODE_IDS: readonly BlockNodeId[] = [
  'input',
  'ln1',
  'mha',
  'add1',
  'ln2',
  'ffn',
  'add2',
  'output',
];

export const N07_CANONICAL_EDGES: readonly SimpleEdge[] = [
  { source: 'input', target: 'ln1' },
  { source: 'ln1', target: 'mha' },
  { source: 'input', target: 'add1' }, // Residual skip 1
  { source: 'mha', target: 'add1' },
  { source: 'add1', target: 'ln2' },
  { source: 'ln2', target: 'ffn' },
  { source: 'add1', target: 'add2' }, // Residual skip 2
  { source: 'ffn', target: 'add2' },
  { source: 'add2', target: 'output' },
];

export interface N07State {
  readonly edges: readonly SimpleEdge[];
  readonly ablationChecked: boolean;
}

export interface BlockGraphExecutionResult {
  readonly topologyValid: boolean;
  readonly hasResidual1: boolean;
  readonly hasResidual2: boolean;
  readonly hasCycle: boolean;
  readonly errors: readonly string[];
  readonly userOutput: number[][] | null;
  readonly refOutput: number[][];
  readonly maxAbsDiff: number;
}

/** Deterministic 4x16 test sequence tensor from real embeddings + PE. */
export function getN07TestInput(): number[][] {
  const sampleIds = [0, 43, 47, 42]; // <BOS> Transformer 通过 注意力
  return sampleIds.map((id, pos) =>
    addVec(
      MINI_GPT_WEIGHTS.tokenEmbedding[id],
      sinusoidalPositionalEncoding(pos, MINI_GPT_CONFIG.dModel)
    )
  );
}

/**
 * Topologically validates AND numerically executes a user-wired Transformer Block graph
 * against the real Pre-LN Layer 0 block weights.
 */
export function executeTransformerBlockGraph(
  edges: readonly SimpleEdge[],
  inputX: readonly (readonly number[])[] = getN07TestInput(),
  blockWeights: TransformerBlockWeights = MINI_GPT_WEIGHTS.layers[0]
): BlockGraphExecutionResult {
  const refSnapshot = preLnTransformerBlock(inputX, blockWeights, {
    causalMask: true,
    useResidual1: true,
    useResidual2: true,
  });
  const refOutput = refSnapshot.output;

  const validNodeSet = new Set<string>(BLOCK_NODE_IDS);
  const incoming = new Map<BlockNodeId, BlockNodeId[]>();
  const outgoing = new Map<BlockNodeId, BlockNodeId[]>();
  for (const id of BLOCK_NODE_IDS) {
    incoming.set(id, []);
    outgoing.set(id, []);
  }

  const errors: string[] = [];
  const seenEdges = new Set<string>();

  for (const e of edges) {
    if (!validNodeSet.has(e.source) || !validNodeSet.has(e.target)) {
      errors.push(`未知模块端点：${e.source} → ${e.target}`);
      continue;
    }
    if (e.source === e.target) {
      errors.push(`不允许自环连接：${e.source} → ${e.target}`);
      continue;
    }
    const key = edgeKey(e.source, e.target);
    if (seenEdges.has(key)) continue;
    seenEdges.add(key);
    outgoing.get(e.source as BlockNodeId)!.push(e.target as BlockNodeId);
    incoming.get(e.target as BlockNodeId)!.push(e.source as BlockNodeId);
  }

  // Kahn's topological sort
  const inDegree = new Map<BlockNodeId, number>();
  for (const id of BLOCK_NODE_IDS) {
    inDegree.set(id, incoming.get(id)!.length);
  }
  const queue: BlockNodeId[] = BLOCK_NODE_IDS.filter((id) => inDegree.get(id) === 0);
  const topo: BlockNodeId[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    topo.push(cur);
    for (const nxt of outgoing.get(cur)!) {
      const nextDeg = inDegree.get(nxt)! - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }

  const hasCycle = topo.length !== BLOCK_NODE_IDS.length;
  if (hasCycle) {
    errors.push('检测到有向环路：Transformer Block 必须是无环前向计算图（DAG）。');
  }

  const hasResidual1 = seenEdges.has('input->add1');
  const hasResidual2 = seenEdges.has('add1->add2');

  // Check required structural constraints
  const requiredSingles: Array<[BlockNodeId, BlockNodeId, string]> = [
    ['input', 'ln1', 'Input → LayerNorm 1'],
    ['ln1', 'mha', 'LayerNorm 1 → Multi-Head Attn'],
    ['mha', 'add1', 'Multi-Head Attn → Residual Add 1'],
    ['add1', 'ln2', 'Residual Add 1 → LayerNorm 2'],
    ['ln2', 'ffn', 'LayerNorm 2 → FFN'],
    ['ffn', 'add2', 'FFN → Residual Add 2'],
    ['add2', 'output', 'Residual Add 2 → Block Output'],
  ];
  for (const [src, dst, desc] of requiredSingles) {
    if (!seenEdges.has(edgeKey(src, dst))) {
      errors.push(`缺少主干连接：${desc}`);
    }
  }
  if (!hasResidual1) {
    errors.push('缺少第 1 条残差旁路：Input → Residual Add 1');
  }
  if (!hasResidual2) {
    errors.push('缺少第 2 条残差旁路：Residual Add 1 → Residual Add 2');
  }

  // Reject spurious extra edges that distort canonical semantics
  const canonicalSet = buildEdgeSet(N07_CANONICAL_EDGES);
  for (const key of seenEdges) {
    if (!canonicalSet.has(key)) {
      errors.push(`检测到多余或错位连接：${key}`);
    }
  }

  if (hasCycle) {
    return {
      topologyValid: false,
      hasResidual1,
      hasResidual2,
      hasCycle: true,
      errors,
      userOutput: null,
      refOutput,
      maxAbsDiff: Infinity,
    };
  }

  // Execute actual tensor math along the user's wired DAG!
  const tensors = new Map<BlockNodeId, number[][]>();
  const sumIncoming = (nodeId: BlockNodeId): number[][] | null => {
    const parents = incoming.get(nodeId)!;
    const available = parents
      .map((p) => tensors.get(p))
      .filter((t): t is number[][] => t !== undefined);
    if (available.length === 0) return null;
    let acc = available[0].map((row) => row.slice());
    for (let k = 1; k < available.length; k += 1) {
      acc = acc.map((row, t) => addVec(row, available[k][t]));
    }
    return acc;
  };

  for (const nodeId of topo) {
    switch (nodeId) {
      case 'input':
        tensors.set('input', inputX.map((row) => row.slice()));
        break;
      case 'ln1': {
        const x = sumIncoming('ln1');
        if (x) {
          tensors.set(
            'ln1',
            x.map((row) => layerNorm(row, blockWeights.ln1Gamma, blockWeights.ln1Beta))
          );
        }
        break;
      }
      case 'mha': {
        const x = sumIncoming('mha');
        if (x) {
          const mha = multiHeadSelfAttention(x, blockWeights.attention, blockWeights.numHeads, true);
          tensors.set('mha', mha.output);
        }
        break;
      }
      case 'add1': {
        const x = sumIncoming('add1');
        if (x) tensors.set('add1', x);
        break;
      }
      case 'ln2': {
        const x = sumIncoming('ln2');
        if (x) {
          tensors.set(
            'ln2',
            x.map((row) => layerNorm(row, blockWeights.ln2Gamma, blockWeights.ln2Beta))
          );
        }
        break;
      }
      case 'ffn': {
        const x = sumIncoming('ffn');
        if (x) {
          tensors.set('ffn', feedForwardNetwork(x, blockWeights.ffn).output);
        }
        break;
      }
      case 'add2': {
        const x = sumIncoming('add2');
        if (x) tensors.set('add2', x);
        break;
      }
      case 'output': {
        const x = sumIncoming('output');
        if (x) tensors.set('output', x);
        break;
      }
    }
  }

  const userOutput = tensors.get('output') ?? null;
  let maxAbsDiff = Infinity;
  if (userOutput && userOutput.length === refOutput.length) {
    maxAbsDiff = 0;
    for (let t = 0; t < refOutput.length; t += 1) {
      for (let d = 0; d < refOutput[t].length; d += 1) {
        const diff = Math.abs(userOutput[t][d] - refOutput[t][d]);
        if (diff > maxAbsDiff) maxAbsDiff = diff;
      }
    }
  }

  return {
    topologyValid: errors.length === 0,
    hasResidual1,
    hasResidual2,
    hasCycle: false,
    errors,
    userOutput,
    refOutput,
    maxAbsDiff,
  };
}

export interface ResidualAblationStep {
  readonly layerDepth: number;
  readonly withResCosToInput: number;
  readonly withoutResCosToInput: number;
  readonly withResNorm: number;
  readonly withoutResNorm: number;
}

/**
 * Real numerical ablation stacking 6 Pre-LN blocks WITH vs WITHOUT residual skip connections,
 * quantifying representation retention (Ch10 p117 ResNet).
 */
export function runResidualAblation(depth = 6): ResidualAblationStep[] {
  const inputX = getN07TestInput();
  const blockW = MINI_GPT_WEIGHTS.layers[0];
  let hWith = inputX;
  let hWithout = inputX;
  const targetIdx = inputX.length - 1;
  const origVec = inputX[targetIdx];

  const steps: ResidualAblationStep[] = [];
  for (let layer = 1; layer <= depth; layer += 1) {
    hWith = preLnTransformerBlock(hWith, blockW, {
      causalMask: true,
      useResidual1: true,
      useResidual2: true,
    }).output;
    hWithout = preLnTransformerBlock(hWithout, blockW, {
      causalMask: true,
      useResidual1: false,
      useResidual2: false,
    }).output;

    steps.push({
      layerDepth: layer,
      withResCosToInput: cosineSimilarity(origVec, hWith[targetIdx]),
      withoutResCosToInput: cosineSimilarity(origVec, hWithout[targetIdx]),
      withResNorm: vecNorm(hWith[targetIdx]),
      withoutResNorm: vecNorm(hWithout[targetIdx]),
    });
  }
  return steps;
}

export function createN07InitialState(): N07State {
  // Starts with main trunk wired EXCEPT both ResNet skip connections and ffn->add2
  return {
    edges: [
      { source: 'input', target: 'ln1' },
      { source: 'ln1', target: 'mha' },
      { source: 'mha', target: 'add1' },
      { source: 'add1', target: 'ln2' },
      { source: 'ln2', target: 'ffn' },
      { source: 'add2', target: 'output' },
    ],
    ablationChecked: false,
  };
}

export function createN07ReferenceSolution(): N07State {
  return {
    edges: N07_CANONICAL_EDGES.map((e) => ({ ...e })),
    ablationChecked: true,
  };
}

export function gradeN07(state: N07State): GradeResult {
  const exec = executeTransformerBlockGraph(state.edges);
  const numericalPassed = Number.isFinite(exec.maxAbsDiff) && exec.maxAbsDiff < 1e-5;

  const checks: CheckItem[] = [
    {
      id: 'n07-topology',
      label: 'Pre-LN Transformer Block 拓扑合法且无环',
      passed: exec.topologyValid,
      detail: exec.topologyValid
        ? '9 条有向边全部就位（含两条 ResNet 残差旁路）'
        : exec.errors[0] ?? '拓扑连接尚未完成',
    },
    {
      id: 'n07-residual',
      label: '双残差旁路（Input→Add1 与 Add1→Add2）就位',
      passed: exec.hasResidual1 && exec.hasResidual2,
      detail:
        exec.hasResidual1 && exec.hasResidual2
          ? '两条恒等残差旁路均已连通'
          : `残差1=${exec.hasResidual1 ? '已连' : '缺失'}，残差2=${exec.hasResidual2 ? '已连' : '缺失'}`,
    },
    {
      id: 'n07-equiv',
      label: '真实张量前向数值等价（Max |Δ| < 1e-5）',
      passed: numericalPassed,
      detail: Number.isFinite(exec.maxAbsDiff)
        ? `当前前向最大绝对误差 = ${exec.maxAbsDiff.toExponential(2)}`
        : '图尚未输出有效张量',
    },
    {
      id: 'n07-ablation',
      label: '完成 ResNet 残差消融对比观测（Ch10 p117）',
      passed: state.ablationChecked,
      detail: state.ablationChecked
        ? '已对比移除残差旁路后的深层表示退化数据'
        : '请点击「运行残差消融对比」观察有/无残差的深层差异',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? `Pre-LN Transformer Block 装配精确等价！（Max |Δ| = ${exec.maxAbsDiff.toExponential(2)} < 1e-5）`
      : `已完成 ${passedCount}/${checks.length} 项 Block 拼装与数值核验。`,
    checks,
    metrics: {
      maxAbsDiff: Number.isFinite(exec.maxAbsDiff) ? exec.maxAbsDiff : -1,
    },
  };
}

/* ============================================================================
 * N08: Mini-GPT Autoregressive Inference Lab
 * ============================================================================ */

export interface GreedyExperimentRecord {
  readonly temperature: number;
  readonly promptIds: readonly number[];
  readonly nextToken: string;
  readonly topProb: number;
  readonly entropy: number;
}

export interface HighTempExperimentRecord {
  readonly temperature: number;
  readonly topK: number;
  readonly topP: number;
  readonly promptIds: readonly number[];
  readonly nextToken: string;
  readonly keptCount: number;
  readonly entropy: number;
}

export interface N08State {
  readonly promptText: string;
  readonly generatedIds: readonly number[];
  readonly temperature: number;
  readonly topK: number;
  readonly topP: number;
  readonly seed: number;
  readonly inspectLayer: 0 | 1;
  readonly inspectHead: 0 | 1;
  readonly greedyRecord: GreedyExperimentRecord | null;
  readonly highTempRecord: HighTempExperimentRecord | null;
  readonly attributionChoice: string;
}

export const N08_DEFAULT_PROMPT = 'Transformer 通过 注意力 预测';

export function getN08AttributionOracle(
  promptIds: readonly number[],
  layer: 0 | 1,
  head: 0 | 1
): {
  readonly queryToken: string;
  readonly topToken: string;
  readonly topIndex: number;
  readonly topWeight: number;
  readonly weightsRow: readonly number[];
  readonly tokens: readonly string[];
} {
  const fwd = forwardMiniGpt(promptIds);
  const lastIdx = fwd.tokens.length - 1;
  const weightsRow = fwd.layerAttentions[layer][head][lastIdx];
  let bestIdx = 0;
  for (let j = 1; j < weightsRow.length; j += 1) {
    if (weightsRow[j] > weightsRow[bestIdx]) {
      bestIdx = j;
    }
  }
  return {
    queryToken: fwd.tokens[lastIdx],
    topToken: fwd.tokens[bestIdx],
    topIndex: bestIdx,
    topWeight: weightsRow[bestIdx],
    weightsRow,
    tokens: fwd.tokens,
  };
}

export function createN08InitialState(): N08State {
  const tok = tokenize(N08_DEFAULT_PROMPT);
  return {
    promptText: N08_DEFAULT_PROMPT,
    generatedIds: tok.tokenIds.slice(),
    temperature: 0.7,
    topK: 5,
    topP: 0.9,
    seed: 42,
    inspectLayer: 1,
    inspectHead: 0,
    greedyRecord: null,
    highTempRecord: null,
    attributionChoice: '',
  };
}

export function createN08ReferenceSolution(): N08State {
  const promptIds = tokenize(N08_DEFAULT_PROMPT).tokenIds;
  const greedyRun = generateNextToken(promptIds, {
    temperature: 0.0,
    topK: 5,
    topP: 0.9,
    rng: createRng(42),
  });
  const highTempRun = generateNextToken(promptIds, {
    temperature: 1.3,
    topK: 6,
    topP: 0.95,
    rng: createRng(42),
  });

  // Autoregressively generate 2 tokens using real forwardMiniGpt
  const seq = promptIds.slice();
  for (let i = 0; i < 2; i += 1) {
    const stepRes = generateNextToken(seq, {
      temperature: 0.0,
      rng: createRng(42 + i),
    });
    seq.push(stepRes.nextTokenId);
  }

  const oracle = getN08AttributionOracle(promptIds, 1, 0);

  return {
    promptText: N08_DEFAULT_PROMPT,
    generatedIds: seq,
    temperature: 1.3,
    topK: 6,
    topP: 0.95,
    seed: 42,
    inspectLayer: 1,
    inspectHead: 0,
    greedyRecord: {
      temperature: 0.0,
      promptIds,
      nextToken: greedyRun.nextToken,
      topProb: greedyRun.probs[greedyRun.nextTokenId],
      entropy: greedyRun.sample.entropy,
    },
    highTempRecord: {
      temperature: 1.3,
      topK: 6,
      topP: 0.95,
      promptIds,
      nextToken: highTempRun.nextToken,
      keptCount: highTempRun.sample.keptIndices.length,
      entropy: highTempRun.sample.entropy,
    },
    attributionChoice: oracle.topToken,
  };
}

export function gradeN08(state: N08State): GradeResult {
  const promptTok = tokenize(state.promptText);
  const promptIds = promptTok.tokenIds;

  // Verify greedy experiment against real forwardMiniGpt
  let greedyPassed = false;
  let greedyDetail = '请将 Temperature 调至 ≤ 0.05 并点击「运行低温贪心实验」';
  if (state.greedyRecord && state.greedyRecord.temperature <= 0.05) {
    const verifyGreedy = generateNextToken(state.greedyRecord.promptIds, { temperature: 0.0 });
    greedyPassed =
      state.greedyRecord.nextToken === verifyGreedy.nextToken &&
      state.greedyRecord.entropy === 0;
    greedyDetail = greedyPassed
      ? `实测通过：T=${state.greedyRecord.temperature.toFixed(2)} 贪心预测「${verifyGreedy.nextToken}」(熵=0.000 bit)`
      : '低温实验结果与真实引擎前向 Argmax 不一致，请重新运行';
  }

  // Verify high-temperature sampling experiment against real forwardMiniGpt
  let highTempPassed = false;
  let highTempDetail = '请将 Temperature 调至 ≥ 1.1 并点击「运行高温采样实验」';
  if (state.highTempRecord && state.highTempRecord.temperature >= 1.1) {
    const verifyHigh = generateNextToken(state.highTempRecord.promptIds, {
      temperature: state.highTempRecord.temperature,
      topK: state.highTempRecord.topK,
      topP: state.highTempRecord.topP,
      rng: createRng(state.seed),
    });
    highTempPassed =
      verifyHigh.sample.keptIndices.length >= 2 && verifyHigh.sample.entropy > 0.25;
    highTempDetail = highTempPassed
      ? `实测通过：T=${state.highTempRecord.temperature.toFixed(2)} 候选保留 ${verifyHigh.sample.keptIndices.length} 词，分布熵=${verifyHigh.sample.entropy.toFixed(3)} bit > 贪心熵`
      : '请适当调大 Top-K (≥3) 或 Top-P (≥0.8) 以观察高温多候选分布';
  }

  // Verify autoregressive generation length >= prompt + 2
  const generatedCount = Math.max(0, state.generatedIds.length - promptIds.length);
  const validIds = state.generatedIds.every(
    (id) => Number.isInteger(id) && id >= 0 && id < MINI_GPT_VOCAB.length
  );
  const genPassed = validIds && generatedCount >= 2;

  // Verify real attention attribution on current prompt + selected Layer/Head
  const oracle = getN08AttributionOracle(promptIds, state.inspectLayer, state.inspectHead);
  const attrPassed = state.attributionChoice === oracle.topToken;

  const checks: CheckItem[] = [
    {
      id: 'n08-greedy',
      label: '低温贪心实验（T ≤ 0.05 确定性 Argmax）',
      passed: greedyPassed,
      detail: greedyDetail,
    },
    {
      id: 'n08-hightemp',
      label: '高温核采样实验（T ≥ 1.1 熵增与候选展开）',
      passed: highTempPassed,
      detail: highTempDetail,
    },
    {
      id: 'n08-generate',
      label: '自回归连续生成 ≥ 2 个词元',
      passed: genPassed,
      detail: genPassed
        ? `已基于真实 2 层 2 头前向连续生成 ${generatedCount} 个后续 Token`
        : `当前仅生成 ${generatedCount} 个 Token，请点击「单步生成」至少 2 次`,
    },
    {
      id: 'n08-attr',
      label: `注意力归因：识别 Layer ${state.inspectLayer} Head ${state.inspectHead} 中「${oracle.queryToken}」峰值来源词`,
      passed: attrPassed,
      detail: attrPassed
        ? `正确！「${oracle.queryToken}」对「${oracle.topToken}」权重最高（${(oracle.topWeight * 100).toFixed(1)}%）`
        : `请观察下方 Layer ${state.inspectLayer} · Head ${state.inspectHead} 注意力弧线，选出权重最高的来源词元`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const passed = passedCount === checks.length;
  return {
    passed,
    score: Math.round((passedCount / checks.length) * 100),
    summary: passed
      ? 'Mini-GPT 真实自回归推理、温控采样对比与注意力归因全部通关！'
      : `已完成 ${passedCount}/${checks.length} 项大模型推理实验任务。`,
    checks,
    metrics: {
      generatedCount,
      topAttnToken: oracle.topToken,
    },
  };
}

/* ============================================================================
 * Unified Typed Dispatcher for Graded Neural Levels (N01..N08)
 * ============================================================================ */

export interface NeuralStateMap {
  readonly N01: N01State;
  readonly N02: N02State;
  readonly N03: N03State;
  readonly N04: N04State;
  readonly N05: N05State;
  readonly N06: N06State;
  readonly N07: N07State;
  readonly N08: N08State;
}

export function isGradedNeuralLevelId(id: string): id is GradedNeuralLevelId {
  return (
    id === 'N01' ||
    id === 'N02' ||
    id === 'N03' ||
    id === 'N04' ||
    id === 'N05' ||
    id === 'N06' ||
    id === 'N07' ||
    id === 'N08'
  );
}

export function createNeuralInitialState<K extends GradedNeuralLevelId>(
  lessonId: K
): NeuralStateMap[K] {
  switch (lessonId) {
    case 'N01':
      return createN01InitialState() as NeuralStateMap[K];
    case 'N02':
      return createN02InitialState() as NeuralStateMap[K];
    case 'N03':
      return createN03InitialState() as NeuralStateMap[K];
    case 'N04':
      return createN04InitialState() as NeuralStateMap[K];
    case 'N05':
      return createN05InitialState() as NeuralStateMap[K];
    case 'N06':
      return createN06InitialState() as NeuralStateMap[K];
    case 'N07':
      return createN07InitialState() as NeuralStateMap[K];
    case 'N08':
      return createN08InitialState() as NeuralStateMap[K];
  }
}

export function gradeNeuralLevel<K extends GradedNeuralLevelId>(
  lessonId: K,
  state: NeuralStateMap[K]
): GradeResult {
  switch (lessonId) {
    case 'N01':
      return gradeN01(state as N01State);
    case 'N02':
      return gradeN02(state as N02State);
    case 'N03':
      return gradeN03(state as N03State);
    case 'N04':
      return gradeN04(state as N04State);
    case 'N05':
      return gradeN05(state as N05State);
    case 'N06':
      return gradeN06(state as N06State);
    case 'N07':
      return gradeN07(state as N07State);
    case 'N08':
      return gradeN08(state as N08State);
  }
}
