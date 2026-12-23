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
  /** Left out while this other anchor is on screen: the two stand in for each other. */
  readonly unless?: string;
}

export const WELCOME: readonly WelcomeCard[] = [
  {
    title: '欢迎来到像素之下',
    body: [
      '大厅中间是一台发光迷宫游戏机，身后七件应用都用课本知识做成。点哪一件，就走到它面前。',
      '游戏机可以一层层拆开。跟着屏幕上的一颗像素，能看到显存、处理器、源码和电路。',
    ],
  },
  {
    title: '旅程图怎么走',
    body: [
      '旅程图是一条铁路，二十五站就是二十五个大关，从一个比特出发，分成六段。滚轮、左右拖动或方向键都能开火车。',
      '每走完一站，会留下一件你自己做的东西，摆上成果架，下一站接着用。每段路的终点，是能用上它们的应用。',
    ],
  },
  {
    title: '进度怎么算',
    body: [
      '检查点：走到过的每一幕，包括看演示走完的。看演示不丢人，铁轨会亮紫色。',
      '大关：里面每一幕都由你自己提交通过，才算完成，铁轨亮金色。应用玩通了，也会单独记数。',
    ],
  },
];

export const SPOTS: Readonly<Record<GuidePage, readonly SpotStep[]>> = {
  home: [
    { anchor: 'home-strip', title: '八件展品', body: '每件展品前都有一块铭牌。点铭牌或展品，就走到它面前；左右拖动去看下一件。' },
    { anchor: 'home-start', title: '从游戏机开始', body: '点「启动游戏机」，走一座发光迷宫。这是最快看懂整台计算机的入口。' },
    { anchor: 'home-keys', title: '怎么操作', body: '面对游戏机时，方向键走迷宫；站在别的展品前，左右键去下一件。滚轮向下，走进眼前这一件。' },
    { anchor: 'home-atlas', title: '旅程图', body: '想按顺序学，就从这里上车。二十五站、八个世界和你的成果架都在里面。' },
    { anchor: 'topbar-mode', title: '闯关还是全部解锁', body: '在设置里选。「闯关」要按顺序打开关卡；「全部解锁」可以直接去看任何一关。随时可以切换。' },
  ],
  world: [
    { anchor: 'world-list', title: '这个世界的关卡', body: '左边列表和三维舞台上的节点一一对应。指到哪一关，舞台就照亮哪一关。' },
    { anchor: 'world-start', title: '开始或继续', body: '这个按钮直接带你去这个世界里该做的下一关。' },
  ],
  level: [
    { anchor: 'level-stage', title: '三维舞台', body: '舞台上很多东西能直接点或拖。先随手动一动，看它怎么反应。' },
    { anchor: 'level-editor', unless: 'level-dock', title: '想写代码、画电路图', body: '三维里能做完的事，在这里也能用键盘写出来。两边是同一份，改了哪边，另一边都会跟着变。' },
    { anchor: 'level-dock', title: '精细操作', body: '这里是同一份数据的精确控制，比如输入数值、单步运行、切换视图，和舞台实时同步。' },
    { anchor: 'level-tabs', title: '步骤、提示、课件', body: '上面那句话是要做到什么。不知道从哪下手，点「步骤」；卡住了点「提示」，分三级：先给方向，再给方法，最后几乎是答案。' },
    { anchor: 'level-demo', title: '看演示', body: '想先看一遍怎么做，就点它。演示走完会记为「看过演示」，不算自己完成。' },
    { anchor: 'level-submit', title: '提交判题', body: '觉得做对了就提交。判题会逐条告诉你哪里通过、哪里还差。' },
  ],
};

/** Every anchor the guide may point at; a unit test checks each one exists in the page source. */
export const ALL_ANCHORS: readonly string[] = Object.values(SPOTS).flatMap((steps) => steps.map((s) => s.anchor));
