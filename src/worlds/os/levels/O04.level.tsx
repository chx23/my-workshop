import type { LevelModule } from '../../../platform/contracts.ts';
import { ClockScene } from '../scenes/clock/ClockScene.tsx';
import { CLOCK_CAMERAS, CLOCK_CLOSING, CLOCK_KEEPSAKES, CLOCK_SETS } from '../scenes/clock/layout.ts';
import { timetableRelic } from '../scenes/clock/relic.ts';
import { O04Panel } from '../ui/O04Panel.tsx';
import { autoSolveO04, createO04State, gradeO04, reduceO04, serializeO04, type O04Action, type O04State } from './O04.runtime.ts';

const O04: LevelModule<O04State, O04Action> = {
  id: 'O04',
  layout: 'stage',
  brief: {
    goal: '同一批作业交给三种策略。先猜谁让大家等得最短，再开跑，最后亲手算一次。',
    steps: ['看前排的钢棒：棒越长，作业要得越久', '点你猜的那根轴，按「开跑」，数一数每根轴攒了多少等待珠', '第三题自己算：四个作业同时到，短作业优先的平均等待是几格', '算完再把 P1 换成 20 格的长作业，看哪根轴的等待珠多得最厉害（不计分）'],
    hints: [
      '等待时间是在就绪队列里干等的时间。长作业挡在前面，后面的人都得陪着等。',
      '短作业优先不抢占：已经开始的长作业不会被打断。轮转每隔一个时间片就让出 CPU。',
      '第一题短作业优先；第二题时间片轮转；第三题顺序 P4、P1、P3、P2，等待 0、3、9、16，平均 7。',
    ],
    contrast: {
      course: '课件 p50 画出两个进程轮流用时间片，p53 问就绪队列里有好几个进程时“如何选择？”。先来先服务、短作业优先是这里补的拓展。',
      here: '这一关让三种常见策略在同一批作业上赛跑。每段套筒、每颗等待珠都是调度程序现场排出来的。换一批作业，赢家也会换，没有一种策略永远最好。这里没算换人花的时间；真机器上轮转换人最勤，总时间会长一点。',
    },
    takeaway: '作业同时到，先做短的，平均等待最短。短作业晚到，不抢占就帮不上忙，轮转能让它很快插进来。',
  },
  createInitialState: createO04State,
  reduce: reduceO04,
  grade: gradeO04,
  autoSolve: autoSolveO04,
  serializeDraft: serializeO04,
  stageKey: 'clock-loft',
  set: CLOCK_SETS[1],
  keepsakes: CLOCK_KEEPSAKES,
  Scene: ClockScene,
  Panel: O04Panel,
  camera: CLOCK_CAMERAS[1],
  closing: CLOCK_CLOSING,
  relic: timetableRelic,
  intro: [
    { position: [12.4, 4.0, 12.0], target: [13.4, 1.3, 3.4], durationMs: 2400, caption: '还是同一颗 CPU。前排这几根棒是要做的作业，棒多长就要做多久。' },
    { position: [16.6, 6.2, 10.6], target: [16.8, 3.9, 0], durationMs: 2600, caption: '三根轴，三种规矩，同时开工。没轮到的人每等一格，就多攒一颗珠子。' },
  ],
};

export default O04;
