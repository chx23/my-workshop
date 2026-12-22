import type { LevelModule } from '../../../platform/contracts.ts';
import { MarbleScene } from '../scenes/marble/MarbleScene.tsx';
import { MARBLE_CAMERAS, MARBLE_CLOSING, MARBLE_KEEPSAKES, MARBLE_SETS } from '../scenes/marble/layout.ts';
import { netRelic } from '../scenes/marble/relic.ts';
import { N04Panel } from '../ui/N04Panel.tsx';
import { autoSolveN04, createN04State, gradeN04Level, reduceN04, serializeN04, type N04Action, type N04LevelState } from './N04.runtime.ts';

const N04: LevelModule<N04LevelState, N04Action> = {
  id: 'N04',
  layout: 'stage',
  brief: {
    goal: '前面的数都是人拧的。这回让它自己找：先学会滚下山，再练成异或。',
    steps: ['先猜学习率拧到最大会怎样，再拧到最大，一步一步走着看', '换一个合适的学习率，12 步内滚到谷底', '翻到第二张牌，让 17 个数一起往下滚，练到误差低于 0.05'],
    hints: [
      '盆的高低就是误差，球停在哪儿就是现在用的那组数。红箭头指着往下最快的方向。',
      '步子超过 0.55，每一步都会跨过谷底，落到对面更高的地方。',
      '石盆用 0.3 走 6 步；飞出去用 0.6；网用 2，练三次。',
    ],
    contrast: {
      course: '课件第 106 页说“算法会不断自我学习，调整这个加权值”，第 105 页的年表写到反向传播，没有讲怎么调。梯度下降和学习率是拓展。',
      here: '线的粗细是引擎算出的真梯度：误差从输出往回走，哪根线粗，哪根就改得多。',
    },
    takeaway: '误差往回分，每个数朝减少误差的方向挪一小步。步子太小走不到，太大会飞出去。',
  },
  createInitialState: createN04State,
  reduce: reduceN04,
  grade: gradeN04Level,
  autoSolve: autoSolveN04,
  serializeDraft: serializeN04,
  stageKey: 'ai-marble',
  set: MARBLE_SETS[3],
  keepsakes: MARBLE_KEEPSAKES,
  closing: MARBLE_CLOSING,
  relic: netRelic,
  Scene: MarbleScene,
  Panel: N04Panel,
  camera: MARBLE_CAMERAS[3],
  intro: [
    { position: [72.6, 4.6, 6.4], target: [75.6, 1.6, 0], durationMs: 2200, caption: '石盆的高低就是误差。球停在盆壁上，说明现在错得不少。' },
    { position: [75.4, 8.4, 8.2], target: [76.4, 0.9, 0.2], durationMs: 2400, caption: '每走一步，它都朝最陡的下坡滚。步子多大由你定。' },
  ],
};

export default N04;
