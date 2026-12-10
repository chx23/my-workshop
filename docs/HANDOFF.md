# HANDOFF.md — 最新会话交接快照

- **阶段**：v3「芯片宇宙」重整：P1 平台 v3 ✅；P2 第一波（logic / cpu / compiler / bits）4 个工作树子 agent 进行中。
- **分支 / 基线**：`overhaul/v3` @ `4b2e396`（`main` 仍是 v2 发布版 `e106b69`）。计划与轨表见 [BOARD.md](./BOARD.md)，世界作者契约见 [v3/world-agent-brief.md](./v3/world-agent-brief.md)。
- **P1 交付**：
  - 8 世界 73 关 + 8 沙盒目录（`src/worlds/<id>/meta.ts` + `registry.ts`），契约 v3（`LevelModule` reducer + `TimedAction` 自动通关）、存档 v2（自动迁移 v1）、hash 路由、zustand store。
  - 3D 层 `src/platform/three/`（Stage 画质分档、开场运镜、共享原语、自研 DOM `Label`）；UI 套件与 CodeMirror 6 编辑器。
  - 3D 晶圆地图、世界星图、关卡页生命周期（开场 / 挑战 / 判题 / 收获，三级提示，自动通关条）。
  - R04 样板关：真汇编器 + 真机器的 reducer、4096 字内存地毯 / 寄存器塔 / 栈塔 / 16×16 显存墙的 3D 数据通路、汇编工作台；演示 → 提交 → 三星收获全流程已在浏览器验证。
  - DESIGN.md v3、AGENTS §2 新边界表、`repo-hygiene` 新规则（engine 纯 TS、世界隔离、平台只经 registry）。
- **实测（`911d70f` / `4b2e396`）**：`node scripts/repo-hygiene.mjs` OK；`npx vitest run` 6 文件 181 通过；`npx tsc --noEmit` 0 错误；R04 截图零 console error。
- **未验证 / 已知缺口**：`npm run build` 与 `npm run test:e2e` 未在 v3 上跑（e2e 仍是 v2 用例，P4 重写）；除 R04 外各关显示「施工中」。
- **需要用户决定**：无。
- **下一步**：审查并合入第一波 4 轨 → 开第二波（os / algo / ai / theory）→ P3 集成 → P4 e2e 与四门禁。
