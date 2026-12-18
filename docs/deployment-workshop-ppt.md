# 《像素之下》汇报网页运维记录

## 2026-12-18 现行入口

[打开站点](https://workshop-ppt.chx.wenai.tech:20230/)。1Panel 精确域名、SSL 20230、既有子域通配符和 WAF 同步登记。旧站停用。证书及 DNS 由 Wonder 管理，禁止沿用历史 DNS 脚本、证书账户与共享 root。旧域名停站后 TLS 被拒绝。

本次包 `20261218T090201Z-0a67b71a` 的 SHA-256 为 `1f94920c7959afd482232c998ca3d2871b50c113423bc0ebeaddf82489db3729`。沿用已核对哈希的原启动器和任务，只切换 `current.json`。回退指针 `backups/current-20261218T090201Z-0a67b71a.json` 指向旧域名版，回退须同步恢复匹配入口。复测用 `node talk/scripts/walk.mjs --url https://workshop-ppt.chx.wenai.tech:20230/ --size 1440x900 --out output/talk-public`。

## 历史快照，旧地址和运维权限已失效

2026-12-15 上线 [workshop-ppt.wenai.tech](https://workshop-ppt.wenai.tech/)，构建 `20261215T135636Z-b9a235b9`。[讲稿与按键](../talk/讲稿.md) 中的本地入口可继续使用。公开版保留姓名，隐藏学号。

## 路径与隔离

- Cloudflare A 记录指向 1Panel 中转机，TTL 300 秒。HTTP 返回 301 跳到 HTTPS。独立的 Let’s Encrypt 证书使用 DNS 验证，已启用自动续签，首张证书有效至 2027-03-15 UTC。
- 1Panel 单独反代到 `http://10.254.83.2:19481`。中转机的 `workshop-ppt-firewall.service` 只允许从 `10.254.83.1` 经 `tisu-origin` 到此目标的 TCP 出站流量通过对应例外。
- Windows 在 `E:\CHX's Mac\workshop-ppt` 下以 LOCAL SERVICE 运行开机计划任务 `WorkshopPPT-Web`，仅绑定 WireGuard 地址。入站规则 `WorkshopPPT-Origin-Allow` 只放行中转机，`WorkshopPPT-Origin-DenyOtherIPv4` 排除其他远端。共享阻断规则只剔除 19481。应用另允许本机健康检查。
- 根路径提供幻灯片，`/game/` 提供同源游戏副本。演示仅在指定 HTTPS 域名及本机开发端口 5300–5309 允许重置演示存档。[正式站](https://chx-workshop.wenai.tech/) 独立运行在原有 19480 端口，发布后实测版本仍为 `20261212T093307Z-af5999b9`。

## 发布及复测

1. 在干净的目标提交上运行 `npm run talk:check` 和 `npm run build`，再运行 `node deploy/package-release.mjs /已有的输出目录 --talk`。使用新生成版本目录内的安装脚本，仓库中的模板默认面向正式游戏。
2. 将版本目录的内容直接压到 `<构建号>.zip` 根层。通过 Tailscale 上传 ZIP 及该版脚本，逐一核对 SHA-256，确认脚本目标为 WorkshopPPT-Web 和 19481。用该脚本的 `-Archive` 与 `-Sha256` 参数安装，保持历史 releases 只读。常规更新无需改 DNS、证书或防火墙。
3. 比较 Windows 本机、中转机与[公网健康检查](https://workshop-ppt.wenai.tech/healthz)的 build 和 source。在仓库根目录用 Chrome 复测全程。

```sh
node talk/scripts/walk.mjs --url https://workshop-ppt.wenai.tech/ --size 1440x900 --out output/talk-public
```

首发[包与脚本摘要](assets/talk/checksums.json)对应 378 份静态资源。[公网抽查](assets/talk/hashes.json)的 14 个 SHA-256 均与清单一致。[Chrome 实测](assets/talk/report.json)走完 11 段，验证了迷宫移动、显存地址 0xF92、源码、进位、C01 判题、跳段及手动接管。从 Mac 直连中转机公网地址和 Windows Tailscale 地址的 19481 均超时，中转机经隧道访问成功。未通过重启或实际续签验证持久性。

## 回退

安装失败时检查安装器的自动回退结果。若升级后公网验收失败，仅停止 WorkshopPPT-Web，核对并恢复该次升级的 `backups\current-<新构建号>.json` 至 `current.json`，匹配旧版启动器，重新启动该任务并复测。

首发没有前一版。下线时停用本域名的 1Panel 站点和 Windows 任务，DNS 交给 Wonder。停用独立中转防火墙单元。仅当共享规则当前端口与 `backups\wireguard-port-before.json` 的 NewLocalPort 完全一致时才恢复 LocalPort，否则人工核对差异。最后撤销两条 WorkshopPPT 专用规则，保留其他项目的例外与 WireGuard。
