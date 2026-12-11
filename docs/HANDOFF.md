# HANDOFF.md — 最新会话交接快照

- **阶段**：v4「活的芯片」在分支 `v4/cinema` 完成，合入 `main` 见 `git log`；上一版（部署快照）已归档到 [archive/HANDOFF_HISTORY.md](./archive/HANDOFF_HISTORY.md)。
- **线上**：[chx-workshop.wenai.tech](https://chx-workshop.wenai.tech/) 仍是 v3 构建 `c3e15e7`；v4 **未发布**，是否发布由用户决定，按 [deployment-chx-workshop.md](./deployment-chx-workshop.md) 发新目录、不覆盖旧版。
- **v4 内容**：转场导演 `src/platform/transition/`；物理材质、生成环境贴图、特效阶梯 `src/platform/three/{env,fxStore}`；声音 `src/platform/audio/`；首页电子群与换幕 `src/platform/map/`；界面动效；8 个世界 18 个主打关精修（规则见 [DESIGN.md](../DESIGN.md) §5–6）。
- **测试证据**：单测 708 项全过（30 文件）；`check:hygiene` OK；`build` OK，首屏 JS gzip 433,744 B（≤450 KB）；e2e 全量 108/108（生产构建 :4317）；`A11Y_ALL=1` 83/83 零违规。日志在 `output/v4/`（未入库）。
- **帧率**（M3 Max，1440×900 DPR2，`scripts/fps-probe.mjs`，v3 与 v4 生产构建同时段交替测）：高档首页 226 fps、18 主打关 299–318 fps（v3 为 408–434，约 55–75%，远高于 55 fps 目标）；流畅档为 v3 的 96.8–101.8%。数据 `output/v4/fps-{base,after}-{high,low}.txt`。
- **截图**：前后对照 `docs/assets/v4/compare/`（首页、cpu 世界页、18 主打关，左 v3 右 v4）。
- **终审**：独立审查子代理一轮，无挡上线问题；4 项建议修复已全部修（阴影不再随特效阶梯开关以免整场重编译着色器、N08 词元相位积分、V02/N04 路径在减弱动效下停动、静音或切后台时挂起音频），另修 3 个小项（首页镜头在转场中让位、FlowPath 旧几何释放、静音按钮固定读名）。收口时又查出一处：页面在三维画布建好之前就被离开（如首页刚打开就按 Enter），旧页会在光幕下白白建画布、编译着色器，软件渲染下拖慢 3 秒；现已跳过，键盘无障碍用例 6/6 稳定通过。
- **已知取舍**：R04「镜头跟随数据」开关在一次浏览会话内记住；A02/A04 通关演出多半在结果卡片后播放（关掉卡片可见）；D05 合并仍是点两下、不是拖拽；L13 默认机位下电路板偏小。
- **未验证**：中端机与移动端帧率；部分世界的减弱动效路径只做了代码审读；真实扬声器听感由人判断。
- **工具坑**：主检出目录 Vite 监听偶尔漏改动，`touch` 文件或重启 dev；内置浏览器面板隐藏时用 Playwright 脚本截图。
- **后续**：用户验收后决定是否发布；如继续打磨，可优先 L13 机位、A02/A04 演出与结果卡片的错位。
- **需要用户决定**：是否把 v4 发布到线上。
