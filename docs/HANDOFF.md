# 2026-12-18 两站切换至个人子域

- [课堂汇报](https://workshop-ppt.chx.wenai.tech:20230/) 已发布 `0a67b71`，构建 `20261218T090201Z-0a67b71a`。全程 11 段测试无 problems。二维码解码指向[正式工坊](https://chx-workshop.chx.wenai.tech:20230/)，游戏仍为 `af5999b9`，新域名像素控制台交互用例通过。
- `npm run talk:check` 和 `npm run build` 通过。此轮未跑游戏全量。当前 Chrome 新旧高端口正式站存档分别导出，除时间戳外相同，进度和草稿为空。其他浏览器的数据各自独立。
- 1Panel 两站登记 HTTPS 20230，WAF 防护模式，旧站停止并拒绝 TLS。DNS 与证书全由 Wonder 管理，禁止运行历史签发或改解析脚本。只用个人受限 SSH。见[部署与回退](deployment-workshop-ppt.md)、[历史](archive/HANDOFF_HISTORY.md)。
