# CS Workshop 前端 UI 美观度规范化升级与全关卡「自动通关」实施计划

> **目标仓库**：`/Users/chenhongxuan/Downloads/计算机科学基础/my-workshop/`（基于当前 `main@1c6a7ef`，只读参考仓库 `logic-workshop/` 零改动）  
> **核心目标**：
> 1. 彻底统一并大幅提升全站前端视觉美观度、排版质感与交互规范度，消除 4 个工作台各自为政的布局与按钮割裂；
> 2. 为 **全部 34 个关卡（`L01–L14`、`R01–R06`、`C01–C06`、`N01–N08`）** 在「闯关模式」与「演示模式」下均提供统一的 **「自动通关」** 按钮：点击后以**平滑、分步、可观看、可中断的真实动画过程**自动完成解题（绝不瞬间跳结果或绕过真实判题），解题完毕后引导用户点击 **「提交判题」** 验证通过并顺滑进入 **「下一关」**（含跨阶段无缝衔接）。

---

## 0. 现状痛点诊断与四要素对齐

### 当前实机诊断发现的 4 类核心问题
1. **工作台骨架与交互割裂**：4 个工作台目前各自定义了不同的三栏宽度（`272/336`、`268/360`、`262/364`、`272/320`），`LogicWorkbench` 甚至另起了一套 `.lw-shell`；操作栏位置与文案不统一（`验证通关` vs `提交判题`）；`Logic` 与 `RISC` 缺少头部「下一关」按钮，`Compiler` 把「下一关」藏在左侧边栏底部。
2. **视觉层次偏平、信息略显拥挤**：卡片与背景之间对比层级单一（所有面板共享同一种 10px 白底圆角框）；顶栏 5 个导航键 + 5 个操作按钮挤在同一行；首页带有模板化徽章堆砌与破折号标题；暗色模式下部分次级边框和按钮对比度偏弱。
3. **解题演示入口受限且缺乏过程感**：原先的「载入官方参考解」仅在演示模式可见，且点击后**瞬间整体替换**电路/代码/权重，学生看不见解题思路的演进过程。
4. **提交流不一致**：`NeuralWorkbench` 在载入参考方案时会直接自动调用 `onCompleteLesson` 跳过“点击提交”动作，而其他 3 个工作台需要手动提交。

### 四要素方案速览
- **交互变化**：全站统一精密仪器实验台视觉（白昼蓝图纸墨 / 暗室示波器深色）；4 个工作台统一采用标准三栏骨架与顶部操作头（`自动通关` · `重置` · `提交判题` · `下一关`）；点击「自动通关」后出现带实时解说与进度条的演示条，画布/编辑器/神经网络平滑演进解题全过程（可随时「停止」或等待完成），完成后高亮「提交判题」，点击提交运行真实引擎判题通过即解锁并高亮「进入下一关」。
- **实现思路**：先在 `src/platform/` 抽离统一设计规范 v2、公共工作台组件套件与通用可取消分步动画调度器 `useAutoSolveRunner`，再并行改造 4 个工作台接入统一壳层与各具特色的真实过程动画。
- **边界取舍（明确不做项）**：不做绕过真实仿真/编译/数学判题器的“假一键通关”；自由沙盒（`S-LOGIC` / `S-RISC` / `S-COMPILER` / `S-NEURAL`）保持「载入示例」而不显示「自动通关」；保留既有全部 122 项引擎单测与旧版 JSON 存档完全兼容。
- **验收标准**：`npm run check:hygiene`、`npm test`、`npm run build`、`npm run test:e2e`（新增覆盖 4 大工作台在默认「闯关模式」下 `自动通关 → 观看动画 → 提交判题 → 点击进入下一关` 的完整真浏览器 E2E）全部通过，并附全站新旧对比 1440×900 双主题验收截图。

---

## User Review Required

> [!IMPORTANT]
> 请确认以下 3 项交互与规范细节，确认后即可启动实施：
> 1. **「自动通关」可用范围与通关标记**：在 **闯关模式（默认）与演示模式** 下，全部 34 关均显示「自动通关」按钮；通过「自动通关」后点击「提交判题」验证通过时，将正常**解锁下一关**，同时在进度徽章中区分标记为 `自动通关`（`origin: 'auto'`，区别于独立手解的 `独立通关` `origin: 'user'`，且绝不覆盖已获得的个人独立通关记录）。
> 2. **「自动通关」动画时长与控制**：单关平滑演示总时长控制在 **2.2s–4.5s**（根据关卡复杂度智能分批，避免小关太快看不清或大关拖沓）；演示期间提供 **「停止」**（中途接管编辑）按钮，且遵循系统 `prefers-reduced-motion` 无障碍设置（开启减弱动态时以快速清晰的分步步进完成）。
> 3. **提交后进入下一关的节奏**：点击「自动通关」**只负责平滑展示解题过程并将答案就位**，绝不私自替用户提交；完成后顶部状态条提示“自动解题完成，请点击「提交判题」”，用户点击「提交判题」运行真实引擎判题通过后，弹出简洁内联通过条并高亮 **「下一关：xxx」** 按钮（包括跨阶段衔接 `L14→R01`、`R06→C01`、`C06→N01`）。

---

## 1. 前端 UI 美观度与规范化全面升级设计（`DESIGN.md` v2）

### 1.1 视觉语言升级：精密仪器与瑞士工程图册风
针对当前截图暴露的扁平堆砌与模板感，升级为清晰克制的 **三层表面纵深 + 精准语义色彩体系**：

| 层次 / Token | Light（蓝图纸墨） | Dark（示波器暗室） | 设计意图 |
|---|---|---|---|
| `--bg-canvas`（底板） | `#F3F6FA` | `#0A0F16` | 更干净的低饱和冷灰底板，与纯白卡片拉出层次 |
| `--bg-well`（新增·仪器凹槽） | `#E9EEF5` | `#0F1622` | 用于电路画布、数据通路 SVG、代码区、图表区，营造“嵌入式仪器视窗”质感 |
| `--bg-surface`（卡片表面） | `#FFFFFF` | `#151F2E` | 搭配清晰 1px 细线边框与极微弱顶边高光（Dark 模式下 `inset 0 1px 0 rgba(255,255,255,0.04)`） |
| `--bg-surface-elevated` | `#FFFFFF` | `#1C293B` | 浮层、弹窗、悬浮提示与强调操作条 |
| `--computing-primary` | `#0F766E`（精工翡翠） | `#2DD4BF`（荧光青） | 计算系统主操作与高电平信号 |
| `--computing-secondary` | `#1D4ED8`（信号钴蓝） | `#60A5FA`（亮钴蓝） | 总线流动、AST 联动高亮、焦点轮廓 |
| `--neural-primary` | `#C2610C`（温润琥珀） | `#F59E0B`（金琥珀） | 智能计算主操作与神经元激活 |
| `--neural-secondary` | `#4338CA`（深靛蓝） | `#818CF8`（亮靛蓝） | 自注意力连线弧、Embedding 与 Transformer |
| `--autosolve-accent`（新增） | `#6D28D9`（演示紫靛） | `#A78BFA`（柔紫光） | 全站统一的「自动通关」按钮与演示进度条专属语义色，与「提交判题」形成清晰主次区分 |

### 1.2 顶栏与首页重构（去冗杂、强聚焦）
- **TopBar 精炼分群**：
  - 左侧：精工品牌标 + 紧凑型 `0/34` 进度胶囊；
  - 中部：统一胶囊分段导航轨（Segmented Control：`总览` | `门级电路` | `CS-RISC-16` | `Mini-C 编译` | `智能计算`），选中项带平滑高亮底托；
  - 右侧：将低频工具（导出/导入/重置）收纳为紧凑图标工具组（带清晰 Tooltip 与 `aria-label`），把视觉焦点留给 **「闯关/演示模式」** 与 **「白昼/暗室主题」** 开关，彻底消除顶栏拥挤与折行。
- **TrackHome 建筑感重排**：
  - 去掉英雄区多余的顶部装饰标签、破折号标题与配色自夸文案；
  - 左侧：简洁有力的主标题 + 一句话核心价值 + 主按钮 **「继续学习 / 开始第一关」**；
  - 右侧：双主线进度仪表卡（清晰呈现计算系统 `X/26`、智能计算 `Y/8` 以及 `独立通关 / 自动通关` 细分）；
  - 下方 2 张主线总览大卡加入极克制的矢量底纹装饰（门电路走线纹理 / 注意力弧线纹理），4 阶段网格卡片统一高度、按钮对齐与关卡芯片微交互。

### 1.3 四大工作台 100% 规范化统一壳层
在 `src/platform/components/` 新增 4 个标准化公共组件，所有 4 个工作台强制复用，**杜绝任何私自重写三栏布局或按钮风格**：

```text
+-----------------------------------------------------------------------------------+
| TopBar (56px): Brand [0/34]   [总览|门级|CS-RISC|Mini-C|智能计算]   [模式][存档][主题] |
+------------------+---------------------------------------------+------------------+
| LessonRail       | LessonActionHeader (全站统一操作头)          | Right Inspector  |
| (固定 268px)     |  [L05] 标题 · Ch1 p42–44                    | (固定 352px)     |
|                  |  一句话目标说明                              |                  |
| 阶段进度条 3/14   |  [✨ 自动通关] [重置] [✓ 提交判题] [下一关→] | · 实时观测/诊断   |
|                  +---------------------------------------------+ · 课程对照卡片   |
| ✓ L01 万能与非门  | AutoSolveBar (演示中/完成待提交时平滑展开)    | · 渐进思路提示   |
| ✦ L02 布尔完备   |  进度条 ████████░░ 4/5 正在连接进位导线 [停止] |                  |
| ● L03 多路选择器 +---------------------------------------------+                  |
| ○ L04 全加器     | SubmissionBanner (提交通过/失败后平滑展开)    |                  |
| 🔒 L05 补码减法  |  ✓ 256/256 真门级验证通过  [进入下一关 L06 →] |                  |
| ...              +---------------------------------------------+                  |
| ---------------- |                                             |                  |
| 🧪 自由沙盒入口   |         核心仪器主画布 (Instrument Well)     |                  |
+------------------+---------------------------------------------+------------------+
```

---

## 2. 全 34 关平滑「自动通关」引擎设计

### 2.1 通用可取消分步调度内核（`src/platform/autoSolve.ts`）
设计轻量化、零依赖、可单测的动画编排内核 `useAutoSolveRunner`：
- 状态机：`idle | running | ready_to_submit | cancelled`
- 每次自动通关构造一个有序步骤数组 `AutoSolveStep[]`：
  ```ts
  export interface AutoSolveStep {
    readonly label: string;        // 实时中文解说，如 "正在放置 4 位加法器并连接低位进位..."
    readonly durationMs: number;   // 该步动画时长（含缓动或延时）
    readonly run: (signal: AbortSignal) => void | Promise<void>;
  }
  ```
- 提供 `tweenValues(from, to, durationMs, onFrame, signal)`（基于 `requestAnimationFrame` + `easeInOutCubic` 缓动），供神经网络决策直线/滑块/训练曲线平滑过渡；
- 提供 `streamLines(targetLines, stepBudgetMs, onLines, signal)`，供汇编与 Mini-C 源码平滑逐行书写并自动滚屏跟随；
- **安全不变量**：
  1. 切换关卡、点击「重置」、手动编辑画布/代码或点击「停止」时，立即触发 `AbortController.abort()` 干净终止定时器和动画帧，绝不产生陈旧回调串关污染；
  2. `prefers-reduced-motion: reduce` 时将每步延迟自动压缩为紧凑步进（如 `30ms`），仍清晰走完每步状态而不晃眼；
  3. 动画完成进入 `ready_to_submit` 后，**绝不调用 `onCompleteLesson`**，而是高亮「提交判题」按钮等待用户点击，保证真实引擎判题与用户观察闭环。

### 2.2 四大工作台分关平滑演示细节（34 关全覆盖）

| 工作台与关卡范围 | 平滑「自动通关」可视化过程（用户亲眼看到什么） | 完成后点击「提交判题」触发的真实验证 |
|---|---|---|
| **门级电路 `L01–L13`**（13 关） | ① 清空旧草稿保留固定端口并自动居中视口；② 对 `referenceCircuit(id)` 做**拓扑分层排序**（输入→中间逻辑门/子组件→输出），按层/分批淡入并高亮放置元件（`data-appearing="true"` 柔光脉冲）；③ 按信号流向逐批连接导线（新导线带流动动画脉冲），伴随自动适应画布；④ 触发一次真实 Worker 实时仿真/时钟单步点亮逻辑 `0/1` 电平 | 运行真实 Web Worker 门级网表判题器（DigitalJS / 编译求值器），验证全部输入/时序场景通过后解锁下一关 |
| **门级汇编 `L14`**（1 关） | ① 逐行平滑流式写出 8 位门级 CPU 汇编程序（当前书写行高亮）；② 自动点击汇编载入 ROM；③ 自动步进若干周期展示真门级 CPU 的 `PC / IR / A / B / Out` 变化 | 运行真实门级 CPU 汇编用例判题，通过后无缝衔接下一关 **`CS-RISC-16 · R01`** |
| **CS-RISC-16 `R01–R06`**（6 关） | ① 逐行平滑流式编写参考汇编代码（分节解说“初始化 → 核心循环/栈帧 → 输出/停机”）；② 自动汇编并复位 CPU；③ 执行一段平滑动画步进演示：用户可亲眼看到 **Datapath SVG 总线脉冲亮灭**、寄存器与 `Z/C/N/V` 标志跳动、`R04/R05` 调用栈压栈弹栈，以及 **`R06` 16×16 显存逐格点亮出翡翠 X 图案** | 运行 `gradeRiscLevel()` 全部公开+隐藏测试用例，通过后解锁下一关（`R06` 衔接 **`Mini-C · C01`**） |
| **Mini-C 编译器 `C01–C06`**（6 关） | ① 逐行平滑流式编写 Mini-C 源码，实时驱动 Stage 2 Token 胶囊与 Stage 3 AST 树动态生长；② 自动完整编译并依次**聚光灯巡检 3 个代表性 AST 节点**（四面板同步高亮：源码 ↔ Token ↔ AST ↔ 生成的 CS-RISC 汇编）；③ 载入 CS-RISC 虚拟机平滑步进执行，实时展开 **调用栈帧**（`C04` 展示 `ref x→0xDFC`，`C05` 展示递归多层帧）与 **`C06` 像素绘图** | 运行 `gradeCompilerLevel()` 端到端真编译 + CS-RISC 执行判题，通过后解锁下一关（`C06` 衔接 **`智能计算 · N01`**） |
| **智能计算 `N01–N08`**（8 关） | 每关均为 100% 真实引擎驱动的专属过程动画：<br>• **N01**：依次切到 `AND / OR / NAND`，用 `rAF` 缓动滑动 `(w₁, w₂, b)` 观察 **2D 决策直线平滑旋转平移**至 4/4 全绿，再切 `XOR` 触发线性不可分实证；<br>• **N02**：平滑拖动探针 `x` 扫过 `0 → 5.2` 展示 Sigmoid 导数坍缩与 ReLU 恒定导数，再逐题点亮 3 项特性辨析；<br>• **N03**：在 React Flow 画布上逐条连出隐藏层 6 条权重边，随后运行真实梯度微步演示 **2D 决策边界由直线平滑弯曲攻克 XOR**；<br>• **N04**：设置学习率后以动画帧分批运行真实 Autograd 反向传播训练，观察 **`∂L/∂w` 边梯度脉冲**与 Loss 曲线平滑跌破目标阈值；<br>• **N05**：平滑开启正弦位置编码、切换词元对比热力图与 2D 语义投影，并依次完成近邻匹配；<br>• **N06**：先演示关闭 Causal Mask 时右上角未来信息泄露，再平滑开启遮罩看右上角清零为 `0.0000`，点击代词「它」切换双头展示 **94% 注意力弧线锁定「CPU」**并完成归因题；<br>• **N07**：在模块画布上按数据流依次接通 `LN → MHA → Add(残差) → LN → FFN → Add(残差)`，观察前向等价误差归零；<br>• **N08**：依次缓动调节温度 `T=0.00`（贪心）与 `T=1.30`（核采样）执行对比实验，随后平滑单步自回归生成 3 个 Token 观察概率分布变化，并选中 Layer 1 Head 0 峰值归因词元 | 运行 `gradeNeuralLevel()` 真实数学/拓扑/收敛判题，通过后解锁下一关（`N08` 衔接自由探索实验室 `S-NEURAL`） |

---

## 3. Proposed Changes（按组件与文件归属拆分）

### 3.1 平台契约、设计系统与统一壳层组件（Wave A：`author-design-kit` 独占）
- **[MODIFY]** `DESIGN.md`：升级为 v2 视觉规范，补充 `--bg-well`、`--autosolve-accent` 三层纵深规则、统一工作台三栏标准与「自动通关」动效规范。
- **[MODIFY]** `src/platform/contracts.ts`：
  - 扩展 `CompletionOrigin = 'user' | 'auto' | 'demo'`；
  - `ProgressSummary` 增加 `autoCompleted: number`；
  - 保持 `mergeCompletion` 铁律：`'auto'` 或 `'demo'` 均不会覆盖已存在的 `'user'` 独立通关证明；
  - `isLessonUnlocked` 保持检查 `Boolean(completions[reqId])`，确保通过「自动通关」并提交后即可顺利进入下一关。
- **[MODIFY]** `src/platform/catalog.ts`：新增 `getNextLessonTarget(currentLessonId: string): { stage: WorkbenchKind; lesson: LessonMeta; isCrossStage: boolean } | null`，统一支持段内下一关及跨阶段衔接（`L14→R01`、`R06→C01`、`C06→N01`、`N08→S-NEURAL`）。
- **[MODIFY]** `src/platform/storage.ts`：校验器合法接受 `origin: 'user' | 'auto' | 'demo'`，完全向后兼容旧版 JSON 存档。
- **[NEW]** `src/platform/autoSolve.ts`：通用可取消分步动画调度器 `useAutoSolveRunner`、`tweenValues`、`streamLines` 与 reduced-motion 适配，并导出纯函数辅助以便单元测试。
- **[NEW]** `src/platform/components/WorkbenchLayout.tsx`：标准三栏工作台壳层（统一 `268px / 1fr / 352px` 响应式网格）。
- **[NEW]** `src/platform/components/LessonRail.tsx`：统一左栏关卡进度与导航列表（支持 `user`/`auto`/`demo`/`pending`/`locked` 五态视觉与底部自由沙盒入口）。
- **[NEW]** `src/platform/components/LessonActionHeader.tsx`：统一关卡顶部操作头（含 **「自动通关」**、**「重置」**、**「提交判题」**、**「下一关」**，内嵌可展开的 `AutoSolveBar` 动画进度解说条与 `SubmissionBanner` 通关庆祝条）。
- **[MODIFY]** `src/platform/theme.css`、`src/platform/components/TopBar.tsx`、`src/platform/components/TrackHome.tsx`、`src/platform/components/CourseContrastCard.tsx`、`src/App.tsx`：落地 v2 精密仪器美学、精简顶栏分群、提升首页层级与双主线视觉辨识度、同步支持 `auto` 统计。
- **[MODIFY]** `tests/unit/platform.test.ts`：新增 `auto` 来源合并/防覆盖、`getNextLessonTarget` 跨阶段跳转链、`storage` 兼容 `auto` 与 `autoSolve` 调度/中止单测。

---

### 3.2 四大工作台接入统一 UI 与平滑自动通关（Wave B：4 轨零重叠并行）

#### 轨 1：门级电路工作台（`author-ui-logic` 独占）
- **[NEW]** `src/computing/logic/engine/autoSolvePlan.ts`：拓扑分层拆解任意 `referenceCircuit(id)` 为可观测的“逐层放元件 → 逐批连导线 → 实时仿真预览”步骤计划（含 `L14` 汇编流式计划）。
- **[MODIFY]** `src/computing/logic/ui/LogicWorkbench.tsx`、`src/computing/logic/ui/CircuitNode.tsx`、`src/computing/logic/ui/WireEdge.tsx`、`src/computing/logic/ui/logic.css`：
  - 迁移至统一 `WorkbenchLayout` + `LessonRail` + `LessonActionHeader`；
  - 接入 `useAutoSolveRunner` 驱动 `L01–L14` 平滑自动搭建与导线点亮动画，新增元件/连线入场微动效；
  - 移除旧版仅演示模式可见的瞬间替换入口（保留沙盒示例加载），统一由「自动通关」+「提交判题」+「下一关」接管。
- **[MODIFY]** `tests/unit/logic.test.ts`：新增 `buildLogicAutoSolvePlan` 对全部 `L01–L14` 的覆盖测试，验证动画终态电路 100% 等价并通过真实 `judge()`。

#### 轨 2：CS-RISC-16 工作台（`author-ui-risc` 独占）
- **[NEW]** `src/computing/risc/autoSolvePlan.ts`：为 `R01–R06` 生成分节代码流式写入 + 汇编加载 + 微架构/MMIO 步进演示计划。
- **[MODIFY]** `src/computing/risc/ui/RiscWorkbench.tsx`、`src/computing/risc/ui/DatapathDiagram.tsx`、`src/computing/risc/ui/risc.css`：
  - 迁移至统一 `WorkbenchLayout` + `LessonRail` + `LessonActionHeader`（彻底补齐顶部关卡头与「下一关」含 `R06→C01`）；
  - 接入 `useAutoSolveRunner` 展示源码流式输入、数据通路总线脉动与 `R06` 显存逐格绘制动画；
  - 精修 `DatapathDiagram` SVG 配色、圆角与等宽数据对齐。
- **[MODIFY]** `tests/unit/risc.test.ts`：验证 `R01–R06` 自动解题计划终态源码均通过 `gradeRiscLevel()` 且保留 `solvedBy: 'auto'` 来源追踪。

#### 轨 3：Mini-C 编译器工作台（`author-ui-compiler` 独占）
- **[NEW]** `src/computing/compiler/autoSolvePlan.ts`：为 `C01–C06` 生成 3 阶段演示计划（源码流式写入 → 3 关键 AST 节点四面板聚光灯巡检 → CS-RISC 调用栈/显存平滑步进）。
- **[MODIFY]** `src/computing/compiler/ui/CompilerWorkbench.tsx`、`src/computing/compiler/ui/AstTreeView.tsx`、`src/computing/compiler/ui/compiler.css`：
  - 迁移至统一 `WorkbenchLayout` + `LessonRail` + `LessonActionHeader`（将「下一关」从左下角统一提升到顶部操作头，支持 `C06→N01`）；
  - 精修四段卡片视觉韵律、Token 胶囊与调用栈帧卡片美感；
  - 接入 `useAutoSolveRunner` 完整驱动四段联动演示。
- **[MODIFY]** `tests/unit/compiler.test.ts`、`tests/e2e/compiler.spec.ts`：补充自动解题计划单测，及默认闯关模式下 `C01`/`C04` 自动通关 → 提交 → 进入下一关 E2E。

#### 轨 4：智能计算工作台（`author-ui-neural` 独占）
- **[NEW]** `src/neural/autoSolvePlan.ts`：为 `N01–N08` 编写基于真实张量/Autograd/Attention/Mini-GPT 引擎的专属平滑动画脚本（决策直线 `rAF` 缓动、探针扫频、React Flow 逐边连线 + XOR 弯曲、真实梯度训练、因果遮罩翻转与注意力弧、残差 Block 逐块装配、Mini-GPT 温度实验与逐词生成）。
- **[MODIFY]** `src/neural/ui/NeuralWorkbench.tsx`、`src/neural/ui/LabsIntro.tsx`、`src/neural/ui/LabsTransformer.tsx`、`src/neural/ui/Visualizations.tsx`、`src/neural/ui/neural.css`：
  - 迁移至统一 `WorkbenchLayout` + `LessonRail` + `LessonActionHeader`；
  - **关键修复**：移除旧版载入参考方案直接自判通关的捷径，严格走 `自动通关（平滑演示） → 点击「提交判题」（运行真实 grader） → 亮起「下一关」`；
  - 全面精修 2D 决策热力图、梯度流动画边、注意力弧线与概率柱状图的视觉层次与双主题对比度。
- **[MODIFY]** `tests/unit/neural.test.ts`：验证 `N01–N08` 自动解题计划终态 100% 通过 `gradeNeuralLevel()`，且确认“未点击提交前不会记录通关”。

---

### 3.3 Swarm 执行编排与收口（Wave A → Wave B → Wave C）
```mermaid
flowchart LR
    WA["Wave A（串行契约与 UI Kit）\nauthor-design-kit\nDESIGN.md v2 + theme.css + contracts/catalog/storage\n+ autoSolve.ts + 统一三栏与操作头组件 + TopBar/Home"]
    subgraph WB["Wave B（四轨并行重构 + 独立只读审查）"]
        L["author-ui-logic\n.worktrees/ui-logic"]
        R["author-ui-risc\n.worktrees/ui-risc"]
        C["author-ui-compiler\n.worktrees/ui-compiler"]
        N["author-ui-neural\n.worktrees/ui-neural"]
        V["verifier-ui (只读)\n逐轨审查视觉规范与真判题"]
    end
    WC["Wave C（集成 E2E、全站截图取证与交接更新）\nauthor-e2e-polish + verifier-ui 终验签收"]
    WA --> WB --> WC
```

---

## 4. Verification Plan（自动化与实机视觉验收）

### Automated Tests（全量零跳过门禁）
```bash
cd /Users/chenhongxuan/Downloads/计算机科学基础/my-workshop

# 1. 文档规范与架构边界硬门禁（AGENTS<=150L, HANDOFF<=35L, 零死链, 严禁跨轨导入）
npm run check:hygiene

# 2. 全量单元测试（Vitest：既有 122 项 + 新增 autoSolve / 跨阶段跳转 / 4 轨演示计划全通单测）
npm test

# 3. 严格 TypeScript 编译与 Vite 生产构建（确认懒加载分包与零类型错误）
npm run build

# 4. Playwright 真浏览器端到端验收（覆盖默认闯关模式下 4 个工作台的完整「自动通关 → 观看过程 → 点击提交 → 进入下一关」闭环 + 暗色/亮色零报错）
npm run test:e2e
```

### Manual & Visual Verification（实机截图与人工复核）
由独立只读核验者对生产包 `vite preview` 截取 1440×900 实机对比图并嵌入 `walkthrough.md`：
1. 升级后的双主题首页（白昼蓝图纸墨 / 暗室示波器）与精简顶栏；
2. 4 大工作台统一三栏骨架与顶部操作头对比（`Logic L05`、`CS-RISC R06`、`Mini-C C04`、`Neural N06/N08`）；
3. **「自动通关」动画进行态截图**（展示实时进度条、中文解说与中途「停止」按钮）及 **提交通过后的通关条与「下一关」高亮状态**。
