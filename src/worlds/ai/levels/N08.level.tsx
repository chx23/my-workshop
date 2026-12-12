import type { LevelModule } from '../../../platform/contracts.ts';
import { N08Scene } from '../scenes/N08Scene.tsx';
import { N08Panel } from '../ui/N08Panel.tsx';
import { autoSolveN08, createN08State, gradeN08Level, reduceN08, serializeN08, type N08Action, type N08LevelState } from './N08.runtime.ts';

const N08: LevelModule<N08LevelState, N08Action> = {
  id: 'N08',
  layout: 'stage',
  brief: {
    goal: '让一个真实的 2 层 Transformer 逐词生成：温度 0 和高温各生成一次，至少接出两个词，再读出最后一个提示词在看谁。',
    steps: ['调温度、Top-K、Top-P，看顶上的柱子怎样变化', '温度 0 生成一次，温度 1.1 以上再生成一次，共接出至少两个词', '第二题选一层一个头，找最粗的光束'],
    hints: [
      '温度越低，高的柱子越高；温度 0 永远挑最高的。温度越高，柱子越平，矮的也可能被抽到。',
      'Top-K 只保留最高的 K 根柱子，Top-P 保留累计概率到 P 为止的柱子；灰色是被剪掉的。',
      '先温度 1.3、Top-K 5 生成一次，清掉，再温度 0 连按两次；第二题看第 2 层第 1 个头。',
    ],
    contrast: {
      course: '第 10 章第 25 页介绍大模型的发展。本关用小型模型演示如何根据前文逐词采样。',
      here: '提示词从底部升过两层 Transformer，顶上是下一个词的概率柱：调温度能看到柱子被拉高或摊平，点一次就接上一个词。',
    },
    takeaway: '语言模型每步只算一个概率分布；温度和 Top-K、Top-P 决定怎样从中挑词，把挑出的词接回去再算，就生成了一段话。',
  },
  createInitialState: createN08State,
  reduce: reduceN08,
  grade: gradeN08Level,
  autoSolve: autoSolveN08,
  serializeDraft: serializeN08,
  Scene: N08Scene,
  Panel: N08Panel,
  camera: { position: [-3.4, 6.2, 20.6], target: [-3.2, 1.9, 0] },
  intro: [
    { position: [-8, 2, 8], target: [-4, 1, 0], durationMs: 2200, caption: '底下一排是提示词，每个词是一颗球。' },
    { position: [-3.4, 7, 15], target: [-3.2, 4, 0], durationMs: 2400, caption: '它们穿过两层 Transformer，顶上的柱子是下一个词的概率。' },
  ],
};

export default N08;
