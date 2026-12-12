# DESIGN.md — CS Workshop v6「像素之下」视觉与交互规范

> 视觉 Token、3D 舞台、2D 浮层、关卡生命周期与文案规范的唯一真相源。Token 落地于 [src/platform/theme.css](./src/platform/theme.css)，组件落地于 [src/platform/ui/kit.tsx](./src/platform/ui/kit.tsx) 与 [src/platform/three/primitives.tsx](./src/platform/three/primitives.tsx)。世界作者只消费 Token 与共享组件，不私造颜色、按钮或面板。

## 1. 设计立意

- **主题**　镜头从一台发光迷宫游戏机深入到存储、编译和门电路。冷白柔光照亮钛银封装，金色强调通电和操作，青色表示数据流。
- **单一暗色主题**，不维护浅色。可读性靠「低画质 / 高对比」开关保障，而不是第二套配色。
- **共同状态**　推杆、焊盘、调度盘等三维操作和精细控件派发相同动作。拖拽先捕获指针，结束或取消后归还相机，保留键盘途径。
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
| `--violet` | `#a285ff` | 演示、搜索访问标记 |
| `--coral` | `#ff6b81` | 错误、反例、冲突 |
| `--green` | `#6ef0a6` | 判题通过、命中 |
| `--bit-0` | `#2a2f5a` | 逻辑 0、未点亮 |

世界强调色（`--w-<id>`，用于地图区块、世界标题、关卡编号描边）：bits 金 `#f5c451`、logic 青 `#57e3f0`、cpu 橙 `#ff9a4d`、compiler 紫 `#a285ff`、os 绿 `#6ef0a6`、algo 蓝 `#5aa9ff`、ai 粉 `#ff6fcf`、theory 月白 `#e8e4ff`。3D 中统一从 [primitives.tsx](./src/platform/three/primitives.tsx) 的 `COLORS` 取值。

## 3. 字体与排版

- UI：Space Grotesk Variable，中文为打包的 Noto Sans SC Variable（思源黑体，按 unicode 分片只下载用到的字，`font-display: swap`）。代码与数值：JetBrains Mono Variable，中文同样回落到 Noto Sans SC。均经 `@fontsource-variable` 本地打包，运行时零联网，各平台中文观感一致。
- **字号阶梯**（[theme.css](src/platform/theme.css)，固定 px，不随窗口宽度变化；面板、菜单、对话框宽度固定，字号放大会挤爆它们，大屏用浏览器缩放）：`--t-xs` 12 标签与读数、`--t-sm` 13 次要说明、`--t-md` 15 列表、`--t-read` 16 任务正文、`--t-lg` 18 小标题、`--t-xl` 24、`--t-2xl` 34 关卡编号、`--t-3xl` 56 结算编号；首页大标题单独一档。**可见文字最小 12 px**，三维标签同样适用；直接印在零件上的三维标签（无底色）在 1280×800 下不得宽于零件，用 `node scripts/label-fit-probe.mjs <dev 地址> <输出目录>` 全站检查。一页最多 7 种字号。CSS 与内联样式不得再写死 px 字号。
- 代码、地址、寄存器读数用等宽字。任务、提示与课本对照中的表达式（如 `(a + b) * c`、`[FP + 2]`）由 [prose.ts](src/platform/ui/prose.ts) 自动识别，用等宽字且不拆行；课本页码整体换行。
- 进度全站一种写法：「独立挑战 3/70　检查点 5/73」，数字用等宽字。按键提示用键帽 `<kbd>` + 动词，不写成中点串。
- 封面使用[原创矢量字形](src/platform/console/Title.tsx)与可访问中文标题。章节字距留白，保留关卡编号的丝印描边。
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

- **转场**　[导航导演](src/platform/transition/director.ts)预热目标后提交路由。常驻相机继承当前位置，离场对准触点，在新场景就绪后以旧帧短暂叠化衔接，输入持续可用。探索层在同一坐标系内滑开上层。滚轮只在三维画布接管，反向滚动立即释放惯性锁，编辑区自行处理。
- **声音**　[Web Audio](src/platform/audio/score.ts)在首次操作后按 72 BPM 编排四音主题。深入时弦乐淡出、脉冲前移。全局按键声让位于专用音效，静音及两路音量保存在 `cs-workshop:prefs:v1`，后台挂起。

## 6. 页面与关卡布局

- **首页**　`#/` 左侧标题、右侧游戏机、底部八世界入口。待机演示与玩家局分开。手动干预停止巡视，支持拖动、拆解与复位。`#/atlas` 继续提供[六幕芯片地图](src/platform/map/acts.ts)。
- **世界** `#/w/<id>` 左侧列表和三维节点共享悬停与当前关。八种[装置](./src/platform/map/WorldMachines.tsx)只负责空间组织，解锁与顺序由课程目录决定。
- **关卡** `#/w/<id>/<lesson>` 任务区可收起，默认宽度 340px，复杂编辑器 312px。工作区默认占 38%，可拖动分隔条或用左右键调整至 30%–54%，双击还原。超高分辨率限制三维缓冲区的像素总数，文字按原生分辨率绘制。
- **生命周期**　进入即操作，讲解自主播放。成功后侧边结算，中心留给三维演出，支持重看和下一关。检查点间按原 ID 刷入草稿。
- **自动通关**：0.5× / 1× / 2× / 4×、暂停 / 继续 / 停止；演示派发与玩家相同的动作，停在“待提交”，玩家点「提交判题」后来源记为 `auto`。
- **空状态**　提示页签未打开时说明三级提示的用法；未解锁关卡先说这一关学什么、课本对照，再列前置关卡。

## 6.1 首次引导

- [欢迎卡](src/platform/guide/Guide.tsx)三屏（这是什么、两种玩法、进度怎么算），然后首页 4 步、世界 2 步、关卡 5 步聚光提示。每步只照亮一个带 `data-guide` 锚点的真实控件、配一句话；文案集中在 [steps.ts](src/platform/guide/steps.ts)，单测校验锚点与页面一一对应。
- 聚光提示在页面不可玩（转场中、开场讲解、演示、结算）时等待；欢迎卡只在转场中等待。本页缺少的控件自动跳过。焦点锁在卡片内，Enter 下一步、Tab 切换、Esc 跳过全部；减弱动效时无动画。
- 已看过的部分记在设备偏好 `cs-workshop:prefs:v1` 的 `guide` 字段，不进存档；设置菜单「重新看新手引导」重来。全部看完后不再下载引导代码。

## 7. 文案

- 白话优先：先说现象，再给术语（「栈指针往下走了一格」→「SP 减 2」）。
- 每关 `brief`：一句目标、可选步骤、三级提示（方向 → 方法 → 几乎答案）、可选课本对照、一句收获。
- 错误信息说清楚哪里错、怎么改，不道歉、不含糊。
- 同一概念全站同名：「独立挑战」只指自己提交通过的关卡，「检查点」包含看演示走完的；「闯关 / 全部解锁」「看演示 / 提交判题」不另起别名。
