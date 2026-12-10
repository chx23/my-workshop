import type { LevelModule } from '../../../platform/contracts.ts';
import { I03Scene } from '../scenes/I03Scene.tsx';
import { I03Panel } from '../ui/I03Panel.tsx';
import { autoSolveI03, createI03State, gradeI03, reduceI03, serializeI03, type I03Action, type I03State } from './I03.runtime.ts';

const I03: LevelModule<I03State, I03Action> = {
  id: 'I03',
  layout: 'stage',
  brief: {
    goal: '在井字棋上亲手跑三轮蒙特卡洛树搜索，再找出要模拟多少次，它才会推荐唯一不输的那一步。',
    steps: ['选择：从根往下，每次挑 UCB 最大的孩子', '扩展、模拟、回溯：按按钮推进，看柱子和数字怎么变', '第二题让它自己跑 10 到 1000 次，比较推荐的落子'],
    hints: [
      'UCB = 胜率 + 探索项。访问次数少的孩子探索项大，所以也会被轮到。',
      '回溯时，路径上每个节点的访问次数都加 1；谁赢了，谁走进来的那些节点加分。',
      '只模拟 10 次或 100 次，随机对局太少，推荐会出错；300 次以上就会选下中。',
    ],
    contrast: {
      course: '课本把蒙特卡洛树搜索分成选择、扩展、模拟、回溯四步，用大量随机对局估计每步棋的好坏。',
      here: '每个节点是一根柱子，高度是访问次数，颜色是胜率；每走一步四个阶段，你能看到柱子长高、颜色变化。',
    },
    takeaway: 'MCTS 不需要把博弈树搜完：靠随机模拟估胜率，再用 UCB 在“走看起来好的”和“试没走过的”之间平衡。',
  },
  createInitialState: createI03State,
  reduce: reduceI03,
  grade: gradeI03,
  autoSolve: autoSolveI03,
  serializeDraft: serializeI03,
  Scene: I03Scene,
  Panel: I03Panel,
  camera: { position: [-0.4, 9, 16.6], target: [-0.9, 2.2, 0] },
  intro: [
    { position: [-9, 6.5, 4], target: [-8.5, 3, -1], durationMs: 2200, caption: '轮到 O。X 已经在中线摆了两个。' },
    { position: [0, 9, 12], target: [0, 3, 0], durationMs: 2400, caption: '右边是一棵搜索树：每根柱子是一步棋，越高说明试得越多。' },
  ],
};

export default I03;
