import type { LevelModule } from '../../../platform/contracts.ts';
import { ProcessScene } from '../scenes/ProcessScene.tsx';
import { O02Panel } from '../ui/O02Panel.tsx';
import { autoSolveO02, createO02State, gradeO02, reduceO02, serializeO02, type O02Action, type O02State } from './O02.runtime.ts';

const O02: LevelModule<O02State, O02Action> = {
  id: 'O02',
  layout: 'stage',
  brief: {
    goal: '当一回调度器：每发生一件事，就让对应的进程做一次正确的状态转换，直到三个进程都退出。',
    steps: ['读上方的事件', '选出这件事涉及的进程', '把它移到正确的新状态；不合法的转换会被拒绝'],
    hints: [
      '运行中的进程只有一个，就是 CPU 上那个。等待的进程等到数据后不能插队上 CPU。',
      '新建 → 就绪；CPU 空了 → 挑一个就绪的去运行；要读盘 → 运行到等待；读完 → 等待回就绪；时间片完 → 运行回就绪；做完 → 退出。',
      '按顺序：P1、P2 进就绪；P1 运行；P1 等待；P2 运行；P3 进就绪；P2 回就绪；P1 回就绪；之后轮流让就绪的进程运行再退出。',
    ],
    contrast: {
      course: '课件 p58 的三状态模型：就绪、运行、等待，加上创建与退出；转换有被调度、时间片完、等待事件、事件发生、结束。',
      here: '这一关的转换由状态机引擎逐条检查：等待 → 运行、就绪 → 等待这类课本上没有的箭头会被直接拒绝，并告诉你为什么。',
    },
    takeaway: '进程在就绪、运行、等待之间来回走；只有调度器能把就绪的进程送上 CPU，等到事件的进程要先回到就绪队列。',
  },
  createInitialState: createO02State,
  reduce: reduceO02,
  grade: gradeO02,
  autoSolve: autoSolveO02,
  serializeDraft: serializeO02,
  Scene: ProcessScene,
  Panel: O02Panel,
  camera: { position: [2.4, 17, 14], target: [2.4, -3.4, -1.6] },
  intro: [
    { position: [-6, 4, 5], target: [-3, 0.4, -1], durationMs: 2400, caption: '每个小球是一个进程。新进程从左边的「创建」出生，进入就绪队列。' },
    { position: [4, 4, 6], target: [1.5, 0.3, 1], durationMs: 2400, caption: '只有一个 CPU：「运行」区一次只能站一个进程；要等磁盘的去下面的「等待」区。' },
  ],
};

export default O02;
