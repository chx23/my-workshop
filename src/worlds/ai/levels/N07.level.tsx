import type { LevelModule } from '../../../platform/contracts.ts';
import { TowerScene } from '../scenes/tower/TowerScene.tsx';
import { TOWER_CAMERAS, TOWER_KEEPSAKES, TOWER_SETS } from '../scenes/tower/layout.ts';
import { N07Panel } from '../ui/N07Panel.tsx';
import { LEFT_AFTER_SIX, autoSolveN07, createN07State, gradeN07Level, reduceN07, serializeN07, type N07Action, type N07LevelState } from './N07.runtime.ts';

const N07: LevelModule<N07LevelState, N07Action> = {
  id: 'N07',
  layout: 'stage',
  brief: {
    goal: '把一层 Transformer 接好，看同一个词的 16 个数怎样一站一站被改写。',
    steps: ['从铜球拉线到下一站，缺的都接上；点一下线可以拆掉', '再接两条绕过去的旁路，把原来的数加回来', '先猜叠六层以后，哪一摞还留着原来那个词的痕迹，再按下去量'],
    hints: [
      '每个托盘上的 16 根针，是「注意力」这个词走到那一站时的样子。没有线进来，针就是平的。',
      '顺序是：归一化、注意力、相加、归一化、前馈、相加。旁路从「输入」和第一次相加出发。',
      '缺三根：前馈网络接相加 2，输入接相加 1，相加 1 接相加 2。',
    ],
    contrast: {
      course: '课件没有讲 Transformer。第 108 页画了多层网络，第 117 页提到残差网络的名字，这里的旁路就是残差。这一关是拓展。',
      here: `接错一根，右边的牌子就说出和真正的一层差多少。旁路不是装饰：有它，叠六层以后和原来的词还像 ${LEFT_AFTER_SIX.with}；没有它，只剩 ${LEFT_AFTER_SIX.without}。`,
    },
    takeaway: '一层先看别的词，再自己想一遍，每次都把原来的加回去，所以能叠很多层。',
  },
  createInitialState: createN07State,
  reduce: reduceN07,
  grade: gradeN07Level,
  autoSolve: autoSolveN07,
  serializeDraft: serializeN07,
  stageKey: 'ai-tower',
  set: TOWER_SETS[2],
  keepsakes: TOWER_KEEPSAKES,
  Scene: TowerScene,
  Panel: N07Panel,
  camera: TOWER_CAMERAS[2],
  intro: [
    { position: [46.6, 4.6, 8.0], target: [48.4, 0.6, -0.8], durationMs: 2300, caption: '还是这句话。跟着「注意力」这个词走一遍，看它的 16 个数。' },
    { position: [56.4, 6.4, 10.4], target: [55.0, 0.6, -0.4], durationMs: 2300, caption: '每一站都改写它一点。线没接上，后面就是平的。' },
  ],
};

export default N07;
