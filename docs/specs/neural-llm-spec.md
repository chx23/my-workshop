# 智能计算主线数学与 Mini-Transformer 引擎规格（`src/neural/`）

> **状态**：Stage 0 冻结契约。所有神经网络、反向传播、自注意力与 Mini-GPT 计算必须在浏览器内用纯 TypeScript 真实执行，严禁外部 API 依赖或查表伪造推理结果。

---

## 1. 引擎模块边界与核心契约（`src/neural/engine/`）

### 1.1 `tensor.ts` — 基础张量、编码与确定性采样
- 确定性伪随机数：`createRng(seed: number): () => number`（Mulberry32），确保全部初始化与采样可复现。
- 向量与矩阵运算：`dot`, `matvec`, `matmul`, `transpose`, `addVec`, `scaleVec`, `cosineSimilarity`。
- 数学归一化与激活：
  - `softmax(logits: readonly number[], temperature = 1.0): number[]`（必须先减去 `max(logits)` 保证数值稳定，每行和误差 `< 1e-6`）。
  - `layerNorm(x: readonly number[], gamma?: readonly number[], beta?: readonly number[], eps = 1e-5): number[]`。
  - 激活函数及其解析导数：`step`, `sigmoid` / `sigmoidDeriv`, `tanh` / `tanhDeriv`, `relu` / `reluDeriv`。
- 正弦位置编码：`sinusoidalPositionalEncoding(pos: number, dModel: number): number[]`（偶数维 `sin(pos / 10000^(2i/d))`，奇数维 `cos(pos / 10000^(2i/d))`）。
- 采样器：`sampleFromLogits(logits, { temperature, topK, topP, rng })`：
  - `temperature <= 0.05` 时退化为确定性 Argmax 贪心选择；
  - 否则先按 `temperature` 缩放 → Top-K 截断 → Top-P 核采样过滤 → 重归一化 → 依 `rng()` 抽样，并返回完整过滤后概率分布供柱状图展示。

### 1.2 `autograd.ts` — 真实计算图与反向传播
- `Value` 标量节点（`id`, `label`, `data`, `grad`, `op`, `parents`）及拓扑排序 `backward()`。
- 支持算子：`add`, `sub`, `mul`, `neg`, `pow`, `exp`, `log`, `relu`, `sigmoid`, `tanh`。
- 必须提供 `finiteDiffCheck` 工具并在 `tests/unit/neural.test.ts` 中对全部算子与小型 MLP 做**有限差分数值梯度检验**（中心差分 `h = 1e-5`，要求 `|analytic - numeric| < 1e-4`）。
- 暴露单步前向/反向快照（每条连边的权重值 `w` 与梯度 `∂L/∂w`），驱动 N04 反向传播回流动画。

### 1.3 `attention.ts` — Scaled Dot-Product 与 Multi-Head Self-Attention
- 单头计算公式：
  $$\text{Attn}(Q, K, V) = \text{softmax}\!\left(\frac{Q K^\top}{\sqrt{d_k}} + M_{\text{causal}}\right) V$$
- 当 `causalMask === true` 时，所有 `j > i` 的位置加上 `-Infinity`，使得 Softmax 后上三角注意力权重严格等于 `0`。
- 返回完整中间快照：`Q`, `K`, `V`, `rawScores`, `scaledScores`, `maskedScores`, `weights`（每头 `T×T` 矩阵）, `headOutputs`, `output`，直接供 N06 注意力弧线与热力图可视化。

### 1.4 `miniTransformer.ts` — 纯前端 2 层 2 头 Mini-GPT
- **固定超参数**：
  - `nLayers = 2`
  - `nHeads = 2`
  - `dModel = 16`（每头 `dHead = 8`）
  - `dFF = 32`
  - `maxSeqLen = 16`
  - `vocabSize ≈ 64`（精选 CS 与 AI 双语教学词表，含 `<BOS>`, `<EOS>`, `<PAD>` 及 `CPU`, `ALU`, `NAND`, `内存`, `栈`, `递归`, `编译器`, `神经元`, `梯度`, `注意力`, `Transformer`, `是`, `计算`, `通过`, `预测`, `下一个`, `Token` 等词元）。
- **前向计算流程（100% 真实矩阵运算）**：
  1. `h_0[t] = tokenEmbedding[tokenId] + posEncoding[t]`
  2. 对 `layer ∈ {0, 1}` 执行 Pre-LN Transformer Block：
     - `a = MultiHeadCausalAttention(LayerNorm(h))`
     - `h = h + a`（残差连接 1）
     - `f = FFN(LayerNorm(h)) = W2 · ReLU(W1 · x + b1) + b2`
     - `h = h + f`（残差连接 2）
  3. `h_final = LayerNorm(h)`
  4. `logits[t] = h_final[t] · W_lm + b_lm`
- **权重策略**：参数矩阵为静态可解释的教学权重（由确定性构造或离线脚本训练固化为纯 TS 常量数组，无外部网络请求），保证对内置 CS/AI 教学提示前缀能真实前向推导出合理、语义连贯的 Top 候选词与可解释注意力模式。
- 返回完整遥测对象：`tokens`, `logits`, `probs`, `layerAttentions[layer][head][T][T]`, `nextTokenId`。

---

## 2. 智能计算 8 关课程与判题标准（`src/neural/levels.ts`）

| 关卡 | 名称 | 核心交互 | 真实判题标准 |
|---|---|---|---|
| `N01` | M-P 神经元与逻辑门 | 调节 $w_1, w_2, b$ + 实时 2D 决策直线 + XOR 不可分实验 | 分别调参通过 `AND`、`OR`、`NAND` 全部 4 组真值表（并记录 XOR 不可分验证） |
| `N02` | 激活函数实验室 | Step / Sigmoid / Tanh / ReLU 值与导数曲线同屏对照 | 完成梯度饱和/非线性识别交互验证题 |
| `N03` | MLP 攻克 XOR | React Flow 网络连线 + 隐藏层参数调节/微调 | 真实前向计算下 4 组 XOR 分类 4/4 全对且 MSE Loss `< 0.05` |
| `N04` | 反向传播与梯度下降 | 计算图 `∂L/∂w` 实时可视化 + 学习率与训练步进 | 通过真实 Autograd 梯度下降在步数预算内收敛至目标 Loss 以下 |
| `N05` | Token、Embedding 与位置编码 | 分词、向量热力图、2D 投影、余弦相似度与位置编码开关 | 准确完成语义近邻匹配与位置编码区分任务 |
| `N06` | Self-Attention 自注意力工坊 | `Q·K^T/√d_k → Mask → Softmax → ×V` 流 + 注意力连线弧 | 验证 Causal Mask 上三角清零与代词/主语高权重头识别 |
| `N07` | Transformer Block 拼装 | 装配 `LN → MHA → Residual → LN → FFN → Residual` | 拓扑连接完整合法 + 与参考 Block 真实前向数值误差 `< 1e-5` |
| `N08` | Mini-GPT 自回归推理实验室 | 真实 2 层 2 头前向 + Temperature/Top-K/Top-P + 逐层注意力 | 完成低温贪心 vs 高温采样对比及注意力归因实验 |

另设自由沙盒 `S-NEURAL`：允许自由输入提示语、切换参数与层/头热力图探索。
