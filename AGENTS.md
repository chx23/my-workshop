# AGENTS.md — CS Workshop (`my-workshop`) 跨工具唯一规则书

> 本文件为 Claude Code、Codex 与 Antigravity 的唯一共享工程规范入口（硬限 ≤150 行）。[CLAUDE.md](./CLAUDE.md) 与 [GEMINI.md](./GEMINI.md) 仅作薄指针，严禁在指针文件中重复或分叉规则。

## 1. 项目定位与参考边界

- **本仓库**：`/Users/chenhongxuan/Downloads/计算机科学基础/my-workshop/`，清华大学《计算机科学基础》「像素之下」交互工坊（8 世界、25 个大关、73 个检查点、7 个应用 + 8 沙盒，3D 主舞台 + 2D 精操作，全本地真实仿真）。
- **只读参考仓库**：`../logic-workshop/`，**严禁修改其中任何文件**；仅可只读借鉴门级仿真内核与教学设计。
- **v2 历史计划**：[docs/antigravity/implementation_plan.md](./docs/antigravity/implementation_plan.md)（v3 计划与进度见 [docs/BOARD.md](./docs/BOARD.md)）。

## 2. 目录所有权与导入铁律

所有模块按域隔离，由 [scripts/repo-hygiene.mjs](./scripts/repo-hygiene.mjs) 静态强制校验：

| 目录 | 责任域 | 允许依赖 | 严禁导入 |
|---|---|---|---|
| `src/platform/` | 契约、目录、大关表 `chapters.ts`、旅程 `journeys.ts`、存档、路由、store、UI 套件、关卡运行器、壳层页面 | 外部库、`src/platform/**`、`src/worlds/registry.ts`、`src/apps/registry.ts` | 任何 `src/worlds/<id>/**`、`src/apps/<id>/**` 内部文件 |
| `src/platform/three/` | Stage 画布、画质分档、共享 3D 原语、操作套件 `kit/`、实景 `sets/` | 同上 | 同上 |
| `src/platform/{console,transition,audio,map}/` | 游戏机会话、镜头与场景衔接、WebAudio 声音与偏好、首页电子群与换幕时钟 | 同上 | 同上 |
| `src/worlds/registry.ts` | 8 个世界的唯一注册入口（meta、lessons、懒加载 levels、迷宫与电路实验） | 各世界 `meta.ts` / `index.ts` | — |
| `src/worlds/<id>/engine/` | 纯 TS 引擎（可单测） | 本世界 engine / levels 数据；`compiler`、`os` 可读 `src/worlds/cpu/engine` | React、three、`@react-three/*`、zustand、motion、CodeMirror、`src/platform/**`、ui、scenes |
| `src/worlds/<id>/levels/` | `LevelModule`：状态 reducer、判题、autoSolve 动作脚本 | 本世界、`src/platform/{contracts,ui,three,level}`、`src/platform/audio/sfx.ts` | 其他世界（同上例外）、`src/platform/shell/**` |
| `src/worlds/<id>/{ui,scenes}/` | 2D 浮层组件 / R3F 场景 | 同 levels | 同 levels |
| `src/apps/<id>/{engine,ui,scenes}/` | 应用：`AppModule`（几幕、reducer、判题、演示）。`engine/` 仍是纯 TS | 本应用、`src/platform/**`（除 shell）、各世界 `engine/`（只读） | 其他应用、世界的 levels/ui/scenes、`src/platform/shell/**` |

世界 id：`bits, logic, cpu, compiler, os, algo, ai, theory`。`index.ts` 导出 `levels: Record<lessonId, () => Promise<LevelModule>>`（动态 import，按世界切块）。参照实现：CPU 世界 R04。

**冻结契约红线**：世界作者不得擅自破坏 [src/platform/contracts.ts](./src/platform/contracts.ts) 与 `docs/specs/*.md` 的接口签名；如需变更，必须由协调者或契约负责人同步更新规格与所有消费方。

## 3. 规格与规范文档索引

- 视觉 Token 与组件规范：[DESIGN.md](./DESIGN.md)（所有 UI 必须使用 `src/platform/theme.css` 定义的 CSS 变量，禁止硬编码与双主题冲突的颜色）。
- 五维对抗审查与防假通过清单：[REVIEW.md](./REVIEW.md)。
- 平台与存档契约：[docs/specs/platform-contracts.md](./docs/specs/platform-contracts.md)。
- CS-RISC-16 架构与 ABI：[docs/specs/cs-risc-isa.md](./docs/specs/cs-risc-isa.md)。
- Mini-C 语言与编译规格：[docs/specs/mini-c-spec.md](./docs/specs/mini-c-spec.md)。
- 神经网络与 Mini-GPT 数学规格：[docs/specs/neural-llm-spec.md](./docs/specs/neural-llm-spec.md)。

## 4. 常用命令与门禁

```bash
npm run check:hygiene   # 必须 0 错误：行数限制、指针校验、Markdown 零死链、导入边界
npm test                # Vitest 全量单元测试（tests/unit/**/*.test.ts）
npm run build           # tsc -b 严格类型检查 + vite build 生产构建
npm run test:e2e        # Playwright 真浏览器端到端验收（tests/e2e/*.spec.ts，端口 5174）
npm run dev             # 启动本地开发服务器
```

## 5. Git Worktree 与多 Agent 并行工作流

1. 所有并行开发工作区统一放在 `.worktrees/<name>/` 下（已列入 `.gitignore`），严禁将工作树建在仓库外难以追踪的位置或直接多人共改 `main`。
2. `vite.config.ts` 通过 `createRequire(import.meta.url)` 自动向上解析 `digitaljs` 与 `@joint/core`，因此在 `my-workshop/` 与 `my-workshop/.worktrees/<name>/` 内均可直接运行 `npm test` 与 `npm run build`。
3. 严禁修改未分配给本轨的文件；任何并行作者不得在未合入前修改 `docs/HANDOFF.md` 与 `docs/BOARD.md`（由协调者/单轨收口统一更新）。
4. 先在目标分支完成全部直接验证命令并保留实测证据，由协调者按依赖顺序合入 `main` 后再清理对应工作树。

## 6. 会话接手与离场协议

### 接手顺序（每次新会话必读，顺序不可颠倒）
1. 本文件 `AGENTS.md`
2. [docs/HANDOFF.md](./docs/HANDOFF.md)（最新交接快照，≤35 行）
3. [docs/BOARD.md](./docs/BOARD.md)（并行轨、文件白名单与合入状态）
4. 本次任务相关的 `docs/specs/*.md` 与 [DESIGN.md](./DESIGN.md) / [REVIEW.md](./REVIEW.md)

### 离场与交接铁律
1. **证据先于结论**：汇报前必须实跑适用门禁命令，严禁估算或复述旧结果；仅当实测通过才可声称完成。
2. **禁止假通过**：不得用硬编码输出、弱化断言、跳过测试或 Mock 核心引擎来让测试变绿（详见 [REVIEW.md](./REVIEW.md)）。
3. **滚动归档交接**：更新 [docs/HANDOFF.md](./docs/HANDOFF.md) 前，先将上一节原样追加至 [docs/archive/HANDOFF_HISTORY.md](./docs/archive/HANDOFF_HISTORY.md)，再覆写 `docs/HANDOFF.md` 且严格保持 **≤35 行**，准确记录 `HEAD` SHA、实测命令输出、未验证项及下一步。
4. **同步看板**：每完成一个阶段或工作树合入，立即更新 [docs/BOARD.md](./docs/BOARD.md) 中的 SHA 与轨状态。
