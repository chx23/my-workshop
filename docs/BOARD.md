# BOARD.md — 多 Agent / 多会话协作看板

> 维护规则：并行作者在合入前不得擅自改写本文件；由协调者或单轨阶段负责人在每个里程碑同步更新基线 SHA 与轨状态。

## 当前主干基线

- **仓库**：`/Users/chenhongxuan/Downloads/计算机科学基础/my-workshop`
- **默认分支**：`main`
- **当前阶段**：Stage 0 已完成并冻结，待协调者启动 Wave 1
- **冻结源码基线 SHA**：`2f50f486bb2eedeba08b67d67d4f2d3ae7952803`（`2f50f48`）

## 分波次轨表与文件白名单

| 波次 / 轨名 | 工作区模式 | 独占文件白名单 | 明确禁改 | 基线 SHA | 状态 |
|---|---|---|---|---|---|
| Stage 0 `foundation` | `main`（串行首轨） | 根配置、`AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、`DESIGN.md`、`REVIEW.md`、`scripts/repo-hygiene.mjs`、`docs/**`、`src/platform/**`、`src/App.tsx`、`src/main.tsx`、4 个 Workbench 挂载桩、`tests/unit/platform.test.ts` | `../logic-workshop/**` | `2f50f48` | `done` |
| Wave 1 `author-logic` | `share` | `src/computing/logic/**`、`tests/unit/logic.test.ts` | `src/platform/**`、`src/computing/risc/**`、`src/neural/**`、`docs/HANDOFF.md` | `2f50f48` | `ready` |
| Wave 1 `author-cpu` | `share` | `src/computing/risc/**`、`tests/unit/risc.test.ts` | `src/platform/**`、`src/computing/logic/**`、`src/neural/**`、`docs/HANDOFF.md` | `2f50f48` | `ready` |
| Wave 1 `author-neural` | `share` | `src/neural/**`、`tests/unit/neural.test.ts` | `src/platform/**`、`src/computing/**`、`docs/HANDOFF.md` | `2f50f48` | `ready` |
| Wave 1 `verifier-core` | `inherit`（只读） | 无（只读审查三轨引擎与单测） | 全部源码与测试 | `2f50f48` | `ready` |
| Wave 2 `author-compiler` | `share` | `src/computing/compiler/**`、`tests/unit/compiler.test.ts` | `src/computing/logic/**`、`src/neural/**`、`docs/HANDOFF.md` | `TBD` | `queued` |
| Wave 2 `author-ux` | `share` | `src/platform/**`、`src/App.tsx`、`src/main.tsx`、`tests/unit/platform.test.ts`、`tests/e2e/**` | `src/computing/*/engine*`、`src/neural/engine/**` | `TBD` | `queued` |
| Wave 2 `verifier-e2e` | `inherit`（只读） | 无（只读审查与真浏览器 E2E 复跑） | 全部业务源码 | `TBD` | `queued` |

## 合入顺序约定

1. Stage 0 已完成并冻结 `main` 基线与 `src/platform/contracts.ts`、`docs/specs/*.md`。
2. Wave 1 三轨通过 `verifier-core` 独立审查后，按 `author-logic` → `author-cpu` → `author-neural` 合入 `main`。
3. Wave 2 基于 Wave 1 合入后的 `main` 启动 `author-compiler` 与 `author-ux`，经 `verifier-e2e` 真浏览器终验后合入。
4. Stage B 单轨更新最终 `HANDOFF.md`、`BOARD.md` 与 Walkthrough。
