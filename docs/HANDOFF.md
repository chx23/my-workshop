# 汇报网页已独立上线 · 2026-12-15

- [汇报入口](https://workshop-ppt.wenai.tech/) 的发布源码 HEAD 为 `b9a235b`，构建 `20261215T135636Z-b9a235b9`。正式游戏站仍为 `20261212T093307Z-af5999b9`。本次未改游戏源码。
- Windows 的 WorkshopPPT-Web 只在 WireGuard 地址监听。1Panel 负责 HTTPS 反代，两个站点的浏览器存档隔离。公网版隐藏学号，本地讲稿版保留。
- `npm run talk:check`、`npm run build`、`npm run test:deployment` 通过，`npm test` 38 个文件、750 项通过。公网 1440×900 走完 11 段，含接管、回退和 C01 判题，报告 problems 为空。14 个公网资源与发布包一致。
- [部署和复测](deployment-workshop-ppt.md) · [讲稿](../talk/讲稿.md) · [上次交接](archive/HANDOFF_HISTORY.md)
- 未实测服务器重启、证书到期续签、真实投影仪与翻页笔。

## Needs Decision

- 无。

## Next Steps

- 汇报前可用公网地址在现场试全屏及翻页笔，网络不可用时用本机 `npm run talk`。
