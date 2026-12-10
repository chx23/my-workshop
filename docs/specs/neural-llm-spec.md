# 智能计算：神经网络与迷你 Transformer 引擎规格（`src/worlds/ai/`）

> **状态**：v3。引擎位于 `src/worlds/ai/engine/`（纯 TypeScript，不引用 React、three 或平台代码），关卡位于 `src/worlds/ai/levels/`。搜索部分（I01–I03）见 [ai-search.md](./ai-search.md)。所有神经网络、反向传播、自注意力与 Mini-GPT 计算必须在浏览器内用纯 TypeScript 真实执行，严禁外部 API 依赖或查表伪造推理结果。

---

## 1. 引擎模块边界与核心契约（`src/worlds/ai/engine/`）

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

### 1.5 `descent.ts`：一条直线的损失碗（N04 第 1 题）
- 用 `y = w·x + b` 拟合 `LINE_DATA` 的均方误差 `lineLoss(w, b)` 是一个二次碗，最低点 `BOWL_MIN = (2, 1)`，起点 `BOWL_START = (-1.5, 4)`。
- `descentStep(p, lr)` 走一步梯度下降，`descentTrail(lrs)` 按每一步的学习率生成整条轨迹。
- `stabilityLimit()` 由数据的二阶矩算出学习率上限（超过它步长会越跳越大），`diverges(lr)` 用实际迭代判断是否发散。

### 1.6 `projectEmbeddingsTo3D`（`miniTransformer.ts`，N05）
- 把 16 维词向量（去掉 3 个特殊词）投影到前三个主成分：确定性的幂迭代加降阶，每个轴缩放到最大绝对值为 1，并把绝对值最大的坐标定为正，保证每次结果相同。

---

## 2. 关卡与判题（`src/worlds/ai/levels/`）

每关由 `<ID>.runtime.ts`（状态、动作、草稿校验、判题、自动演示）和 `<ID>.level.tsx`（舞台场景 `scenes/<ID>Scene.tsx` 与底部面板 `ui/<ID>Panel.tsx`）组成。判题统一调用 `neuralLevels.ts` 中基于引擎的检查函数；草稿只保存玩家的操作和设置，载入时由引擎重放，不信任草稿里的结果字段。

| 关卡 | 玩家做什么 | 舞台上的 3D 现象 | 判题依据 |
|---|---|---|---|
| `N01` 神经元 | 调 `w₁, w₂, b` 让一个神经元分别实现 AND、OR、NAND，再试 XOR | 4 个输入点立在地板上，神经元的输出是一块倾斜的平面，分界线是平面与阈值的交线；XOR 时找不到一块平面同时分开 | 引擎逐行计算真值表，三个门都 4/4；XOR 由引擎穷举权重网格，证明单个神经元最多分对 3 个点，玩家要跑过这次穷举并答对这个数 |
| `N02` 激活函数 | 拖动探针，比较阶跃、Sigmoid、Tanh、ReLU 的值和导数，回答三道辨析题 | 2×2 的发光曲线墙，每块面板上函数与导数两条光带，探针处的读数随拖动变化 | 探针要拖到饱和区（`|x| ≥ 4.5`）；三道题的正确集合由引擎计算各函数的值和导数得出，不写死答案 |
| `N03` 多层网络解 XOR | 连好 6 条输入→隐藏边，给两个隐藏神经元和输出神经元选逻辑角色 | 网络在左，右边是网络输出的 3D 曲面，随连线与角色变化从平面弯成能分开 XOR 的形状 | 用所选权重做真实前向计算，XOR 4/4 且损失 `< 0.05` |
| `N04` 梯度下降（重点关） | 第 1 题调学习率让小球在 12 步内滚到碗底，并亲眼看一次学习率过大时小球飞出；第 2 题选学习率训练真实的 XOR 网络 | 小球在损失碗上一步一跳，学习率决定步长，过大时来回越跳越高、飞出（珊瑚色）；第 2 题是损失曲线光带与训练后的输出曲面 | 轨迹由 `descentTrail` 重放，终点损失 `< 0.05`，且记录过一次 `diverges` 为真的学习率；网络由真实自动微分训练，在步数预算内损失低于目标且 4/4 |
| `N05` 词向量（拓展） | 第 1 题点星星找近义词；第 2 题打开位置编码，比较同一个词放在两个位置时向量的差别 | 64 个词按 PCA 投影成 3D 星空，按类别着色，选中的星向余弦最近的 3 颗连金线；位置编码把同一个词分成两颗星 | 余弦相似度由引擎计算，答案必须是候选中余弦最高的词；位置编码题检查确实比较过且余弦小于 1 |
| `N06` 自注意力（拓展） | 选查询词看光束，打开因果遮罩，切换两个头，回答代词指谁 | 词是一排发光球，查询词向每个词射出弧形光束，粗细就是注意力权重；后面是整张注意力矩阵的柱状地毯，遮罩后右上角塌平 | `upperTriangleAttentionSum` 为 0；指代头与所指的词由引擎的注意力权重最大值判定 |
| `N07` Transformer 层（拓展） | 接上缺的连线、拆掉多余的捷径，再点“叠 6 层比一比” | 8 块板叠成一座塔，主干是竖直光线，两条残差旁路从侧面绕过（金色）；右边柱子比较有无残差时输出与输入的余弦相似度 | 按玩家连线真实执行这一层，与引擎参考层逐位比较，最大误差 `< 1e-5` 且包含两条残差；对比实验需运行过 |
| `N08` 迷你 GPT（重点关，拓展） | 调温度、Top-K、Top-P 逐词生成：温度 0 和高温（≥ 1.1）各生成一次，共至少两个词；第 2 题选层和头，指出最后一个提示词最关注的词 | 提示词的球穿过两层 Transformer 板升起，顶上一排柱子是下一个词的概率（被 Top-K/Top-P 剪掉的变灰），生成的词以粉色球接到句尾；第 2 题在所选层内画出注意力光束 | 贪心与高温记录由引擎在生成时写入（草稿重放每一次生成和清除来重建）；归因答案由 `getN08AttributionOracle` 计算 |

自由沙盒 `S-NEURAL`：两个页签。“训练小网络”可选数据（异或或内外两圈）、隐藏层神经元个数、激活函数和学习率，用真实自动微分分段训练，舞台显示输出曲面和损失曲线；“迷你 GPT 采样”复用 N08 的状态、场景和控件。训练过一次或生成过一个词即算完成，没有自动演示。
