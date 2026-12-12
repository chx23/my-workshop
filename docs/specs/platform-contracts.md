# 平台共享契约与存档规格（`src/platform/`）

> **状态**：Stage 0 冻结契约。Wave 1 / Wave 2 所有子工作台必须严格按本规格与 [src/platform/contracts.ts](../../src/platform/contracts.ts) 对接，禁止擅自修改字段名或语义。

---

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
  - v5 保留 `drafts['v3:<lessonId>']` 的原始关卡数据。演示产生的草稿在同一更新中附加 `drafts['auto:v3:<lessonId>'] = true`，恢复后直接提交仍记为 `auto`。重来或派发玩家动作会清除此标记。缺少标记的历史草稿按原逻辑恢复，不推断旧答案来源。
  - `drafts` 与 `customLibraries` 必须为普通对象（非数组/非 `null`）
- 校验失败必须返回 `{ ok: false, error: string }`，严禁覆盖当前有效存档。
