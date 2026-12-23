# 教师离线包 · 2026-12-23

课程目录下的 `Pixel-Workshop-Docker.zip` 是本轮唯一分发文件，20,559,771 字节。SHA-256 为 `ccc17e9f8a48ac66c99010b1dc520cd74d00e9ff6e38444f8fa43cf59d4bce83`。解压后按 [README.txt](../deploy/teacher/files/README.txt) 操作。

- 最新试玩取 v8/surface 的 `79b6411` 加上当时工作区的旅程图、目录、引导与接力物改动。快照在独立目录构建，未在原检出切分支或提交他人文件。
- 汇报取 `0a67b71` 的 public-talk 构建，内嵌同提交的游戏，保留原版迷宫取景及 C01 驾驶脚本。未收录故事草稿、学号、用户存档或线上服务配置。
- 容器以普通用户运行。入口与试玩使用本机 18080，汇报和内嵌游戏使用 5308。汇报会重置所在来源的演示数据，须保持端口隔离。
- 打包器在独立分支 `codex/teacher-docker` 的 `effa6cc`。本次未合入主线，未发布公网。

## 重打同版

准备两套已安装依赖的独立目录，游戏目录放目标源码，汇报目录可用 `git archive 0a67b71` 导出。两者均执行 `npm run build`。在汇报目录再执行 `npm run talk:check` 和 `./node_modules/.bin/vite build --config talk/vite.config.ts --mode public-talk`。确保 Go 和 Docker Buildx 可用后，从本分支执行以下命令。目标 ZIP 必须为新文件。更换交付版本时同步更新脚本、标签、启动文件和说明中的日期。

```sh
python3 -B deploy/teacher/package.py "$GAME_DIR" "$TALK_DIR" "$NEW_ZIP"
```

生成器用硬链接复用字体等相同内容。两套镜像共用一个静态文件层，Docker save 的单个归档包含两个独立架构标签。

## 实测

- 两套生产构建通过。游戏构建有既有大块资源提示。
- 在本机 Colima 删除测试标签后从最终 ZIP 导入，执行 `sh start.sh`。原生 ARM64 和模拟 AMD64 各逐一请求 875 个资源，全部与生产文件字节一致。已停掉两个测试容器。
- 在合并相同文件前的同内容 ARM64 容器上运行 `node talk/scripts/walk.mjs --url http://127.0.0.1:5308/ --size 1440x900`，Chrome 走完 11 段，含跳段、接管与判题，problems 为空。另从选择页进入最新游戏，迷宫上移一步，打开汇报后刷新试玩仍为一步。目录有 32 项，搜索 L04 只剩「让电路会算」。
- 证据存于课程目录下 `output/teacher-docker-20261223/` 的 walk/report.json、play.log、compare.log。未在 Windows 桌面执行批处理，未遍历所有关卡。
