import type { LevelModule } from '../../../platform/contracts.ts';
import { TapesScene } from '../scenes/TapesScene.tsx';
import { MergePanel } from '../ui/MergePanel.tsx';
import { createMergeState, gradeMerge, mergeDemo, reduceMerge, serializeMergeDraft, type MergeAction, type MergeState } from './mergeRuntime.ts';

const module: LevelModule<MergeState, MergeAction> = {
  id: 'FS01',
  brief: {
    goal: '亲手执行一趟合并：每次把两个读头下较小的那条记录写进输出文件，并预测比较次数。',
    steps: ['先预测这次合并要比较几次并确认', '每一步比较两个金色的当前记录，取小的那个文件', '一个文件读完后，把另一个剩下的直接抄过去'],
    hints: [
      '顺序文件只能从头往后读，所以每个文件只需要一个读指针。',
      '比较一次输出一条；某个文件读完后就不用再比了。',
      '这一次要比较 9 次；交错的最坏情况是 m + n − 1 = 10 次。',
    ],
    contrast: {
      course: '课件第 8 章：两个已排序的顺序文件，用两个指针比较当前元素，小的放进合并文件并移动指针；一个序列到尾后，另一个剩余部分直接复制。',
      here: '你就是那个合并循环：每一步都由引擎的合并过程检查，选错会提示是哪里不对。',
    },
    takeaway: '两个有序文件只要各读一遍就能合并成一个有序文件：比较一次输出一条，最多 m + n − 1 次比较。',
  },
  layout: 'stage',
  createInitialState: createMergeState,
  reduce: reduceMerge,
  grade: gradeMerge,
  autoSolve: mergeDemo,
  serializeDraft: serializeMergeDraft,
  Scene: TapesScene,
  Panel: MergePanel,
  camera: { position: [1.6, 8.2, 9.6], target: [1.6, -0.2, 0.9] },
};

export default module;
