import type { LevelModule } from '../../../platform/contracts.ts';
import { SandboxGanttScene } from '../scenes/SandboxGanttScene.tsx';
import { SOSPanel } from '../ui/SOSPanel.tsx';
import { createSOSState, gradeSOS, reduceSOS, serializeSOS, type SOSAction, type SOSState } from './SOS.runtime.ts';

const SOS: LevelModule<SOSState, SOSAction> = {
  id: 'S-OS',
  layout: 'stage',
  brief: {
    goal: '自己编几个进程，换调度策略、时间片和切换开销，看甘特图和等待时间怎么变。',
    steps: ['改进程的到达时间、运行时间，或者让它中途读一次盘', '切换先来先服务、轮转、短作业优先、最短剩余时间', '拖时间片和切换开销，看利用率'],
    hints: [
      '把一个长作业放在最前面，再比较先来先服务和短作业优先。',
      '轮转的时间片很小、切换开销不为 0 时，红色的切换块会挤满 CPU 道。',
      '让某个进程中途读盘。它读盘时，只要还有别的进程在排队，CPU 就不会闲着；没人排队，利用率就会掉。',
    ],
    takeaway: '没有永远最好的调度算法，只有更适合某种作业组合的选择。',
  },
  createInitialState: createSOSState,
  reduce: reduceSOS,
  grade: gradeSOS,
  autoSolve: () => [],
  serializeDraft: serializeSOS,
  Scene: SandboxGanttScene,
  Panel: SOSPanel,
  camera: { position: [1.4, 12, 9], target: [1.4, -2, -1.6] },
};

export default SOS;
