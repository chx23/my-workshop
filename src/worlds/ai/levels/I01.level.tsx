import type { LevelModule } from '../../../platform/contracts.ts';
import { GardenScene } from '../scenes/garden/GardenScene.tsx';
import { GARDEN_CAMERA, GARDEN_KEEPSAKES, GARDEN_SET } from '../scenes/garden/layout.ts';
import { I01Panel } from '../ui/I01Panel.tsx';
import { autoSolveI01, createI01State, gradeI01, reduceI01, serializeI01, type I01Action, type I01State } from './I01.runtime.ts';

const I01: LevelModule<I01State, I01Action> = {
  id: 'I01',
  layout: 'stage',
  brief: {
    goal: '推动真的滑块，看每一种走法怎样长成一棵树；再挑一种搜法，展开不超过 60 个局面就找到最短解。',
    steps: ['宽度优先：先来的先展开，一层看完再看下一层', '深度优先：刚长出来的先展开，一条路走到底再回头', '让它自己搜一遍，数一数展开了多少个局面'],
    hints: [
      '点树上的牌子就是展开它；推前面的滑块也行，推到一个新局面，等于把那个局面的走法全试了一遍。',
      '宽度优先像排队，每次取最早来的；深度优先像一叠纸，每次取最上面那张。',
      '起点离目标 5 步。宽度优先展开 58 个就能找到；深度优先限到 5 层也行，限得太深会钻进一条长长的错路。',
    ],
    contrast: {
      course: '课件画出八数码的搜索树，用队列、closed 表和哈希表讲宽度优先，并指出题目一大它就不实用。',
      here: '同一棵树长在墙上的铜盘里，每条圆弧是一步。看过的局面按余数丢进桶里，再碰到同一个就能认出来。',
    },
    takeaway: '宽度优先一定找到最短解，可局面一层比一层多；深度优先省地方，却可能钻进很深的错路，要限制深度。',
  },
  createInitialState: createI01State,
  reduce: reduceI01,
  grade: gradeI01,
  autoSolve: autoSolveI01,
  serializeDraft: serializeI01,
  stageKey: 'ai-garden',
  set: GARDEN_SET,
  keepsakes: GARDEN_KEEPSAKES,
  Scene: GardenScene,
  Panel: I01Panel,
  camera: GARDEN_CAMERA,
  intro: [
    { position: [-1.4, 4.6, 10.4], target: [-1.9, 1.2, 3.6], durationMs: 2400, caption: '推一下，空格旁边的数就滑过去。目标是把 1 到 8 排整齐。' },
    { position: [-0.6, 5.0, 11.5], target: [-1.9, 4.0, -1], durationMs: 2600, caption: '每一种推法长出一根枝，墙上的铜盘记下所有走过的局面。' },
  ],
};

export default I01;
