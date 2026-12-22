# 平台共享契约与存档规格（`src/platform/`）

## 当前契约 · v7

以 [contracts.ts](../../src/platform/contracts.ts)、[大关表](../../src/platform/chapters.ts)、[应用契约](../../src/platform/apps.ts)、[旅程存档](../../src/platform/journey.ts)和[课程存储](../../src/platform/storage.ts)为准。v6 条目未被本节改动的部分继续有效。

- **大关与幕**：`chapters.ts` 是「哪几个检查点组成一关」的唯一来源，25 个大关覆盖 73 个检查点，各属且只属一关。检查点的 ID、判题、草稿键和完成记录不变，`#/w/<world>/<lesson>` 直达那一幕。一关里每一幕都由玩家自己通过才计入「大关」进度。
- **解锁只放宽**：换过顺序的检查点在 `earlierPrerequisiteIds` 保留旧前置，满足新前置或旧前置任一即开。已有完成记录的检查点始终可以重新打开。
- **LevelModule 新增可选项**：`stageKey` 相同的各幕共用一处场景，切幕不重新挂载；`set` 指定实景（`StageSet`，可选 `bloom` 按倍数调这间屋子的泛光，不写为 1）；最后一幕的 `relic(acts)` 产出接力物。都不提供时行为与 v6 相同。
- **接力物**：每个大关一种，`kind`、数据形状、校验与一份示例都定在 [relics.ts](../../src/platform/relics.ts)，世界之间不互引。下一关从 `chapter.carried` 读到它。没有、损坏或种类不符时换成示例，界面与实物底座都写明「示例」。示例由单测拿各世界引擎核对。判题不读接力物。
- **接力物的摆放**：`keepsakes: { arrive, leave }` 给出两个位置，一关里各幕传同一个对象，由平台绘制（`three/kit/Keepsake.tsx`）。从别的页面进入第一幕时，镜头先对准带来的那件再退到工作位；离开时对准带走的那件。`closing` 是整关完成后的机位。从结算卡点「下一关」且下一站也是大关时，下一关要显示的那件会被拿起，穿过换场放到新桌上（`three/{carry.ts,Carry.tsx}`）：结算时开始准备，没备好就照旧换场，不让人等；4 秒内没有桌子接就放弃。减弱动效时、下一站是应用时不携带。
- **取景与顶栏**：画布铺到窗口顶端，但关卡、应用和世界页仍按顶栏以下的区域取景（`Stage.tsx` 的 `Framing`，高度取自 CSS 变量 `--stage-crown`），顶栏底下只多露出一条场景。首页大厅和旅程图自己按整窗构图，值为 0。用例换算点击位置用 `helpers.ts` 的 `pictureBox`。
- **应用**：`#/app/<id>/<act>`。`AppModule` 提供几幕、`view(state, act)`（实景与机位）、reducer、`verdict`、`autoSolve`，以及可选的 `trace(state)`（追到底：取一次真实运算，交给 CS-RISC-16 与 L04 门电路复算；`note` 写明这种运算一共要做多少次）。应用自己放声音时用 `hushScore(true/false)` 请配乐让位，用完必须放开。应用经 `src/apps/registry.ts` 懒加载，`acts` 与 `load` 必填。`trace` 的 `picture` 画一小幅图时要给 `label`，供读屏用。
- **旅程存档**用独立键 `cs-workshop:journey:v1`，存接力物、应用完成记录和应用草稿。旧版遇到未知关卡会拒绝整份课程存档，分开存才能安全回滚。读取时逐条校验，坏的丢掉，好的留下。演示记录不会覆盖玩家自己的记录。
- **存档不丢的几条规则**：每次写入都先读一遍磁盘，在最新内容上改。应用完成记录和接力物只增不减，多个标签页取并集，掉了的会补写；草稿以后写的为准，两个标签页同时改同一个应用时，后保存的留下。整份导入或清空会换更大的 `era`，并且先写课程、后写旅程，别的标签页看到新 `era` 就重读两份存档、重新开始，不会把清掉的写回来。版本更新的旅程只读不覆盖；读不懂的先另存到 `cs-workshop:journey:v1:kept`，连这份都存不下时原件不动，本次只留在内存。空间不够时先保完成记录和接力物，再从小到大保草稿，并提示玩家。导入先读完课程和旅程两部分，任何一部分读不了就什么都不动。
- **`onSaveNow` / `saveNow`**（`pending.ts`）：页面在改动停下后约半秒才保存。导出、导入前先调 `saveNow()`，让还没落盘的改动进存档。
- **`LevelModule.outgrown(draft)`**：题目换过、旧草稿接不上时，返回一句给玩家看的说明。平台先把旧草稿（以及演示背后的个人草稿）原样存到 `kept:` 开头的键，再让这一关写自己的草稿。目前用于 DS03（环形队列 12 格改 13 格）和 T05（转盘 91 格改 95 格）。
- **录音**：来自话筒的波形带 `voiced` 标记，怎么改形状都不进存档和导出；拖弦只对开始拖的那根弦有效，换了音色就作废；离开应用时话筒、录音样本和播放缓存一起放掉。

## 契约 · v6

- 路由 `#/`、`#/atlas` 与 `#/play/{maze,pixel,memory,cpu,source,gates}` 属于地图层。原 `#/w/<world>/<lesson>` 逐项保留。按路由读写浏览器历史。
- `LevelModule.editor` 是二维工作区在按钮上的名字（电路图、源程序等）。写了它，就表示这一幕要做的事在三维里都能做完：页面默认把整幅画面让给三维，按钮展开工作区，选择记在 `cs-workshop:prefs:v1` 的 `editor`。沙盒不写，工作区一直展开。
- 课程存档仍用 `cs-workshop:workspace:v2`。读取 v1 走原有迁移。解锁和已验证检查点沿用原始记录，auto 与 demo 分别标记。世界地图对实际进入的阶段查前置条件。
- `drafts['v3:<id>']` 存放本阶段内容，`auto:v3:<id>` 标注演示，`manual:v3:<id>` 暂存玩家原稿。演示中的编辑保留来源，返回个人草稿重挂编辑器并清空副本撤销历史。旧档无标记的原稿无法反推来源。L02 经可选 inheritDraft 接收独立完成的 L01 组件。
- 迷宫用独立键 `cs-workshop:maze:v1`。以初始位置、颜色和全部输入重放，同步恢复步数和选中地址。记录与浏览器偏好均不进入课程 JSON。演示、搜索和自由实验不生成课程完成记录。
- 注册入口的 loadMaze 与 loadAdder 按需加载。PixelWrite 由执行期 STR 产生，保留三拍寄存器、实际 PC、显存地址、颜色前后值、源码位置、语法节点和地址 ADD 操作数。四组 L04 复算只读这些操作数，改 Cin 不会写回 VM。

## 历史版本 · v1

## 1. 核心 TypeScript 类型契约

```ts
export type TrackId = 'computing' | 'neural';
export type ComputingStage = 'logic' | 'risc' | 'compiler';
export type WorkbenchKind = 'logic' | 'risc' | 'compiler' | 'neural';
export type ThemeMode = 'light' | 'dark';
export type UnlockMode = 'guided' | 'demo';
export type LessonKind = 'lesson' | 'sandbox';
export type CompletionOrigin = 'user' | 'demo';

export interface LessonMeta {
  readonly id: string;
  readonly track: TrackId;
  readonly stage: WorkbenchKind;
  readonly order: number;
  readonly kind: LessonKind;
  readonly title: string;
  readonly subtitle: string;
  readonly courseRef: string;
  readonly prerequisiteIds: readonly string[];
}

export interface CompletionRecord {
  readonly lessonId: string;
  readonly completedAt: string;   // ISO-8601
  readonly origin: CompletionOrigin;
  readonly hintsUsed: number;
  readonly proofHash?: string;
  readonly summary?: string;
}

export interface UnifiedWorkspace {
  readonly version: 1;
  readonly updatedAt: string;
  readonly theme: ThemeMode;
  readonly unlockMode: UnlockMode;
  readonly activeView: 'home' | WorkbenchKind;
  readonly activeLessons: Record<WorkbenchKind, string>;
  readonly completions: Record<string, CompletionRecord>;
  readonly drafts: Record<string, unknown>;
  readonly customLibraries: Record<string, unknown>;
}
```

### 工作台统一挂载契约（`TrackWorkbenchProps`）

4 个业务工作台（`LogicWorkbench`、`RiscWorkbench`、`CompilerWorkbench`、`NeuralWorkbench`）统一接收以下 Props：

```ts
export interface TrackWorkbenchProps {
  readonly stage: WorkbenchKind;
  readonly lessons: readonly LessonMeta[];
  readonly activeLessonId: string;
  readonly onSelectLesson: (lessonId: string) => void;
  readonly unlockMode: UnlockMode;
  readonly theme: ThemeMode;
  readonly completions: Readonly<Record<string, CompletionRecord>>;
  readonly onCompleteLesson: (record: CompletionRecord) => void;
  readonly getDraft: (key: string) => unknown;
  readonly onSaveDraft: (key: string, value: unknown) => void;
  readonly onNavigateStage: (target: WorkbenchKind, lessonId?: string) => void;
}
```

---

## 2. 解锁模式与通关证明规则

1. **闯关学习模式（`unlockMode === 'guided'`）**：
   - 每个阶段的首关（`L01`、`R01`、`C01`、`N01`）与 4 个自由沙盒（`S-LOGIC`、`S-RISC`、`S-COMPILER`、`S-NEURAL`）默认可访问；
   - 其余关卡在满足全部 `prerequisiteIds` 拥有 `completions[id]` 记录后解锁；
   - 不展示「载入官方参考解」按钮。
2. **演示/复习全解锁模式（`unlockMode === 'demo'`）**：
   - 全部 34 关 + 4 沙盒立即解锁直达；
   - 允许展示「载入官方参考解」按钮，但通过参考解验证的记录必须标注 `origin: 'demo'`；
   - **防覆盖原则**：若某关卡已存在 `origin: 'user'` 的个人通关证明，后续 `origin: 'demo'` 记录**不得覆盖**用户的 `origin: 'user'` 证明。

---

## 3. 全站 34 关 + 4 沙盒统一注册表（`src/platform/catalog.ts`）

- **Computing / Logic（14 关 + 1 沙盒）**：`L01`–`L14` + `S-LOGIC`
- **Computing / CS-RISC-16（6 关 + 1 沙盒）**：`R01`–`R06` + `S-RISC`
- **Computing / Mini-C Compiler（6 关 + 1 沙盒）**：`C01`–`C06` + `S-COMPILER`
- **Neural / NN→Mini-GPT（8 关 + 1 沙盒）**：`N01`–`N08` + `S-NEURAL`

总计：**34 关 + 4 沙盒 = 38 项**，ID 全局唯一。

---

## 4. 持久化与 JSON 导入/导出校验（`src/platform/storage.ts`）

- `localStorage` 键名：`cs-workshop:workspace:v1`
- 导出格式：`JSON.stringify(workspace, null, 2)`
- 导入前必须通过 `validateWorkspace(input)` 严格校验：
  - `version === 1`
  - `theme ∈ {'light', 'dark'}`，`unlockMode ∈ {'guided', 'demo'}`
  - `activeView ∈ {'home', 'logic', 'risc', 'compiler', 'neural'}`
  - `activeLessons` 四个键对应合法已注册 ID 且属于对应阶段
  - `completions` 仅接受已知 `lessonId`、`origin ∈ {'user', 'demo', 'auto'}`、非负有限整数 `hintsUsed`、合法非空 `completedAt`
  - v5 保留 `drafts['v3:<lessonId>']` 的原始关卡数据。演示产生的草稿在同一更新中附加 `drafts['auto:v3:<lessonId>'] = true`，恢复后直接提交仍记为 `auto`。当时重来或派发玩家动作会清除此标记。v6 的来源规则以上方为准。缺少标记的历史草稿按原逻辑恢复，不推断旧答案来源。
  - `drafts` 与 `customLibraries` 必须为普通对象（非数组/非 `null`）
- 校验失败必须返回 `{ ok: false, error: string }`，严禁覆盖当前有效存档。
