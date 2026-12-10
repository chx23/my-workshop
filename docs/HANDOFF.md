# HANDOFF.md — 最新会话交接快照

- **阶段**：v3「芯片宇宙」P2 全部合入、P3/P4 收口完成：8 个世界 73 关 + 8 沙盒都能玩通，判题由真实引擎完成。
- **分支 / 基线**：`overhaul/v3`（见 `git log`；`main` 仍是 v2 发布版 `e106b69`，尚未合并）。各轨合入记录见 [BOARD.md](./BOARD.md)。
- **本轮交付**：
  - 世界轨：bits、logic、cpu（含 V8 课本机 / 流水线 / Cache 引擎）、compiler、os、algo、ai（含搜索 / MCTS）、theory 共 8 轨，各自带引擎规格 `docs/specs/*.md`。
  - 平台：演示 4× 速度；演示字幕改为动作落地时出现；沙盒有演示时显示「看演示」；任务栏「换个世界再看一遍」16 组跨世界链接（`src/platform/links.ts`）。
  - 性能：ELK 不再进应用包（logic 的 vendor-flow 500 → 60 KB gzip）；首屏 index 31 KB + three 378 KB（gzip）。
  - e2e：`tests/e2e/worlds.spec.ts` 逐关启动冒烟（三维画面非空、零报错、零外层滚动）。
  - 截图：`docs/assets/v3/`（地图 + 每世界一张主打关）；README 已改写为 v3。
- **实测（本次会话末）**：`npm run check:hygiene` OK；`npm test` 20 文件 652 通过；`npm run build` 通过；`npm run test:e2e` 92 通过。
- **未验证 / 已知缺口**：
  - logic 世界首访仍要加载约 240 KB gzip 的 circuitModule（判题直接引入 digitaljs，含 jquery / joint）；可改为只在 Worker 里加载。
  - 地图帧率（high 档 ≥ 50fps）未在真机测量；无障碍只做了键盘焦点与 aria 标签，未做系统审计。
  - 个别构图小问题：A02 书架几乎正视、I03 树右缘被面板遮一点、N08 顶部「100%」标签贴近副标题、T01 窄舞台纸带右端裁掉空白格。
  - 课本答案出入已在关卡注明：O03 §3.3 Q5 课本印 5000/5001，精确值 50000/50001；T04 路线数按 (n−1)!/2。
- **需要用户决定**：是否把 `overhaul/v3` 合入 `main` / 开 PR。
- **下一步**：真机帧率与无障碍审计 → logic 包体拆分 → 构图小问题打磨。
