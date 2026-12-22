import type { LevelModule } from '../../../platform/contracts.ts';
import { MarbleScene } from '../scenes/marble/MarbleScene.tsx';
import { MARBLE_CAMERAS, MARBLE_KEEPSAKES, MARBLE_SETS } from '../scenes/marble/layout.ts';
import { N03Panel } from '../ui/N03Panel.tsx';
import { autoSolveN03, createN03State, gradeN03Level, reduceN03, serializeN03, type N03Action, type N03LevelState } from './N03.runtime.ts';

const N03: LevelModule<N03LevelState, N03Action> = {
  id: 'N03',
  layout: 'stage',
  brief: {
    goal: '先猜两刀够不够，再接好线，拧旋钮，把四颗球分对。',
    steps: ['从铜球拉线到对面的铜球，缺的都补上；点一下线可以拆掉', '拧两个旋钮，选每一刀怎么切', '拧最后一个旋钮，选怎么把两刀合起来，让四颗球全对'],
    hints: [
      '线没接上，那个神经元就听不见这个开关。',
      '一刀把「都不亮」切出去，另一刀把「都亮」切出去，剩下中间那条就是异或。',
      '第一刀选「或」，第二刀选「与非」，合起来选「与」。',
    ],
    contrast: {
      course: '课件第 105 页的年表写着：多层感知机能解决一条直线分不开的问题。教材图 11.18 也用多一层神经元算出异或，不过权重和这里不同。这里拆成“或”和“与非”，再用“与”合起来。',
      here: '第一关的玻璃在板上立了两块，中间夹出一条金色的脊，正好托住两颗金球。',
    },
    takeaway: '多一层神经元，就多几刀。几刀合起来，就能圈出一刀分不出的地方。',
  },
  createInitialState: createN03State,
  reduce: reduceN03,
  grade: gradeN03Level,
  autoSolve: autoSolveN03,
  serializeDraft: serializeN03,
  stageKey: 'ai-marble',
  set: MARBLE_SETS[2],
  keepsakes: MARBLE_KEEPSAKES,
  Scene: MarbleScene,
  Panel: N03Panel,
  camera: MARBLE_CAMERAS[2],
  intro: [
    { position: [46.0, 5.2, 9.4], target: [47.8, 0.6, 0.4], durationMs: 2300, caption: '一刀分不开异或。左边有两个神经元，每个能切一刀。' },
    { position: [54.6, 5.2, 9.6], target: [55.6, 0.8, 0.4], durationMs: 2300, caption: '第三个只听前两个的。板子是它们一起算出来的。' },
  ],
};

export default N03;
