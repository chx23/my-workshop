像素之下  ·  把计算机拆开来看
《计算机科学基础》课程作品    陈弘轩    2026 年 12 月

01    打开作品

请先完整解压 ZIP。保留文件夹内的 pixel-workshop.tar 原样。
启动本机 Docker Desktop，等到引擎就绪。Windows 请选择 Linux 容器模式。
镜像已经包含网页、演示程序和本地字体。无需联网拉取镜像、安装 Node.js 或登录游戏。

  Windows       双击 Start-Windows.cmd
  macOS         双击 Start-Mac.command
  Linux         在解压目录运行 sh start.sh，随后打开下面的网址

如果 macOS 未允许双击脚本，在终端输入 cd 和一个空格，把解压后的
Pixel-Workshop 文件夹拖到终端，回车，再输入 sh start.sh 并回车。

在 Chrome 或 Edge 打开  http://127.0.0.1:18080/
如果浏览器打开得太早，请等几秒后刷新。建议开启浏览器图形加速。

02    先看汇报，再动手

  观看汇报        http://127.0.0.1:5308/
  试玩最新游戏    http://127.0.0.1:18080/play/

汇报共 11 段，按 F 全屏，空格或 → 前进，← 后退，? 查看快捷键。
想快速看重点，按 3 追踪像素，按 5 看编译器。每次翻页后等金色光标停下。
演示时按 T 可以自己操作，按 PageDown 交还控制并继续。
汇报使用与讲稿配套的独立游戏版本。末页的二维码指向公网，需要网络。
观看汇报与本地试玩都可以离线完成。

游戏建议从大厅的「启动游戏机」进入迷宫。按 ↑ 移动一步，点击亮起的
像素，逐层看显存、处理器、源码和电路。也可以打开「旅程图」的「目录」，
搜索 L04 了解加法器。新版共有 25 个大关、73 个检查点、7 个应用。

进度保存在当前浏览器。请固定使用 127.0.0.1 和同一个浏览器用户。
汇报打开时会重置 5308 端口的演示数据，18080 端口的试玩进度独立保留。

03    结束和再次启动

Windows 双击 Stop-Windows.cmd，macOS 双击 Stop-Mac.command。
也可在终端运行 docker stop pixel-workshop-20261223
关闭浏览器只关闭页面。停止容器后，镜像和浏览器进度保留，下次仍用启动脚本。

04    手动启动与排查

支持本机 Linux 容器，处理器可为 Intel / AMD 64 位或 ARM64（含 Apple 芯片）。
请使用本机 Docker 引擎，端口 18080 和 5308 需要空闲。如有冲突，请先查看
docker ps，确认旧实例是否已在运行。不要随意改汇报端口，以免触发演示保护。

如果不方便运行启动脚本，可在解压目录执行以下命令。
先看 docker version 输出中 Server 的 OS/Arch，再导入镜像。

docker load -i pixel-workshop.tar

若为 linux/amd64，执行下面一行。若为 linux/arm64，将行尾的 amd64 换为 arm64。

docker run -d --rm --pull=never --name pixel-workshop-20261223 --label workshop.offline=20261223 --read-only --cap-drop=ALL --security-opt=no-new-privileges -p 127.0.0.1:18080:18080 -p 127.0.0.1:5308:5308 pixel-workshop:20261223-amd64

返回浏览器打开 http://127.0.0.1:18080/ 即可。
