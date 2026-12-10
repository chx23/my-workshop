import type { LevelModule } from '../../../platform/contracts.ts';
import { GanttRaceScene } from '../scenes/GanttRaceScene.tsx';
import { O04Panel } from '../ui/O04Panel.tsx';
import { autoSolveO04, createO04State, gradeO04, reduceO04, serializeO04, type O04Action, type O04State } from './O04.runtime.ts';

const O04: LevelModule<O04State, O04Action> = {
  id: 'O04',
  layout: 'stage',
  brief: {
    goal: '预测先来先服务、时间片轮转、短作业优先谁的平均等待最短，开跑验证，再亲手算一次短作业优先。',
    steps: ['看清每个进程何时到、要多久', '选出你认为平均等待最短的算法，按开跑', '在课本例题上算出短作业优先的平均等待'],
    hints: [
      '等待时间是在就绪队列里干等的时间。长作业挡在前面，后面的人都得陪着等。',
      '短作业优先不抢占：已经开始的长作业不会被打断。轮转每隔一个时间片就让出 CPU。',
      '第一题短作业优先；第二题时间片轮转；第三题顺序 P4、P1、P3、P2，等待 0、3、9、16，平均 7。',
    ],
    contrast: {
      course: '课件 p50 介绍调度器按策略从就绪队列挑选进程，时间片到了由定时器中断切换。',
      here: '这一关让三种常见策略在同一批作业上赛跑：每条甘特道、每个等待时间都由离散事件调度器现场算出，答案随作业变化，没有一种算法永远最好。',
    },
    takeaway: '短作业优先能让平均等待最短，但前提是短作业来得及排队；轮转牺牲一点总时间，换来谁都不会等太久。',
  },
  createInitialState: createO04State,
  reduce: reduceO04,
  grade: gradeO04,
  autoSolve: autoSolveO04,
  serializeDraft: serializeO04,
  Scene: GanttRaceScene,
  Panel: O04Panel,
  camera: { position: [2.4, 15.5, 11.5], target: [2.4, -2.6, -1.2] },
  intro: [
    { position: [-6, 4, 6], target: [-3, 0.3, -0.4], durationMs: 2400, caption: '三条赛道，同一批作业，三种调度算法。' },
    { position: [8, 4, 5], target: [6, 0.6, -0.4], durationMs: 2200, caption: '终点的柱子是平均等待时间，越矮越好。' },
  ],
};

export default O04;
