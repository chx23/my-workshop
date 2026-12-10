import type { LevelModule } from '../../../platform/contracts.ts';
import { BucketsScene } from '../scenes/BucketsScene.tsx';
import { HashPanel } from '../ui/HashPanel.tsx';
import { createHashState, gradeHash, hashDemo, reduceHash, serializeHashDraft, type HashAction, type HashState } from './hashRuntime.ts';

const module: LevelModule<HashState, HashAction> = {
  id: 'FS02',
  brief: {
    goal: '用除余法把关键字分进 40 个桶和 41 个桶，预测冲突次数，再看桶一个个装满。',
    steps: ['预测 40 个桶时的冲突次数，确认后播放', '换成 41 个桶，预测 54 的桶号和冲突次数，再播放', '估算均匀哈希下前 8 条记录都不冲突的概率'],
    hints: [
      '桶号就是余数。注意这些关键字大多是 5 的倍数。',
      '40 是 5 的倍数，所以 5 的倍数除以 40 的余数也都是 5 的倍数，只能落进 8 个桶；质数 41 没有这个问题。',
      '40 个桶 3 次，54 → 13，41 个桶 1 次，概率约 0.482。',
    ],
    contrast: {
      course: '课件第 8 章：除余法分 40 个桶时 14、54、94 都进 14 号桶，5 的倍数会扎堆；改用质数 41 个桶更均匀；41 个桶放 8 条记录不冲突的概率只有 0.482。',
      here: '同样的关键字你可以在 40 和 41 个桶之间切换，亲眼看到 5 的倍数排成梳子形，再被质数打散。',
    },
    takeaway: '除余法的桶数最好取质数；即使哈希很均匀，记录不多时冲突也很可能发生，所以必须准备好处理冲突。',
  },
  layout: 'stage',
  createInitialState: createHashState,
  reduce: reduceHash,
  grade: gradeHash,
  autoSolve: hashDemo,
  serializeDraft: serializeHashDraft,
  Scene: BucketsScene,
  Panel: HashPanel,
  camera: { position: [2.2, 9.8, 11.2], target: [2.2, -0.4, 1.7] },
};

export default module;
