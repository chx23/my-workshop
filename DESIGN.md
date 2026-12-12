# DESIGN.md — CS Workshop v5「深入硅片」视觉与交互规范

> 视觉 Token、3D 舞台、2D 浮层、关卡生命周期与文案规范的唯一真相源。Token 落地于 [src/platform/theme.css](./src/platform/theme.css)，组件落地于 [src/platform/ui/kit.tsx](./src/platform/ui/kit.tsx) 与 [src/platform/three/primitives.tsx](./src/platform/three/primitives.tsx)。世界作者只消费 Token 与共享组件，不私造颜色、按钮或面板。

## 1. 设计立意

- **主题**：以微距镜头观察一枚可以拆解的处理器。冷白柔光衬托钛银封装和陶瓷基板，键合线用暖金，数据在铜质走线上流动。
- **单一暗色主题**，不维护浅色。可读性靠「低画质 / 高对比」开关保障，而不是第二套配色。
- **3D 演现象，2D 做精确操作**：三维主舞台负责“看见”（数据包飞、树生长、球滚下损失曲面），玻璃浮层负责“动手”（写代码、拖滑块、填真值表）。判题永远由真实引擎完成。
- **一处大胆**：每个页面只允许一个视觉焦点（地图上是芯片，关卡里是主舞台），其余元素克制。

## 2. 颜色 Token

| 变量 | 值 | 用途 |
|---|---|---|
| `--wafer` | `#070816` | 全局底色、3D 背景与雾 |
| `--oxide` / `--oxide-2` | `#101528` / `#1c2539` | 实体面板、凹槽 |
| `--film` / `--film-strong` | 半透明靛蓝 | 玻璃浮层（`.chip`） |
| `--line` / `--line-strong` | 15% / 32% 钛银 | 1px 分割与描边 |
| `--ink` / `--ink-2` / `--ink-3` | `#edf1f7` / `#b9c5d5` / `#919fb8` | 正文 / 次要 / 弱化 |
| `--gold` | `#f5c451` | 逻辑 1、主操作（提交判题）、完成发光 |
| `--cyan` | `#57e3f0` | 数据流、总线、选中 |
| `--violet` | `#a285ff` | **只用于自动通关**：按钮、进度条、`自动通关` 徽章 |
| `--coral` | `#ff6b81` | 错误、反例、冲突 |
| `--green` | `#6ef0a6` | 判题通过、命中 |
| `--bit-0` | `#2a2f5a` | 逻辑 0、未点亮 |

世界强调色（`--w-<id>`，用于地图区块、世界标题、关卡编号描边）：bits 金 `#f5c451`、logic 青 `#57e3f0`、cpu 橙 `#ff9a4d`、compiler 紫 `#a285ff`、os 绿 `#6ef0a6`、algo 蓝 `#5aa9ff`、ai 粉 `#ff6fcf`、theory 月白 `#e8e4ff`。3D 中统一从 [primitives.tsx](./src/platform/three/primitives.tsx) 的 `COLORS` 取值。

## 3. 字体与排版

- UI：Space Grotesk Variable + 系统中文黑体（PingFang SC / Noto Sans SC）。代码与数值：JetBrains Mono Variable。均经 `@fontsource-variable` 本地打包，运行时零联网。
- 字号阶梯：12 / 13 / 15 / 18 / 24 / 34 / 56（`--t-xs` … `--t-3xl`）。正文 15px，行长 ≤ 40 个汉字。
- 关卡编号（如 `R04`）用**芯片丝印描边字**（透明填充 + 世界色描边），是全站唯一的装饰字形。
- 禁用模板化写法：全大写眉标、`A · B · C` 中点串、按钮尾部 `→`、只给标题中一个词换色。

## 4. 形状与组件

- **芯片封装面板 `.chip`**：右上与左下切角（`--cut` 10px / `--cut-lg` 16px），切角处有对角细线。内容必须包在 `.chip__body` 内（提供内边距）。变体：`chip--strong`（更不透明）、`chip--lg`（大切角）。
- **按钮 `.btn`**：`primary` 金底深字 = 提交 / 开始；`auto` 紫 = 自动通关；`quiet` = 次要。尺寸 `sm` / `lg` / `icon`。按钮文案说清结果（「提交判题」而非「确定」）。
- 其余：`Segmented`、`Slider`、`Toggle`、`Tabs`、`Stat`、`Modal`、`toast()`、`CodeEditor`（CodeMirror 6，支持执行行 / 联动行 / 错误行高亮与断点槽）。全部见 [kit.tsx](./src/platform/ui/kit.tsx)。

## 5. 3D 舞台规范

- 页面通过 [Surface.tsx](./src/platform/three/Surface.tsx) 的 Stage 发布场景。同画质切页复用一个 WebGL 画布与 [Stage.tsx](./src/platform/three/Stage.tsx) 里的渲染器。共享雾、星云 + 微尘背景、程序生成的影棚环境反射（[env.tsx](./src/platform/three/env.tsx)，不加载 HDR）、开场镜头 rig、high 档才开 Bloom / 移轴景深 / ToneMapping / Noise / Vignette。
- **画质分档**：`auto` 根据核数 / 移动端 / reduced-motion 决定 `high` 或 `low`；URL `?quality=low` 强制低档（e2e 使用）。low 档不开后处理、倒影与阴影、减少粒子；材质与环境反射两档都有。无 WebGL 时显示 2D 提示。
- **特效阶梯**（[fxStore.ts](./src/platform/three/fxStore.ts)，仅 high 档）：4 全开 → 3 去景深 → 2 去地面倒影 → 1 冻结阴影及降低粒子密度 → 0 限制像素比；按帧率逐级加减，跨页保留。三角形超过 25 万的场景冻结阴影、停止倒影；`workspace` 布局不开倒影。
- **材质**：器件用 `meshPhysicalMaterial`（清漆 + 走线发光贴图）；"玻璃"= 半透明物理材质 + `depthWrite={false}`。**禁止** `iridescence`、`transmission`、运行中新增材质或灯光（首次编译会卡顿数秒，已实测）；同一像素上不得堆叠成千上万个叠加混合粒子。
- 共享原语：`DieFloor`（晶圆网格地面，世界色仅以 ~28% 混入分区线）、`ChipBlock`、`FlowPath`（光管 + 流动数据包）、`Packet`、`PulseRing`、`InstancedCells`（实例化发光格子，≥ 50 个重复物体必须用它）、`Label`（自研 DOM 标签，不用 drei `Html`，避免 React 19 卸载报错）。
- 镜头：主体放在画面右侧 2/3，给左侧或右侧浮层留出空间；不得让关键物体落在浮层下。
- 动效：首页、背景与转场允许自主运动；关卡内只有开场镜头与数据流动主动运动，其余运动都应回应玩家操作。尊重 `prefers-reduced-motion` 与设置里的「动效：减弱」（跳过开场与转场、首页电子群定格、停止循环脉冲）。
- 镜头跟随：场景可用 `useStageCamera.focusPoint()` 在有意义的事件上推近，不逐帧抢镜头；双击空地回到默认视角。

## 5.1 转场与声音

- **转场导演**（[src/platform/transition/](./src/platform/transition/)）：所有站内跳转走 `navigate(route, fromEvent(e))`。三段式：OUT（面板退场 + 镜头朝点击处俯冲 + 带目的地主题色的光幕合拢，260 ms）→ HOLD（新页面在光幕后装载，等首帧或 900 ms）→ IN（光幕打开 + 新镜头拉出 + 面板依次入场，410 ms）。类型：地图↔世界↔关卡为 `dive` / `back`，关卡→下一关为 `slide`，浏览器前进后退只播短 `pop`。
- **声音**（[src/platform/audio/](./src/platform/audio/)）：全部 WebAudio 实时合成，不下载音频；默认开、顶栏一键静音并记住（独立本地键 `cs-workshop:prefs:v1`，不进存档）。按钮由全局监听自动发声（`data-silent` 可关）；场景只在三维内的直接操作上调用 `sfx()`。浏览器要求首次点击后才出声。

## 6. 页面与关卡布局

- **首页** `#/` 左边放标题、主操作与进度，底部八个世界始终可选。高档 36,000、低档 12,000 颗粒子，作为辅助图形。按[六幕时钟](./src/platform/map/acts.ts)依次上电、运算、拆解、微观探索、重组、静息，随机变化各幕时长与巡视区域。滚轮或拖动接管相机，支持暂停、拆解、复位。保留游戏内和系统减弱动效选项。
- **世界** `#/w/<id>` 左侧列表和三维节点共享悬停与当前关。八种[装置](./src/platform/map/WorldMachines.tsx)只负责空间组织，解锁与顺序由课程目录决定。
- **关卡** `#/w/<id>/<lesson>` 任务区可收起，默认宽度 340px，复杂编辑器 312px。工作区默认占 38%，可拖动分隔条或用左右键调整至 30%–54%，双击还原。超高分辨率限制三维缓冲区的像素总数，文字按原生分辨率绘制。
- **生命周期** 可跳过开场，再挑战和提交判题。通过后结果卡从侧面进入，保留中间演出和立即下一关操作。重新观察会收起任务并按原状态重新挂载三维演出。草稿按原键保存，未完成写入的操作在退场或刷新时刷入存档。
- **自动通关**：0.5× / 1× / 2× / 4×、暂停 / 继续 / 停止；演示派发与玩家相同的动作，停在“待提交”，玩家点「提交判题」后来源记为 `auto`。

## 7. 文案

- 白话优先：先说现象，再给术语（「栈指针往下走了一格」→「SP 减 2」）。
- 每关 `brief`：一句目标、可选步骤、三级提示（方向 → 方法 → 几乎答案）、可选课本对照、一句收获。
- 错误信息说清楚哪里错、怎么改，不道歉、不含糊。
