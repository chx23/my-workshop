import type { LevelModule } from '../../../platform/contracts.ts';
import { GardenScene } from '../scenes/garden/GardenScene.tsx';
import { GARDEN_CAMERA, GARDEN_KEEPSAKES, GARDEN_SET } from '../scenes/garden/layout.ts';
import { I02Panel } from '../ui/I02Panel.tsx';
import { autoSolveI02, createI02State, gradeI02, reduceI02, serializeI02, type I02Action, type I02State } from './I02.runtime.ts';

const I02: LevelModule<I02State, I02Action> = {
  id: 'I02',
  layout: 'stage',
  brief: {
    goal: '先估一估每个局面离终点还差几格，再让搜索照着估计走：用尽量少的局面，解开一道 11 步的难题。',
    steps: ['给三个拼图打分：每块离家横几格、竖几格，全加起来，这个数叫曼哈顿距离', '难题先盲搜一次，记住它展开了多少个', '先猜最省要翻看多少个局面，再看着估计搜；把估计弄坏试试，最后换回最省的搜法'],
    hints: [
      '点一块棋子，它回家要走的格子就铺出来了。空格不算。',
      '只看估计的搜法叫贪心，快，可能绕远；把走过的步数也加上，就是 A*。要的是 11 步，展开不超过 30 个局面。',
      '课件例子 152/48_/763 是 7 分。难题选「数格子」「加上走过的」「照实估」。',
    ],
    contrast: {
      course: '课件给局面估分：每块离家几格，全加起来；每次展开分数最小的叶子，搜索树就小得多。“曼哈顿距离”这个名字和 A* 是拓展。',
      here: '灰的是盲搜那棵树，亮的是看着估计长出来的，同一个局面站在同一个位置。还能把估计放大三倍，或者全量错地方，看它怎么走偏。',
    },
    takeaway: '估计不高估，A* 就既省力又不绕远；估计乱给，它会绕远路，甚至比盲搜还慢。',
  },
  createInitialState: createI02State,
  reduce: reduceI02,
  grade: gradeI02,
  autoSolve: autoSolveI02,
  serializeDraft: serializeI02,
  stageKey: 'ai-garden',
  set: GARDEN_SET,
  keepsakes: GARDEN_KEEPSAKES,
  Scene: GardenScene,
  Panel: I02Panel,
  camera: GARDEN_CAMERA,
  intro: [
    { position: [-3.2, 4.4, 11.2], target: [-3.6, 0.9, 4], durationMs: 2300, caption: '每块离自己的家还有几格？全部加起来，就是一个估计。' },
    { position: [-0.4, 5.4, 12.5], target: [-1.9, 3.8, -1], durationMs: 2400, caption: '灰色是上一幕铺满的那棵树。有了估计，不用再全看一遍。' },
  ],
};

export default I02;
