# CS Workshop (`my-workshop`)

清华大学《计算机科学基础》（10240022-90）双主线交互式实验工坊：面向计算机系统与智能计算两大核心脉络，提供 **34 个递进式实验关卡 + 4 个自由探索沙盒**。

全站采用纯前端本地真实执行（零服务端依赖、零伪造结果）：数字电路在真门级仿真器中逐周期演进，汇编与 Mini-C 经真实编译后在 CS-RISC-16 周期精确处理器上执行，神经网络与 Mini-GPT 在纯 TypeScript 张量与自动微分引擎中实时前向/反向传播与自回归采样。平台原生提供「学术白昼纸墨 / 工程深色暗室」双主题、「闯关学习 / 演示全解锁」双模式与严格 Schema 校验的 JSON 存档导出/导入。

## 快速开始

```bash
npm install
npm run dev
```

生产构建与本地静态预览：

```bash
npm run build
npm run preview
```

> 提示：在受限代理环境执行 `npm install` 时，如遇证书校验问题可附加 `--cafile=/etc/ssl/cert.pem`。

## 双主线实验全景与课程章节对照（34 关 + 4 沙盒）

| 主线 | 模块阶段 | 关卡与沙盒 | 对应课程章节 | 核心实验能力 |
|---|---|---|---|---|
| **计算系统主线** | 真门级里程碑 | `L01`–`L14` + `S-LOGIC` | Ch1 p10–22, p42–44；Ch2 p34, p50, p56 及全章 | 从 NAND 出发搭建布尔完备门、MUX、加法器、补码减法（显式区分 Carry 与有符号溢出 V）、DFF 触发器、RAM、8 位四标志 ALU、PC/IR/CU 直至门级 8 位 CPU；DigitalJS 与编译求值器双核等价校验 |
| **计算系统主线** | CS-RISC-16 微架构与汇编 | `R01`–`R06` + `S-RISC` | Ch1；Ch2（含习题 20 MMIO）；Ch4；Ch5 | 16 位字长、4096 字统一内存、24 条正交指令、Z/C/N/V 状态标志、基址间接寻址、硬件栈 `CALL`/`RET`/递归栈帧与 `0xF00`–`0xFFF` 16×16 MMIO 像素显存 |
| **计算系统主线** | Mini-C 四段可视化编译器 | `C01`–`C06` + `S-COMPILER` | Ch2；Ch4（GCD、插入排序）；Ch5 p51–72 | 源码 ↔ Token 胶囊流 ↔ AST 解析树 ↔ CS-RISC-16 目标汇编四段联动高亮；真实编译下推 CPU 执行，实时观察 `ref int` 引用传递、递归栈帧与像素图形全栈联动 |
| **智能计算主线** | 从神经元到 Mini-GPT | `N01`–`N08` + `S-NEURAL` | Ch10（感知机、激活函数、MLP、反向传播、表示学习、Transformer、p117 ResNet、大模型） | 纯 TS 张量与自动微分计算图：M-P 神经元、4 激活函数导数对比、MLP 攻克 XOR、梯度下降、Token/Embedding/正弦位置编码、双头 QKV 因果自注意力、残差 Transformer Block 与 2 层 2 头 Mini-GPT 采样（Temperature / Top-K / Top-P） |

### 34 关详细目录

- **真门级电路（`L01`–`L14` + `S-LOGIC`）**：`L01` 万能与非门（Ch1 p10–15）· `L02` 布尔完备（Ch1 p10–15）· `L03` 1/4 位 MUX（Ch1/Ch2）· `L04` 全加器与 4 位串行加法（Ch1 p10–14）· `L05` 补码减法与 Carry vs V（Ch1 p42–44）· `L06` 触发器与使能寄存器（Ch1 p16–17）· `L07` 8 位寄存器与 4 位可逆计数器（Ch1/Ch2）· `L08` 两级流水与同沿旧值规则（Ch2）· `L09` 4 格 RAM（Ch1 p19–22）· `L10` 8 位全能 ALU（Ch2 p34）· `L11` PC+ROM+IR 取指电路（Ch2 p50,56）· `L12` 三阶段时序控制器 CU（Ch2 p56）· `L13` 门级 8 位基础 CPU（Ch2 全章）· `L14` 门级 CPU 汇编初体验（Ch2/Ch5）· `S-LOGIC` 自由沙盒。
- **CS-RISC-16 微架构（`R01`–`R06` + `S-RISC`）**：`R01` 位运算掩码与移位循环（Ch2 习题）· `R02` 有符号比较与溢出陷阱（Ch1/Ch2）· `R03` 间接寻址与数组遍历（Ch2/Ch4）· `R04` 硬件栈与子程序调用（Ch2/Ch5）· `R05` 递归函数与栈帧初探（Ch4/Ch5）· `R06` MMIO 像素绘图（Ch2 习题 20）· `S-RISC` 自由沙盒。
- **Mini-C 编译器（`C01`–`C06` + `S-COMPILER`）**：`C01` 表达式、优先级与解析树（Ch5 p65–72）· `C02` 结构化分支与循环 GCD（Ch4/Ch5）· `C03` 数组与插入排序（Ch4 算法）· `C04` 值传递 vs 引用传递（Ch5 p51–60）· `C05` 递归与调用栈帧（Ch4/Ch5）· `C06` 像素图形算法挑战（Ch2/Ch4/Ch5）· `S-COMPILER` 自由沙盒。
- **智能计算与 Mini-GPT（`N01`–`N08` + `S-NEURAL`）**：`N01` M-P 神经元与逻辑门（Ch10 感知机）· `N02` 激活函数实验室（Ch10 激活函数）· `N03` MLP 攻克 XOR（Ch10 MLP）· `N04` 损失函数、反向传播与梯度下降（Ch10 反向传播）· `N05` Token、Embedding 与位置编码（Ch10 表示学习）· `N06` Self-Attention 自注意力工坊（Ch10 Transformer）· `N07` Transformer Block 拼装（Ch10 p117 ResNet）· `N08` Mini-GPT 自回归推理实验室（Ch10 大语言模型）· `S-NEURAL` 自由沙盒。

## 质量门禁命令（4 项硬门禁）

```bash
npm run check:hygiene   # 文档行数、薄指针校验、Markdown 零死链与架构导入边界检查
npm test                # Vitest 单元测试（tests/unit/**/*.test.ts，5 套 122 项）
npm run build           # TypeScript 严格检查（tsc -b）+ Vite 生产按需分包构建
npm run test:e2e        # Playwright 真浏览器端到端验收（tests/e2e/*.spec.ts，9 项）
```

## 目录架构与模块边界

```text
src/
├── App.tsx                     # 顶层壳层与 4 大工作台按需懒加载入口
├── platform/                   # 冻结平台契约、34+4 注册表、严格 JSON 存档、双主题 Token 与通用组件
├── computing/
│   ├── logic/                  # 真门级 14 关引擎（DigitalJS + 编译求值器 + Worker）与工作台 UI
│   ├── risc/                   # CS-RISC-16 周期精确 CPU、汇编器、6 关判题与数据通路/显存 UI
│   └── compiler/               # Mini-C Lexer/Parser/CodeGen（下推 CS-RISC-16）、6 关与四段联动 UI
└── neural/                     # 纯 TS Tensor/Autograd/Attention/Mini-GPT 引擎、8 关与可视化 UI
tests/
├── unit/                       # platform / logic / risc / compiler / neural 单元测试
└── e2e/                        # compiler.spec.ts + workshop.spec.ts 端到端真浏览器测试
scripts/repo-hygiene.mjs        # 跨模块导入隔离与治理文档确定性静态门禁
```

## 多 Agent 治理与文档导航

- **唯一跨工具规则书**：[AGENTS.md](./AGENTS.md)（[CLAUDE.md](./CLAUDE.md) 与 [GEMINI.md](./GEMINI.md) 仅作薄指针）
- **最新会话交接快照（≤35 行）**：[docs/HANDOFF.md](./docs/HANDOFF.md)
- **滚动交接历史归档**：[docs/archive/HANDOFF_HISTORY.md](./docs/archive/HANDOFF_HISTORY.md)
- **多 Agent 协作看板与波次状态**：[docs/BOARD.md](./docs/BOARD.md)
- **视觉 Token 与组件规范**：[DESIGN.md](./DESIGN.md)
- **五维对抗审查与防假通过清单**：[REVIEW.md](./REVIEW.md)
- **冻结架构与技术规格**：
  - 平台契约与存档格式：[docs/specs/platform-contracts.md](./docs/specs/platform-contracts.md)
  - CS-RISC-16 指令集与 ABI：[docs/specs/cs-risc-isa.md](./docs/specs/cs-risc-isa.md)
  - Mini-C 语言与编译规格：[docs/specs/mini-c-spec.md](./docs/specs/mini-c-spec.md)
  - 神经网络与 Mini-GPT 数学规格：[docs/specs/neural-llm-spec.md](./docs/specs/neural-llm-spec.md)
- **已批准实施计划归档**：[docs/antigravity/implementation_plan.md](./docs/antigravity/implementation_plan.md)
