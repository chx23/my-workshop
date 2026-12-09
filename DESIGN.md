# DESIGN.md — CS Workshop 视觉系统与组件规范

> 本文件是 `my-workshop` 视觉 Token、双主题配色、双主线语义色、排版、间距与动效的唯一真相源。所有 CSS 变量落地于 [src/platform/theme.css](./src/platform/theme.css)，任何子模块 UI 不得硬编码脱离 Token 的明暗色值。

---

## 1. 设计理念：双主题学术工坊

- **默认主题：学术白昼纸墨风（Academic Paper Workbench，`data-theme="light"`）**
  - 灵感来自精密工程坐标纸与清华大学课程讲义：温润纸白画布 `#F7F8FA`、纯白功能卡片 `#FFFFFF`、克制的点阵辅助线与清晰墨色文字，长时间阅读与课堂投影零视觉疲劳。
- **切换主题：工程深色暗室风（Lab Dark，`data-theme="dark"`）**
  - 深岩灰画布 `#0F1419`、抬升卡片 `#161D26`，高对比度信号线与张量热力图，适合夜间实验与逻辑示波器/显存观察。
- **双主线语义识别**：
  - **计算系统主线（Computing Track）**：精密翡翠绿 `#18846F`（主交互与逻辑高电平）+ 钢蓝 `#2563EB`（总线、数据流、控制通路）。
  - **智能计算主线（Neural Track）**：神经琥珀 `#D97706`（主交互与正权重/激活）+ 深靛蓝 `#4F46E5`（注意力弧线、嵌入空间与 Transformer 模块）。

---

## 2. 颜色 Token 对照表

### 2.1 基础表面与文本 Token

| CSS 变量 | Light（Academic Paper） | Dark（Lab Dark） | 语义用途 |
|---|---|---|---|
| `--bg-canvas` | `#F7F8FA` | `#0F1419` | 全局页面背景与画布底色 |
| `--bg-surface` | `#FFFFFF` | `#161D26` | 卡片、顶栏、侧边栏主表面 |
| `--bg-surface-subtle` | `#EEF1F6` | `#1E2733` | 输入框、代码/寄存器槽位、表头底色 |
| `--bg-surface-elevated` | `#FFFFFF` | `#222D3B` | 浮层、抽屉、弹出提示 |
| `--grid-dot` | `#D7DFEA` | `#273446` | 画布点阵参考网格点 |
| `--ink-primary` | `#111827` | `#F1F5F9` | 主标题、正文与关键数值 |
| `--ink-secondary` | `#4B5563` | `#94A3B8` | 副标题、课本出处、辅助说明 |
| `--ink-muted` | `#6B7280` | `#64748B` | 占位符、禁用标签、次要刻度 |
| `--border-subtle` | `#E2E8F0` | `#243040` | 卡片分割线、表格细线 |
| `--border-strong` | `#CBD5E1` | `#36465B` | 按钮描边、聚焦外框、交互卡片边界 |

### 2.2 双主线语义色 Token

| CSS 变量 | Light | Dark | 语义用途 |
|---|---|---|---|
| `--computing-primary` | `#18846F` | `#2DD4BF` | 计算主线主色、门级高电平、按钮强调 |
| `--computing-primary-soft` | `#E6F5F1` | `#123431` | 计算主线徽章底色、选中高亮背景 |
| `--computing-secondary` | `#2563EB` | `#60A5FA` | 总线脉冲、寄存器/内存数据通路、AST 联动 |
| `--computing-secondary-soft` | `#EFF6FF` | `#172554` | 钢蓝次级提示底色 |
| `--neural-primary` | `#D97706` | `#F59E0B` | 智能主线主色、正权重/神经元激活 |
| `--neural-primary-soft` | `#FEF3C7` | `#3B2608` | 智能主线徽章底色、选中高亮背景 |
| `--neural-secondary` | `#4F46E5` | `#818CF8` | 注意力权重连线弧、嵌入投影、Transformer 模块 |
| `--neural-secondary-soft` | `#EEF2FF` | `#1E1B4B` | 靛蓝次级底色、Softmax/Attention 卡片 |

### 2.3 状态与信号语义 Token

| CSS 变量 | Light | Dark | 用途 |
|---|---|---|---|
| `--status-success` | `#15803D` | `#4ADE80` | 判题通过、测试通过、合法连接 |
| `--status-success-soft` | `#DCFCE7` | `#143322` | 通过徽章背景 |
| `--status-warning` | `#B45309` | `#FBBF24` | 演示参考模式、悬空端口警告、学习率过高 |
| `--status-warning-soft` | `#FEF3C7` | `#3A2A0A` | 警告提示条背景 |
| `--status-danger` | `#DC2626` | `#F87171` | 冲突信号 `X`、位宽不匹配、除零/栈溢出故障 |
| `--status-danger-soft` | `#FEE2E2` | `#3B1518` | 错误诊断面板背景 |
| `--signal-low` | `#94A3B8` | `#475569` | 数字电路逻辑 `0` |
| `--signal-high` | `#18846F` | `#2DD4BF` | 数字电路逻辑 `1` |
| `--signal-unknown` | `#D97706` | `#F59E0B` | 未定义/高阻信号 `X/Z` |

---

## 3. 排版、间距与圆角 Token

### 3.1 字体栈与字阶
- `--font-sans`: `'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, -apple-system, sans-serif`
- `--font-mono`: `'JetBrains Mono', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', monospace`
- 所有二进制、十六进制地址、寄存器值、时钟周期、Loss/梯度/概率数值 **必须启用** `font-variant-numeric: tabular-nums;` 以避免单步运行时数字抖动。
- 字阶：
  - `--text-xs: 0.75rem`（12px，标签/位号/端口名）
  - `--text-sm: 0.875rem`（14px，面板正文与控件）
  - `--text-base: 1rem`（16px，页面引导说明）
  - `--text-lg: 1.125rem`（18px，卡片与区段标题）
  - `--text-xl: 1.375rem`（22px，工坊子标题）
  - `--text-2xl: 1.75rem`（28px，首页主标题）

### 3.2 间距、圆角与阴影
- 间距：`--space-1: 4px`、`--space-2: 8px`、`--space-3: 12px`、`--space-4: 16px`、`--space-5: 20px`、`--space-6: 24px`、`--space-8: 32px`。
- 圆角：`--radius-sm: 6px`、`--radius-md: 10px`、`--radius-lg: 14px`、`--radius-pill: 9999px`。
- 阴影：
  - Light：`--shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05)`，`--shadow-md: 0 6px 18px rgba(15, 23, 42, 0.08)`。
  - Dark：`--shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35)`，`--shadow-md: 0 8px 24px rgba(0, 0, 0, 0.45)`。

---

## 4. 动效规范与无障碍

- 时长：`--motion-fast: 120ms`（按钮/Tab 切换）、`--motion-base: 220ms`（卡片展开、栈帧进出、信号状态过渡）、`--motion-slow: 420ms`（总线脉冲、反向传播梯度流虚线动画）。
- 缓动：`--ease-standard: cubic-bezier(0.2, 0.8, 0.2, 1)`。
- **强制无障碍规则**：在 `@media (prefers-reduced-motion: reduce)` 下，将所有动画时长收敛为 `0.01ms` 并停止持续循环的脉冲/流动动画。
- 所有可点击按钮、Tab、主题/解锁开关必须具有清晰的 `:focus-visible` 2px 轮廓环与可读 `aria-label` 或文本标签。

---

## 5. 核心壳层布局约定

1. **TopBar（固定高度 `56px`）**：左侧品牌与首页返回 + 中部主线导航（首页 / 计算系统：门级·CS-RISC·Mini-C / 智能计算）+ 右侧模式切换（闯关学习 / 演示全解锁）、存档导入导出按钮、主题切换（Light / Dark）。
2. **TrackHome（双主线平台首页）**：双主线进度总览卡片 + 4 阶段（逻辑门 / CS-RISC-16 / Mini-C / 智能计算）进度条与一键直达卡片 + 关卡/沙盒快捷网格。
3. **Workbench 通用三栏布局（桌面 `>= 1100px`）**：左栏关卡导航与任务面板（`260–300px`）+ 中栏核心交互画布/编辑器（自适应弹性主视区）+ 右栏观测/诊断/课程对照面板（`300–360px`）；窄屏自动折行堆叠，无水平溢出。
4. **CourseContrastCard**：统一承载《计算机科学基础》课件对照说明（如 Carry vs 有符号溢出 `V`、课件 p17 锁存器 vs DFF、字寻址 vs Appendix C 字节寻址、值传递 vs 引用传递、ResNet 残差连接等）。
