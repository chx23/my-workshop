import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { ArrayScene } from '../scenes/ArrayScene.tsx';
import { ArrayPanel } from '../ui/ArrayPanel.tsx';
import { arrayDemo, createArrayState, gradeArray, reduceArray, serializeArrayDraft, type ArrayAction, type ArrayState } from './arrayRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [0, 4.2, 6.5], target: [0, 3.6, 0], durationMs: 2200, caption: '我们心里的数组是一张表：4 行 5 列。' },
  { position: [0, 1.6, 7.5], target: [0, 1.0, 0.5], durationMs: 2200, caption: '可内存只有一长条格子。表格必须一格格排进去。' },
];

const module: LevelModule<ArrayState, ArrayAction> = {
  id: 'DS01',
  brief: {
    goal: '用行优先和列优先的地址公式算出元素地址，再看二维数组展开成一维内存来验证。',
    steps: ['点舞台上的 A[3,4]，想想它前面排着多少个元素', '预测行优先和列优先时它的地址，确认后播放展开', '反过来：地址 117 里放的是哪个元素'],
    hints: [
      '行优先时，第 i 行前面有 i − 1 整行，每行 c 个元素。',
      '行优先：x + c(i − 1) + (j − 1)；列优先把行列互换：x + r(j − 1) + (i − 1)。',
      '113、114，地址 117 是 A[4,3]。',
    ],
    contrast: {
      course: '课件第 7 章：4 × 5 数组按行优先存放，第 i 行第 j 列的地址 = x + (c × (i − 1)) + (j − 1)。',
      here: '同一个数组可以一行一行排，也可以一列一列排；你能看着每一格落进内存，并比较两种排法的地址。',
    },
    takeaway: '内存是一维的；二维数组靠“前面有几整行（列），再加本行（列）前面几个”换算成地址。',
  },
  layout: 'stage',
  createInitialState: createArrayState,
  reduce: reduceArray,
  grade: gradeArray,
  autoSolve: arrayDemo,
  serializeDraft: serializeArrayDraft,
  Scene: ArrayScene,
  Panel: ArrayPanel,
  intro: INTRO,
  camera: { position: [2.0, 2.6, 13.5], target: [2.0, 1.4, 0] },
};

export default module;
