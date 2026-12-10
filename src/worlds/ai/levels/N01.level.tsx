import type { LevelModule } from '../../../platform/contracts.ts';
import { N01Scene } from '../scenes/N01Scene.tsx';
import { N01Panel } from '../ui/N01Panel.tsx';
import { autoSolveN01, createN01State, gradeN01Level, reduceN01, serializeN01, type N01Action, type N01LevelState } from './N01.runtime.ts';

const N01: LevelModule<N01LevelState, N01Action> = {
  id: 'N01',
  layout: 'stage',
  brief: {
    goal: '调一个神经元的两个权重和偏置，让它分别当与门、或门、与非门；再弄清为什么它当不了异或门。',
    steps: ['选一个门，拖动 w₁、w₂ 和偏置', '看舞台：斜面高出地面的一侧输出 1，金线是分界', '到异或页回答最多能分对几个，再试遍所有组合验证'],
    hints: [
      '神经元算 z = w₁x₁ + w₂x₂ + 偏置，z 大于 0 就输出 1。这条 z = 0 的线把平面切成两半。',
      '与门要求两个 1 加起来才过线：权重都取 1，偏置取 −1.5。或门把偏置放宽到 −0.5。',
      '异或的两个 1 在对角上，两个 0 在另一条对角上，一条直线总会切错一个：最多 3 个。',
    ],
    contrast: {
      course: '课本用 M-P 神经元的加权求和与阈值实现逻辑门，并指出单个神经元无法表示异或。',
      here: '神经元的 z 画成一块斜面插在四个输入点之间：斜面在哪里穿过地面，分界线就在哪里。',
    },
    takeaway: '单个神经元只能用一条直线分开两类点；异或不是线性可分的，要靠多一层神经元。',
  },
  createInitialState: createN01State,
  reduce: reduceN01,
  grade: gradeN01Level,
  autoSolve: autoSolveN01,
  serializeDraft: serializeN01,
  Scene: N01Scene,
  Panel: N01Panel,
  camera: { position: [-2.5, 9.5, 12.5], target: [-2, -0.9, 0.4] },
  intro: [
    { position: [-6, 3, 6], target: [-1.5, 0.3, 0], durationMs: 2200, caption: '地上四个球是输入 (x₁, x₂) 的四种组合，金色的应该输出 1。' },
    { position: [-2, 7, 9], target: [-1.5, 0, 0], durationMs: 2200, caption: '这块斜面是神经元的加权和：高出地面的地方输出 1。' },
  ],
};

export default N01;
