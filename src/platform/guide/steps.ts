/**
 * First-run guide content. Pure data: each spotlight step names a real control by its
 * `data-guide` anchor, so the copy always points at something the player can touch.
 * Steps whose anchor is absent on a given page (a sandbox has no 「提交判题」) are skipped.
 */
import type { GuideKey } from '../audio/prefs.ts';

export type GuidePage = Exclude<GuideKey, 'welcome'>;

export interface WelcomeCard {
  readonly title: string;
  readonly body: readonly string[];
}

export interface SpotStep {
  readonly anchor: string;
  readonly title: string;
  readonly body: string;
}

export const WELCOME: readonly WelcomeCard[] = [
  {
    title: '欢迎来到像素之下',
    body: ['屏幕上的一颗像素，是由显存、处理器、编译器和一行行代码一起点亮的。', '这里把《计算机科学基础》拆成能动手的三维关卡，跟着一颗像素，一层层看到底。'],
  },
  {
    title: '两种玩法',
    body: [
      '首页的游戏机：走一座发光迷宫，随时点一颗像素，顺着它深入显存、处理器、源码和电路。',
      '八个世界：从比特到计算理论，按课本章节闯关。每关有任务、三级提示、演示和判题。',
    ],
  },
  {
    title: '进度怎么算',
    body: [
      '独立挑战：你自己提交并通过判题的关卡。',
      '检查点：所有走到过的关键步骤，包括看演示走完的。看演示不丢人，但只有自己做出来才算独立挑战。',
    ],
  },
];

export const SPOTS: Readonly<Record<GuidePage, readonly SpotStep[]>> = {
  home: [
    { anchor: 'home-start', title: '从游戏机开始', body: '点「启动游戏机」，走一座发光迷宫。这是最快看懂整台计算机的入口。' },
    {
      anchor: 'home-keys',
      title: '怎么操作',
      body: '方向键或摇杆走迷宫；点屏幕上任意一颗像素就深入一层。进去以后滚轮向上继续深入、向下返回，Esc 退出一层。',
    },
    { anchor: 'home-worlds', title: '八个世界', body: '底部是八个世界，按课本章节排列。数字是你已经完成的关卡数。' },
    { anchor: 'topbar-mode', title: '闯关还是全部解锁', body: '「闯关」要按顺序打开关卡；「全部解锁」可以直接去看任何一关。随时可以切换。' },
  ],
  world: [
    { anchor: 'world-list', title: '这个世界的关卡', body: '左边列表和三维舞台上的节点一一对应。指到哪一关，舞台就照亮哪一关。' },
    { anchor: 'world-start', title: '开始或继续', body: '这个按钮直接带你去这个世界里该做的下一关。' },
  ],
  level: [
    { anchor: 'level-stage', title: '三维舞台', body: '舞台上很多东西能直接点或拖。先随手动一动，看它怎么反应。' },
    { anchor: 'level-dock', title: '精细操作', body: '这里是同一份数据的精确控制，比如输入数值、单步运行、切换视图，和舞台实时同步。' },
    { anchor: 'level-tabs', title: '任务、提示、课本', body: '任务写着要做到什么。卡住了就打开提示，三级：先给方向，再给方法，最后几乎是答案。' },
    { anchor: 'level-demo', title: '看演示', body: '想先看一遍怎么做，就点它。演示走完会记为「看过演示」，不算独立挑战。' },
    { anchor: 'level-submit', title: '提交判题', body: '觉得做对了就提交。判题会逐条告诉你哪里通过、哪里还差。' },
  ],
};

/** Every anchor the guide may point at; a unit test checks each one exists in the page source. */
export const ALL_ANCHORS: readonly string[] = Object.values(SPOTS).flatMap((steps) => steps.map((s) => s.anchor));
