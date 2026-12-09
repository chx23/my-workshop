# HANDOFF_HISTORY.md — 历史交接归档

> 每次更新 [docs/HANDOFF.md](../HANDOFF.md) 前，必须将上一版交接内容原样追加到本文件顶部，保证活跃交接文件永远简洁（≤35 行）且历史可追溯。

---

## 归档：Stage B（源码基线 `186e01e`，文档提交 `1c6a7ef`）

- **阶段**：Stage B（发布精修、文档收口与最终交接）✅ 已完成（待 `verifier-e2e` 终验签收）
- **分支 / 源码基线 SHA**：`main` / `186e01e`（`186e01e71d820332a7a433962667dbe9f0da9b44`）
- **交付摘要**：
  - 清华大学《计算机科学基础》双主线交互工坊（34 关 + 4 自由沙盒）已完成全量实现、合入 `main` 与发布前视觉精修，全部电路仿真、CPU 运行、编译执行与神经网络推理均在浏览器本地真实计算。
  - 计算系统主线贯通真门级电路 14 关（`L01`–`L14` + `S-LOGIC`，DigitalJS 与自研编译求值器双核等价校验）、CS-RISC-16 周期精确 CPU 与 16×16 MMIO 显存 6 关（`R01`–`R06` + `S-RISC`），以及 Mini-C 四段可视化编译器 6 关（`C01`–`C06` + `S-COMPILER`，真实编译生成 CS-RISC 汇编并可视化 `ref int` 引用传递与递归调用栈帧）。
  - 智能计算主线交付 8 关（`N01`–`N08` + `S-NEURAL`），涵盖纯 TS 张量/自动微分、QKV 双头因果自注意力、残差 Transformer Block 与 2 层 2 头 Mini-GPT 采样推理实验室。
  - 平台壳层支持「学术浅色 / 暗室深色」双主题、「闯关学习 / 演示全解锁」双模式、严格校验的 JSON 存档导入导出与 4 工作台按需懒加载；Stage B 修复了暗色下选中 Token 芯片对比度与 N06 自注意力弧 `%` 标签偏移。
- **直接验证证据（于源码 SHA `186e01e` 与发布文档收口实跑，零跳过）**：
  - `npm run check:hygiene` → EXIT 0（`AGENTS.md=63/150L, HANDOFF.md=24/35L, mdFiles=14, links=48, srcFiles=59, imports=171`）
  - `npm test` → EXIT 0（`5 passed (5), 122 passed (122)`, `3.63s`：`platform=9, compiler=21, neural=24, risc=18, logic=50`）
  - `npm run build` → EXIT 0（`tsc -b && vite build`, `1663 modules`, `7.42s`，主入口 `271.99 kB / 85.50 kB gzip` + 4 懒加载工作台 + 共享 `machine 33.09 kB`）
  - `npm run test:e2e` → EXIT 0（`9 passed (15.6s)`：`compiler.spec.ts=4/4`, `workshop.spec.ts=5/5`）
- **分支与工作区状态**：
  - 活动 worktree：0（仅主仓库 `my-workshop`）；只读参考仓库 `../logic-workshop` 零修改。
  - 保留 7 天观察期的 Wave 1/2 分支：`swarm/logic`（`3245d6b`）、`swarm/cpu`（`805690d`）、`swarm/neural`（`f735733`）、`swarm/compiler`（`ed63d2b`）、`swarm/ux`（`af8b375`）。
- **未验证项**：
  - 未执行公网静态托管（如 GitHub Pages / Vercel）实际部署冒烟；未在真机移动端浏览器（iOS Safari / Android Chrome）进行触控手势与小屏实测。
- **既有基线失败**：无。
- **需要用户决定**：无。
- **后续建议**：
  - 由 `verifier-e2e` 在最终发布 `HEAD` 上复跑全部 4 项门禁完成签收；7 天观察期满且无回退需求后可清理上述 5 个 `swarm/*` 分支。
  - 若需对外发布，可在 `playwright.config.ts` 中集中封装本地 Chrome 探测逻辑，并补充静态托管部署流程与移动端触控验收。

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
