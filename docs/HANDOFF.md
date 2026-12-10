# HANDOFF.md — 最新会话交接快照

- **记录时 HEAD**：`38c49fa7fc5c8cc335934ce6a81074eb2abaa568`（部署运维代码）；本文后的文档提交见 `git log -1`。
- **阶段**：v3 应用基线 `7dfa5c4` 保持；已部署 [chx-workshop.wenai.tech](https://chx-workshop.wenai.tech/)。旧交接原文见 [archive/HANDOFF_HISTORY.md](./archive/HANDOFF_HISTORY.md)。
- **部署说明**：[deployment-chx-workshop.md](./deployment-chx-workshop.md)，涵盖路径、规则、证据、更新和回滚。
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
