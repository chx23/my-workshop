# HANDOFF.md — v6 像素之下 · 2026-12-12

- **发布**　[公网游戏机](https://chx-workshop.wenai.tech/)运行 `20261212T063640Z-54764edf`，发布提交 `54764edf1f0e56eb9783da3284ddd3816b200dc3`。随后只更新证据和文档。上次交接已[原样归档](archive/HANDOFF_HISTORY.md)。
- **产品**　从 v5 ed79c6c 升级。启动迷宫，上移到屏幕 (2, 9)，追踪 0xF92 的写入、处理器、源码和 L04 等价电路。原创片名与 72 BPM 配乐，点击及滚轮深入。详见[方案](v6.md)和[设计规范](../DESIGN.md)。
- **数据**　[平台契约](specs/platform-contracts.md)记录迷宫会话及原检查点聚合。8 世界、70 个正式挑战、73 个检查点、8 个沙盒。[课程表](v6-course.md)按原 ID 说明出处。未修改原始 logic-workshop 及 main 既有未跟踪 output/。
- **复核**　修复作业迷宫连边、长局重放、换步后撤销、演示编辑历史与旧解锁。无来源的旧草稿无法追溯，长局重放成本随输入增长。O03/O04 与 I01/I02 共用节点，第二阶段更换装置内容。
- **验收**　卫生检查、生产构建、733 项单测、1 项部署测试通过。生产 WebGL 浏览器测试 219 项通过，含 90 个页面的 axe。复测命令、样本、截图见[验收报告](v6-acceptance.md)。课程目录 output/workshop-v6/ 保留 tuned-browser.log、tuned-unit.log、tuned-deployment.log、release-build.log、录屏和试听。
- **实机**　M3 Max 高画质 1440×900 DPR 2，三处稳态约 60 FPS，热切换 P95 从 758 降至 449 ms。96 次保持同一画布，回收后 JS 堆 15.29 → 17.69 MB，仍有长帧，按下至呈现 P95 为 48 ms，未达 33 ms。后续优先分析这两项。未验证全课程逐题手动通关、扬声器听感与移动设备。
- **线上**　Windows 153 项资源校验、公网 16 项哈希抽查、空白会话实玩迷宫、D01 通关、D02 刷新和原局恢复通过。已核实 v5 回滚指针，见[部署记录](deployment-chx-workshop.md)。无待发布项。分支情况见[看板](BOARD.md)。
