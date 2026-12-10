import type { LevelModule } from '../../../platform/contracts.ts';
import { STHEORYScene } from '../scenes/STHEORYScene.tsx';
import { STHEORYPanel } from '../ui/STHEORYPanel.tsx';
import { createSandboxState, gradeSandbox, reduceSandbox, serializeSandbox, type SandboxAction, type SandboxState } from './STHEORY.runtime.ts';

const STHEORY: LevelModule<SandboxState, SandboxAction> = {
  id: 'S-THEORY',
  layout: 'workspace',
  brief: {
    goal: '自由设计状态表和纸带，看你的图灵机一步一步怎么走。',
    steps: ['选一个预设，或者从空白表开始', '改纸带内容和读写头起点', '点格子写规则，单步或连续运行'],
    hints: [
      '每条规则只看两件事：当前状态和读到的符号。没有规则可用时机器会卡住。',
      'X 和 Y 可以当记号用：比如把处理过的 0 改成 X，回头再找下一个。',
      '试试只用一个状态让读写头一直右移：机器永远不停，这就是停机问题要面对的情形。',
    ],
    takeaway: '图灵机只有纸带、读写头和一张状态表，却能做任何算法能做的事。',
  },
  createInitialState: createSandboxState,
  reduce: reduceSandbox,
  grade: gradeSandbox,
  autoSolve: () => [],
  serializeDraft: serializeSandbox,
  Scene: STHEORYScene,
  Panel: STHEORYPanel,
  camera: { position: [0, 2.6, 17.5], target: [0, -0.4, 0] },
};

export default STHEORY;
