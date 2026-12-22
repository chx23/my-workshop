import type { LevelModule } from '../../../platform/contracts.ts';
import { SandboxScene } from '../scenes/SandboxScene.tsx';
import { HALL_SETS } from '../scenes/hall/layout.ts';
import { SandboxPanel } from '../ui/SandboxPanel.tsx';
import { createSandboxState, gradeSandbox, reduceSandbox, sandboxDemo, serializeSandboxDraft, type SandboxAction, type SandboxState } from './sandboxRuntime.ts';

const module: LevelModule<SandboxState, SandboxAction> = {
  id: 'S-ALGO',
  brief: {
    goal: '自己选算法、自己给数据，逐步回放顺序查找、二分查找和插入排序。',
    steps: ['选一个算法', '输入最多 16 个数（查找还要给目标）', '逐步回放，留意比较次数'],
    hints: [
      '试试同一组数据，顺序查找和二分查找分别要比较几次。',
      '插入排序遇到已经排好的数据只比较 n − 1 次，倒序数据最多 n(n − 1)/2 次。',
      '沙盒没有标准答案：把回放播到底就算完成。',
    ],
    takeaway: '算法的快慢要看它做了多少步，而步数取决于数据本身和数据的多少。',
  },
  layout: 'stage',
  createInitialState: createSandboxState,
  reduce: reduceSandbox,
  grade: gradeSandbox,
  autoSolve: sandboxDemo,
  serializeDraft: serializeSandboxDraft,
  Scene: SandboxScene,
  Panel: SandboxPanel,
  stageKey: 'archive-hall-sandbox',
  set: HALL_SETS[1],
  camera: { position: [26.9, 6.8, 13.4], target: [26.9, 1.55, 0.4] },
};

export default module;
