# CS Workshop（`my-workshop/`）双主线交互式计算与智能工坊 — 实施计划

> **项目目录**：`/Users/chenhongxuan/Downloads/计算机科学基础/my-workshop/`（独立 Git 仓库，不修改 `logic-workshop/`）  
> **课程依据**：清华大学《计算机科学基础》（10240022-90，2026 Fall）全册课件（Ch1 数据表示、Ch2 机器运作、Ch4 算法、Ch5 编程语言与编译、Ch10 人工智能与深度学习）与 `logic-workshop` 试玩复盘报告。  
> **执行模式**：本计划获批后，将严格按 **Stage 0（地基与契约冻结）→ Wave 1（三轨并行 + 独立只读核验）→ Wave 2（编译器集成 + 视觉打磨 + 真浏览器 E2E 终验）** 的 Swarm 协作模式开发。

---

## 0. 四要素一页速览（人看得懂的方案对齐）

1. **交互变化（用户能看到、玩到什么）**：
   - 打开 `my-workshop/` 进入统一双主线平台首页，可在 **计算系统主线（3 层递进：14 关真门级里程碑 → 6 关 CS-RISC-16 扩展 CPU 与汇编 → 6 关 Mini-C 四段可视化编译器）** 与 **智能计算主线（8 关：M-P 神经元造逻辑门 → 激活函数 → MLP 攻克 XOR → 反向传播梯度流 → Token/Embedding → QKV 自注意力 → Transformer Block 拼装 → Mini-GPT 自回归推理实验室）** 之间无缝切换，共 **34 个高密度交互关卡 + 4 个自由沙盒**。
   - 顶栏支持一键切换 **「渐进闯关模式」/「演示与复习全解锁模式（全关直达 + 一键载入参考解）」**，以及 **「学术白昼纸墨风」/「工程深色暗室风」** 双主题。
   - 门级阶段落地试玩报告全部 P1 改进（Carry vs 有符号溢出 `V` 标志、课程 Appendix C / 课件第 17 页对照卡、Worker 故障与重试提示、持续位宽与未连接端口诊断）；扩展 CPU 与编译器配有实时总线脉冲、调用栈帧视图与 `16×16` MMIO 像素屏/终端；AI 主线配有实时 2D 决策边界、梯度回传动画、Token 注意力连线弧与 Temperature/Top-K 概率采样分布。
2. **大白话思路与影响面**：
   - 复用并模块化重组 `logic-workshop/` 经验证的门级仿真内核（DigitalJS + 编译型网表求值器 + Web Worker），拆出零重叠的 4 个核心领域目录（`platform` / `computing/logic` / `computing/risc` / `computing/compiler` / `neural`），让 Swarm 多名作者可在独立 `share` 工作区并行开发而不互相踩文件。
   - 所有物理与数学计算全部在浏览器本地真实执行（门级网表、周期精确 CS-RISC、真实递归下降 Mini-C 编译器、纯 TypeScript 标量/矩阵微积分与微型因果 Transformer 前向推理），绝不用静态脚本或硬编码结果冒充仿真。
   - 在 `my-workshop/` 内建立独立 Git 仓库与三端统一（Claude / Codex / Antigravity）的治理和交接文档体系（`AGENTS.md` + 薄指针、`DESIGN.md`、`REVIEW.md`、≤35 行证据化 `docs/HANDOFF.md`、`docs/BOARD.md` 与 `scripts/repo-hygiene.mjs` 自动门禁）。
3. **边界取舍与明确不做项**：
   - **做**：门级 14 关核心里程碑、CS-RISC-16 微架构引擎与 24 条指令、Mini-C 编译器（含函数/递归/局部栈帧/值与引用传递/`out`/`pixel`）、NN→Mini-GPT 8 关真实张量实验与自由沙盒、双主题与双解锁模式、JSON 存档导入导出、多 Agent 交接治理。
   - **明确不做（v1 范围外）**：不引入后端服务器或外部 LLM API 依赖；不在 v1 把扩展 16 位 CS-RISC 全部展开为数万门级 DigitalJS 电路（而是由底层 14 关负责真门级、CS-RISC 负责周期精确微架构）；不在 v1 纳入 OS 调度/文件系统/图灵机独立模块（已在顶层架构保留可扩展 Track 接口）；不改动原始 `logic-workshop/` 目录内任何文件。
4. **验收标准**：
   - 全部 34 关参考解通过真实数学/引擎判题（零 Mock 替代主链路）；
   - `npm run check:hygiene`、`npm test`（Vitest 全量单测与等价测试）、`npm run build`（TS 严格编译 + Vite 生产构建）、`npm run test:e2e`（Playwright 真浏览器跨双主线、双主题、演示模式与关键场景截图验收）全部通过；
   - `docs/HANDOFF.md`、`docs/BOARD.md`、`docs/antigravity/` 齐备且零死链。

---

## User Review Required

> [!IMPORTANT]
> 请重点确认以下 3 项关键设计契约（批准后将在 Stage 0 冻结为不可破坏的 Swarm 基线）：
> 1. **CS-RISC-16 架构选型**：16 位数据与地址宽度（统一冯·诺依曼 1024 字内存空间：`0x000–0x1FF` 代码区、`0x200–0x2DF` 数据区、`0x2E0–0x37F` 向下生长栈区、`0x380–0x3FF` MMIO 外设含控制台与 `8×8` / `16×16` 像素屏），8 个通用寄存器 `R0–R7` + 专用 `SP`/`FP`/`PC`/`IR`/`FLAGS(Z,C,N,V)`，24 条指令。
> 2. **Mini-GPT 本地权重策略**：N8 实验室采用纯前端确定性微型因果 Transformer（2 层、2 注意力头、$d_{\text{model}}=16$、精选约 64 词中英双语 CS 教学词表），权重通过独立离线/构建期脚本或确定性教学训练生成并固化为静态 TypeScript 参数表，确保 100% 真实矩阵前向计算、零外部网络依赖且每步概率/注意力均有清晰教学可解释性。
> 3. **Swarm 启用方式**：本计划批准后，将在您的授权下启动原生 Swarm 按分波次编排开发，并在每个 Wave 合入主干后向您汇报实测证据。

---

## 1. 系统总架构与目录边界

为确保 Swarm 多作者**文件所有权零重叠**且长期可维护，`my-workshop/` 采用严格的**平台壳层 + 双主线隔离域**分层架构（`scripts/repo-hygiene.mjs` 通过静态导入检查强制阻断非法跨界依赖）：

```mermaid
flowchart TD
    Shell["src/platform/\n统一壳层 · 主题 · 双解锁 · 存档 · 路由"]
    subgraph Track1["主线一：计算系统（src/computing/）"]
        Logic["logic/\nDigitalJS + 编译网表 + Worker\n14 关真门级里程碑"]
        RISC["risc/\nCS-RISC-16 周期精确引擎\n汇编器 + 数据通路 + MMIO + 6 关"]
        Compiler["compiler/\nMini-C 四段编译流水线\nLexer→Parser/AST→CodeGen + 6 关"]
    end
    subgraph Track2["主线二：智能计算（src/neural/）"]
        Tensor["engine/\n纯 TS 张量 · Autograd · Mini-Transformer"]
        NNLab["labs/\nM-P → MLP → Backprop → Attention → Mini-GPT\n8 关 + 自由沙盒"]
    end
    Shell --> Logic
    Shell --> RISC
    Shell --> Compiler
    Shell --> NNLab
    Compiler --> RISC
    NNLab --> Tensor
```

### 目录结构与文件所有权清单

```text
my-workshop/
├── AGENTS.md                        # 唯一跨工具规则路由地图（≤150行，Claude/Codex/AGY共用）
├── CLAUDE.md                        # 薄指针 → AGENTS.md
├── GEMINI.md                        # 薄指针 → AGENTS.md
├── DESIGN.md                        # 视觉与组件唯一真相源（白昼/深色 Token、双主线色板、动效规范）
├── REVIEW.md                        # 五维独立对抗审查与防假通过清单
├── README.md                        # 运行、教学映射与验证说明
├── package.json                     # React 19 + TS 5.9 + Vite + React Flow + DigitalJS + Vitest + Playwright
├── vite.config.ts                   # 含 digitaljs/@joint/core 别名、Vitest 内联与相对 base
├── tsconfig.json                    # strict: true
├── playwright.config.ts             # 跨平台 Chromium 验收配置
├── index.html
├── scripts/
│   └── repo-hygiene.mjs             # 确定性门禁：文档行数、死链、架构边界导入、受保护契约校验
├── docs/
│   ├── HANDOFF.md                   # 活跃交接文档（严格 ≤35 行，仅最新一节，数字只认证据）
│   ├── BOARD.md                     # 多 Agent / 多会话协作看板（轨名、分支、文件白名单、基线 SHA）
│   ├── archive/
│   │   └── HANDOFF_HISTORY.md       # 历史交接滚动归档
│   ├── specs/
│   │   ├── platform-contracts.md    # 平台与存档契约规格
│   │   ├── cs-risc-isa.md           # CS-RISC-16 完整指令集与内存映射规格
│   │   ├── mini-c-spec.md           # Mini-C 语法、ABI 与调用约定规格
│   │   └── neural-llm-spec.md       # 张量/反向传播与 Mini-Transformer 数学规格
│   └── antigravity/
│       └── implementation_plan.md   # 已批准计划的仓库持久化副本
├── src/
│   ├── main.tsx
│   ├── App.tsx                      # 顶层路由壳（首页总览 / 计算系统工作台 / 智能计算工作台）
│   ├── platform/                    # [Stage 0 冻结共享契约与壳层]
│   │   ├── contracts.ts             # TrackId, LessonMeta, UnlockMode, ThemeMode, UnifiedWorkspace
│   │   ├── storage.ts               # 统一版本化存档（v1）、导出/导入事务与校验
│   │   ├── theme.css                # 依据 DESIGN.md 的 CSS 变量（Light / Dark + 双主线语义色）
│   │   ├── components/              # TopBar, TrackHome, CourseContrastCard, ModeToggle, HintDrawer
│   │   └── catalog.ts               # 全局 34 关 + 4 沙盒统一注册表
│   ├── computing/
│   │   ├── logic/                   # [Wave 1: author-logic 独占]
│   │   │   ├── engine/              # 从 logic-workshop 迁移并升级：contracts, model, netlist, components,
│   │   │   │                        # simulator, combinationalEvaluator, sequentialEvaluator, worker, workerClient
│   │   │   ├── levels/              # 14 关核心里程碑规格、独立数学 Oracle、参考电路与教学组件库
│   │   │   └── ui/                  # LogicWorkbench, CircuitNode, WireEdge, DiagnosticsPanel(P1),
│   │   │                            # TimingWaveform, CarryOverflowCard(P1)
│   │   ├── risc/                    # [Wave 1: author-cpu 独占]
│   │   │   ├── isa.ts               # CS-RISC-16 24 指令编码/解码、内存映射、FLAGS(Z,C,N,V) 规则
│   │   │   ├── machine.ts           # 周期精确微架构状态机（Fetch/Decode/Execute + 信号轨迹 + Call Stack 追踪）
│   │   │   ├── assembler.ts         # 两遍汇编器（标签、伪指令 .data/.word、行号诊断、反汇编）
│   │   │   ├── levels.ts            # 6 关架构/汇编任务、独立数学期望与参考程序
│   │   │   └── ui/                  # RiscWorkbench, DatapathDiagram(实时总线动画), MemoryAndStackPanel,
│   │   │                            # MmioScreenPanel(终端 + 16×16 像素屏), AppendixCContrastCard
│   │   └── compiler/                # [Wave 2: author-compiler 独占]
│   │       ├── lexer.ts             # 词法分析器（带行列 Span 的 Token 流）
│   │       ├── parser.ts            # 递归下降语法分析器（完整 AST，带 Span 与语法错误恢复提示）
│   │       ├── codegen.ts           # CS-RISC-16 代码生成器（栈帧 ABI、局部变量、数组、ref 引用传递、out/pixel）
│   │       ├── pipeline.ts          # 端到端编译管线 + 源码行 ↔ Token ↔ AST ↔ 汇编地址双向映射索引
│   │       ├── levels.ts            # 6 关编译与高级语言任务 + 示例程序库（含值/引用传递、递归、排序、像素绘图）
│   │       └── ui/                  # CompilerWorkbench, TokenStripView, InteractiveAstView,
│   │                                # LinkedAssemblyView, LiveCallStackView
│   └── neural/                      # [Wave 1: author-neural 独占]
│       ├── engine/
│       │   ├── tensor.ts            # 确定性矩阵/向量运算、Softmax、LayerNorm、余弦相似度、采样器(Temp/Top-K/Top-P)
│       │   ├── autograd.ts          # 轻量计算图与真实反向传播引擎（MLP/神经元训练 + 每条边 ∂L/∂w 暴露）
│       │   ├── attention.ts         # QKV 投影、Scaled Dot-Product、Causal Mask、Multi-Head 计算与中间态快照
│       │   ├── miniTransformer.ts   # 2层2头 d=16 因果 Transformer 前向引擎 + 静态可解释教学权重与 64 词双语词表
│       │   └── datasets.ts          # AND/OR/NOT/XOR/Circle 数据集与自注意力教学语料
│       ├── levels.ts                # 8 关递进挑战（N1–N8）与独立数学/拓扑/收敛判题器 + 自由沙盒预设
│       └── ui/                      # NeuralWorkbench, NeuronWiringCanvas(React Flow), DecisionBoundaryPlot,
│                                    # BackpropGraphView, EmbeddingSpaceView, AttentionArcHeatmap,
│                                    # TransformerBlockBuilder, MiniGptPlayground
└── tests/
    ├── unit/                        # 按域隔离：platform.test.ts, logic.test.ts, risc.test.ts,
    │                                # compiler.test.ts, neural.test.ts
    └── e2e/                         # Playwright 端到端验收：workshop-smoke.spec.ts, computing.spec.ts, neural.spec.ts
```

---

## 2. 核心板块详细技术设计

### 2.1 板块一 A：精炼真门级里程碑（`src/computing/logic/`，14 关）

复用 `logic-workshop/` 的 DigitalJS + 编译型网表求值器 + Web Worker 双路径等价验证体系，将原 56 关凝练为 **14 关高密度核心里程碑**，并完整落地试玩报告中的所有 P1 改进：

| 关卡 | 名称 | 课程映射 | 核心任务与升级点 |
|---|---|---|---|
| **L01** | 万能与非门（NAND → NOT） | Ch1 p10–15 | 用 NAND 构造 NOT，掌握封装与组件复用机制 |
| **L02** | 布尔完备（AND / OR / XOR） | Ch1 p10–15 | 德摩根律与多输出组合，建立逻辑门抽象 |
| **L03** | 多路选择器（1 位与 4 位 MUX） | Ch1 / Ch2 | 引入总线 `SPLIT/JOIN`（标注 `b0` 最低位与实例位号） |
| **L04** | 全加器与 4 位串行加法 | Ch1 p10–14 | 从半加器/全加器封装出 4 位加法器 |
| **L05** | 补码减法与 **Carry vs 有符号溢出 V** | Ch1 p42–44 | **P1 升级**：实现 `A + ¬B + 1`，同步输出 `Carry` 与有符号溢出 `V = (A3=B3') ∧ (Sum3≠A3)`，配 **无符号/补码对照卡**（验证 `127+1`、`−1+1` 差异） |
| **L06** | 触发器、同步复位与使能寄存器 | Ch1 p16–17 | DFF 上升沿采样与 `rst` 优先；**P1 升级**：内置「课件 p17 反馈锁存 vs 统一时钟 DFF」对比图 |
| **L07** | 8 位寄存器与 4 位可逆计数器 | Ch1 / Ch2 | 并行状态位复用 + 模 16 回绕反馈 |
| **L08** | 两级流水与同沿旧值规则 | Ch2 | 直观演示「先采样旧值，再同时更新」与波形回放 |
| **L09** | 4 格可寻址存储器（RAM 原理） | Ch1 p19–22 | 地址译码 + 独立写使能 + 组合读取；**P1 升级**：持久化位宽拒绝与未连接端口诊断列表 |
| **L10** | 8 位全能 ALU（含 `Z / C / N / V`） | Ch2 p34 | 升级支持 `ADD / SUB / AND / XOR` + 完整 4 标志位（`Z, C, N, V`） |
| **L11** | 程序计数器与取指电路（PC + ROM + IR） | Ch2 p50,56 | 同沿 IR 捕获旧 PC 指令 + PC 递增/跳转；**P1 升级**：标注「字寻址 `PC+1` vs Appendix C 字节寻址 `PC+2`」对照 |
| **L12** | 三阶段时序与指令控制器（CU） | Ch2 p56 | Fetch(0) → Decode(1) → Execute(2) 状态机与控制信号译码 |
| **L13** | 门级 8 位基础 CPU | Ch2 全章 | 组装完整可运行的真门级 8 位 CPU，验证程序运行并观察 `PC/IR/Phase/A/B/Z/Memory/Out` |
| **L14** | 门级 CPU 汇编初体验 | Ch2 / Ch5 | 在真门级 CPU 上跑通循环与内存操作，体会 2 寄存器 + 10 指令的局限，自然引出升级版 CS-RISC-16！ |

**同步落地的试玩报告 P1/P2 工程升级**：
- **Worker 状态与故障恢复**：明确区分 `idle / loading / compiling / judging / error`，Worker 加载或执行异常时显示可读原因与一键重试，严禁静默卡死或伪造通关证明。
- **持久化位宽与断线诊断面板**：记录最近被拒绝的位宽不匹配连接（明确列出源/目标位宽），列出当前电路全部悬空输入端口并支持点击高亮定位。
- **实例别名与自动布局/局部缩放**：支持给同一组件多个实例标注别名（如 `REG[0]..REG[7]`），提供一键 ELK 自动整理与“聚焦选中区域”缩放按钮。

---

### 2.2 板块一 B：CS-RISC-16 扩展 CPU 与汇编工坊（`src/computing/risc/`，6 关 + 自由沙盒）

为彻底突破原 8 位双寄存器 CPU 的局限，同时保持极高教学透明度，设计 **CS-RISC-16**（16 位字长、统一冯·诺依曼地址空间的周期精确微架构教学机）：

#### 寄存器与状态定义
- **通用寄存器**：`R0` – `R7`（8 个 16 位通用寄存器，支持无符号 `0..65535` 与有符号补码 `-32768..32767` 双视图切换）
- **专用寄存器**：`SP`（栈指针，初始 `0x37F`，向低地址增长）、`FP`（帧指针，支撑局部栈帧与递归）、`PC`（程序计数器）、`IR`（当前指令字）
- **标志寄存器 `FLAGS`**：`Z`（零）、`C`（无符号进位/借位）、`N`（负数，最高位 bit15）、`V`（有符号溢出）
- **微阶段 `PHASE`**：`FETCH → DECODE → EXECUTE`（3 拍完整动画，可按“微拍单步 / 指令单步 / 连续运行 / 断点调试”控制）

#### 统一冯·诺依曼内存空间（1024 × 16-bit 字，`0x000–0x3FF`）
| 地址范围 | 区域 | 用途 |
|---|---|---|
| `0x000 – 0x1FF` | 代码区（Code） | 存放指令机器字（支持程序自检/冯·诺依曼统一展示） |
| `0x200 – 0x2DF` | 静态/数组数据区（Data） | 全局变量、数组、字符串常量 |
| `0x2E0 – 0x37F` | 硬件栈区（Stack） | `SP` 从 `0x37F` 向下生长，保存返回地址、`FP` 与局部变量 |
| `0x380` | MMIO 终端输出口 | 写入整数或字符即刻追加到控制台输出流 |
| `0x381` | MMIO 输入缓冲口 | 供测试场景/用户提供运行时输入 |
| `0x390 – 0x3CF` | MMIO `8×8` 彩色像素显存（64 字，低 4 位为 16 色调色板；或通过 `0x390..0x3FF` 映射） | 写入即刻点亮画板像素，直观看见内存映射 I/O（对应习题第 20 题！） |

> 注：为保证 `16×16` 像素画板也能直接映射而不挤占栈空间，将统一地址空间设为 **2048 字（`0x000–0x7FF`，11 位地址）** 更从容：`0x000–0x3FF` 代码（1024 字）、`0x400–0x57F` 数据（384 字）、`0x580–0x6FF` 栈（384 字，初值 `0x6FF`）、`0x700–0x7FF` MMIO（`0x700` 控制台数值输出、`0x701` 控制台字符输出、`0x702` 输入、`0x710–0x7FF` 可放 `12×12` 或扩大至 `0x700–0x8FF` 完整 `16×16` = 256 字显存！）。在 `docs/specs/cs-risc-isa.md` 冻结时统一采用 **4096 字（12 位地址 `0x000–0xFFF`）**：
> - `0x000–0x5FF`：代码区（1536 字）
> - `0x600–0x9FF`：静态数据与数组区（1024 字）
> - `0xA00–0xDFF`：运行时栈区（1024 字，`SP` 初值 `0xDFF`）
> - `0xE00`：MMIO 数值输出端口；`0xE01`：MMIO ASCII 字符输出端口；`0xE02`：MMIO 输入端口
> - `0xF00–0xFFF`：MMIO `16×16` 像素显存（恰好 256 字，地址 `0xF00 + y*16 + x`！）— 极其整洁！

#### 24 条正交指令集（双字扩展立即数或 32 位定长指令字）
为避免 16 位窄编码在表达 12 位地址 + 3 位寄存器 + 5 位操作码时的局促，每条 CS-RISC-16 指令在语义上表示为结构化微指令字（同时生成紧凑 32 位十六进制机器码 `[op:6 | rd:4 | rs1:4 | rs2:4 | flags/mode:2 | imm12:12]`，每条指令占 1 个指令槽，代码展示清晰无歧义）：

| 类别 | 指令助记符 | 语义 |
|---|---|---|
| 数据传送 | `NOP`, `MOVI Rd, imm`, `MOV Rd, Rs` | 空操作 / 立即数装载（支持 16 位有符号常量） / 寄存器复制 |
| 访存与间接寻址 | `LD Rd, [addr]`, `ST Rs, [addr]`, `LDR Rd, [Rs + off]`, `STR Rs, [Rd + off]` | 直接访存 + 基址偏移间接寻址（数组、栈帧局部变量、引用传递的核心！） |
| 算术运算 | `ADD Rd, Ra, Rb`, `SUB Rd, Ra, Rb`, `MUL Rd, Ra, Rb`, `DIV Rd, Ra, Rb` | 三地址算术并更新 `Z/C/N/V`（除零触发可诊断 `FAULT`） |
| 位运算 | `AND Rd, Ra, Rb`, `OR Rd, Ra, Rb`, `XOR Rd, Ra, Rb`, `NOT Rd, Ra` | 掩码提取、置位、翻转（直接呼应课件习题） |
| 移位与循环 | `SHL Rd, Ra, n`, `SHR Rd, Ra, n`, `SAR Rd, Ra, n`, `ROR Rd, Ra, n` | 逻辑左/右移、算术右移、循环右移（直接对应考试真题！） |
| 比较与分支 | `CMP Ra, Rb`, `JMP label`, `JZ`, `JNZ`, `JL`, `JGE` | 完整无符号/有符号比较跳转（`JL` 按 `N ≠ V` 判定有符号小于！） |
| 栈与子程序 | `PUSH Rs`, `POP Rd`, `CALL label`, `RET` | 硬件栈操作与子程序调用返回（支持任意深度递归，设安全栈底/预算保护） |
| 系统与输出 | `OUT Rs`, `HLT` | 快捷输出（等价写 `0xE00`）与正常停机 |

#### CS-RISC 6 关递进任务
- **R01：位运算掩码与移位循环** — 提取低 4 位、算术右移与循环右移（直接验证课程真题）。
- **R02：有符号比较与溢出陷阱** — 区分 `CMP` 后的 `C` 与 `V`，用 `JL/JGE` 正确求有符号数组最大值。
- **R03：间接寻址与数组遍历** — 使用 `LDR/STR` 计算动态长度数组之和，告别原 8 位机只能手写静态地址的痛苦。
- **R04：硬件栈与子程序调用** — 用 `CALL/RET/PUSH/POP` 封装复用函数并观察 `SP` 与栈内存变化。
- **R05：递归函数（栈帧初探）** — 汇编实现递归阶乘/斐波那契，在右侧实时观看栈帧压栈与弹栈。
- **R06：内存映射 I/O（MMIO 像素绘图）** — 向 `0xF00–0xFFF` 显存写入图案，理解设备端口如何映射到统一内存空间。

---

### 2.3 板块二：Mini-C 四段可视化编译器（`src/computing/compiler/`，6 关 + 自由沙盒）

对应课件第 4、5 章，实现真正可运行、无黑箱的 **Mini-C → CS-RISC-16** 编译流水线：

#### Mini-C 语言子集（精炼而完整）
```c
// 支持全局变量、函数、递归、局部数组、值传递与引用传递（& / ref）
int swap_by_ref(ref int a, ref int b) {
    int t = a;
    a = b;
    b = t;
    return 0;
}

int fact(int n) {
    if (n <= 1) {
        return 1;
    }
    return n * fact(n - 1);
}

int main() {
    int x = 3;
    int y = 7;
    swap_by_ref(&x, &y);
    out(x);            // 输出 7
    out(fact(5));      // 输出 120
    pixel(x, 2, 10);   // 点亮 MMIO 像素屏 (7, 2)
    return 0;
}
```

#### 四段全联动可视化工作台
1. **源码编辑器**：语法高亮、行号、语法/语义错误精准定位红线。
2. **词法分析面板（Lexer）**：以彩色胶囊流展示 `KEYWORD`、`IDENT`、`INT_LIT`、`OP`、`PUNCT`，鼠标悬停/点击实时高亮源码对应字符区间。
3. **语法树面板（Parser / AST）**：交互式可折叠 AST 树（如 `FnDecl → WhileStmt → BinExpr`），点击任意子树节点同时高亮左侧源码区间与右侧生成的 CS-RISC 汇编代码块，直观展现运算符优先级与结构化语句归约（呼应 Ch5 p65–72 解析树！）。
4. **代码生成与 CS-RISC 联动执行（CodeGen + Live Call Stack）**：展示生成的带注释汇编与机器码，一键载入 CS-RISC 单步/连续执行；右侧同步渲染 **实时调用栈帧卡片**（标出函数名、返回地址 `RA`、旧 `FP`、形参与局部变量内存槽），以及值传递 vs 引用传递的内存指针箭头！

#### 编译器 6 关递进任务
- **C01：表达式、优先级与解析树** — 编写带括号与乘加混合的表达式，观察 AST 如何决定寄存器求值顺序。
- **C02：结构化分支与循环** — 用 `if/else` 与 `while` 实现最大公约数（GCD），对比生成的条件跳转标签（呼应结构化程序定理）。
- **C03：数组与插入排序** — 实现课件第 4 章经典插入排序算法并输出有序序列，观察间接寻址 `LDR/STR` 与比较次数。
- **C04：值传递 vs 引用传递** — 对比课件第 5 章 p51–60 经典示例：修复按值传递失效的 `acc`/`swap` 函数，观察栈帧中“拷贝值”与“内存地址指针”的本质区别。
- **C05：递归与调用栈帧** — 编写递归折半查找或汉诺塔/斐波那契，亲眼追踪每层递归的栈帧分配与释放。
- **C06：像素图形算法挑战** — 用嵌套循环与函数向 `16×16` MMIO 显存绘制指定几何图案（如对角线棋盘/渐变方块），打通「高级代码 → 编译器 → 汇编 → CPU → 硬件显存」全栈！

---

### 2.4 板块三：从 M-P 神经元到 Mini-Transformer 大模型（`src/neural/`，8 关 + 自由沙盒）

对应课件第 10 章并向现代大模型自然延展，**全部采用纯 TypeScript 真实张量/自动微分引擎**：

| 关卡 | 名称 | 核心交互形式 | 真实判题 / 验收目标 |
|---|---|---|---|
| **N01** | M-P 神经元与逻辑门 | 交互滑块调节 $w_1, w_2, b$ + 实时 2D 线性决策边界 + 真值表 | 用单个 M-P 神经元分别实现 `AND`、`OR` 与 `NAND`（直接呼应计算主线 L01–L02！），并触发 **XOR 线性不可分互动实验** |
| **N02** | 激活函数实验室 | 同屏交互对比 Step / Sigmoid / Tanh / ReLU 的前向输出曲线与导数曲线 | 完成激活特性交互挑战（识别梯度饱和区与非线性折点），通过数学验证题 |
| **N03** | 多层感知机（MLP）攻克 XOR | **React Flow 节点连线画布**：连接输入节点 → 隐藏神经元 → 输出神经元，调权或一键微调 | 实时观察 2D 决策边界弯曲，使 4 组 XOR 输入全对（Loss < 0.05 且 4/4 分类正确） |
| **N04** | 损失函数、反向传播与梯度下降 | 交互计算图，点击单步前向/反向可见每条边上 `∂L/∂w` 梯度数值与回传脉冲动画，调学习率 `lr` 与激活函数 | 在 XOR 或同心圆二维数据集上配置合适结构与学习率，通过真实梯度下降在指定步数内将 Loss 降至阈值以下 |
| **N05** | Token、Embedding 与位置编码 | 输入/切换双语句子 → 分词胶囊 → 嵌入向量热力图 + 2D 语义投影 + 词间余弦相似度 + 正弦位置编码叠加开关 | 交互探索词向量语义距离与位置编码对“同词不同位”的影响，通过嵌入匹配任务 |
| **N06** | Self-Attention 自注意力工坊（Q / K / V） | 交互式 `Q·K^T / √d_k → Causal Mask 开关 → Softmax → × V` 矩阵流；点击任意 Token 亮起注意力连线弧（粗细=权重）与双头对比 | 在代词指代句子上对比开启/关闭 Causal Mask 与不同 Head 的关注模式，完成矩阵数值与因果遮罩验证挑战 |
| **N07** | Transformer Block 拼装（Residual + Norm + FFN） | **模块装配画布**：亲手连接 `Input → LayerNorm → MultiHeadAttn → Residual Add → LayerNorm → FFN → Residual Add`（呼应课件 p117 ResNet！） | 校验拓扑连接与残差旁路合法性，且通过真实张量前向数值等价验证（对比移除 Residual 后的信号退化） |
| **N08** | Mini-GPT 自回归大模型推理实验室 | 真实运行纯前端 2 层 2 头 $d=16$ 因果 Transformer；输入提示前缀，单步/连续生成后续 Token；实时展示 Logits、Softmax 概率分布条、**Temperature / Top-K / Top-P** 滑块、逐层注意力连线与预测热力图 | 完成「低温贪心 vs 高温随机采样」与「注意力归因」互动任务，并开放自由探索模式 |

---

## 3. 视觉设计、双模式体验与存档策略

- **视觉系统（固化在 `DESIGN.md`）**：
  - 默认 **「学术白昼纸墨风（Academic Paper Workbench）」**：温润纸白画布 `#F7F8FA` / 纯白卡片 `#FFFFFF` / 精密点阵网格，高可读无视觉疲劳；顶栏一键切换 **「工程深色暗室风（Lab Dark）」**（深岩灰底 `#0F1419` + 清晰高亮信号流）。
  - **双主线语义色**：计算系统主线采用 **精密翡翠绿/钢蓝**（延续并升华 `logic-workshop` 基因）；智能计算主线采用 **神经琥珀/深靛蓝**，切换主线时顶部导航与画布语义标识自然呼应。
  - **关键动效**：门级/总线信号脉冲、反向传播梯度回流虚线动画、注意力权重弧线粗细渐变、调用栈压栈/弹栈过渡（均尊重 `prefers-reduced-motion`）。
- **学习与演示双模式（顶栏一键切换）**：
  - **闯关学习模式（Guided Campaign）**：按章节渐进解锁，记录独立通关证明与提示使用数；
  - **演示/复习模式（Demo / Free Explore）**：全部 34 关 + 4 沙盒即刻直达，每关提供 **「载入官方参考解」** 按钮（仅在演示模式下可见，且标记为“演示参考”不伪造个人通关证明），彻底解决课堂演示、助教评阅与期末复习时必须从头硬打的痛点。
- **统一版本化存档（`src/platform/storage.ts`）**：
  - `UnifiedWorkspaceV1` 统一保存双主线草稿、组件库、通关证明、主题偏好与当前关卡位置，支持单文件 JSON 导出/导入并在导入前在后台严格校验结构与证明。

---

## 4. 多 Agent / 多会话协作与交接文档管理体系

在 `my-workshop/` 根目录建立开箱即用、三端一致（Claude Code / Codex / Antigravity）的长周期工程治理基座：

1. **单一真相规则入口**：
   - `AGENTS.md`（硬限 ≤150 行）：项目地图、命令表、4 个领域目录的边界铁律、测试与提交规范、接手/离场固定阅读顺序。
   - `CLAUDE.md`、`GEMINI.md`：仅作 5–8 行薄指针，指向 `AGENTS.md`，杜绝规则漂移。
   - `DESIGN.md`：视觉与交互组件唯一真相源，所有 UI 作者必须复用 CSS Token。
   - `REVIEW.md`：独立核验者的五维审查清单（业务闭环、无多余 Fallback、反测试作弊/Reward Hacking、复用基建、运行期安全）与 5 类假通过红线。
2. **证据化跨会话交接机制**：
   - `docs/HANDOFF.md`：**硬限 ≤35 行**，只保留最新一节（源码 SHA、3–5 句大白话改动、直接验证命令与实测结果、未验证项、既有基线失败、严格分离「需要用户决定」与「后续建议」）。每次迭代将旧节原样迁入 `docs/archive/HANDOFF_HISTORY.md`。
   - `docs/BOARD.md`：活跃协作看板，登记当前每个 Agent/会话的轨名、Git 分支/Worktree、独占文件白名单、禁改目录、基线 SHA、当前状态与合入顺序。
   - `docs/antigravity/`：同步留存已批准的实施计划与最终 Walkthrough，避免项目事实滞留在私有 `brain/` 目录。
3. **确定性仓库卫生门禁（`scripts/repo-hygiene.mjs`，命令 `npm run check:hygiene`）**：
   - 校验 `AGENTS.md` ≤150 行、`docs/HANDOFF.md` ≤35 行；
   - 扫描仓库内所有 Markdown 内部相对链接，存在死链即 fail-closed 报错；
   - 架构边界 Linter：禁止 `src/computing/*` 导入 `src/neural/*`，禁止 `src/neural/*` 导入 `src/computing/*`，禁止 `src/computing/logic/*` 反向导入 `compiler/*` 或 `risc/*`，确保模块长期干净解耦；
   - 校验 `CLAUDE.md` 与 `GEMINI.md` 存在且指向 `AGENTS.md`。

---

## 5. Swarm 分波次并行开发蓝图（批准后执行）

严格遵循 **协调者不写业务代码、先通 Stage 0 最小完整路径、唯一契约负责人、文件零重叠 `workspace:"share"`、独立只读核验、先合入再 `kill`** 原则：

```mermaid
flowchart LR
    S0["Stage 0（串行单轨）\nGit 初始化 + 治理文档 + 平台契约冻结\n+ 空壳跑通 build/test/hygiene"]
    subgraph W1["Wave 1（三轨并行 + 独立核验）"]
        A1["author-logic\nshare · src/computing/logic/"]
        A2["author-cpu\nshare · src/computing/risc/"]
        A3["author-neural\nshare · src/neural/"]
        V1["verifier-core\ninherit(只读) · 审三轨引擎与单测"]
    end
    M1["协调者按依赖合入 main\n清理 Wave 1 workers"]
    subgraph W2["Wave 2（编译器 + UX 集成 + E2E 终验）"]
        A4["author-compiler\nshare · src/computing/compiler/"]
        A5["author-ux\nshare · src/platform/ + App.tsx"]
        V2["verifier-e2e\ninherit(只读) · Playwright 真浏览器\n+ 截图取证 + 终审"]
    end
    SB["Stage B 单轨收口\n更新 HANDOFF / BOARD / Walkthrough\n零跳过全量门禁"]
    S0 --> W1 --> M1 --> W2 --> SB
```

### Swarm 承诺与分工表

| 阶段 / 成员 | 工作区模式 | 独占文件白名单 | 明确禁改文件 | 直接验证命令与交付证据 |
|---|---|---|---|---|
| **Stage 0** `author-foundation` | `share`（或首轨初始化） | 根目录配置、治理文档（`AGENTS.md`/`DESIGN.md`/`REVIEW.md`/`docs/*`）、`scripts/repo-hygiene.mjs`、`src/platform/*`、`src/App.tsx` 骨架 | `logic-workshop/` | `npm run check:hygiene && npm test && npm run build`；冻结基线 SHA 与 `platform/contracts.ts`、`docs/specs/*` |
| **Wave 1** `author-logic` | `share` | `src/computing/logic/**`、`tests/unit/logic.test.ts` | `src/platform/`、`src/computing/risc/`、`src/neural/`、`docs/HANDOFF.md` | `npx vitest run tests/unit/logic.test.ts`（14 关参考电路全通 + DigitalJS 与编译网表等价测试 + P1 诊断单测） |
| **Wave 1** `author-cpu` | `share` | `src/computing/risc/**`、`tests/unit/risc.test.ts` | `src/platform/`、`src/computing/logic/`、`src/neural/`、`docs/HANDOFF.md` | `npx vitest run tests/unit/risc.test.ts`（24 指令/4 标志/栈递归/MMIO/汇编器往返/6 关参考程序全通） |
| **Wave 1** `author-neural` | `share` | `src/neural/**`、`tests/unit/neural.test.ts` | `src/platform/`、`src/computing/`、`docs/HANDOFF.md` | `npx vitest run tests/unit/neural.test.ts`（M-P/MLP XOR 收敛/数值梯度对照反向传播/QKV Causal Mask/Transformer 残差/Mini-GPT 确定性采样与 8 关全通） |
| **Wave 1** `verifier-core` | `inherit`（只读） | 无（只读审查与复跑命令） | 全部源码与测试 | 对照 `REVIEW.md` 核查三轨 Diff、严查假通过与断言弱化，复跑全量单测后向 `@coordinator` 交付核验报告 |
| **Wave 2** `author-compiler` | `share` | `src/computing/compiler/**`、`tests/unit/compiler.test.ts` | `src/computing/logic/`、`src/neural/`、`docs/HANDOFF.md` | `npx vitest run tests/unit/compiler.test.ts`（Lexer/AST/Codegen/值与引用传递/递归/插入排序/像素绘图在真实 CS-RISC 上端到端跑通 6 关） |
| **Wave 2** `author-ux` | `share` | `src/platform/**`、`src/App.tsx`、`src/main.tsx`、`tests/unit/platform.test.ts` | `src/computing/*/engine*`、`src/neural/engine/*` | `npx vitest run tests/unit/platform.test.ts && npm run build`（双主线接入真实入口、双主题、演示/闯关模式、存档导入导出、响应式打磨） |
| **Wave 2** `verifier-e2e` | `inherit`（只读） | 仅验收测试报告（或先由 `author-ux` 交付 `tests/e2e/*.spec.ts`，由 `verifier-e2e` 独立核审并实跑） | 业务源码 | `npm run build && npm run test:e2e && npm run check:hygiene` + 关键交互真浏览器截图证据 |
| **Stage B** `author-release` | `share` | `docs/HANDOFF.md`、`docs/BOARD.md`、`docs/antigravity/*`、`README.md` | 业务引擎 | 零跳过跑通全量门禁，完成最终提交与交接归档 |

---

## 6. Verification Plan（验证与终验计划）

### Automated Tests（全量自动化门禁）
在 `/Users/chenhongxuan/Downloads/计算机科学基础/my-workshop` 内执行：

```bash
# 1. 仓库治理与架构边界硬门禁（文档行数、零死链、跨主线非法导入阻断）
npm run check:hygiene

# 2. 全量单元与引擎等价测试（Vitest）
# - logic: 14 关参考电路 + DigitalJS vs 编译网表等价 + Carry/V 标志 + P1 诊断
# - risc: 24 指令 + Z/C/N/V 标志 + 栈与递归 + MMIO 显存 + 6 关参考程序
# - compiler: Lexer + Parser/AST + CodeGen + 6 关在真实 CS-RISC 上端到端执行
# - neural: M-P 逻辑门 + MLP XOR + 有限差分数值梯度检验 Autograd + Causal Mask + Mini-GPT 确定性前向
# - platform: 存档序列化/导入校验 + 双模式状态机
npm test

# 3. 严格 TypeScript 检查与 Vite 生产构建
npm run build

# 4. Playwright 生产包真浏览器端到端验收（覆盖双主线真实点击、连线、编译运行、推理采样与双主题切换）
npm run test:e2e
```

### Manual Verification & Evidence（人工复核与可视化证据）
1. **双主线实机截图检查**（存入 Walkthrough）：
   - 平台首页双主线入口（白昼纸墨风 + 深色暗室风对比）；
   - 门级 L05（Carry vs 有符号溢出 `V` 对照卡）与 L13（真门级 CPU）运行态；
   - CS-RISC-16 数据通路动画 + R06 MMIO `16×16` 像素屏绘图；
   - Mini-C 编译器四段联动界面（点击 AST 节点同步高亮源码与汇编 + 递归调用栈帧展开）；
   - Neural 主线 N03（MLP 攻克 XOR 决策边界）、N04（反向传播梯度流）、N06（QKV 注意力弧与热力图）与 N08（Mini-GPT 逐 Token 生成概率分布）。
2. **多会话交接演练**：验证按 `AGENTS.md` → `docs/HANDOFF.md` → `docs/BOARD.md` 顺序可 1 分钟完整接手项目，无私有上下文依赖。
