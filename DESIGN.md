# DESIGN.md — CS Workshop 视觉系统与组件规范（v2）

> 本文件是 `my-workshop` 视觉 Token、三层精密仪器表面纵深、双主题配色、双主线与自动通关语义色、统一三栏工作台骨架及动效规范的唯一真相源。所有 CSS 变量落地于 [src/platform/theme.css](./src/platform/theme.css)，所有子模块 UI 必须消费规范 Token 与共享壳层组件，严禁硬编码脱离双主题的色值或私自重写三栏操作头。

---

## 1. 设计理念：精密仪器与瑞士工程图册（v2）

- **默认主题：白昼蓝图纸墨（Blueprint Paper，`data-theme="light"`）**
  - 低饱和冷灰底板 `#F3F6FA`、嵌入式仪器凹槽 `#E9EEF5` 与纯白功能表面 `#FFFFFF` 拉开清晰的三层空间纵深；克制点阵与 1px 细线框让电路、寄存器、AST 与注意力矩阵在投影与长时间阅读中保持高辨识度。
- **切换主题：示波器暗室（Oscilloscope Dark，`data-theme="dark"`）**
  - 深炭蓝底板 `#0A0F16`、深凹槽视窗 `#0F1622` 与抬升表面 `#151F2E`，辅以极微弱顶边高光（`inset 0 1px 0 rgba(255, 255, 255, 0.045)`）和清晰的次级边框，确保夜间实验的高对比度与低眩光。
- **语义识别体系**：
  - **计算系统主线（Computing Track）**：精工翡翠 `#0F766E` / `#2DD4BF`（主交互与逻辑高电平）+ 信号钴蓝 `#1D4ED8` / `#60A5FA`（总线脉冲、数据通路、AST 联动）。
  - **智能计算主线（Neural Track）**：温润琥珀 `#C2610C` / `#F59E0B`（主交互与神经元激活）+ 深靛蓝 `#4338CA` / `#818CF8`（自注意力连线弧、嵌入空间与 Transformer 模块）。
  - **自动通关演示语义（Auto-Solve Accent）**：演示紫靛 `#6D28D9` / `#A78BFA`，专用于全站 34 关的「自动通关」按钮、演示进度条与 `自动通关` 完成徽章，与实心主操作按钮「提交判题」形成清晰主次区分。

---

## 2. 颜色 Token 对照表

### 2.1 三层精密表面与文本 Token

| CSS 变量 | Light（蓝图纸墨） | Dark（示波器暗室） | 语义用途 |
|---|---|---|---|
| `--bg-canvas` | `#F3F6FA` | `#0A0F16` | Level 0：全局底板与工作台外框背景 |
| `--bg-well` | `#E9EEF5` | `#0F1622` | Level 1：嵌入式仪器凹槽（电路画布、Datapath、代码区、图表、分段导航轨） |
| `--bg-surface` | `#FFFFFF` | `#151F2E` | Level 2：主面板、卡片、顶栏、侧边栏表面 |
| `--bg-surface-subtle` | `#EFF3F8` | `#1A2536` | 次级输入槽位、表头、控件静默底色 |
| `--bg-surface-elevated` | `#FFFFFF` | `#1C293B` | Level 3：弹窗、悬浮提示、分段导航选中底托 |
| `--grid-dot` | `#CFD9E6` | `#233246` | 仪器画布点阵辅助网格点 |
| `--ink-primary` | `#0F172A` | `#F1F5F9` | 主标题、正文与关键数值 |
| `--ink-secondary` | `#475569` | `#94A3B8` | 副标题、课本出处、说明文案 |
| `--ink-muted` | `#64748B` | `#64748B` | 禁用标签、占位符、辅助刻度 |
| `--border-subtle` | `#DCE3EE` | `#223044` | 1px 细线分割与卡片边框 |
| `--border-strong` | `#C1CDDF` | `#344760` | 控件边界、焦点参照、交互描边 |
| `--rim-highlight` | `inset 0 1px 0 rgba(255, 255, 255, 0.7)` | `inset 0 1px 0 rgba(255, 255, 255, 0.045)` | 精密表面微弱顶边高光 |

### 2.2 双主线与自动通关语义色 Token

| CSS 变量 | Light | Dark | 语义用途 |
|---|---|---|---|
| `--computing-primary` | `#0F766E` | `#2DD4BF` | 计算主线主操作、门级高电平 |
| `--computing-primary-soft` | `#E6F6F4` | `#103431` | 计算主线徽章底色、选中背景 |
| `--computing-secondary` | `#1D4ED8` | `#60A5FA` | 总线脉冲、数据通路、AST 联动、焦点环 |
| `--computing-secondary-soft` | `#EAF1FF` | `#172554` | 钴蓝次级提示底色 |
| `--neural-primary` | `#C2610C` | `#F59E0B` | 智能主线主操作、正权重与神经元激活 |
| `--neural-primary-soft` | `#FEF3E6` | `#3A2507` | 智能主线徽章底色、选中背景 |
| `--neural-secondary` | `#4338CA` | `#818CF8` | 自注意力弧线、嵌入投影、Transformer 模块 |
| `--neural-secondary-soft` | `#EEF0FF` | `#1E1B4B` | 靛蓝次级底色、Softmax/Attention 卡片 |
| `--autosolve-accent` | `#6D28D9` | `#A78BFA` | 全站「自动通关」按钮、演示进度条与 `auto` 标记 |
| `--autosolve-accent-soft` | `#F3EEFF` | `#261A44` | 自动通关提示条与完成徽章底色 |
| `--autosolve-accent-border` | `#C4B5FD` | `#6D28D9` | 自动通关按钮与演示条边框 |
| `--on-accent-autosolve` | `#FFFFFF` | `#14092A` | 自动通关高对比前景色 |

### 2.3 状态与信号语义 Token

| CSS 变量 | Light | Dark | 用途 |
|---|---|---|---|
| `--status-success` | `#15803D` | `#4ADE80` | 独立通关、判题通过、合法连接 |
| `--status-success-soft` | `#DCFCE7` | `#123322` | 通过横幅与成功徽章背景 |
| `--status-warning` | `#B45309` | `#FBBF24` | 演示参考模式、悬空端口警告、学习率过高 |
| `--status-warning-soft` | `#FEF3C7` | `#3A2A0A` | 警告提示条背景 |
| `--status-danger` | `#DC2626` | `#F87171` | 冲突信号 `X`、位宽不匹配、运行时 `FAULT` |
| `--status-danger-soft` | `#FEE2E2` | `#3B1518` | 错误诊断面板背景 |
| `--signal-low` | `#94A3B8` | `#475569` | 数字电路逻辑 `0` |
| `--signal-high` | `#0F766E` | `#2DD4BF` | 数字电路逻辑 `1` |
| `--signal-unknown` | `#C2610C` | `#F59E0B` | 未定义/高阻信号 `X/Z` |

---

## 3. 排版、间距与表面形状

### 3.1 字体栈与排版纪律
- `--font-sans`: `'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, -apple-system, sans-serif`
- `--font-mono`: `'JetBrains Mono', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', monospace`
- 所有二进制、十六进制地址、寄存器值、时钟周期、步骤计数与 Loss/梯度/概率数值 **必须启用** `font-variant-numeric: tabular-nums;`（`.cw-mono`），避免刷新时水平抖动。
- 标题统一采用紧凑字距（`-0.02em`），正文与说明段落行长严格控制在 `68ch` 以内以保证易读性。
- 字阶：
  - `--text-xs: 0.75rem`（12px，标签、位号、徽章、端口名）
  - `--text-sm: 0.875rem`（14px，面板正文、控件与列表项）
  - `--text-base: 1rem`（16px，引导说明与卡内正文）
  - `--text-lg: 1.125rem`（18px，卡片与工作台主标题）
  - `--text-xl: 1.375rem`（22px，分区标题）
  - `--text-2xl: 1.875rem`（30px，首页显示标题）

### 3.2 间距、圆角与阴影
- 间距：`--space-1: 4px`、`--space-2: 8px`、`--space-3: 12px`、`--space-4: 16px`、`--space-5: 20px`、`--space-6: 24px`、`--space-8: 32px`。
- 圆角层级：控件与芯片 `--radius-sm: 6px`，凹槽与内嵌面板 `--radius-md: 10px`，主卡片与弹窗 `--radius-lg: 14px`，胶囊 `--radius-pill: 9999px`。
- 阴影：
  - Light：`--shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05)`，`--shadow-md: 0 8px 24px rgba(15, 23, 42, 0.09)`，`--shadow-well: inset 0 1px 2px rgba(15, 23, 42, 0.06)`。
  - Dark：`--shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.4)`，`--shadow-md: 0 10px 28px rgba(0, 0, 0, 0.55)`，`--shadow-well: inset 0 1px 3px rgba(0, 0, 0, 0.42)`。

---

## 4. 统一三栏工作台骨架与共享 UI 套件

全部 4 个工作台必须复用 `src/platform/components/` 下的标准化组件，严禁各自定制列宽或操作头样式：

1. **`WorkbenchLayout`**（[WorkbenchLayout.tsx](./src/platform/components/WorkbenchLayout.tsx)）：
   - 桌面宽屏（`>= 1200px`，针对 `1440×900` 与 `1280×800` 优化）采用零外层滚动驾驶舱网格（`.cw-wb-layout`）：**`232px / minmax(0, 1fr) / 320px`**，`height` 与 `max-height` 锁定为 `calc(100dvh - var(--topbar-height))`（`overflow: hidden`），三栏均为 `height: 100%; min-height: 0; overflow: hidden;` 纵向弹性容器，仅在内部有界列表/面板（`.cw-pane-scroll`）中局部滚动。
   - 配套零滚动工具类：`.cw-cockpit-body`（中栏主画布弹性容器）、`.cw-cockpit-split`（中栏多面板网格容器）与 `.cw-pane-scroll`（有界局部滚动容器）。
   - `< 1200px` 自动退化为单栏自适应流式布局（`height: auto; max-height: none; overflow: visible;`），保证零水平溢出与零裁剪。
2. **`LessonRail`**（[LessonRail.tsx](./src/platform/components/LessonRail.tsx)）：
   - 适配 `232px` 紧凑左栏（区块内边距 `8px 10px`、单行关卡项高度 `30px`），展示阶段标题、进度胶囊（`X/N`）、可滚动关卡列表（左侧 3px 激活指示条 + 五态图标：`✓` 独立通关、`✦` 自动通关、`◈` 演示参考、`○` 待完成、`🔒` 需前置）、有界 `extraContent` 工具槽以及底部常驻自由沙盒入口。
3. **`LessonActionHeader`**（[LessonActionHeader.tsx](./src/platform/components/LessonActionHeader.tsx)）：
   - 紧凑单行操作头（约 `52–58px`）：左侧顶行同行排布 `[关卡号] 标题 · 课本出处 · 状态徽章`，次行提供单行截断的一句话目标（悬浮 `title` 展示完整文案）；
   - 右侧操作群保持全站**唯一固定顺序与文案**：
     1. 非沙盒关卡展示 **「自动通关」**（`data-testid="auto-solve-btn"`，闯关模式与演示模式均可用；运行态切换为 `演示中...` / `已暂停` + **「停止」** `data-testid="auto-solve-stop-btn"`）；
     2. **「重置」**（`data-testid="lesson-reset-btn"`）；
     3. 非沙盒关卡展示实心主按钮 **「提交判题」**（`data-testid="submit-grade-btn"`；自动演示进入 `ready_to_submit` 后亮起柔和呼吸引导环 `data-ready-pulse="true"`）；
     4. **「下一关」**（`data-testid="next-lesson-btn"`，按 `getNextLessonTarget()` 无缝衔接段内下一关及跨阶段 `L14→R01`、`R06→C01`、`C06→N01`、`N08→S-NEURAL`）。
   - 内嵌按需展开的紧凑单行 **`AutoSolveBar`**（`~34px`，`data-testid="auto-solve-bar"`）与 **`SubmissionBanner`**（`~36px`，`data-testid="submission-banner"`，判题通过后提供内联「进入下一关 →」直达按钮）。
4. **`TopBar` 与 `TrackHome`**：
   - `TopBar`（[TopBar.tsx](./src/platform/components/TopBar.tsx)，`--topbar-height: 48px`，内边距 `4px 14px`）采用三段式架构：左侧精工品牌与 `X/34` 进度胶囊；中部凹槽式分段导航轨（5 视图一键切换）；右侧聚焦「模式切换」+「存档工具组（导出/导入/重置）」+「主题切换」。
   - `TrackHome` 采用不对称精密首屏（左栏标题、核心价值与智能继续学习 CTA；右栏双主线进度与三来源统计仪表卡）、带克制矢量工程底纹的双主线大卡、统一对齐的四阶段网格与 5 态关卡芯片图例。
5. **`CourseContrastCard`**：统一承载课程跨章对照卡片（双列凹槽对照 + 底部核心结论条）。

---

## 5. 零滚动桌面驾驶舱规格、人因节奏自动通关与无障碍

- **桌面零滚动驾驶舱基线（`>= 1200px`，适配 `1440×900` 与 `1280×800`）**：
  - 顶栏高度锁定 `--topbar-height: 48px`（`padding: 4px 14px`）；工作台主体 `.cw-wb-layout` 严格锁定 `height: calc(100dvh - var(--topbar-height))` 与 `max-height: calc(100dvh - var(--topbar-height))`，采用 **`232px / minmax(0, 1fr) / 320px`** 三栏配比，为中央主画布释放 `+68px` 横向操作空间；
  - 左右栏（`.cw-wb-left` / `.cw-wb-right`）与中栏（`.cw-wb-center`，`padding: 10px 12px; gap: 8px`）均以 `height: 100%; min-height: 0; overflow: hidden;` 阻止外层页面滚动，内部通过 `.cw-cockpit-body`、`.cw-cockpit-split` 与 `.cw-pane-scroll` 实现有界分屏与局部滚动；`< 1200px` 视口平滑退化为单栏自然高度流（`height: auto; max-height: none; overflow: visible;`）。
- **基础动效时长**：`--motion-fast: 120ms`（悬停/Tab 切换）、`--motion-base: 220ms`（横幅展开、栈帧进出、信号过渡）、`--motion-slow: 420ms`（总线脉冲、梯度回传流动）；统一缓动 `--ease-standard: cubic-bezier(0.2, 0.8, 0.2, 1)`。
- **人因节奏自动通关与倍速/暂停控制条**（落地于 [src/platform/autoSolve.ts](./src/platform/autoSolve.ts) 与 [LessonActionHeader.tsx](./src/platform/components/LessonActionHeader.tsx)）：
  - 单行 `AutoSolveBar`（`~34px` 高，底边内嵌 `3px` 进度条）包含：步骤胶囊（`步骤 X/N`）、单行省略并带悬浮提示的解说文案、实时倍速分段切换器 **`0.5x / 1x / 2x`**（`data-testid="auto-solve-speed-0.5"` / `"auto-solve-speed-1"` / `"auto-solve-speed-2"`，默认 `1x`，跨关切换时保留用户所选倍速）、**暂停/继续**按钮（`data-testid="auto-solve-pause-btn"`，在「暂停」与「继续」间实时切换，复位/切关自动归零 `isPaused=false`）及内联 **停止**按钮（`data-testid="auto-solve-bar-stop-btn"`）；
  - `sleepAbortable` 将等待切分为约 `40ms` 响应切片，`tweenValues` 按帧累积虚拟进度 `dt * speed`（暂停时冻结 `dt = 0`），`streamLines` 按片响应倍速与暂停，确保在任意步骤中途切换 `0.5x / 1x / 2x` 或点击暂停/继续均**立即生效**；
  - 全程绑定 `AbortSignal`：用户点击「停止」、点击「重置」、切换关卡或手动编辑时（含暂停态中止）均立即干净退出并返回 `false`，保证后续步骤永不执行并释放所有定时器/动画帧；
  - 演示完成进入 `ready_to_submit` 后，**绝不绕过或代点「提交判题」**，仅以克制呼吸环提示用户点击提交触发真实判题引擎；
  - 在 `@media (prefers-reduced-motion: reduce)` 下，CSS 动效收敛至 `0.01ms` 且 `sleepAbortable` / `tweenValues` / `streamLines` 自动将每步时长压缩至 `<= 30ms`，保持清晰可读且零晃眼。
- 所有交互控件必须具备 2px `:focus-visible` 焦点轮廓与清晰的 `aria-label`、`aria-pressed` 或可读文本。
