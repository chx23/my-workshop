import type { LevelModule } from '../../../platform/contracts.ts';
import { I01Scene } from '../scenes/I01Scene.tsx';
import { I01Panel } from '../ui/I01Panel.tsx';
import { autoSolveI01, createI01State, gradeI01, reduceI01, serializeI01, type I01Action, type I01State } from './I01.runtime.ts';

const I01: LevelModule<I01State, I01Action> = {
  id: 'I01',
  layout: 'stage',
  brief: {
    goal: '亲手按宽度优先和深度优先的规则展开八数码搜索树，再挑一种策略在 60 个节点内找到最短解。',
    steps: ['宽度优先：每次展开队列最前面的节点', '深度优先：每次展开栈顶，也就是最新生成的第一个孩子', '运行一次完整搜索，看两种树长成什么形状'],
    hints: [
      '队列先进先出：同一层的节点全部展开完，才轮到下一层。',
      '栈后进先出：一路往下钻，钻到深度上限再回头。',
      '起点离目标只有 5 步：宽度优先 58 个节点就能找到；深度优先把上限设成 5 也行，设大了会钻进很深的错路。',
    ],
    contrast: {
      course: '课本画出八数码搜索树，用队列、closed 表和哈希表讲宽度优先，并指出它在大问题上不实用。',
      here: '搜索树在空中一层层长出来：宽度优先是一个越来越宽的圆锥，深度优先是一根往下钻的长枝。',
    },
    takeaway: '宽度优先一定找到最短解但节点数按层爆炸；深度优先省内存，却可能钻进很深的错路，要靠深度上限兜底。',
  },
  createInitialState: createI01State,
  reduce: reduceI01,
  grade: gradeI01,
  autoSolve: autoSolveI01,
  serializeDraft: serializeI01,
  Scene: I01Scene,
  Panel: I01Panel,
  camera: { position: [1, 11.5, 18.5], target: [0.5, 2.0, 0] },
  intro: [
    { position: [2, 7.5, 6], target: [0, 4, 0], durationMs: 2200, caption: '顶上这块是起点棋盘：空格周围的数可以滑进来。' },
    { position: [6, 6, 14], target: [1, 1.5, 0], durationMs: 2400, caption: '每滑一步就长出一个孩子，整棵树会一层层往下长。' },
  ],
};

export default I01;
