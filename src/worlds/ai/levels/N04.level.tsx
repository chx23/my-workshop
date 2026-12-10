import type { LevelModule } from '../../../platform/contracts.ts';
import { N04Scene } from '../scenes/N04Scene.tsx';
import { N04Panel } from '../ui/N04Panel.tsx';
import { autoSolveN04, createN04State, gradeN04Level, reduceN04, serializeN04, type N04Action, type N04LevelState } from './N04.runtime.ts';

const N04: LevelModule<N04LevelState, N04Action> = {
  id: 'N04',
  layout: 'stage',
  brief: {
    goal: '用学习率控制小球下山：12 步内滚到谷底，也亲眼看它冲出碗；再用同样的规则训练一个真网络学会异或。',
    steps: ['调学习率，一步一步走，看小球的落点', '找到一个让小球越弹越高、飞出碗外的学习率', '切到第二题，选学习率训练网络，看损失曲线和网络的回答'],
    hints: [
      '每一步的位移是 η × 梯度：η 太小要走很多步，η 太大会跨过谷底。',
      '这个碗的稳定上限约是 0.55：超过它，每一步都落到对面更高的地方。',
      '下山用 η = 0.3 走 6 步；飞出用 0.6；网络选学习率 2 训练三次。',
    ],
    contrast: {
      course: '课本说明神经网络用梯度下降和反向传播调整权重，让损失越来越小。',
      here: '损失画成一个真正的碗，小球就是当前的参数：你能看到学习率太小时爬得慢，太大时来回弹跳直到飞出去。',
    },
    takeaway: '梯度指向上坡最陡的方向，沿反方向走就能降低损失；学习率太小收敛慢，太大会发散。',
  },
  createInitialState: createN04State,
  reduce: reduceN04,
  grade: gradeN04Level,
  autoSolve: autoSolveN04,
  serializeDraft: serializeN04,
  Scene: N04Scene,
  Panel: N04Panel,
  camera: { position: [-4.5, 14.5, 15.5], target: [-3.6, -0.4, -0.4] },
  intro: [
    { position: [-9, 4, 6], target: [-5.5, 3.5, -3.5], durationMs: 2200, caption: '小球停在碗壁上：它的位置就是直线的斜率和截距，高度是损失。' },
    { position: [-5, 9, 11], target: [-2.6, 0.8, 0], durationMs: 2400, caption: '碗底那条直线拟合得最好。每一步，小球都朝最陡的下坡走。' },
  ],
};

export default N04;
