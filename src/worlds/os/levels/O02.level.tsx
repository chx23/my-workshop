import type { LevelModule } from '../../../platform/contracts.ts';
import { PC_CAMERAS, PC_CLOSING, PC_KEEPSAKES, PC_SET } from '../scenes/pc/layout.ts';
import { PcScene } from '../scenes/pc/PcScene.tsx';
import { processRelic } from '../scenes/pc/relic.ts';
import { O02Panel } from '../ui/O02Panel.tsx';
import { autoSolveO02, createO02State, gradeO02, reduceO02, serializeO02, type O02Action, type O02State } from './O02.runtime.ts';

const O02: LevelModule<O02State, O02Action> = {
  id: 'O02',
  layout: 'stage',
  brief: {
    goal: '系统起来了，程序一个个启动。每发生一件事，就把那个进程推到它该去的地方，直到三个都退出。',
    steps: ['读屏幕上发生的事', '抓起对应的机器人，放到新的位置；也可以先点它，再点位置', '走得通的路会在电路板上亮出来。走不通的也试一次，看它为什么被弹回'],
    hints: [
      '运行中的进程只有一个，就是 CPU 上那个。等待的进程等到数据后不能插队上 CPU。',
      '创建 → 就绪；CPU 空了 → 挑一个就绪的去运行；要读盘 → 运行到等待；读完 → 等待回就绪；时间片完 → 运行回就绪；做完 → 退出。',
      '按顺序：P1、P2 进就绪；P1 运行；P1 等待；P2 运行；P3 进就绪；P2 回就绪；P1 回就绪；之后轮流让就绪的进程运行再退出。',
    ],
    contrast: {
      course: '课件 p58 画出就绪、运行、等待三种状态和它们之间的箭头。p50 把选人上 CPU 的事分给两个部件：调度程序（Scheduler）登记进程、排队，分派程序（Dispatcher）把时间片发给选中的进程。这里合称调度器。',
      here: '这一关的转换由状态机引擎逐条检查：等待 → 运行、就绪 → 等待这类课件图上没有的箭头会被直接拒绝，并告诉你为什么。课件还提到更急的进程会把运行中的换下来，进程也可能被别的进程结束，这一关没有演这两种。',
    },
    takeaway: '进程在就绪、运行、等待之间来回走；只有调度器能把就绪的进程送上 CPU，等到事件的进程要先回到就绪队列。',
  },
  createInitialState: createO02State,
  reduce: reduceO02,
  grade: gradeO02,
  autoSolve: autoSolveO02,
  serializeDraft: serializeO02,
  stageKey: 'open-pc',
  set: PC_SET,
  keepsakes: PC_KEEPSAKES,
  Scene: PcScene,
  Panel: O02Panel,
  camera: PC_CAMERAS[1],
  closing: PC_CLOSING,
  relic: processRelic,
  intro: [
    { position: [-6.2, 4.4, 12.4], target: [-4.0, 0.7, 4.2], durationMs: 2400, caption: '每个机器人是一个进程：一个正在内存里活动的程序。' },
    { position: [4.2, 4.8, 11.6], target: [2.0, 0.6, 3.2], durationMs: 2400, caption: '处理器只有一颗，上面一次只站得下一个。' },
  ],
};

export default O02;
