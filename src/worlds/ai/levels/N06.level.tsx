import type { LevelModule } from '../../../platform/contracts.ts';
import { N06Scene } from '../scenes/N06Scene.tsx';
import { N06Panel } from '../ui/N06Panel.tsx';
import type { N06State } from './neuralLevels.ts';
import { autoSolveN06, createN06State, gradeN06Level, reduceN06, serializeN06, type N06Action } from './N06.runtime.ts';

const N06: LevelModule<N06State, N06Action> = {
  id: 'N06',
  layout: 'stage',
  brief: {
    goal: '打开因果遮罩，让没有一道光束看向后面的词；再找出把代词连到它所指的词的那个注意力头。',
    steps: ['点一个词当查询，看光束打向哪里、各有多亮', '打开因果遮罩，看后面的光束和矩阵右上角消失', '切换两个头，回答代词指的是谁'],
    hints: [
      '注意力权重是 Softmax(Q·K / √d)：每一行加起来是 1，光束越粗权重越大。',
      '生成文字时后面的词还没出现，所以第 i 个词只能看第 0 到 i 个词：遮罩把右上角置 0。',
      '查询选代词「它」，比较两个头里最粗的那道光束。',
    ],
    contrast: {
      course: '第 10 章第 25 页介绍大模型及自回归框架。本关以自注意力实验解释生成时能读到哪些词。',
      here: '每个词是一颗球，查询词向所有词射出光束，粗细就是注意力权重；后面的地毯是整张注意力矩阵。',
    },
    takeaway: '自注意力让每个词按相关程度从其他词取信息；因果遮罩保证生成时不偷看未来；多个头可以各自关注不同的关系。',
  },
  createInitialState: createN06State,
  reduce: reduceN06,
  grade: gradeN06Level,
  autoSolve: autoSolveN06,
  serializeDraft: serializeN06,
  Scene: N06Scene,
  Panel: N06Panel,
  camera: { position: [-3.2, 8.5, 16.5], target: [-2.8, 0.9, -1.5] },
  intro: [
    { position: [-9, 3, 7], target: [-6, 1.2, 1.5], durationMs: 2200, caption: '一句话的每个词是一颗球。' },
    { position: [-3.5, 6, 12], target: [-3.2, 1.5, -1], durationMs: 2400, caption: '选中的词向每个词射出光束：越粗，说明它越关注那个词。' },
  ],
};

export default N06;
