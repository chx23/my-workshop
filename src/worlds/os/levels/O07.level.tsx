import type { LevelModule } from '../../../platform/contracts.ts';
import { DiningScene } from '../scenes/DiningScene.tsx';
import { O07Panel } from '../ui/O07Panel.tsx';
import { autoSolveO07, createO07State, gradeO07, reduceO07, serializeO07, type O07Action, type O07State } from './O07.runtime.ts';

const O07: LevelModule<O07State, O07Action> = {
  id: 'O07',
  layout: 'stage',
  brief: {
    goal: '亲手把五位哲学家排进死锁，看清循环等待，再挑一种引擎证明不会死锁的拿叉子规矩。',
    steps: ['点哲学家（或按钮）让他走一步，直到所有人都卡住', '在第二小题挑一种新规矩', '看引擎穷举所有交错后的结论，也可以自己试试能不能卡住他们'],
    hints: [
      '死锁要四个条件同时成立：互斥、占有并等待、不可抢占、循环等待。这里最容易打破的是循环等待。',
      '如果每人都先拿左手的，五个人各拿一把就围成了一圈。让至少一个人的顺序和别人反过来，圈就合不上。',
      '第一题依次点 P0、P1、P2、P3、P4；第二题选“按编号拿”或“服务员限座”。“各拿右手边”只是把圈反了个方向。',
    ],
    contrast: {
      course: '课件 p61–62 讲死锁的条件与处理，p76 给出哲学家就餐问题。',
      here: '五位哲学家是可单步执行的小程序；舞台上的红色虚线和红环就是资源分配图里的请求边和环，策略是否安全由引擎穷举全部交错来判定。',
    },
    takeaway: '死锁来自循环等待；给资源编号、按顺序申请，或限制同时竞争的人数，都能让环合不上。',
  },
  createInitialState: createO07State,
  reduce: reduceO07,
  grade: gradeO07,
  autoSolve: autoSolveO07,
  serializeDraft: serializeO07,
  Scene: DiningScene,
  Panel: O07Panel,
  camera: { position: [2.4, 17.5, 10.5], target: [2.4, -4.4, -2.9] },
  intro: [
    { position: [0, 7, 5], target: [0, 0.2, -1.2], durationMs: 2600, caption: '圆桌边坐着五位哲学家，每两人之间放一把叉子。' },
    { position: [3, 3.5, 2.5], target: [0, 0.4, -1.6], durationMs: 2400, caption: '要拿到左右两把才能吃。点一位哲学家，他就做下一步。' },
  ],
};

export default O07;
