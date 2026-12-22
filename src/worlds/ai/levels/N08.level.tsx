import type { LevelModule } from '../../../platform/contracts.ts';
import { TowerScene } from '../scenes/tower/TowerScene.tsx';
import { TOWER_CAMERAS, TOWER_CLOSING, TOWER_KEEPSAKES, TOWER_SETS } from '../scenes/tower/layout.ts';
import { sentenceRelic } from '../scenes/tower/relic.ts';
import { N08Panel } from '../ui/N08Panel.tsx';
import { autoSolveN08, createN08State, gradeN08Level, reduceN08, serializeN08, type N08Action, type N08LevelState } from './N08.runtime.ts';

const N08: LevelModule<N08LevelState, N08Action> = {
  id: 'N08',
  layout: 'stage',
  brief: {
    goal: '后面接什么词？拧温度阀，看管子高低怎么变，再伸手取下一个词。',
    steps: ['开头用「Transformer 通过 注意力 预测」。温度拧到 1.1 以上取一个；拿掉重来，拧到 0 再取一个', '接上两个词，每次管子都重新长', '翻到第二张牌：亮着的是开头那句的最后一个词，点出它最关注谁'],
    hints: [
      '管子越高，这个词越可能接在后面。灰管子被 Top-K 或 Top-P 挡掉了，取不下来。',
      '温度高，矮管子也长起来，每次可能接出不同的话；温度 0 只剩最高的一根。',
      '第二张牌选「2 层 1 头」，最粗的线连到哪个词，就点哪个。',
    ],
    contrast: {
      course: '课件没有讲大模型怎样续写，第 25 页只列了 DeepSeek 几个版本的发布。这一关是拓展：一个词一个词地接，温度管随机程度。',
      here: '管子的高低是一个真的小模型算出来的。它只有 6464 个数，读过的句子很少，换个没读过的开头就接不通；大模型用的是同一个办法。',
    },
    takeaway: '续写就是一次次猜下一个词。温度定的是敢不敢选不那么可能的词，不会让它更懂。',
  },
  createInitialState: createN08State,
  reduce: reduceN08,
  grade: gradeN08Level,
  autoSolve: autoSolveN08,
  serializeDraft: serializeN08,
  stageKey: 'ai-tower',
  set: TOWER_SETS[3],
  keepsakes: TOWER_KEEPSAKES,
  closing: TOWER_CLOSING,
  relic: sentenceRelic,
  Scene: TowerScene,
  Panel: N08Panel,
  camera: TOWER_CAMERAS[3],
  intro: [
    { position: [74.2, 3.6, 9.4], target: [76.6, 0.8, 2.2], durationMs: 2200, caption: '这句话走到最后一站。后面空着一个座位。' },
    { position: [80.2, 5.6, 11.4], target: [76.4, 2.4, -2.4], durationMs: 2400, caption: '每根管子是一个可能的词，高低就是它的把握。' },
  ],
};

export default N08;
