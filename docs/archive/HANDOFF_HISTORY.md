# HANDOFF_HISTORY.md — 历史交接归档

> 每次更新 [docs/HANDOFF.md](../HANDOFF.md) 前，必须将上一版交接内容原样追加到本文件顶部，保证活跃交接文件永远简洁（≤35 行）且历史可追溯。

---

## v7 已铺开，待提交与发布 e7c3ef3（未提交）

~~~md
# HANDOFF.md — v7「从比特到应用」· 已铺开，待提交与发布 · 2026-12-23

- **现状**　分支 `v7/journey`，基线 HEAD `e7c3ef3`，**改动全部在工作区、尚未提交**。正式站仍是 v6.2，汇报站未动
- **内容**　73 个检查点合成 25 个大关，加 7 个应用，排成 6 段旅程；首页是转台陈列，`#/atlas` 是旅程图与成果架。逐幕出处见[课程对照表](v7-course.md)
- **存档**　检查点仍写原键；接力物、应用进度写 `cs-workshop:journey:v1`，旧版会忽略它，可以回滚。合并、`era`、`kept:` 副本的规则见 [platform-contracts](specs/platform-contracts.md)「当前契约 · v7」

## 实测（M3 Max，2026-12-23，最终代码）

- `npm run check:hygiene` 通过；`npm test` 58 个文件 1383 项通过；`npm run build` 通过，首屏脚本 gzip 429.5 KB；`npm run test:deployment` 1 / 1
- `A11Y_ALL=1 WORKSHOP_METAL=1 npm run test:e2e`：392 项通过，无跳过、无重试
- 帧率：生产包 DPR 2 精细画质，首页、旅程图、25 个大关、7 件应用共 35 页都是 60 FPS，P95 ≤ 16.8 ms（不含进场头 3 秒）
- 其余结果与检查方法见[验收记录](v7-acceptance.md)

## Needs Decision

- Sol 终审两轮都没有通过。第 1 轮 7 项、第 2 轮 9 项都已逐条核实，成立的已改并补用例；第 2 轮之后的修改没有外部复审。报告在 `~/.ask-sol/20261223-002111-41827-review.md`、`20261223-004449-52879-review.md`。是否再审一轮，由用户定
- 是否提交、合入 main、发布正式站

## 已知与未验证

- 两个标签页同时改同一个应用，后保存的草稿留下；通关记录会合并
- 汇报站若改用 v7，C01 的源码编辑器默认收起，演示脚本要先展开。现在用固定旧版，不受影响
- 没有真人听过声音，没有用真话筒录过；没有测其他机型、触屏和窄屏；没有请真实学生试玩
- 本机常有别的项目同时跑浏览器测试。清理进程只按自己启动的进程号；电池供电加低电量模式时，单测会因超时误报

## Next Steps

1. 用户试玩并拍板上面两项
2. 提交时按目录分批加文件，不用 `git add -A`（`output/` 是原有的未跟踪目录）
3. 合入后清理 `.worktrees/t-*`（约 3.5 GB，内容都已合回主检出）
4. 部署按[部署与回退](deployment-workshop-ppt.md)：DNS 与证书全由 Wonder 管理，禁止运行历史签发或改解析脚本，只用个人受限 SSH。历史见[归档](archive/HANDOFF_HISTORY.md)
~~~

## v7 两个样板待试玩 e7c3ef3（未提交）

~~~md
# HANDOFF.md — v7「从比特到应用」· 两个样板待试玩 · 2026-12-22

- **现状**　分支 `v7/journey`，基线 HEAD `e7c3ef3`，**改动全部在工作区、尚未提交**。正式站与汇报站未动。用户已批准方案：73 个检查点合成 25 个大关，加 7 个应用，组成 6 段旅程。做完两个样板后停下，等用户试玩确认再铺开
- **地基**　`src/platform/{chapters,journey,journeys,apps}.ts`；多幕关卡页与应用页在 `shell/{LevelPage,AppPage,TraceDown}.tsx`；操作件在 `three/kit/`，实景参数在 `three/sets/`。契约见 [platform-contracts](specs/platform-contracts.md)「当前契约 · v7」
- **样板**　大关「同一个字节，三种读法」`#/w/bits/D01`；应用「会看会想的机械臂」`#/app/arm/play`（训练脚本 `scripts/train/`，MNIST 原始数据不入库）
- **存档**　检查点仍写原键；大关、接力物、应用进度写新键 `cs-workshop:journey:v1`，旧版会忽略它，可安全回滚

## 本轮实测（M3 Max）

- `check:hygiene` OK；`npx vitest run` 41 个文件 788 项通过；`npm run build` 通过；`talk` 类型检查与 `test:deployment` 通过
- 端到端 234 项通过，含 `A11Y_ALL=1` 的 94 项。用 `WORKSHOP_METAL=1` 显卡渲染跑；默认软件渲染没有跑完整套
- 首屏脚本 gzip 430 KB（v6 为 445 KB）。接触阴影库 `n8ao` 改为进实景时才加载，`vite.config.ts` 用别名挡住后处理包里的静态引用
- 生产包 1440×900 DPR 2：两个样板各状态 57–60 FPS，P95 ≤16.8 ms；反复进出四轮，贴图与几何体数量不增长
- 三维刻字：`scripts/label-fit-probe.mjs` 现在也量画布贴图里的字，两个样板 15 种状态 519 处，无一小于 12 px
- 样板一三幕只用鼠标在三维里打通；样板二三幕也用真实指针走通

## 已知与未验证

- 接力物目前只保存并显示在结算卡：下一关开场还没用上它，旅程图上也没有成果架。铺开时做
- 本机常有别的项目同时跑 Playwright 浏览器。清理进程只按自己启动的进程号，不按名称匹配
- 第一次进 D01 有一帧约 230 ms（v6 约 100 ms），在转场里；再次进入约 70 ms
- 机械臂试跑 12 盘时偶有一帧约 67 ms。其他机型的帧率没测
- 教学内容的独立审查按方案放在总验收，还没做

## Next Steps

1. 用户试玩两个样板，确认合并节奏、手感、画面
2. 确认后按方案第七节铺开其余 24 个大关、6 个应用、首页陈列台和旅程图
3. 部署仍按[部署与回退](deployment-workshop-ppt.md)：DNS 与证书全由 Wonder 管理，禁止运行历史签发或改解析脚本，只用个人受限 SSH。历史见 [归档](archive/HANDOFF_HISTORY.md)
~~~

## 两站切换至个人子域，v7 开工前 e7c3ef3

~~~md
# 2026-12-18 两站切换至个人子域

- [课堂汇报](https://workshop-ppt.chx.wenai.tech:20230/) 已发布 `0a67b71`，构建 `20261218T090201Z-0a67b71a`。全程 11 段测试无 problems。二维码解码指向[正式工坊](https://chx-workshop.chx.wenai.tech:20230/)，游戏仍为 `af5999b9`，新域名像素控制台交互用例通过。
- `npm run talk:check` 和 `npm run build` 通过。此轮未跑游戏全量。当前 Chrome 新旧高端口正式站存档分别导出，除时间戳外相同，进度和草稿为空。其他浏览器的数据各自独立。
- 1Panel 两站登记 HTTPS 20230，WAF 防护模式，旧站停止并拒绝 TLS。DNS 与证书全由 Wonder 管理，禁止运行历史签发或改解析脚本。只用个人受限 SSH。见[部署与回退](deployment-workshop-ppt.md)、[历史](archive/HANDOFF_HISTORY.md)。
~~~

## 汇报页精修完毕，发布前 7c436e1

~~~md
# HANDOFF.md — 汇报页精修 talk/ · 2026-12-15

- **现状**　公网仍运行 v6.2（`20261212T093307Z-af5999b9`），未改游戏源码 `src/**`。汇报页第一版已在 main（`27784cd`）；本轮精修于 2026-12-15 合入 main（`4b68a41`，提交 `c0e16a2`、`918ba45`、`0389f4e`），合入后门禁复跑通过；分支 `talk/polish` 保留到 2026-12-22，工作区已移除。上次交接见[归档](archive/HANDOFF_HISTORY.md)。
- **改了什么**　两段演示每拍画面推近读数（`GameFrame` 的 focus）；三处跨段转场，只在顺序前进时播放：问题页的像素落进游戏机、编译器卡片放大成 C01、C01 缩进架构页的格子；架构、质量、分工三页按真实例子重做（迷宫程序 57 行 → 689 条指令；v6.1 被拦下的 312px 换行问题 `095ad6c`；汇报页自己的开发过程）；投影字号（正文 28–32，标签不低于 22）；文案去掉口号和否定句式。讲稿 `talk/讲稿.md` 同步，改前改后见 `talk/文案对照.md`。全程 9 分 45 秒。
- **本轮实测**　`npm run talk:check`、`npm run check:hygiene`、`npm run build` 通过；`npm test` 750 项通过。`talk/scripts/walk.mjs` 在 1920×1080、1440×900 下各走完全程均无问题，新增每拍字号检查（不低于 22px）、判题通过前不播报、快速连按进入 C01 的断言。另用新页面在 250/600/1000/1600ms 复现「C01 未解锁时第二次翻页」均恢复；C01 最后一拍接管再交还，重判通过后才重新播报；非 5300–5309 端口打开时拒绝运行且不清存档（5399 实测）。
- **终审**　Sol（gpt-6.3-astra）两轮。第 1 轮 3 处挡上线，修复在 `918ba45`：C01 只按路由判断而卡在未解锁页；判题前就播报通过；`--port` 可能清空正式游戏存档。第 2 轮 2 处遗漏路径，修复在 `0389f4e`：原地接管再交还时通过状态未清；`talk:dev` 可绕过端口限制。第 2 轮的修复已按上述路径实测，**未再送第 3 轮审查**（规矩上限 2 轮）。
- **未验证**　真实投影仪和翻页笔；断网启动；直接跳到第 6 段时游戏仍以动画缩进格子（Sol 建议，未改）。

## Needs Decision

- 无。

## Next Steps

- 正式汇报前在投影仪上全屏彩排一次，按讲稿计时，试翻页笔。
~~~

---

## 交互式汇报页 talk/ 第一版 · 2026-12-15

- **现状**　公网仍运行 v6.2（`20261212T093307Z-af5999b9`），本轮未发布、未改游戏源码 `src/**`。新增独立目录 `talk/`：逐拍播放的汇报网页，同源 iframe 装载根目录 `dist/` 的游戏，并由脚本自动驾驶。已于 2026-12-15 合入 main（`27784cd`），分支 `talk/interactive` 保留到 2026-12-22，工作区已移除。封面署名为陈弘轩 · 2023010017。上次交接见[归档](HANDOFF_HISTORY.md)。
- **用法**　`npm run talk`：缺游戏构建时先构建，再构建汇报页并在 http://localhost:5300/ 预览（只监听本机）。讲稿见 `talk/讲稿.md`，按键见页内 `?`。
- **内容**　11 段约 40 拍，计划 9 分 40 秒。两段真机演示：一颗像素从迷宫追到门电路（0xF92、取指/译码/执行、源码行、15 + 1 进位）；C01 用游戏自带「看演示」分拍暂停，最后提交判题。任意拍可后退、跳段，按 T 接管，按 PageDown 交还。
- **本轮实测**　`npm run check:hygiene`、`npm run build`、`npm run talk:check` 通过；`npm test` 38 文件 750 项通过。`talk/scripts/walk.mjs` 用 Playwright 驱动 Chrome，在 1920×1080 和 1440×900 下各走完全程，均无问题，单程约 125 秒。终审修复后又在 1920×1080 下重走。另抽查 5 处跳段、PageUp 还原、接管与交还。截图在课程目录 `output/talk-walk/`（未入库）。
- **终审**　Sol 第 1 轮（gpt-6.2-sol）报 2 处挡上线，修复在 `c1f7150`：接管时中止正在执行的脚本；C01 每次回到起始代码。第 2 轮默认模型又报 1 处，修复在 `d697151`：接管时暂停游戏自带的「看演示」，暂停后编辑器仍只读，要先点游戏的「停止」。用 gpt-6.3-astra 重审 `761022e..d697151`，结论「通过」。建议未做：走查断言最后一拍和判题通过；`/game/` 改按真实路径检查。
- **未验证**　真实投影仪和翻页笔；断网启动（构建产物的 HTML/CSS 里没有外部链接、脚本里没有对外 fetch，但没有真的断网跑过）；内置浏览器面板打不开 5300，所以只用 Playwright 验证过；游戏在 iframe 里可能因自动播放策略没有声音。

### Needs Decision

- 无。

### Next Steps

- 正式汇报前在投影仪上全屏彩排一次，按讲稿计时，并试一下翻页笔。
- 可选：走查脚本加断言（抵达最后一拍、C01 判题通过）；`/game/` 静态服务改按真实路径检查。

---

## v6.2 已发布 · main 54b11b9

```md
# HANDOFF.md — v6.2 已发布 · 2026-12-12

- **现状**　[公网](https://chx-workshop.wenai.tech/)运行 `20261212T093307Z-af5999b9`。发布提交 `af5999b935e2fc711520f799b2afa7cff370d3a7`，后续仅更新文档与证据。Claude 的 v6.1 首次引导及字体、v6.2 三维标签与画布字修正均已装载。上次交接见[归档](archive/HANDOFF_HISTORY.md)。
- **本轮实测**　`npm run check:hygiene` 和 `npm run build` 通过，Three 体积警告仍在。`npm test` 38 文件 750 项通过。正式包用 deploy/serve.mjs 在回环 5152 提供服务，`WORKSHOP_METAL=1 MY_WORKSHOP_TEST_URL=http://127.0.0.1:5152 npm run test:e2e -- --workers=3` 共 147 项通过。未重跑全量标签几何审计、全关卡 axe 或性能基准。
- **公网**　Windows 验证 253 项，公网 19 项哈希一致。空白会话走完引导，追到 0xF92，独立完成 D01，D02 刷新后恢复迷宫，再通过全部解锁进入 C01。已核对上一个 v6 的配置备份和启动器，未切回。见[部署及回滚](deployment-chx-workshop.md)。
- **清理**　保留当前和上一版 ZIP、最终实玩成片、文档图片与验收数据。清理明细和现场记录在课程目录 output/workshop-v6.2/。Windows 旧版本及活动环境未清理。保留已有未跟踪 output/v6-polish/。分支状态见[看板](BOARD.md)。
- **后续**　无待发布项。上一轮提到的超宽屏字号比例、读屏聚焦和瞬时步数断言仍可后续评估，本次未修改应用源码。
```

## 发布前 · v6.2 三维标签与画布字体，main af5999b

```md
# HANDOFF.md — v6.2 三维标签贴合与画布字体 · 2026-12-12

- **范围**　分支 `v6/label-fit`，从 `main` 95d4abf（v6.1）分出，**未发布**。线上仍是 v6 `20261212T063640Z-54764edf`。上一版交接已[原样归档](archive/HANDOFF_HISTORY.md)。规则见 [DESIGN.md](../DESIGN.md) §3。
- **起因**　用户截图：宽屏下 C01 指令条上的「LDR R0, [FP - 1]」等字宽过指令条。根因是 v6.1 让字号随窗口宽度放大，而三维零件随透视缩放、不随宽度，宽屏标签就撑出零件。
- **字号**　阶梯改回固定 px（12/13/15/16/18/24/34/56），整站不再随窗口放大；面板、菜单宽度本就固定，大屏用浏览器缩放。
- **贴合**　新增 `scripts/label-fit-probe.mjs`（仅 dev，依赖 `window.__stage`）：对每个可见三维标签从中心打射线，量它下面零件的屏幕宽度。
  - 全站 182 页（首页、芯片地图、8 个世界、81 关）× 1280/1920，2485 个标签：印在零件上（无底色）的超宽 0 处、小于 12 px 0 处。
  - 另报 174 个「浮在小零件上方的带底色标签」，多为针脚、寄存器名；抽 8 页截图确认是标注而非溢出，没有改。
- **编译器**　指令条宽 1.7 → `ASM_W` 2.2，指令架左移（右边缘仍不进右侧面板）；语法树右界 `TREE_RIGHT` 跟着收，与指令架留空。立柱、顶梁、扫描条、CPU 盒、光脉冲入口都按 `ASM_W` 算。
- **画布字**　芯片顶面、编译器晶圆、纸带符号、游戏机刻字 4 处贴图原先用系统字；改为打包字体（`src/platform/three/canvasText.ts`），字体分片到位后自动重绘。
- **验收**　证据在 `output/v6-polish/`（未入库）：
  - tsc、750 项单测、卫生检查、构建通过。
  - 全量 e2e 147/147（`recheck-e2e-full.log`）；审查修正后重建，再跑编译器、引导、全关卡与 `A11Y_ALL=1` 共 196 项全过（`recheck-e2e-after-review.log`）。帧率未复测（只改了几块板宽和贴图字体）。
  - 字号审计 9 页 × 1280/1440/1920：每页 4–7 种字号且都在阶梯上，0 处小于 12 px，0 处截断（`recheck-audit.log`）。
  - 引导：1280、1920 两种尺寸走完欢迎卡 + 4 + 2 + 5 步，刷新不再出现（截图已于清理磁盘时删除，可用 `tests/e2e/guide.spec.ts` 复测）。
  - 思源黑体 13 个分片已加载；首页字体合计 774 KiB（v6.1 为 750）；首屏 JS gzip 445.5 KiB。
- **终审**　独立审查子代理（未用 Sol）：0 挡上线。1 项应修（加宽后语法树可能贴住指令架）已修；4 项小问题已修。

## Needs Decision
- 是否把 v6.1 + v6.2 发布到公网。发布须新建目录，不覆盖现有发布；流程见[部署记录](deployment-chx-workshop.md)。

## Next Steps
- 2560 宽以上屏幕：首页大标题与按钮框仍按视口变大，正文字号固定，比例偏小；如要大屏体验，统一给这些框设上限。
- 读屏软件实测：聚光打开时背景没有设 `inert`，目前只靠 `aria-modal`。
- `pixel-console.spec.ts:174` 的瞬时断言容易在负载下漏抓，建议改成断言步数单调递增。
```

---

## 归档 · v6.1 界面检修、字体统一与首次引导，main 95d4abf

- **范围**　分支 `v6/polish`，从 `main` 78751ce 分出，已合入 `main`，**未发布**。线上仍是 v6 `20261212T063640Z-54764edf`。上一版交接已[原样归档](HANDOFF_HISTORY.md)。规则见 [DESIGN.md](../../DESIGN.md) §3、§6.1、§7。
- **字体**　打包思源黑体（Noto Sans SC Variable）。统一字号阶梯 12/13/15/16/18/24/34/56，大屏按比例放大。8 个世界写死的 9–12 px 收敛到阶梯，全站不再写死 px 字号。
- **界面**　进度统一为「独立挑战 N/M　检查点 N/M」。首页和芯片地图的控制按钮同一样式，按键提示改成键帽。任务、提示、课本对照里 ≤28 字的表达式用等宽字且不拆行，长指令串在「 / 」「; 」处分段。提示页签和未解锁关卡补上了空状态说明，设置菜单加了分隔。
- **引导**　三屏欢迎卡，加首页 4 步、世界 2 步、关卡 5 步聚光提示。全程可键盘操作，Esc 跳过全部；设置里可重看。状态存在设备偏好的 `guide` 字段，不进存档；全部看完后不再下载引导代码。实现见 `src/platform/guide/`。
- **验收**　证据都在 `output/v6-polish/`（未入库）：
  - 卫生检查、744 项单测、生产构建通过。
  - 全量 e2e 加 `A11Y_ALL=1` 共 227 项：226 项通过，包括 90 页 axe 零违规和 8 项新引导测试，见 `e2e-full-a11y-all.log`。
  - 唯一失败的是 `pixel-console.spec.ts:174`。它要求在自动寻路中途抓到「1 步」这个瞬间，负载下会漏抓。单独重跑 3/3 通过，改前那轮全量 147 项也全部通过，判断与本轮改动无关。
- **实测**
  - **首屏 JS**：本地 gzip 445.2 KiB，`main` 为 444.0 KiB。
  - **字体**：首页首访下载 12 个中文分片共 688 KiB，所有字体合计 750 KiB；已确认 `document.fonts` 加载了思源黑体。
  - **字号审计**：9 页 × 2 种尺寸，每页 4–7 种字号且都在阶梯上，0 处小于 12 px，0 处截断，外层零滚动（`after/audit.json`）。
  - **帧率**：`fps-probe` 与 `main` 交替各跑 2 轮，高画质 99.9%–108%，低画质 99.7%–101.7%（`fps.log`）。
  - **截图**：改前改后对照图在 `compare/`，引导截图在 `guide/`。
- **终审**　独立审查子代理（未用 Sol）报 1 项挡上线问题：长指令提示不换行，会在 312 px 面板里横向溢出。另报 2 项应修：表达式残片被标成代码；换页时引导残留一帧。三项均已修复，见提交 `095ad6c` 及单测「every real lesson string」。

## Needs Decision
- 是否把 v6.1 发布到公网。发布须新建目录，不覆盖现有发布；流程见[部署记录](../deployment-chx-workshop.md)。

## Next Steps
- 读屏软件实测：聚光打开时背景没有设 `inert`，目前只靠 `aria-modal`。
- 三维画布贴图里的文字（`chipParts`、`pipelineParts`）可见大小随相机距离变化，没有纳入 12 px 审计。
- `pixel-console.spec.ts:174` 的瞬时断言容易在负载下漏抓，建议改成断言步数单调递增。

---

## 归档 · v6 像素之下，main 78751ce

```md
# HANDOFF.md — v6 像素之下 · 2026-12-12

- **发布**　[公网游戏机](https://chx-workshop.wenai.tech/)运行 `20261212T063640Z-54764edf`，发布提交 `54764edf1f0e56eb9783da3284ddd3816b200dc3`。随后只更新证据和文档。上次交接已[原样归档](HANDOFF_HISTORY.md)。
- **产品**　从 v5 ed79c6c 升级。启动迷宫，上移到屏幕 (2, 9)，追踪 0xF92 的写入、处理器、源码和 L04 等价电路。原创片名与 72 BPM 配乐，点击及滚轮深入。详见[方案](v6.md)和[设计规范](../DESIGN.md)。
- **数据**　[平台契约](specs/platform-contracts.md)记录迷宫会话及原检查点聚合。8 世界、70 个正式挑战、73 个检查点、8 个沙盒。[课程表](v6-course.md)按原 ID 说明出处。未修改原始 logic-workshop 及 main 既有未跟踪 output/。
- **复核**　修复作业迷宫连边、长局重放、换步后撤销、演示编辑历史与旧解锁。无来源的旧草稿无法追溯，长局重放成本随输入增长。O03/O04 与 I01/I02 共用节点，第二阶段更换装置内容。
- **验收**　卫生检查、生产构建、733 项单测、1 项部署测试通过。生产 WebGL 浏览器测试 219 项通过，含 90 个页面的 axe。复测命令、样本、截图见[验收报告](v6-acceptance.md)。课程目录 output/workshop-v6/ 保留 tuned-browser.log、tuned-unit.log、tuned-deployment.log、release-build.log、录屏和试听。
- **实机**　M3 Max 高画质 1440×900 DPR 2，三处稳态约 60 FPS，热切换 P95 从 758 降至 449 ms。96 次保持同一画布，回收后 JS 堆 15.29 → 17.69 MB，仍有长帧，按下至呈现 P95 为 48 ms，未达 33 ms。后续优先分析这两项。未验证全课程逐题手动通关、扬声器听感与移动设备。
- **线上**　Windows 153 项资源校验、公网 16 项哈希抽查、空白会话实玩迷宫、D01 通关、D02 刷新和原局恢复通过。已核实 v5 回滚指针，见[部署记录](deployment-chx-workshop.md)。无待发布项。分支情况见[看板](BOARD.md)。
```

---

## 归档 · v5 深入硅片，main ed79c6c

```md
# HANDOFF.md — v5 深入硅片 · 2026-12-12

- **结果**　[公网](https://chx-workshop.wenai.tech/)运行 `20261212T052149Z-a090118d`。应用 HEAD 为 `a090118d610c3ebf150918809c22df12bd5fd9f6`，随后只有文档与证据提交。上次交接已[原样归档](HANDOFF_HISTORY.md)。
- **范围**　基于 v4 c939bba，保留 8 世界、73 关、8 沙盒、仿真和存档。六幕可操作首页、八种装置地图、19 个重点关、常驻画布、侧边结果卡、可调工作区、离场草稿与演示来源，详见 [设计规范](../DESIGN.md) 和 [平台契约](specs/platform-contracts.md)。
- **审查**　独立复核后修复来源丢失、几何体释放及场景残留。公网实玩发现旧庆祝光柱遮住拨杆，已改用低位光环与火花后再发版。旧版没有来源标记的未提交草稿无法追溯。
- **验收**　`npm run check:hygiene` 和 `npm run build` 成功，`npm test` 31 文件 716/716，`npm run test:deployment` 1/1。生产预览 `WORKSHOP_METAL=1 A11Y_ALL=1 npm run test:e2e` 含 82 页 axe 与键盘路径，186/186。实际端口和命令见[验收报告](v5-acceptance.md)。
- **性能**　M3 Max 1440×900 DPR 2，重复切换 P95 为 753 ms，初始 JS gzip 440,657 字节。独立 96 次导航的资源、监听器稳定，回收后 JS 堆仍有增长。切换存在偶发长帧。未验证移动端、中端机及实际扬声器效果。
- **部署**　147 项资源安装校验通过，公网抽查 9 份哈希一致，无预置进度完成 D01，进入 D02 并刷新保留 1/73。[部署与回滚](deployment-chx-workshop.md)含前一版及 v3 备份。未更改原始 logic-workshop，保留 main 原有未跟踪 output/。
- **证据**　仓库 docs/assets/v5/ 与课程目录 output/workshop-v5/，含主分支构建及测试日志 main-v5-build.log、main-unit-v5.log、gates-v5-final.log 和 public/。
- **后续**　无待发布项。继续优化时可优先采样回首页的单帧停顿和长时堆增长。开发分支与集成顺序见[看板](BOARD.md)。
```

---

## 归档：v4「活的芯片」开工前（部署快照，main @ f61f432）

- **记录时 HEAD**：`38c49fa7fc5c8cc335934ce6a81074eb2abaa568`（部署运维代码）；本文后的文档提交见 `git log -1`。
- **阶段**：v3 应用基线 `7dfa5c4` 保持；已部署 [chx-workshop.wenai.tech](https://chx-workshop.wenai.tech/)。旧交接原文见 [archive/HANDOFF_HISTORY.md](./HANDOFF_HISTORY.md)。
- **部署说明**：[deployment-chx-workshop.md](../deployment-chx-workshop.md)，涵盖路径、规则、证据、更新和回滚。
- **Windows**：`E:\CHX's Mac\chx-workshop`，Tailscale 上传/管理；任务 `CHXWorkshop-Web`，实际 LOCAL SERVICE / Limited；仅监听 `10.254.83.2:19480`。
- **公网**：1Panel 原生网站与自动续签证书；443 中转经既有 WireGuard；新 DNS 为独立 A 记录。
- **运行构建**：`20261210T085929Z-c3e15e7d`，发布源码 `c3e15e7d26f97c85341ea8ef56d069fc52c03602`，140 资源。
- **防火墙**：只为19480补私网例外；保留其他服务/端口；共享阻止规则原范围另存备份。
- **Mac**：两处持久 managementHosts 追加精确域名，8 个 Selector 保留；实际 HTTPS 连接命中 DIRECT。
- **本轮实测**：工作树 `npm test` 652 通过，`npm run build` 通过；`test:deployment` 1 项真实 HTTP 测试通过；公网5类资源哈希/MIME/TLS匹配；nginx -t成功。
- **真实远端验证**：正常启动、故意坏版本实际执行后自动回滚、旧版本健康；任务/实际进程身份/监听地址核对；本项目 Linux 防火墙服务重启后 enabled/active。
- **浏览器**：新站0/73，经真实UI完成D01，4/4判题通过、1/73、3D呈现，error日志为空。不是全73关重测。
- **证据**：课程 `output/deployment/chx-workshop-20261210/`；其中 private-mac-before 含原凭据，禁止分享。
- **审查**：独立部署审查通过；完整配置断言泄密风险已修复并复核。
- **未验证**：整机冷启动、实际证书续期、负载和中端机表现；未改既有应用逻辑与课程关卡。
- **此前已知项**：digitaljs Worker/simulator 重复打包；高档自适应DPR仍待中端机验证；本机Vite监听偶有漏改动。
- **后续**：日常维护按部署说明核对健康/证书；如更新应用，发布新目录，禁止覆盖旧版本。原性能后续保持。
- **需要用户决定**：无。

---

## 归档：v3 合入 main 时（main @ 5871aa1）

- **阶段**：v3「芯片宇宙」P2 全部合入、P3/P4 收口完成：8 个世界 73 关 + 8 沙盒都能玩通，判题由真实引擎完成。
- **分支 / 基线**：`overhaul/v3`（见 `git log`；`main` 仍是 v2 发布版 `e106b69`，尚未合并）。各轨合入记录见 [BOARD.md](../BOARD.md)。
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

## 归档：v3 P1 完成时（overhaul/v3 @ 4b2e396）

- **阶段**：v3「芯片宇宙」重整：P1 平台 v3 ✅；P2 第一波（logic / cpu / compiler / bits）4 个工作树子 agent 进行中。
- **分支 / 基线**：`overhaul/v3` @ `4b2e396`（`main` 仍是 v2 发布版 `e106b69`）。计划与轨表见 [BOARD.md](../BOARD.md)，世界作者契约见 [v3/world-agent-brief.md](../v3/world-agent-brief.md)。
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

---

## 归档：Wave C（源码基线 `06bd7ba`，文档提交 `eff11ec`）

- **阶段**：Wave C（UI v2 全站统一、34 关平滑自动通关与端到端收口）✅ 已完成（待 `verifier-ui` 终验签收）
- **分支 / 源码基线 SHA**：`main` / `06bd7ba`（`06bd7baaa66a46d579792b066de3bdf546cf00fb`）
- **交付摘要**：
  - **DESIGN v2 精密仪器视觉升级**：全面落地「白昼蓝图纸墨 `#F3F6FA` / 示波器暗室 `#0A0F16`」双主题三层表面纵深、分段式顶栏导航、不对称双主线首屏，以及 4 大工作台统一的 `WorkbenchLayout` + `LessonRail` + `LessonActionHeader` 三栏操作骨架。
  - **34 关真实引擎驱动平滑「自动通关」**：在默认闯关与演示双模式下均支持可随时「停止」的 2.2s–4.5s 分步可视化演示（门级拓扑搭门连线、CS-RISC 逐行流式汇编与微拍/显存演进、Mini-C 三阶段四段联动、Neural 张量缓动与 Mini-GPT 采样）；严守防假通过红线——演示结束仅停留在 `ready_to_submit` 引导点击「提交判题」，由真实引擎判题并独立记录 `'auto'` 来源（不覆盖 `'user'` 独立通关证明），随后通过「下一关」平滑衔接全站 34 关及跨阶段跳转。
  - **集成 E2E 验收升级**：`tests/e2e/workshop.spec.ts` 与 `tests/e2e/compiler.spec.ts` 现全面覆盖双主题切换与持久化、`'auto'` 存档导出/重置/导入往返，以及四大工作台默认闯关模式下的「自动通关 → 确认未自动完成 → 提交判题 → 下一关」真实闭环。
- **直接验证证据（于源码 SHA `06bd7ba` 与发布文档收口实跑，零跳过）**：
  - `npm run check:hygiene` → EXIT 0（`AGENTS.md=63/150L, HANDOFF.md=23/35L, mdFiles=15, links=52, srcFiles=67, imports=221`）
  - `npm test` → EXIT 0（`5 passed (5), 161 passed (161)`, `4.13s`：`platform=17, compiler=30, risc=22, neural=27, logic=65`）
  - `npm run build` → EXIT 0（`tsc -b && vite build`, `1671 modules`, `7.67s`，主入口 `275.97 kB / 86.35 kB gzip` + 4 懒加载工作台 + `WorkbenchLayout 15.70 kB` + `machine 33.16 kB`）
  - `npm run test:e2e` → EXIT 0（`10 passed (51.2s)`：`compiler.spec.ts=5/5`, `workshop.spec.ts=5/5`，零 console/page error）
- **分支与工作区状态**：
  - 活动 worktree：0（仅主仓库 `my-workshop`）；只读参考仓库 `../logic-workshop` 零修改。
  - 保留观察期的 Wave B 分支：`swarm/ui-logic`（`f8eccfc`）、`swarm/ui-risc`（`e9645f9`）、`swarm/ui-compiler`（`4e92ce1`）、`swarm/ui-neural`（`cf806e4`）；Wave 1/2 历史分支亦仍保留。
- **未验证项**：
  - 未在公网静态托管平台（GitHub Pages / Vercel）执行真实部署冒烟；未在真机移动端触控屏幕（iOS Safari / Android Chrome）进行小屏交互实测。
- **既有基线失败**：无。
- **需要用户决定**：无。
- **后续建议**：
  - 由 `verifier-ui` 在最终发布 `HEAD` 上复跑全部 4 项硬门禁并完成 8 视角 `vite preview`（1440×900）视觉签收。
  - 观察期满且无回退需求后可按需清理 `swarm/*` 历史分支，并视发布计划补充静态站点部署流水线与移动端触控验收。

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


---

## 归档于 2026-12-10（v3 P1 收口前）

# HANDOFF.md — 最新会话交接快照

- **阶段**：Wave F（全屏零滚动桌面驾驶舱、倍速/暂停人因节奏自动通关与最终收口）✅ 已完成（待 `verifier-fit` 终验签收）
- **分支 / 源码基线 SHA**：`main` / `5bd5571`（`5bd557132b8406d52af2c4f24337cf6e734d1f8a`）
- **交付摘要**：
  - **100dvh 零外层滚动桌面驾驶舱（Wave D + Wave E）**：顶栏收紧至 `48px`，四大工作台统一锁定 `calc(100dvh - 48px)` 与 `232px / 1fr / 320px` 零滚动三栏网格（适配 `1440×900` 与 `1280×800`，`<1200px` 自动退化单栏流式）：门级电路画布与底部真值表/波形观察坞同屏常驻；CS-RISC 汇编编辑器、Datapath SVG 与右侧寄存器/16×16 显存三列同屏联动；Mini-C 采用 2×2 四段矩阵（源码｜目标汇编／Token｜AST）+ 实时调用栈与显存同屏；智能计算全 8 关采用参数滑块与实时决策边界/QKV 热力图/Top-8 概率柱图左右分屏对照。
  - **人因节奏自动通关与 `0.5x / 1x / 2x` + 暂停/继续控制**：全站 34 关默认 `1x` 调优为清晰可读的 6–12s 教学节奏，单行 `AutoSolveBar` 提供实时生效的 `0.5x / 1x / 2x` 倍速切换（跨关保留偏好）与「暂停 / 继续」冻结功能；演示结束依然严格停在 `ready_to_submit`，必须点击「提交判题」触发真实引擎判题并独立记录 `'auto'` 来源。
  - **全站零滚动与调速/暂停端到端验收（Wave F）**：`tests/e2e/workshop.spec.ts` 新增 `expectZeroOuterScroll`（`1440×900` 严控 `scrollHeight <= innerHeight + 2`、`scrollWidth <= innerWidth + 2`），覆盖 4 大工作台 8 视角同屏联动可见性、默认 `1x` / 暂停→继续 / 实时切换 `2x`、`submit-grade-btn` 防假通过及既有主题/前置守卫/存档往返测试。
- **直接验证证据（于源码 SHA `5bd5571` 与发布文档收口实跑，零跳过）**：
  - `npm run check:hygiene` → EXIT 0（`AGENTS.md=63/150L, HANDOFF.md=23/35L, mdFiles=15, links=54, srcFiles=67, imports=221`）
  - `npm test` → EXIT 0（`5 passed (5), 168 passed (168)`, `3.50s`：`platform=21, compiler=31, risc=23, neural=28, logic=65`）
  - `npm run build` → EXIT 0（`tsc -b && vite build`, `1671 modules`, `6.44s`，主入口 `276.00 kB / 86.37 kB gzip` + 4 懒加载工作台 + `WorkbenchLayout 19.80 kB` + `machine 33.09 kB`）
  - `npm run test:e2e` → EXIT 0（`11 passed (1.2m)`：`compiler.spec.ts=5/5`, `workshop.spec.ts=6/6`，零 console/page error）
- **分支与工作区状态**：
  - 活动 worktree：0（仅主仓库 `my-workshop`）；只读参考仓库 `../logic-workshop` 零修改。
  - 保留观察期的 Wave E 分支：`swarm/fit-logic`（`f1f195a`）、`swarm/fit-risc`（`28dcb6b`）、`swarm/fit-compiler`（`d678621`）、`swarm/fit-neural`（`006cb31`）；Wave B 与 Wave 1/2 历史分支亦仍保留。
- **未验证项**：
  - 未在公网静态托管平台（GitHub Pages / Vercel）执行真实部署冒烟；未在真机移动端触控屏幕（iOS Safari / Android Chrome）进行小屏交互实测。
- **既有基线失败**：无。
- **需要用户决定**：无。
- **后续建议**：
  - 由 `verifier-fit` 在最终发布 `HEAD` 上复跑全部 4 项硬门禁并完成 `vite preview`（`1440×900`）6 视角全屏零滚动驾驶舱视觉签收。
  - 观察期满且无回退需求后可按需清理 `swarm/*` 历史分支，并视发布计划补充静态站点部署流水线与移动端触控验收。


## 2026-12-10 部署前快照

```markdown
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
```


## v4 活的芯片 · 2026-12-12 归档

相对路径以历史文件所在的 docs 目录为基准。现可打开[历史交接](HANDOFF_HISTORY.md)、[部署记录](../deployment-chx-workshop.md)和[设计规范](../../DESIGN.md)。

```markdown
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
```


# 汇报网页已独立上线 · 2026-12-15

- [汇报入口](https://workshop-ppt.wenai.tech/) 的发布源码 HEAD 为 `b9a235b`，构建 `20261215T135636Z-b9a235b9`。正式游戏站仍为 `20261212T093307Z-af5999b9`。本次未改游戏源码。
- Windows 的 WorkshopPPT-Web 只在 WireGuard 地址监听。1Panel 负责 HTTPS 反代，两个站点的浏览器存档隔离。公网版隐藏学号，本地讲稿版保留。
- `npm run talk:check`、`npm run build`、`npm run test:deployment` 通过，`npm test` 38 个文件、750 项通过。公网 1440×900 走完 11 段，含接管、回退和 C01 判题，报告 problems 为空。14 个公网资源与发布包一致。
- [部署和复测](../deployment-workshop-ppt.md) · [讲稿](../../talk/讲稿.md) · [上次交接](HANDOFF_HISTORY.md)
- 未实测服务器重启、证书到期续签、真实投影仪与翻页笔。

## Needs Decision

- 无。

## Next Steps

- 汇报前可用公网地址在现场试全屏及翻页笔，网络不可用时用本机 `npm run talk`。
