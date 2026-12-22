import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { SortingScene } from '../scenes/sorting/SortingScene.tsx';
import { SORTING_CAMERAS, SORTING_KEEPSAKES, SORTING_SETS } from '../scenes/sorting/layout.ts';
import { MergePanel } from '../ui/MergePanel.tsx';
import { createMergeState, gradeMerge, mergeDemo, reduceMerge, serializeMergeDraft, type MergeAction, type MergeState } from './mergeRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [-3.4, 4.4, 8.6], target: [-2.2, 2.0, -0.4], durationMs: 2500, caption: '两份文件各自从小到大排好了。文件只能从头往后读，每次只能拿最前面那一条。' },
  { position: [6.4, 5.4, 9.4], target: [3.2, 1.8, -2.2], durationMs: 2500, caption: '两条带子在这里汇合：每次放小的那条上坡，头顶那条带子就排好了。' },
];

const module: LevelModule<MergeState, MergeAction> = {
  id: 'FS01',
  brief: {
    goal: '把两份排好序的文件并成一份。每次只比最前面的两条，放小的过去；先猜一共要比几次。',
    steps: ['猜这次要比几次，盖章', '比一比最前面两条，把小的拖到滚轮上，直到一份读完', '剩下的不用再比，直接放过去', '扳左边的杆把文件 1 打乱，看并出来还有没有序'],
    hints: [
      '顺序文件只能从头往后读，所以每个文件只需要一个读指针。',
      '比较一次输出一条；某个文件读完后就不用再比了。',
      '这一次要比较 9 次；交错的最坏情况是 m + n − 1 = 10 次。',
    ],
    contrast: {
      course: '课件第 8 章：两个已排序的顺序文件，用两个指针比较当前元素，小的放进合并文件并移动指针；一个序列到尾后，另一个剩余部分直接复制。',
      here: '你就是那个合并循环：放错了，机器不收，并告诉你哪里不对。还能把一份打乱，看合并为什么离不开“先排好序”。',
    },
    takeaway: '两个有序文件只要各读一遍就能合并成一个有序文件：比较一次输出一条，最多 m + n − 1 次比较。',
  },
  layout: 'stage',
  createInitialState: createMergeState,
  reduce: reduceMerge,
  grade: gradeMerge,
  autoSolve: mergeDemo,
  serializeDraft: serializeMergeDraft,
  stageKey: 'archive-sorting',
  set: SORTING_SETS[0],
  keepsakes: SORTING_KEEPSAKES,
  Scene: SortingScene,
  Panel: MergePanel,
  intro: INTRO,
  camera: SORTING_CAMERAS[0],
};

export default module;
