# CHX Workshop 部署记录

## 2026-12-18 现行入口

[打开站点](https://chx-workshop.chx.wenai.tech:20230/)。1Panel 精确域名、SSL 20230、既有子域通配符和 WAF 同步登记。旧站停用。证书及 DNS 由 Wonder 管理，禁止沿用历史 DNS 脚本、证书账户与共享 root。旧域名停站后 TLS 被拒绝。

换域名后原浏览器存档仍在旧来源。使用游戏内设置导出、先备份目标存档，再核查差异后导入。不要在汇报的内嵌游戏里导入正式进度。此轮仅更换入口，不改游戏发行版。

## 历史快照，旧地址和运维权限已失效

2026-12-12（Europe/London）已更新到 [chx-workshop.wenai.tech](https://chx-workshop.wenai.tech/)。本项目的仿真、判题与存档在浏览器运行；Windows 提供生产静态资源服务，无需另建数据库或用户管理后台。

## v6.2 正式版本 · 2026-12-12

- 本轮发布 v6.1 首次引导、思源黑体与 v6.2 三维标签贴合调整。构建 `20261212T093307Z-af5999b9`，源码 `af5999b935e2fc711520f799b2afa7cff370d3a7`。后续交接文档不影响发布版本。
- ZIP 的 SHA256 为 `2a6212e4085c5db40e36b869a86d6b06451155d62f4b5986cd8bf2b63ac939ff`，安装器为 `cab60c30e16503c645d1e08cde1dedcdea6870a2a15c2127187de5ac0249750f`。Windows 通过 Tailscale 收包，核对两项哈希和当前 v6 后安装，校验 253 个资源。CHXWorkshop-Web 运行于 LOCAL SERVICE，网络配置沿用原方案，安装器按原范围重建本应用两条防火墙规则。
- `backups/current-20261212T093307Z-af5999b9.json` 已核实指向 v6 `20261212T063640Z-54764edf`，启动器存在。未触发回滚。
- 正式包本地验收与[公网空白会话](assets/v6.2/public.json)均走完 3 张欢迎卡和 4、2、5 步引导，三种打包字体已加载。实测撞墙、上移、0xF92 写入、源码与加法器复算、D01 独立通关、D02 刷新恢复原局。C01 按课程规则锁定，点击「全部解锁」进入，个人进度仍为 1/70。[公网 19 个资源](assets/v6.2/public-hashes.json)与清单一致，含 C01、引导和中文字体。
- 证据存放在课程目录 `output/workshop-v6.2/`。其中 `unit.log`、`e2e.log`、`build.log` 和 `installed.log` 分别记录单测、正式包浏览器测试、构建和安装。按实际发布包再次运行浏览器验收使用本目录下的 accept.mjs，环境变量 MAIN 指向项目主检出，NEW 指向该证据目录。
- 仅在本机清理。逐项校验归档后删除 v3、v5 本地旧包及回滚测试夹具、v6 解压副本、主检出构建副本、40 张过程截图及失效的浏览器测试产物。保留 v6.2 发布目录、v6.2 和 v6 的 ZIP、实玩成片、文档图片、最终公网验收材料、网络备份与全部 Windows 版本。早期记录中的本地旧包路径仅供追溯。
- 本地清理清单见 cleanup-project.json 与 cleanup-caches.json。项目 52,240 KiB，闲置 uv 864,732 KiB，重复 npx 12,592 KiB。磁盘现场记录 disk-before.txt 和 disk-after.txt，df 可用空间由 295,116,000 KiB 增至 295,534,316 KiB。目录统计与卷空间变化分别记录。

## v6 正式版本 · 2026-12-12

- 《像素之下》运行版本 `20261212T063640Z-54764edf`，发布提交 `54764edf1f0e56eb9783da3284ddd3816b200dc3`，153 个静态资源。发布后的交接提交只包含文档和验收数据。
- 归档 ZIP 的 SHA256 为 `2560dce92b3038ebe135f0be966c832c911415c6fac576820e7ebee7f56022c7`，安装器为 `cab60c30e16503c645d1e08cde1dedcdea6870a2a15c2127187de5ac0249750f`。
- 通过已有 Tailscale 上传。远端核验压缩包、安装器、现行 v5 健康状态和解压后的文件清单后，启用独立版本目录。沿用 1Panel、HTTPS、WireGuard 和 Mac 直连，安装器按原范围重建本应用的两条防火墙规则。CHXWorkshop-Web 为 Running，账号 LOCAL SERVICE。
- 已检查 `backups/current-20261212T063640Z-54764edf.json` 指向原 v5 `20261212T052149Z-a090118d`，对应启动器存在。未触发回滚。实际恢复步骤见下方「更新和回滚」。
- [线上复验](v6-acceptance.md#线上复验)包括 16 份资源哈希、WebGL2、迷宫和五层溯源、独立完成 D01、进入 D02、刷新后回到同一局。课程目录 `output/workshop-v6/` 保存 package.json、checksums.json、installed.log、windows-final.json、public-hashes.json、release-check/ 与 public/。

## v5 正式版本 · 2026-12-12

- 线上构建 `20261212T052149Z-a090118d`，源码 `a090118d610c3ebf150918809c22df12bd5fd9f6`，147 个静态资源。仓库后续文档提交不影响该构建。
- ZIP SHA256 为 `e1d7ea4746c2eda8b1d8fd7fbf5e56b3afeaa888bd28a7ea02153ec0b337f88f`。安装器 SHA256 为 `cab60c30e16503c645d1e08cde1dedcdea6870a2a15c2127187de5ac0249750f`。
- 通过已有 Tailscale 上传，校验安装器、压缩包、旧版运行状态与解压后的清单，再切换任务。Windows 任务 Running，账号 LOCAL SERVICE。沿用 1Panel、证书、WireGuard、Mac 直连配置和原防火墙范围。安装器按相同定义重建本应用的两条 Windows 规则。
- `backups/current-20261212T052149Z-a090118d.json` 指向首个 v5 包 `20261212T051823Z-2716d6f5`。该版通过公网验收后仅调整通关光效。若需恢复发布前的 v3，使用 `backups/current-20261212T051823Z-2716d6f5.json`，指向 `20261210T085929Z-c3e15e7d`。两个备份指向及对应启动器均已实际核对，未在本轮主动触发回滚。
- [公网与桌面验收](v5-acceptance.md)包括 HTTPS 资源哈希、首页拆解、D01 真实通关并进入 D02、刷新保留进度。课程目录 `output/workshop-v5/` 下保留 `package.json`、`checksums.json`、`installed.log`、`windows-final.json`、`public-hashes.json` 和 `public/`。首次 v5 发布记录位于 `first-publish/`。

## v3 初次部署与沿用的网络配置 · 2026-12-10

| 项目 | 实际配置 |
|---|---|
| 应用基线 | `7dfa5c4e877aba9ce9f7de417bbf42eaf112cd81` |
| 当时运行的发布包 | `20261210T085929Z-c3e15e7d`，140 个资源 |
| 发布包源码标识 | `c3e15e7d26f97c85341ea8ef56d069fc52c03602` |
| 后续部署运维代码 | `38c49fa7fc5c8cc335934ce6a81074eb2abaa568`；不改变应用资源 |
| ZIP SHA256 | `37d5c02d6194d0b611f5291406ec53931313fa5ea03de332dc3a92c5c0929e97` |
| Windows 目录 | `E:\CHX's Mac\chx-workshop` |
| 管理/上传 | 既有 Tailscale SSH：`100.68.221.118`，使用已固定的主机密钥 |
| 源站监听 | `10.254.83.2:19480`，仅绑定既有 `tisu-origin` 私网接口 |
| 公网中转 | WenAI / 1Panel OpenResty，`111.231.172.83:443` |
| 中转到源站 | 复用既有加密 WireGuard：`10.254.83.1 → 10.254.83.2:19480` |
| DNS | 独立 A 记录、TTL 300、DNS only；拒绝覆盖冲突记录 |
| HTTPS | 1Panel 原生证书 ID 6，Let's Encrypt，自动续签开启 |
| 当前证书到期 | `2027-03-10 08:22:40 UTC`，实际 TLS 校验通过 |

WenAI 原先没有 Tailscale。部署通过 Tailscale 管理 Windows，公网中转复用两机已有的加密隧道；没有另装一套覆盖网络。公网继续使用 443，未为本项目新增公网 80 或 19480 放行。

## 文件与服务所有权

- Windows：`releases/<build>/` 为不可覆盖的发布目录；`current.json` 指向当前发布；根目录 `launch.mjs` 为单进程启动器；日志为 `logs/server.log`，配置备份为 `backups/current-<候选版本>.json`。
- 计划任务 `CHXWorkshop-Web` 以 `NT AUTHORITY\LOCAL SERVICE`、Limited 权限运行，开机延迟 30 秒，失败每分钟重试、最多 999 次，无执行时长限制。实际监听进程的用户已核对。
- Node 服务启动前核验清单内全部资源哈希；只允许 GET/HEAD 和清单内资源，`/healthz` 返回构建版本，不暴露发布清单、源码、上传包及配置。忽略客户端伪造的转发来源头，以 socket 对端为准。
- 1Panel 网站配置：`/opt/1panel/www/conf.d/chx-workshop.wenai.tech.conf`；代理片段：`/opt/1panel/www/sites/chx-workshop.wenai.tech/proxy/root.conf`。证书由同站 `ssl/` 目录和 1Panel 管理。
- Linux 本项目规则由 [chx-workshop-firewall.service](../deploy/chx-workshop-firewall.service) 管理；单独启用，排在既有拒绝规则之前，并跟随隧道/旧防火墙服务的重启顺序。
- DNS 所有权记录保留于 WenAI `/etc/chx-workshop/dns.json`（目录 0700、文件 0600）；密钥仍由服务器上的既有 1Panel DNS 账户持有，未复制到发布包或 Git。

## 防火墙与本机直连

Windows 新增 `CHXWorkshop-Origin-Allow`：仅允许 `10.254.83.1` 到私网地址的 TCP 19480，且绑定 Node 程序；`CHXWorkshop-Origin-DenyOtherIPv4` 明确拒绝其他 IPv4 对端，保留本机健康检查。服务本身也限制 socket 对端。

原有 `GovOfficeDemo-WireGuard-OtherTCP` 会阻止旧服务端口外的所有 TCP，因此使用 [allow-origin-in-wireguard.ps1](../deploy/allow-origin-in-wireguard.ps1) 仅减去 19480：`1-19384,19386-65535` 改为 `1-19384,19386-19479,19481-65535`。原范围及修改后范围保存在 Windows `backups/wireguard-port-before.json`。其他规则、UDP、ICMP 和已有服务均保留。

Linux 只新增 OUTPUT 例外：源 `.1/32`、目标 `.2/32`、接口 `tisu-origin`、TCP 19480；没有修改既有 INPUT、WireGuard 密钥或其他端口规则。独立服务重启后仍为 enabled/active。

Mac 使用 [configure-mac-direct.mjs](../deploy/configure-mac-direct.mjs) 在全局 `profiles/Script.js` 与 `ClashNetworkRecovery/transform.js` 的唯一 `managementHosts` 列表中追加精确域名。预览整份运行配置，确认变化只有 `DOMAIN,chx-workshop.wenai.tech`；复用原配置管理器验证、原子写入和重载，重启原恢复 LaunchAgent，保留全部 8 个 Selector。现有 DNS、订阅、Claude/Antigravity 规则均保留。真实 CONNECT/TLS 连接命中 `RuleSet: dual-network-system`，链为 `DIRECT`。

## v3 初次部署的实测证据与边界

本轮在任务工作树运行 `npm test`：20 文件、652 测试通过；`npm run build`：通过，生成 140 个资源。新增 `npm run test:deployment` 使用真实 HTTP 监听器，验证资源、MIME、缓存、HEAD/304、405/400/404、对端限制及篡改资源拒绝启动，1 项通过。现有 three 弃用和较大 chunk 警告不影响构建。

远端和公网实际验证：

1. Windows 正常包安装后真实健康检查返回上述版本；任务 Running，实际进程用户为 LOCAL SERVICE，监听仅 `.2:19480`。
2. 使用合法清单但启动时故意抛错的候选包触发真实失败。安装器恢复原配置、启动器、任务和本项目规则，旧版本恢复健康；原 `current.json` 字节内容一致，日志确认错误候选实际执行过。
3. WenAI 直连源站及本机 HTTPS 入口均返回相同构建；OpenResty `nginx -t` 成功。
4. 从 Mac 公网访问 HTTPS，证书校验结果为 0；首页、主 JS、CSS、字体、Worker JS 的字节哈希与发布清单一致，MIME 正确。未使用 `-k`。
5. 正常 DNS 的 HTTPS 访问成功；Mac 实际代理连接显示精确规则与 DIRECT。
6. Mac 对 Windows Tailscale 地址和 WenAI 公网地址的 19480 连接均超时；结合 Windows 监听地址和来源过滤，源站没有作为公网服务开放。
7. CUA 独立浏览器从 0/73 进入 D01，真实点击开关完成 6、19、85、200，游戏判题全部 4 项正确，显示通关及 1/73；3D 正常呈现，捕获的 error 日志为空。
8. 独立审查指出的完整配置断言日志风险已修复并复核；没有把配置对象放入异常或提交到 Git。

证据在课程目录 `output/deployment/chx-workshop-20261210/`：`package.json`、`windows-install.stdout.txt`、`rollback-check.stdout.txt`、`windows-wireguard-firewall.stdout.txt`、`windows-final.json`、`public-verification.json`、`mac-direct-verification.json`、`network-final.json`、`browser-acceptance.md`。Mac 原配置备份在其中 `private-mac-before/`（0700；文件 0600），包含原本机凭据，不应分享或上传。

本次没有重启整台 Windows/WenAI、没有做负载测试、没有等待实际证书续期；已核对启动配置并实测服务启动、候选失败回滚和独立防火墙服务重启。本次公网仅验收 D01，不声称在新站重新通关全部 73 关。Windows 必须开机、隧道和中转服务必须可用；存档仍属于各浏览器本地。

## 更新和回滚

后续更新先运行生产构建，再用 [package-release.mjs](../deploy/package-release.mjs) 向一个已存在的输出父目录生成新版本；将该版本目录的内容打包为 `<build>.zip`，ZIP 根层应直接包含 `dist/`、清单和启动文件。计算 SHA256，通过已有 Tailscale SSH/SFTP 上传到 Windows `uploads/`，执行 [install-windows.ps1](../deploy/install-windows.ps1)，传入 Archive、Sha256 和 Root。安装器校验通过后才切换当前任务；失败时自动恢复原服务并验证旧构建健康。不可覆盖已经存在的发布目录；失败候选也保留用于排查。

主动回滚旧版本时，先停止本项目计划任务，选择对应的 `backups/current-<候选版本>.json`，核对其中 release 指向保留的已知正常目录，再恢复 `current.json` 和该目录的 `launch.mjs`；启动任务并核对 `/healthz` 的 build。不要改动其他应用任务或共享 Node 安装。

撤下整个站点时先停用本项目 1Panel 网站及 Windows 任务；只撤销本项目两条 Windows 规则和 Linux `chx-workshop-firewall.service`。恢复共享阻止范围前必须核对当前值仍等于备份中的 NewLocalPort，再恢复 LocalPort，避免覆盖后续维护。DNS 可将 [manage-dns.py](../deploy/manage-dns.py) 上传到 WenAI 后以 `python3 -B` 运行 inspect/rollback；它只删除记录 ID、域名和内容均与所有权文件一致的记录，不覆盖或删除其他域名。保留发布文件、日志和证书直到确认不再需要。

撤销 Mac 规则时按同一恢复锁、暂停/重启原 LaunchAgent 的流程，仅从两处列表移除该域名并通过既有配置管理器重载；若期间已有其他配置变更，不能直接用整份旧备份覆盖当前文件。
