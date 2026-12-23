# BOARD.md — 多 Agent / 多会话协作看板

> 维护规则：并行作者在合入前不得擅自改写本文件；由协调者在每个里程碑同步基线 SHA 与轨状态。v2（Wave 1–F）历史看板见 [archive/BOARD_V2.md](./archive/BOARD_V2.md)。

## v8 界面与汇报（2026-12-23，分支 `v8/surface`，只在本机提交）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 0 | 把 v7 分批提交留底 | ✅ `0e9d3eb` |
| 1 | 换场卡顿：旧画面背后分帧准备，加测速脚本 | ✅ `95226f6`、`273e8be` |
| 2 | 首页一镜到底的像素大厅；按钮、顶栏、标题字统一 | ✅ `18d8917` |
| 3 | 接力物穿过换场；取景修正 | ✅ `74b7d48`、`79b6411` |
| 4 | 目录沿铁路开火车、目录清单、成果架走近看 | ✅ `ef9e487` |
| 5 | 关卡任务卡只留一句目标 | ✅ `304dc20` |
| 6 | 打磨门电路实验台、印刷间、处理器控制台 | ✅ `c10d1bf`、`3421451` |
| 7 | 汇报网页重做：八段、录像备份、走查；三维的理由、自动演示、三个模型的分工 | ✅ `c6f6306`、`e6c419a` |
| 8 | 总验收，见 [v8 验收记录](./v8-acceptance.md)；用户第二次试看；是否合入 main 与发布 | 见 [HANDOFF.md](./HANDOFF.md) |

## v7「从比特到应用」（2026-12-22，分支 `v7/journey`，已在本机提交）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 1 | 地基：章节表、多幕页面、接力物、操作件、实景、应用页、「追到底」 | ✅ 工作区 |
| 2 | 样板：大关「同一个字节，三种读法」、应用「会看会想的机械臂」 | ✅ 用户试玩后同意铺开 |
| 3 | 其余 24 个大关，八个世界各一轨 | ✅ 工作区 |
| 4 | 其余 6 个应用：声音、开机、公开的锁、视频、寻档、棋树，各一轨 | ✅ 工作区 |
| 5 | 首页陈列台、旅程图与成果架、新手引导、[课程对照表](./v7-course.md) | ✅ 工作区 |
| 6 | 教学内容独立审查、修正与总验收，见[验收记录](./v7-acceptance.md) | ✅ 工作区 |
| 7 | Sol gpt-6.3-astra 两轮终审：挡上线 7 + 9 项，成立的已修；第 2 轮后的修改未复审 | ⚠️ 等用户决定是否再审 |
| 8 | 提交 `649a475`–`0e9d3eb` | ✅ 本机；合入与发布随 v8 一起定 |

各轨在 `.worktrees/t-*` 里做，由协调者三方合并回主检出，已全部合入。

## 个人子域 2026-12-18

- `0a67b71` 已发布。正式游戏与汇报分域，原游戏版本未动。分支 `codex/chx-sites-20261218` 保留至 12-25 或之后。

## 汇报独立站（2026-12-15，`codex/workshop-ppt` 保留至 12-22）

- `b9a235b` 已上线 [workshop-ppt.wenai.tech](https://workshop-ppt.wenai.tech/)。单轨改动涉及 talk 公开版、独立发布包和 WireGuard 端口配置。正式游戏保持原版。
- [部署记录与证据](deployment-workshop-ppt.md) 包含公网 11 段实测、资源哈希和回退边界。

## 汇报页精修 talk/（2026-12-15，分支 `talk/polish` 已合入并保留至 12-22，工作区已移除，单人完成）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 1 | 两段演示逐拍推近；三处跨段转场 | ✅ `c0e16a2` |
| 2 | 架构、质量、分工、经验、不足页重做；投影字号；去口号文案；讲稿与对照表 | ✅ `c0e16a2` |
| 3 | 走查（两种分辨率，含字号检查）、hygiene / 单测 / 构建 | ✅ |
| 4 | Sol gpt-6.3-astra 两轮终审：挡上线 3 + 2 处已修 | ✅ `918ba45`、`0389f4e` |
| 5 | 合入 main，门禁复跑通过 | ✅ `4b68a41` |

## 交互式汇报页 talk/（2026-12-15，分支 `talk/interactive` 已合入并保留至 12-22，工作区已移除，单人完成）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 1–2 | 独立目录 `talk/`、5300 端口、同源装载 `dist/`；舞台、逐拍播放器、驾驶脚本与接管 | ✅ `761022e` |
| 3–4 | 两段真机演示：一颗像素追到门电路；C01 语法树分拍并判题 | ✅ `761022e` |
| 5 | 其余 9 段与讲稿 `talk/讲稿.md` | ✅ `761022e` |
| 6 | Playwright 全程走查（1920×1080、1440×900）、hygiene / 单测 / 构建 | ✅ |
| 7 | Sol 终审：挡上线 3 处已修 `c1f7150`、`d697151`；gpt-6.3-astra 复审通过 | ✅ |
| 8 | 封面署名；合入 main，门禁复跑通过 | ✅ `27784cd` |

## v6.2 发布与本地清理 · 2026-12-12

main 的 af5999b 已发布为 20261212T093307Z-af5999b9。750 项单测、147 项浏览器测试通过。公网走完首次引导、迷宫、D01、刷新恢复和 C01 解锁。codex/release-v62 仅收口[部署记录](deployment-chx-workshop.md)、验收数据与交接，分支至少保留到 2026-12-19。

## v6.2 三维标签贴合与画布字体（2026-12-12，分支 `v6/label-fit`，主检出单人完成）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 1 | 字号阶梯改回固定 px（大屏不再放大，三维标签不再超出零件） | ✅ |
| 2 | 全站三维标签贴合探针 `scripts/label-fit-probe.mjs`：182 页 × 2 尺寸，印在零件上的标签超宽 0 处 | ✅ |
| 3 | 编译器指令架加宽（C01–C06）；四处画布贴图文字改用打包字体 | ✅ |
| 4 | 引导与字体复查、门禁、独立审查 | 见 [HANDOFF.md](./HANDOFF.md) |

## v6.1 界面检修、字体统一与首次引导（2026-12-12，分支 `v6/polish`，主检出单人完成）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 1–3 | 基线审计；打包思源黑体、统一字号阶梯；8 个世界小字号收敛 | ✅ `525f089` |
| 4 | 进度写法、按钮样式、键帽提示、表达式不拆行、空状态 | ✅ `8665de4` |
| 5 | 欢迎卡 + 分页面聚光提示，按需加载 | ✅ `873b87b`、`ef107a3` |
| 6–7 | 四门禁、全关卡 axe、字体与帧率实测、独立审查（1 挡上线 + 2 应修，已修 `095ad6c`） | ✅ 见 [HANDOFF.md](./HANDOFF.md) |

## v4「活的芯片」（2026-12-11）

| 阶段 | 内容 | 状态 |
|---|---|---|
| P0–P1 | 基线截图与帧率、fps 探针、Stage 加固 | ✅ `a6e926a`、`7ca850e` |
| P2–P6 | 转场、材质与特效阶梯、声音、界面动效 | ✅ `7ca850e`、`0686d97`、`a10568f` |
| P7 | 首页：活的芯片 + 电子群变形 | ✅ `430e87e` |
| P8 | 18 主打关精修，8 条世界轨（`.worktrees/v4-<world>` / `v4/fx-<world>`，均已移除，分支保留 7 天） | ✅ logic `6367348`、ai `0aeaf00`、bits `8201455`、compiler `a537c4d`、os `86c7496`、cpu `51948bb`、algo `f96fe95`、theory `aeb2c98` |
| P9 | 四门禁、全关卡 axe、帧率复测、对照截图、独立终审与修复、文档 | ✅ 证据见 [HANDOFF.md](./HANDOFF.md) |

## 历史基线（v3「芯片宇宙」重整）

- **仓库**：`/Users/chenhongxuan/Downloads/计算机科学基础/my-workshop`
- **集成分支**：`overhaul/v3` 已合入 `main`（`5871aa1`）；收尾分支 `v3/finish`、`v3/logic-bundle` 已合回 `main`
- **当前阶段**：v3 完成；本轮增加 Windows + 1Panel 公网部署，应用逻辑不变。历史 103 e2e 结果保留为旧记录，本轮公网实际验收 D01。
- **集成基线 SHA**：`4b2e396`（P1 收口：平台壳层 `38c3cbf`、规范与边界 `7f8465a`、R04 样板关 `911d70f`、世界作者简报 `4b2e396`）
- **世界作者契约**：[v3/world-agent-brief.md](./v3/world-agent-brief.md)
- **只读参考边界**：`../logic-workshop` 零修改

## v3 阶段

| 阶段 | 内容 | 状态 |
|---|---|---|
| P0 | 依赖、v2 基线截图 `docs/assets/v2-baseline/`、`.claude/launch.json` | ✅ `a9853d9` |
| P1 | 引擎迁入 `src/worlds/<id>/`、契约 v3、存档 v2 迁移、路由、3D 层、UI 套件、地图/世界/关卡页、R04 样板 | ✅ `3be78ec` → `4b2e396` |
| P2 第一波 | logic / cpu / compiler / bits | ✅ 全部合入 |
| P2 第二波 | os / algo / ai / theory | ✅ 全部合入 |
| P3 | 跨世界链接、演示字幕时序、沙盒演示、ELK 移出应用包、README；收尾：digitaljs 按需加载、自适应 DPR、axe 全关卡、构图修正 | ✅（帧率只在 M3 Max 实测） |
| P4 | 逐关 e2e 冒烟、四门禁、`docs/assets/v3/` 截图、交接 | ✅ |

## P2 世界轨

| 轨 | 工作树 / 分支 | 独占范围 | dev 端口 | 状态 |
|---|---|---|---|---|
| logic | `.worktrees/w-logic`（已移除）/ `v3/logic` | `src/worlds/logic/**`、`tests/unit/logic*.test.ts` | 5191 | ✅ 合入 `85a6fa7`（L01–L14 + 沙盒） |
| cpu | `.worktrees/w-cpu`（已移除）/ `v3/cpu` | `src/worlds/cpu/**`、`tests/unit/{cpu*,risc}.test.ts`、`docs/specs/v8-machine.md` | 5192 | ✅ 合入 `568ad74`（V01–V04、R01–R08 + 沙盒；v8/流水线/Cache 引擎） |
| compiler | `.worktrees/w-compiler`（已移除）/ `v3/compiler` | `src/worlds/compiler/**`、`tests/unit/compiler*.test.ts`、`docs/specs/mini-c-spec.md` | 5193 | ✅ 合入 `b181dca`（C01–C07 + 沙盒，208 单测） |
| bits | `.worktrees/w-bits`（已移除）/ `v3/bits` | `src/worlds/bits/**`、`tests/unit/bits*.test.ts`、`docs/specs/bits-engine.md` | 5194 | ✅ 合入（D01–D06 + 沙盒） |
| algo（第二波） | `.worktrees/w-algo`（已移除）/ `v3/algo` | `src/worlds/algo/**`、`tests/unit/algo*.test.ts`、`docs/specs/algo-engine.md` | 5195 | ✅ 合入（A/DS/FS 11 关 + 沙盒） |
| ai（第二波） | `.worktrees/w-ai`（已移除）/ `v3/ai` | `src/worlds/ai/**`、`tests/unit/{ai*,neural}.test.ts`、`docs/specs/{neural-llm-spec,ai-search}.md` | 5196 | ✅ 合入（I01–I03、N01–N08 + 沙盒） |
| theory（第二波） | `.worktrees/w-theory`（已移除）/ `v3/theory` | `src/worlds/theory/**`、`tests/unit/theory*.test.ts`、`docs/specs/theory-engine.md` | 5197 | ✅ 合入 `fea6783`（T01–T05 + 沙盒） |
| os（第二波） | `.worktrees/w-os`（已移除）/ `v3/os` | `src/worlds/os/**`、`tests/unit/os*.test.ts`、`docs/specs/os-engine.md` | 5198 | ✅ 合入（O01–O07 + 沙盒） |

所有轨禁改：`src/platform/**`、其他世界、`src/worlds/registry.ts`、`tests/e2e/**`、本看板与 `docs/HANDOFF.md`。平台改动由协调者在合入时统一处理。

## 合入顺序

1. 每轨完成后由协调者审查（REVIEW.md 防假通过清单 + 截图），先完成先合入；compiler 依赖 cpu 引擎 API，cpu 轨须保持向后兼容。
2. 每次合入后复跑 `check:hygiene`、`npm test`、`tsc`，再移除对应工作树（分支保留 7 天）。


## 2026-12-10 公网部署轨

| 工作树 / 分支 | 范围 | 状态与证据 |
|---|---|---|
| `.worktrees/chx-workshop-deploy` / `deploy/chx-workshop-20261210` | `deploy/**`、`tests/deployment-server.test.mjs`、部署 npm script；协调者收口部署说明/看板/交接 | 实现 `c3e15e7`，运维 `38c49fa`；Windows 正常启动/故意坏版本回滚、HTTPS、D01、Mac DIRECT 实测通过；本轨以 ff-only 集成至 main，最终文档提交见 git log |

部署入口及验证边界见 [deployment-chx-workshop.md](./deployment-chx-workshop.md)。该次 v3 应用发布标识为 `c3e15e7`，之后的运维及文档提交不改变其140个资源。集成后移除本轨工作树，分支至少保留到2026-12-17。

## v5 深入硅片（2026-12-12）

以 c939bba 为基础，Codex 工作树位于 ~/.codex/worktrees/silicon-{v5,devices,instruments}/my-workshop。
- codex/silicon-v5 负责平台、首页、转场、交互、测试与集成发布，统一收口文档和看板。
- codex/v5-devices 专属 src/worlds/{bits,logic,cpu,compiler} 场景与交互。
- codex/v5-instruments 专属 src/worlds/{os,algo,ai,theory} 场景与交互。
- 先集成 devices 再集成 instruments，平台统一执行门禁与独立复核。
- 已合入开发分支的阶段提交为平台 f78be4c、devices c8ccf1b（a9392a4）、instruments 2fd2af6（5359a00）。
- 八世界地图、工作区与验证用例 c893e4c，独立审查修复 a99a31a，复用键合线与取样数据 2716d6f。生产预览的 Playwright 含全量无障碍检查共 186 项通过。
- 版本对照、桌面截图、连续导航和已知边界见 [v5 验收记录](v5-acceptance.md)。
- 2716d6f 快进至 main 并完成首次 v5 发布。公网验收发现通关光柱短时遮住位权，a090118 将它改为贴地光环与小范围火花，保留成果与按钮。
- main 已快进至 a090118。2026-12-12 正式部署 20261212T052149Z-a090118d，716 项单测及 186 项浏览器测试通过。公网 D01 通关、D02 和刷新保留 1/73 成功，见 [部署记录](deployment-chx-workshop.md)。三个开发分支至少保留到 2026-12-19。

## v6 像素之下

基线 ed79c6c。独立工作树位于 ~/.codex/worktrees/pixel-*/my-workshop。合入顺序为 codex/pixel-engine（编译器与 CPU、逻辑探针）、codex/pixel-labs（其余世界交互）、codex/pixel-flight（镜头与音频）、codex/pixel-v6（主控负责首页、路由、课程聚合、来源、文档及集成）。[已确认方案](v6.md)。

阶段进度：e25b2ef 迷宫执行与 48094f6 像素实验已接入。课程复核轨 codex/pixel-course 仅负责 73 项出处、对应说明与元数据修订。

已集成 7be2706 挑战聚合、2c519c4 实验交互、a9df250 配乐、6a97517 镜头、a379e04 课程出处及 5ac0392 游戏机与路由。独立复核覆盖课程原件、长局重放、编辑器历史与旧档稀疏解锁。

75d40d7 修复复核发现的迷宫、重放、撤销及解锁问题，dc0a248 调整音频冷启动与统计。生产浏览器 219 项、单测 733 项、部署测试 1 项通过。见[性能与验收](v6-acceptance.md)。

54764ed 在主分支重建并部署为 20261212T063640Z-54764edf。153 项安装校验和公网 16 项抽查一致。实玩 D01、D02、迷宫恢复通过，见[发布证据](v6-acceptance.md#线上复验)。本轮五个开发分支至少保留至 2026-12-19，工作树处于新建保护期。
