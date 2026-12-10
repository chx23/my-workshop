import type { LevelModule } from '../../../platform/contracts.ts';
import { I02Scene } from '../scenes/I02Scene.tsx';
import { I02Panel } from '../ui/I02Panel.tsx';
import { autoSolveI02, createI02State, gradeI02, reduceI02, serializeI02, type I02Action, type I02State } from './I02.runtime.ts';

const I02: LevelModule<I02State, I02Action> = {
  id: 'I02',
  layout: 'stage',
  brief: {
    goal: '先用曼哈顿距离给三个状态打分，再在 30 个节点内找到一道 11 步难题的最短解。',
    steps: ['给三个棋盘各算一个曼哈顿距离', '跑一次不用启发的 BFS，看它要展开多少个节点', '换启发函数和排队依据，直到 30 个节点内找到 11 步解'],
    hints: [
      '每块只算自己：目标在第几行第几列，现在在第几行第几列，差的格数相加。空格不算。',
      '贪心只看 h，跑得快但可能绕远路；A* 看 g + h，把已经走的步数也算进去。',
      '课本例子 152/48_/763 的 h 是 7。第二题选「曼哈顿距离」加「g + h（A*）」。',
    ],
    contrast: {
      course: '课本用曼哈顿距离作启发值，每次展开 h 最小的叶子，搜索树比宽度优先小得多。',
      here: '两棵树并排长出来：左边 BFS 是一大团，右边带启发的只有细细一枝，节点按 h 从冷到暖着色。',
    },
    takeaway: '好的启发函数让搜索朝目标走；A* 用 g + h 且 h 从不高估时，既省节点又保证最短。',
  },
  createInitialState: createI02State,
  reduce: reduceI02,
  grade: gradeI02,
  autoSolve: autoSolveI02,
  serializeDraft: serializeI02,
  Scene: I02Scene,
  Panel: I02Panel,
  camera: { position: [-1.5, 8.5, 16], target: [-1.5, 1.4, 0] },
  intro: [
    { position: [-2, 6, 8], target: [-1, 1, 0], durationMs: 2200, caption: '每个棋盘离目标有多远？把每块要走的格数加起来就是一个估计。' },
    { position: [0, 9, 14], target: [-1, 1.5, 0], durationMs: 2200, caption: '有了这个估计，搜索就能先看最像目标的那个状态。' },
  ],
};

export default I02;
