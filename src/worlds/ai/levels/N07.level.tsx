import type { LevelModule } from '../../../platform/contracts.ts';
import { N07Scene } from '../scenes/N07Scene.tsx';
import { N07Panel } from '../ui/N07Panel.tsx';
import type { N07State } from './neuralLevels.ts';
import { autoSolveN07, createN07State, gradeN07Level, reduceN07, serializeN07, type N07Action } from './N07.runtime.ts';

const N07: LevelModule<N07State, N07Action> = {
  id: 'N07',
  layout: 'stage',
  brief: {
    goal: '把一层 Transformer 的 9 条连线接对，包括两条残差旁路；再比较叠 6 层时有无残差的差别。',
    steps: ['看塔：从下往上依次是层归一化、注意力、相加、层归一化、前馈网络、相加', '接上缺的连线，拆掉多余的捷径', '点「叠 6 层比一比」，看残差留下了多少输入'],
    hints: [
      '每个子层都先做层归一化，再进注意力或前馈网络，最后把子层的输入加回来。',
      '两条残差旁路：输入 → 相加 1，相加 1 → 相加 2。',
      '多余的线是「输入 → 多头注意力」这类跳过层归一化的捷径，拆掉它们。',
    ],
    contrast: {
      course: '第 10 章第 108 页展示多层神经网络的连接。本关进一步搭建 Transformer 层和残差旁路。',
      here: '一层 Transformer 搭成一座塔，残差旁路是从侧面绕过去的金色弧线；接好后由引擎算出的结果逐位对比。',
    },
    takeaway: '每个子层只学“在输入上加多少修改”，残差把原输入直接送到后面：层叠得再深，信息也不会被冲掉。',
  },
  createInitialState: createN07State,
  reduce: reduceN07,
  grade: gradeN07Level,
  autoSolve: autoSolveN07,
  serializeDraft: serializeN07,
  Scene: N07Scene,
  Panel: N07Panel,
  camera: { position: [-3.5, 8, 22], target: [-2.6, 2.6, 0] },
  intro: [
    { position: [-9, 2.5, 7], target: [-6, 1.5, 0], durationMs: 2200, caption: '这是一层 Transformer，数据从最下面的输入往上走。' },
    { position: [-3, 7, 14], target: [-2.6, 3.6, 0], durationMs: 2200, caption: '侧面的弧线是残差旁路：它把输入原样加到后面。' },
  ],
};

export default N07;
