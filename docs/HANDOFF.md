# HANDOFF.md — 交互式汇报页 talk/ · 2026-12-15

- **现状**　公网仍运行 v6.2（`20261212T093307Z-af5999b9`），本轮未发布、未改游戏源码 `src/**`。新增独立目录 `talk/`：逐拍播放的汇报网页，同源 iframe 装载根目录 `dist/` 的游戏，并由脚本自动驾驶。分支 `talk/interactive`（工作区 `.worktrees/talk`），基于 `54b11b9`。上次交接见[归档](archive/HANDOFF_HISTORY.md)。
- **用法**　`npm run talk`：缺游戏构建时先构建，再构建汇报页并在 http://localhost:5300/ 预览（只监听本机）。讲稿见 `talk/讲稿.md`，按键见页内 `?`。
- **内容**　11 段约 40 拍，计划 9 分 40 秒。两段真机演示：一颗像素从迷宫追到门电路（0xF92、取指/译码/执行、源码行、15 + 1 进位）；C01 用游戏自带「看演示」分拍暂停，最后提交判题。任意拍可后退、跳段，按 T 接管，按 PageDown 交还。
- **本轮实测**　`npm run check:hygiene`、`npm run build`、`npm run talk:check` 通过；`npm test` 38 文件 750 项通过。`talk/scripts/walk.mjs` 用 Playwright 驱动 Chrome，在 1920×1080 和 1440×900 下各走完全程，均无问题，单程约 125 秒。终审修复后又在 1920×1080 下重走。另抽查 5 处跳段、PageUp 还原、接管与交还。截图在课程目录 `output/talk-walk/`（未入库）。
- **终审**　Sol 第 1 轮（gpt-6.2-sol）报 2 处挡上线，修复在 `c1f7150`：接管时中止正在执行的脚本；C01 每次回到起始代码。第 2 轮默认模型又报 1 处，修复在 `d697151`：接管时暂停游戏自带的「看演示」，暂停后编辑器仍只读，要先点游戏的「停止」。用 gpt-6.3-astra 重审 `761022e..d697151`，结论「通过」。建议未做：走查断言最后一拍和判题通过；`/game/` 改按真实路径检查。
- **未验证**　真实投影仪和翻页笔；断网启动（构建产物的 HTML/CSS 里没有外部链接、脚本里没有对外 fetch，但没有真的断网跑过）；内置浏览器面板打不开 5300，所以只用 Playwright 验证过；游戏在 iframe 里可能因自动播放策略没有声音。

## Needs Decision

- 是否把 `talk/interactive` 合入 main（只增加 `talk/`、4 条 npm 脚本、`.gitignore` 一行、`.claude/launch.json` 一项）。
- 封面姓名、学号：`talk/src/config.ts` 中的 `SPEAKER.name` / `studentId` 目前为空，填写后才会显示。

## Next Steps

- 合入后删除工作区 `.worktrees/talk`，分支保留 7 天。
- 正式汇报前在投影仪上全屏彩排一次，按讲稿计时。
