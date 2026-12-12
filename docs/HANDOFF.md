# HANDOFF.md — v5 深入硅片 · 2026-12-12

- **结果**　[公网](https://chx-workshop.wenai.tech/)运行 `20261212T052149Z-a090118d`。应用 HEAD 为 `a090118d610c3ebf150918809c22df12bd5fd9f6`，随后只有文档与证据提交。上次交接已[原样归档](archive/HANDOFF_HISTORY.md)。
- **范围**　基于 v4 c939bba，保留 8 世界、73 关、8 沙盒、仿真和存档。六幕可操作首页、八种装置地图、19 个重点关、常驻画布、侧边结果卡、可调工作区、离场草稿与演示来源，详见 [设计规范](../DESIGN.md) 和 [平台契约](specs/platform-contracts.md)。
- **审查**　独立复核后修复来源丢失、几何体释放及场景残留。公网实玩发现旧庆祝光柱遮住拨杆，已改用低位光环与火花后再发版。旧版没有来源标记的未提交草稿无法追溯。
- **验收**　`npm run check:hygiene` 和 `npm run build` 成功，`npm test` 31 文件 716/716，`npm run test:deployment` 1/1。生产预览 `WORKSHOP_METAL=1 A11Y_ALL=1 npm run test:e2e` 含 82 页 axe 与键盘路径，186/186。实际端口和命令见[验收报告](v5-acceptance.md)。
- **性能**　M3 Max 1440×900 DPR 2，重复切换 P95 为 753 ms，初始 JS gzip 440,657 字节。独立 96 次导航的资源、监听器稳定，回收后 JS 堆仍有增长。切换存在偶发长帧。未验证移动端、中端机及实际扬声器效果。
- **部署**　147 项资源安装校验通过，公网抽查 9 份哈希一致，无预置进度完成 D01，进入 D02 并刷新保留 1/73。[部署与回滚](deployment-chx-workshop.md)含前一版及 v3 备份。未更改原始 logic-workshop，保留 main 原有未跟踪 output/。
- **证据**　仓库 docs/assets/v5/ 与课程目录 output/workshop-v5/，含主分支构建及测试日志 main-v5-build.log、main-unit-v5.log、gates-v5-final.log 和 public/。
- **后续**　无待发布项。继续优化时可优先采样回首页的单帧停顿和长时堆增长。开发分支与集成顺序见[看板](BOARD.md)。
