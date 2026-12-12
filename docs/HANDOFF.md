# HANDOFF.md — v6.2 已发布 · 2026-12-12

- **现状**　[公网](https://chx-workshop.wenai.tech/)运行 `20261212T093307Z-af5999b9`。发布提交 `af5999b935e2fc711520f799b2afa7cff370d3a7`，后续仅更新文档与证据。Claude 的 v6.1 首次引导及字体、v6.2 三维标签与画布字修正均已装载。上次交接见[归档](archive/HANDOFF_HISTORY.md)。
- **本轮实测**　`npm run check:hygiene` 和 `npm run build` 通过，Three 体积警告仍在。`npm test` 38 文件 750 项通过。正式包用 deploy/serve.mjs 在回环 5152 提供服务，`WORKSHOP_METAL=1 MY_WORKSHOP_TEST_URL=http://127.0.0.1:5152 npm run test:e2e -- --workers=3` 共 147 项通过。未重跑全量标签几何审计、全关卡 axe 或性能基准。
- **公网**　Windows 验证 253 项，公网 19 项哈希一致。空白会话走完引导，追到 0xF92，独立完成 D01，D02 刷新后恢复迷宫，再通过全部解锁进入 C01。已核对上一个 v6 的配置备份和启动器，未切回。见[部署及回滚](deployment-chx-workshop.md)。
- **清理**　保留当前和上一版 ZIP、最终实玩成片、文档图片与验收数据。清理明细和现场记录在课程目录 output/workshop-v6.2/。Windows 旧版本及活动环境未清理。保留已有未跟踪 output/v6-polish/。分支状态见[看板](BOARD.md)。
- **后续**　无待发布项。上一轮提到的超宽屏字号比例、读屏聚焦和瞬时步数断言仍可后续评估，本次未修改应用源码。
