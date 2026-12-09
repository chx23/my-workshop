# BOARD.md — 多 Agent / 多会话协作看板

> 维护规则：并行作者在合入前不得擅自改写本文件；由协调者或单轨阶段负责人在每个里程碑同步更新基线 SHA 与轨状态。

## 当前主干基线

- **仓库**：`/Users/chenhongxuan/Downloads/计算机科学基础/my-workshop`
- **默认分支**：`main`
- **当前阶段**：Stage B 发布精修与文档收口已完成（待 `verifier-e2e` 终验签收）
- **最新源码基线 SHA**：`186e01e71d820332a7a433962667dbe9f0da9b44`（`186e01e`）
- **活动 Worktree**：`0`（`git worktree list` 仅剩主仓库 `my-workshop`，全部并行工作树已清理）
- **只读参考边界**：`../logic-workshop` 零修改

## 分波次轨表与文件白名单

| 波次 / 轨名 | 工作区模式 | 独占文件白名单 | 明确禁改 | 轨提交 / 合入 SHA | 状态 |
|---|---|---|---|---|---|
| Stage 0 `foundation` | `main`（串行首轨） | 根配置、`AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、`DESIGN.md`、`REVIEW.md`、`scripts/repo-hygiene.mjs`、`docs/**`、`src/platform/**`、`src/App.tsx`、`src/main.tsx`、4 个 Workbench 挂载桩、`tests/unit/platform.test.ts` | `../logic-workshop/**` | `2f50f48` / 文档 `45717dc` | `done` |
| Wave 1 `author-logic` | `share`（分支 `swarm/logic`） | `src/computing/logic/**`、`tests/unit/logic.test.ts` | `src/platform/**`、`src/computing/risc/**`、`src/neural/**`、`docs/HANDOFF.md` | `3245d6b` → 合入 `fde4ed8` | `done` |
| Wave 1 `author-cpu` | `share`（分支 `swarm/cpu`） | `src/computing/risc/**`、`tests/unit/risc.test.ts` | `src/platform/**`、`src/computing/logic/**`、`src/neural/**`、`docs/HANDOFF.md` | `805690d` → 合入 `430f494` | `done` |
| Wave 1 `author-neural` | `share`（分支 `swarm/neural`） | `src/neural/**`、`tests/unit/neural.test.ts` | `src/platform/**`、`src/computing/**`、`docs/HANDOFF.md` | `f735733` → 合入 `6613724` | `done` |
| Wave 1 `verifier-core` | `inherit`（只读） | 无（独立复核 Wave 1 三轨引擎与单测） | 全部源码与测试 | 验收 `6613724` | `done` |
| Wave 2 `author-compiler` | `share`（分支 `swarm/compiler`） | `src/computing/compiler/**`、`tests/unit/compiler.test.ts` | `src/computing/logic/**`、`src/neural/**`、`docs/HANDOFF.md` | `ed63d2b` → 合入 `eb170c0` | `done` |
| Wave 2 `author-ux` | `share`（分支 `swarm/ux`） | `src/platform/**`、`src/App.tsx`、`src/main.tsx`、`tests/unit/platform.test.ts`、`tests/e2e/**` | `src/computing/*/engine*`、`src/neural/engine/**` | `af8b375` → 合入 `86953ae` | `done` |
| Wave 2 `verifier-e2e` | `inherit`（只读） | 无（Wave 2 四门禁复跑与 7 视角真浏览器视觉验收） | 全部业务源码 | 验收 `86953ae`（待终验 Stage B） | `done` |
| Stage B `author-release` | `main`（单轨收口） | 2 项视觉精修（`compiler.css`、`Visualizations.tsx`）、`docs/HANDOFF.md`、`docs/archive/HANDOFF_HISTORY.md`、`docs/BOARD.md`、`README.md` | 核心引擎语义、单测断言、`../logic-workshop/**` | `186e01e`（视觉精修）+ 发布文档收口 | `done` |

## 保留 7 天观察期的开发分支

以下 Wave 1/2 分支已全部合入 `main`，对应工作树已移除，分支本身按策略保留 7 天以便回溯核查：

- `swarm/logic` → `3245d6b`
- `swarm/cpu` → `805690d`
- `swarm/neural` → `f735733`
- `swarm/compiler` → `ed63d2b`
- `swarm/ux` → `af8b375`

## 合入顺序回溯（已完成）

1. ✅ Stage 0 冻结基线与共享契约（`2f50f48`、`45717dc`）。
2. ✅ Wave 1 三轨经 `verifier-core` 审查后按 `author-logic`（`fde4ed8`）→ `author-cpu`（`430f494`）→ `author-neural`（`6613724`）依次合入 `main`。
3. ✅ Wave 2 基于 `6613724` 并行推进，按 `author-compiler`（`eb170c0`）→ `author-ux`（`86953ae`）合入并通过 `verifier-e2e` 实跑四门禁与 7 视角真浏览器验收。
4. ✅ Stage B 单轨完成 2 项视觉精修（`186e01e`）并滚动归档 `HANDOFF.md`、同步 `BOARD.md` 与 `README.md`。
