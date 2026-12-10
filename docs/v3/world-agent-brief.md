# v3 世界作者简报（并行轨通用）

> 每个世界轨（`logic / cpu / compiler / bits / os / algo / ai / theory`）的作者在动手前必读。规则以 [AGENTS.md](../../AGENTS.md) 为准，视觉以 [DESIGN.md](../../DESIGN.md) 为准，本文件只说明“一个世界要交付什么、怎么验收”。

## 1. 你拥有什么

- 只改：`src/worlds/<id>/**`、`tests/unit/<id>*.test.ts`，以及轨道说明里点名的 `docs/specs/*.md`。
- 不改：`src/platform/**`、其他世界、`src/worlds/registry.ts`、`tests/e2e/**`、`docs/HANDOFF.md`、`docs/BOARD.md`、`package.json`。需要平台改动时，写进最终报告的“平台请求”，由协调者处理。
- `src/worlds/<id>/meta.ts` 里的关卡 id、顺序、前置关系不得改；标题和副标题可以润色。
- `../logic-workshop/` 只读，严禁修改。

## 2. 先读这些（参照实现是 CPU 世界 R04）

1. [src/platform/contracts.ts](../../src/platform/contracts.ts)：`LevelModule`、`LevelViewProps`、`GradeResult`、`LevelBrief`、`TimedAction`、`IntroShot`。
2. [src/platform/level/runLevel.ts](../../src/platform/level/runLevel.ts)：`applyActions`、`gradeAutoSolve`（单测用）。
3. [src/platform/shell/LevelPage.tsx](../../src/platform/shell/LevelPage.tsx)：模块如何被挂载。`Scene` 渲染在平台 `<Stage>` 里，`Panel` 渲染在操作坞。`layout: 'stage'` 时舞台全屏、操作坞在底部窄条、右侧 340px 任务面板；`'workspace'` 时左侧大操作坞（`min(38%, 560px)`），舞台夹在操作坞与 312px 任务面板之间（1440×900 下约 560×850，偏竖）。提交、自动通关条、提示、对照课本、收获页都由平台负责，世界不要重复做。
4. R04 全套：[riscRuntime.ts](../../src/worlds/cpu/levels/riscRuntime.ts)（纯 TS reducer + 引擎判题）、[riscModule.tsx](../../src/worlds/cpu/levels/riscModule.tsx)（同类关卡的工厂）、[R04.level.tsx](../../src/worlds/cpu/levels/R04.level.tsx)（brief + 演示脚本）、[DatapathScene.tsx](../../src/worlds/cpu/scenes/DatapathScene.tsx)、[AsmWorkbench.tsx](../../src/worlds/cpu/ui/AsmWorkbench.tsx)、[cpu-levels.test.ts](../../tests/unit/cpu-levels.test.ts)。
5. 共享件：[primitives.tsx](../../src/platform/three/primitives.tsx)（`COLORS`、`DieFloor`、`ChipBlock`、`FlowPath`、`Packet`、`PulseRing`、`InstancedCells`、`Label`）、[kit.tsx](../../src/platform/ui/kit.tsx)、[CodeEditor.tsx](../../src/platform/ui/CodeEditor.tsx)。
6. 课程材料（只读）：`../课件/*.pdf`（按章）、`../参考书/`（Brookshear《计算机科学概论》）、`../计算机科学基础题目整理.md`（考点与题型）。关卡内容要对得上课本，考试题型优先做成可交互关卡。

## 3. 每一关交付什么

- 文件 `src/worlds/<id>/levels/<ID>.level.tsx`，默认导出一个 `LevelModule`；在 `src/worlds/<id>/index.ts` 的 `levels` 里登记 `ID: () => import('./levels/<ID>.level.tsx').then((m) => m.default)`。同类关卡用工厂函数共享 reducer / Scene / Panel（像 `createRiscLevel`）。
- `brief`：一句目标（祈使句）、可选步骤、恰好三级提示（方向 → 方法 → 几乎答案）、可选 `contrast`（课本怎么说 / 这一关多了什么）、一句 `takeaway`。白话优先，先说现象再给术语。
- `reduce` 纯函数、可序列化状态；`serializeDraft` / `createInitialState(draft)` 能往返，坏草稿回落到初始状态。
- `grade` 必须跑真实引擎得出结果，禁止硬编码答案或只比较字符串；失败时 `checks` 说清哪组输入、错在哪，`focus` 给场景用来聚焦反例。可选 `stars`（效率）与 `metrics`。
- `autoSolve(state)`：返回与玩家相同的动作序列（`TimedAction`），从任意当前状态出发都能走到“可提交且判题通过”，每步带白话 `caption`，1× 速度下总时长 15–40 秒。不要在演示里直接替换成最终状态了事，要让玩家看清关键步骤。沙盒返回空数组。
- `Scene`：一个让人“看见”核心现象的 3D 场景，不是把 2D 面板搬进 3D。用共享原语和 `COLORS`；≥ 50 个重复物体用 `InstancedCells`；`Label` 每个场景控制在 ~40 个以内；`quality === 'low'` 时减少粒子和动画。镜头构图要考虑上面说的可视区域，关键物体不能落在面板下面。可选 `intro`（2–3 个镜头，每个带一句白话字幕）。
- `Panel`：精确操作（编辑器、滑块、表格、按钮）。根元素带 `data-testid="<id>-panel"`，关键控件带稳定 testid，方便后续 e2e。样式放 `src/worlds/<id>/ui/<id>.css`，只用 `theme.css` 的 Token。
- 文案禁忌：全大写标签、`A · B · C` 中点串、按钮尾部箭头、营销腔。

## 4. 测试与验收

- `tests/unit/<id>-levels.test.ts`（或按引擎拆分）：
  - 每一关 `gradeAutoSolve(module)` 通过；每一关初始状态判题**不**通过（沙盒除外）。
  - 新引擎有独立单测（边界值、错误输入、与课本例题对得上的数值）。
  - reducer 关键分支与草稿往返。
- 旧的 `*AutoSolvePlan.ts` 被 TimedAction 脚本取代后删除；对应旧测试里只删“测计划本身”的部分，引擎断言一条都不能弱化。禁止 `skip`、删断言、mock 核心引擎。
- 收尾前在你的工作树里全部跑绿并保留输出：
  - `npx tsc --noEmit -p tsconfig.json`
  - `npx vitest run`
  - `node scripts/repo-hygiene.mjs`
- 视觉自检：用分配给你的端口起 dev server（需要关闭沙盒运行），例如 `npx vite --host 127.0.0.1 --port <PORT> --strictPort --force`（后台运行），再用 `W=1440 H=900 WAIT=4000 node scripts/visual-shots.mjs http://127.0.0.1:<PORT>/ "$TMPDIR/<id>-shots" "L01=?quality=low#/w/<world>/<ID>|<可选 JS>"`（同样关闭沙盒运行；`quality` 读的是查询串，必须写在 `#` 之前）。逐张看截图，确认零 console error、构图正确、文字不溢出。演示前可在 JS 里点 `[data-testid=skip-intro-btn]`；“全部解锁”在顶栏。结束时停掉你的 dev server。工作树里 Vite 偶尔不刷新改动，截图前用 `--force` 重启；工作树里的 git 写操作需要关闭沙盒。

## 5. Git 纪律

- 只在你自己的工作树和分支上工作；不要进入主检出或别的工作树。
- 小步提交，`git add <明确路径>`，禁止 `git add -A` / `commit -a` / `reset --hard` / `clean -fd` / `checkout .` / 裸 `git stash`。
- 提交信息末尾加 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。
- 不要合并、变基到其他分支，不要推送。

## 6. 最终报告（给协调者）

1. 每关一行：做了什么、3D 场景演示的现象、判题依据。
2. 新增 / 修改的引擎与规格文档。
3. 三项命令的实测输出（测试数、错误数）。
4. 截图路径（`$TMPDIR/...`）与你看到的问题。
5. 已知缺口、平台请求（要改 `src/platform/**` 的地方写清原因和建议）。
