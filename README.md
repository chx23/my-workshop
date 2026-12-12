# 像素之下 · 把计算机拆开来看

清华大学《计算机科学基础》交互工坊。推一下摇杆，沿刚点亮的像素追到一条存储指令。八个世界共 **70 个正式挑战、73 个知识检查点和 8 个沙盒**。编译、运行和判题都在本地浏览器完成。

[启动游戏机](https://chx-workshop.wenai.tech/) · [展开课程地图](https://chx-workshop.wenai.tech/#/atlas) · [课程对照表](docs/v6-course.md) · [桌面验收](docs/v6-acceptance.md)

![发光迷宫游戏机](docs/assets/v6/home.jpg)

从起点按一次 ↑ 或 W，点选金色光点。向上滚动，依次观察颜色编号、显存地址 `0xF92`、取指到执行的三个节拍、Mini-C 源码和门级进位。向下滚动或按 Esc 逐层返回，点小屏幕立即回到游戏。也可以从任何一层进入对应的正式挑战。

在「发光迷宫」里切换到逐步搜索，金色数字给出当前队列次序，紫色表示已发现且离开队列的格子。试着对比作业启发式与标准 A* 的发现顺序。自动寻路会驱动同一台虚拟机，探索不计分。

L01/L02、O03/O04、I01/I02 各共用一个地图节点。原关卡地址、草稿与来源保留。每个阶段都要自己验证通过才计入独立挑战。可在演示副本中实验，选「返回我的草稿」继续自己的解法。

第一次打开会先看到三屏欢迎卡，随后首页、世界页、关卡页各有一段聚光提示，一次照亮一个真实控件。Esc 随时跳过，设置菜单里可以「重新看新手引导」。界面中文统一用打包的思源黑体（Noto Sans SC），所有平台观感一致，可见文字不小于 12 px。

任务面板可收起，编辑器分隔条支持拖动和左右方向键，双击恢复宽度。在 D05 里可以把一棵树拖到另一棵树上，确认权重后松手。通关后可选择重新观察，或从右侧结果卡开始下一关。

## 八个世界

| 世界 | 关卡 | 课程章节 | 主打关 |
|---|---|---|---|
| 比特之源 | D01–D06 + 沙盒 | Ch1 数据表示与存储 | D01 比特与开关、D02 补码之环、D03 浮点标尺、D05 哈夫曼森林 |
| 门电路工坊 | L01–L14 + 沙盒 | Ch1–2 门电路到门级 CPU | L04 全加器、L10 8 位 ALU、L13 你的 8 位 CPU |
| 处理器核心 | V01–V04、R01–R08 + 沙盒 | Ch2 机器语言与体系结构 | V02 逐拍追踪、R04 栈与子程序、R07 五级流水线 |
| 编译器 | C01–C07 + 沙盒 | Ch5–6 程序设计语言与编译 | C01 表达式与语法树 |
| 操作系统 | O01–O07 + 沙盒 | Ch3 操作系统 | O03 时间片与利用率、O07 哲学家就餐 |
| 算法与数据结构 | A01–A05、DS01–DS04、FS01–FS02 + 沙盒 | Ch4 算法、Ch7 数据结构、Ch8 文件结构 | A02 二分查找、A04 递归调用栈 |
| 智能计算 | I01–I03、N01–N08 + 沙盒 | Ch10 人工智能（N05–N08 为拓展） | I01 八数码、N04 梯度下降、N08 迷你 GPT |
| 计算理论 | T01–T05 + 沙盒 | Ch11 计算理论 | T01 图灵机 |

打开关卡即可操作，也可按需观看开场讲解。点「提交判题」核对结果。「看演示」会用和玩家完全相同的操作一步步做一遍，速度可选 0.5× / 1× / 2× / 4×，演示结束停在待提交状态，提交通过后标记为「看过演示」，和自己做出来的「已通关」分开记录。

同一个想法常在几个世界里出现：任务栏里的「换个世界再看一遍」会带你去对应关卡，比如递归栈帧在算法、处理器、编译器三处各看一次。

| | |
|---|---|
| ![R07 五级流水线](docs/assets/v5/after-R07.jpg) | ![N04 梯度下降](docs/assets/v5/after-N04.jpg) |
| ![O07 哲学家就餐](docs/assets/v5/after-O07.jpg) | ![T01 图灵机](docs/assets/v5/after-T01.jpg) |

## 快速开始

```bash
npm install
npm run dev
```

生产构建与本地预览：

```bash
npm run build
npm run preview
```

地址后加 `?quality=low` 可关闭后处理（例如 `/?quality=low#/w/cpu/R07`）；无 WebGL 或开启「减少动态效果」时会自动降级。

## 质量门禁

```bash
npm run check:hygiene   # 文档行数、死链、导入边界（引擎纯 TS、世界互相隔离）
npm test                # Vitest：全量单测（引擎对照课本例题 + 每关参考解与演示判题）
npm run build           # tsc 严格检查 + Vite 分包构建（HTML 入口与预加载 JS gzip 约 456 KB，世界按需加载）
npm run test:e2e        # Playwright（每关启动并检查三维画面、零报错、零外层滚动；axe 无障碍抽检）
```

A11Y_ALL=1 扩展到所有关卡与沙盒。生产包复测方法见[验收记录](docs/v6-acceptance.md)。

## 目录

```text
src/
├── platform/            壳层、hash 路由、存档 v2（自动迁移 v1）、UI 套件、演示驱动、跨世界链接
│   ├── console/         游戏机、分层读数、搜索与输入重放
│   ├── three/           Stage 画质分档、开场运镜、共享三维原语、DOM 标签
│   └── map/             芯片地图与世界星图
└── worlds/<id>/         bits · logic · cpu · compiler · os · algo · ai · theory
    ├── engine/          纯 TS 引擎（不依赖 React / three）
    ├── levels/          关卡模块：reducer、判题、演示脚本
    ├── ui/              二维操作面板
    └── scenes/          react-three-fiber 三维场景
docs/specs/              各引擎规格（ISA、Mini-C、V8 课本机、OS、算法、AI 搜索、计算理论等）
```

## 文档导航

- 工程规则（唯一真源）：[AGENTS.md](./AGENTS.md)；视觉规范：[DESIGN.md](./DESIGN.md)
- 交接快照：[docs/HANDOFF.md](./docs/HANDOFF.md)；协作看板：[docs/BOARD.md](./docs/BOARD.md)
- 世界作者契约：[docs/v3/world-agent-brief.md](./docs/v3/world-agent-brief.md)
- 引擎规格：[docs/specs/](./docs/specs/platform-contracts.md)
