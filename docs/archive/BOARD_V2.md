# BOARD.md — 多 Agent / 多会话协作看板

> 维护规则：并行作者在合入前不得擅自改写本文件；由协调者或单轨阶段负责人在每个里程碑同步更新基线 SHA 与轨状态。

## 当前主干基线

- **仓库**：`/Users/chenhongxuan/Downloads/计算机科学基础/my-workshop`
- **默认分支**：`main`
- **当前阶段**：Wave F（全屏零滚动驾驶舱与倍速/暂停自动通关集成 E2E 与最终交接）✅ 已完成（待 `verifier-fit` 终验签收）
- **最新源码基线 SHA**：`5bd557132b8406d52af2c4f24337cf6e734d1f8a`（`5bd5571`）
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
| Wave 2 `verifier-e2e` | `inherit`（只读） | 无（Wave 2 四门禁复跑与 7 视角真浏览器视觉验收） | 全部业务源码 | 验收 `86953ae` / `1c6a7ef` | `done` |
| Stage B `author-release` | `main`（单轨收口） | 2 项视觉精修（`compiler.css`、`Visualizations.tsx`）、`docs/HANDOFF.md`、`docs/archive/HANDOFF_HISTORY.md`、`docs/BOARD.md`、`README.md` | 核心引擎语义、单测断言、`../logic-workshop/**` | `186e01e` + `1c6a7ef` | `done` |
| Wave A `platform-v2` | `main`（串行升级） | `DESIGN.md`、`src/platform/**`（v2 双主题 Token、统一三栏壳层组件、通用 `autoSolve` 调度器、`'auto'` 来源支持）、`tests/unit/platform.test.ts` | 四工作台核心仿真引擎、`../logic-workshop/**` | `18fc6fc` | `done` |
| Wave B `author-ui-logic` | `share`（分支 `swarm/ui-logic`） | `src/computing/logic/**`、`tests/unit/logic.test.ts` | `src/platform/**`、`src/computing/risc/**`、`src/computing/compiler/**`、`src/neural/**` | `f8eccfc` → 合入 `eb869eb` | `done` |
| Wave B `author-ui-risc` | `share`（分支 `swarm/ui-risc`） | `src/computing/risc/**`、`tests/unit/risc.test.ts` | `src/platform/**`、`src/computing/logic/**`、`src/computing/compiler/**`、`src/neural/**` | `e9645f9` → 合入 `df10e7f` | `done` |
| Wave B `author-ui-compiler` | `share`（分支 `swarm/ui-compiler`） | `src/computing/compiler/**`、`tests/unit/compiler.test.ts`、`tests/e2e/compiler.spec.ts` | `src/platform/**`、`src/computing/logic/**`、`src/neural/**` | `4e92ce1` → 合入 `d37fca8` | `done` |
| Wave B `author-ui-neural` | `share`（分支 `swarm/ui-neural`） | `src/neural/**`、`tests/unit/neural.test.ts` | `src/platform/**`、`src/computing/**` | `cf806e4` → 合入 `222b6f8` | `done` |
| Wave C `author-e2e-polish` | `main`（单轨收口） | `tests/e2e/workshop.spec.ts`、`docs/HANDOFF.md`、`docs/archive/HANDOFF_HISTORY.md`、`docs/BOARD.md`、`README.md` | 核心仿真语义、单测断言、`../logic-workshop/**` | `06bd7ba` + `eff11ec` | `done` |
| Wave C `verifier-ui` | `inherit`（只读） | 无（Wave C 四门禁复跑 + `vite preview` 8 视角 1440×900 视觉审计） | 全部源码与测试 | 验收 `eff11ec` | `done` |
| Wave D `platform-fit` | `main`（串行升级） | `DESIGN.md`、`src/platform/**`（`100dvh` 零滚动驾驶舱骨架、`48px` 顶栏、`232/1fr/320` 网格、`0.5x/1x/2x` 倍速与暂停/继续 `AutoSolve` 运行时）、`tests/unit/platform.test.ts` | 四工作台核心仿真引擎、`../logic-workshop/**` | `b37d5ab` | `done` |
| Wave E `author-fit-logic` | `share`（分支 `swarm/fit-logic`） | `src/computing/logic/**`、`tests/unit/logic.test.ts` | `src/platform/**`、`src/computing/risc/**`、`src/computing/compiler/**`、`src/neural/**` | `f1f195a` → 合入 `e2fcf4b` | `done` |
| Wave E `author-fit-risc` | `share`（分支 `swarm/fit-risc`） | `src/computing/risc/**`、`tests/unit/risc.test.ts` | `src/platform/**`、`src/computing/logic/**`、`src/computing/compiler/**`、`src/neural/**` | `28dcb6b` → 合入 `82d8741` | `done` |
| Wave E `author-fit-compiler` | `share`（分支 `swarm/fit-compiler`） | `src/computing/compiler/**`、`tests/unit/compiler.test.ts`、`tests/e2e/compiler.spec.ts` | `src/platform/**`、`src/computing/logic/**`、`src/neural/**` | `d678621` → 合入 `34cc975` | `done` |
| Wave E `author-fit-neural` | `share`（分支 `swarm/fit-neural`） | `src/neural/**`、`tests/unit/neural.test.ts` | `src/platform/**`、`src/computing/**` | `006cb31` → 合入 `508d91e` | `done` |
| Wave F `author-fit-final` | `main`（单轨收口） | `tests/e2e/workshop.spec.ts`、`docs/HANDOFF.md`、`docs/archive/HANDOFF_HISTORY.md`、`docs/BOARD.md`、`README.md` | 核心仿真语义、单测断言、`../logic-workshop/**` | `5bd5571` + 发布文档收口 | `done` |
| Wave F `verifier-fit` | `inherit`（只读） | 无（最终四门禁零跳过复跑 + `vite preview` 6 视角 1440×900 零滚动驾驶舱视觉审计） | 全部源码与测试 | 待终验签收 | `pending` |

## 保留观察期的开发分支

以下分支已全部合入 `main`，对应工作树已移除（当前活动 worktree = `0`），分支按策略保留以便回溯核查：

- **Wave E（100dvh Zero-Scroll Cockpit & Human-Paced Auto-Solve）**：
  - `swarm/fit-logic` → `f1f195a`（合入 `e2fcf4b`）
  - `swarm/fit-risc` → `28dcb6b`（合入 `82d8741`）
  - `swarm/fit-compiler` → `d678621`（合入 `34cc975`）
  - `swarm/fit-neural` → `006cb31`（合入 `508d91e`）
- **Wave B（UI v2 & Smooth Auto-Solve）**：
  - `swarm/ui-logic` → `f8eccfc`（合入 `eb869eb`）
  - `swarm/ui-risc` → `e9645f9`（合入 `df10e7f`）
  - `swarm/ui-compiler` → `4e92ce1`（合入 `d37fca8`）
  - `swarm/ui-neural` → `cf806e4`（合入 `222b6f8`）
- **Wave 1 / Wave 2 历史分支**：
  - `swarm/logic` → `3245d6b`
  - `swarm/cpu` → `805690d`
  - `swarm/neural` → `f735733`
  - `swarm/compiler` → `ed63d2b`
  - `swarm/ux` → `af8b375`

## 合入顺序回溯（已完成）

1. ✅ Stage 0 冻结基线与共享契约（`2f50f48`、`45717dc`）。
2. ✅ Wave 1 三轨经 `verifier-core` 审查后按 `author-logic`（`fde4ed8`）→ `author-cpu`（`430f494`）→ `author-neural`（`6613724`）依次合入 `main`。
3. ✅ Wave 2 基于 `6613724` 并行推进，按 `author-compiler`（`eb170c0`）→ `author-ux`（`86953ae`）合入并通过 `verifier-e2e` 四门禁与 7 视角真浏览器验收。
4. ✅ Stage B 单轨完成 2 项视觉精修（`186e01e`）并发布收口（`1c6a7ef`）。
5. ✅ Wave A 升级 DESIGN v2 双主题精密仪器表面、共享三栏工作台组件与通用 `AutoSolve` 调度器（`18fc6fc`）。
6. ✅ Wave B 四轨并行落地全站统一骨架与 34 关平滑自动通关，依次合入 `swarm/ui-logic`（`eb869eb`）→ `swarm/ui-risc`（`df10e7f`）→ `swarm/ui-compiler`（`d37fca8`）→ `swarm/ui-neural`（`222b6f8`）并清理全部工作树。
7. ✅ Wave C 单轨升级集成 Playwright E2E（`06bd7ba`）与发布交接（`eff11ec`），通过 `verifier-ui` 终验签收。
8. ✅ Wave D 落地 `100dvh` 零外层滚动桌面驾驶舱骨架（`48px` 顶栏 + `232/1fr/320` 网格）与实时倍速（`0.5x/1x/2x`）/暂停继续 `AutoSolve` 运行时（`b37d5ab`）。
9. ✅ Wave E 四轨并行改造四大工作台零滚动同屏联动布局与人因节奏自动通关，依次合入 `swarm/fit-logic`（`e2fcf4b`）→ `swarm/fit-risc`（`82d8741`）→ `swarm/fit-compiler`（`34cc975`）→ `swarm/fit-neural`（`508d91e`）并清理全部工作树。
10. ✅ Wave F 单轨升级全站 `1440×900` 零滚动视口与倍速/暂停集成 E2E（`5bd5571`），滚动归档 `HANDOFF.md`、同步 `BOARD.md` 与 `README.md`，交由 `verifier-fit` 执行最终 4 门禁与 6 视角驾驶舱视觉签收。
