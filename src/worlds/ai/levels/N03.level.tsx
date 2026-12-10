import type { LevelModule } from '../../../platform/contracts.ts';
import { N03Scene } from '../scenes/N03Scene.tsx';
import { N03Panel } from '../ui/N03Panel.tsx';
import { autoSolveN03, createN03State, gradeN03Level, reduceN03, serializeN03, type N03Action, type N03LevelState } from './N03.runtime.ts';

const N03: LevelModule<N03LevelState, N03Action> = {
  id: 'N03',
  layout: 'stage',
  brief: {
    goal: '把 2 → 2 → 1 网络的 6 条连线接好，给两个隐藏神经元和输出选角色，让网络分开异或。',
    steps: ['补全缺的连线', '给 h₁、h₂ 各选一个逻辑门：每个都在地上切一刀', '给输出选「与」或「或」，看曲面怎样弯成异或'],
    hints: [
      '没接上的连线权重就是 0，那个隐藏神经元只看得到一个输入。',
      '异或 = （至少一个为 1）并且（不是两个都为 1）。',
      'h₁ 选「或」，h₂ 选「与非」，输出选「与」。',
    ],
    contrast: {
      course: '课本用多层感知机说明：加一层隐藏层后，网络能表示单个神经元做不到的异或。',
      here: '网络的输出画成一张曲面：每个隐藏神经元在地上切出一条虚线，输出把两刀叠起来，曲面就在两刀之间鼓起一道脊。',
    },
    takeaway: '隐藏层的每个神经元各画一条直线，输出层再组合它们：决策边界从一条直线变成了能弯曲的形状。',
  },
  createInitialState: createN03State,
  reduce: reduceN03,
  grade: gradeN03Level,
  autoSolve: autoSolveN03,
  serializeDraft: serializeN03,
  Scene: N03Scene,
  Panel: N03Panel,
  camera: { position: [-3.2, 11, 17], target: [-2.4, -0.4, 0] },
  intro: [
    { position: [-11, 4, 7], target: [-8, 2, 0], durationMs: 2200, caption: '左边是一个小网络：两个输入，两个隐藏神经元，一个输出。' },
    { position: [-1, 7, 9], target: [-0.5, 1, 0], durationMs: 2200, caption: '右边的曲面是网络对每个输入点给出的输出：越高越接近 1。' },
  ],
};

export default N03;
