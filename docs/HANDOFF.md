# HANDOFF.md — 最新会话交接快照

- **阶段**：v3「芯片宇宙」已合入 `main`（`5871aa1`）。收尾分支 `v3/finish` 补完帧率、包体、无障碍、构图四项，已合回 `main`（SHA 见 `git log`）。上一版交接见 [archive/HANDOFF_HISTORY.md](./archive/HANDOFF_HISTORY.md)。
- **本轮交付**：
  - 包体：logic 判题改为提交时才加载 digitaljs（`circuitModule` 240 → 44 KB gzip，新 `simulator` 块 199 KB），并在空闲时预取。
  - 帧率：high 档加自适应分辨率（drei `PerformanceMonitor`，均帧 < 50 时降 DPR，到 1 时关 MSAA）。
  - 无障碍：axe WCAG 2.1 A/AA 覆盖地图与 81 关全部通过（`--ink-3` 提亮、名称与可见文字一致、合法 role、可键盘滚动），`tests/e2e/a11y.spec.ts` 默认抽 10 页，`A11Y_ALL=1` 跑全量。
  - 构图：A02 改三分之四视角；I03 树离开面板；N08 降柱高；T01 纸带按舞台宽度显示格数、两端淡出。
  - e2e 画布检查修正：原先把透明像素算作「亮」，未渲染的画布也能通过；现要求 ≥95% 不透明，并只统计可见舞台区域（门槛 0.01，81 关实测最低 0.019）。
- **实测**：hygiene OK；`npm test` 652 通过；`npm run build` 通过（首屏 index 31.6 + three 378.8 KB gzip）；`npm run test:e2e` 103 通过（连跑两次）。
- **帧率实测（仅 M3 Max，1440×900，DPR 2）**：地图 high 120 fps；high 档关卡 R07 120、L13 118、R04 114、A02 109、D02 102、O07 100、N08 90、I02 81、C01 68；C01 / I02 切到 low 为 100 / 120 fps，说明 high 档受填充率限制。
- **未验证 / 已知缺口**：
  - 没有中端机，自适应 DPR 的降档只在代码与本机上确认过不误触发，未见其实际降档效果。
  - digitaljs 仍在 Worker 块与 `simulator` 块各打包一份（与以前相同）。
  - 本机 Vite 文件监听常漏改动：改完若页面没变，停掉 dev、`rm -rf node_modules/.vite` 再起。
  - 课本答案出入已在关卡注明：O03 §3.3 Q5（50000/50001），T04 路线数按 (n−1)!/2。
- **需要用户决定**：无。
- **下一步**：在中端机或核显笔记本上实测 high 档；考虑让 Worker 复用 `simulator` 块去掉重复的 digitaljs。
