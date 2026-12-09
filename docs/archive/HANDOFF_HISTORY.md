# HANDOFF_HISTORY.md — 历史交接归档

> 每次更新 [docs/HANDOFF.md](../HANDOFF.md) 前，必须将上一版交接内容原样追加到本文件顶部，保证活跃交接文件永远简洁（≤35 行）且历史可追溯。

---

## 归档：Stage 0（基线 `2f50f48`，文档提交 `45717dc`）

- **阶段**：Stage 0（Foundation & Shared Contract）✅ 已冻结
- **分支 / 基线源码 SHA**：`main` / `2f50f48`（`2f50f486bb2eedeba08b67d67d4f2d3ae7952803`）
- **已完成改动**：
  1. 初始化独立 Git 仓库 `my-workshop/`（`.gitignore` 屏蔽 `node_modules/`、`dist/`、`.worktrees/`、`*.tsbuildinfo` 等），完成 140 包依赖安装及跨 worktree 解析 `digitaljs`/`@joint/core` 的 `vite.config.ts` 与跨平台 `playwright.config.ts`。
  2. 落地跨工具治理文档（`AGENTS.md` 63L、`CLAUDE.md`/`GEMINI.md` 8L、`DESIGN.md`、`REVIEW.md`）、已批准计划副本、4 份冻结规格（`docs/specs/*.md`）与 `scripts/repo-hygiene.mjs` 确定性门禁。
  3. 冻结 `src/platform/`（契约、34 关 + 4 沙盒注册表、严格 JSON 存档校验、双主题 Token 样式、TopBar/TrackHome/CourseContrastCard）及 4 个 Workbench 挂载桩与平台单测。
- **直接验证证据（于 `2f50f48` 实跑）**：
  - `npm run check:hygiene` → EXIT 0（`AGENTS.md=63/150L, HANDOFF.md<=35L, mdFiles=14, links=45, srcFiles=12, imports=16`）
  - `npm test` → EXIT 0（`1 passed (1), 7 passed (7)`，覆盖 34 关 + 4 沙盒、解锁/防覆盖、存档往返与畸形 JSON 拒绝）
  - `npm run build` → EXIT 0（`tsc -b && vite build`，1589 modules，692ms）
- **未验证项**：
  - Wave 1 业务引擎（`logic` / `risc` / `neural`）与 Wave 2（`compiler` / `ux` / Playwright E2E）尚未实现；注意在沙盒代理下执行 `npm install` 时需传递 `--cafile=/etc/ssl/cert.pem`。
- **既有基线失败**：无（`../logic-workshop` 零修改）。
- **需要用户决定**：无。
- **后续建议（下一步）**：
  - 协调者基于 Stage 0 冻结基线启动 Wave 1 三轨并行（`author-logic`、`author-cpu`、`author-neural`）与只读 `verifier-core`。
