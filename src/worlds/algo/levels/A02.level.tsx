import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { BookshelfScene } from '../scenes/BookshelfScene.tsx';
import { SearchPanel } from '../ui/SearchPanel.tsx';
import { createSearchState, gradeSearch, reduceSearch, searchDemo, serializeSearchDraft, type SearchAction, type SearchState } from './searchRuntime.ts';

const INTRO: readonly IntroShot[] = [
  { position: [-3.4, 5.6, 3.2], target: [-3.4, 5.4, 0], durationMs: 2400, caption: '一面墙，3 万条学生记录，按学号从小到大排好。' },
  { position: [0.6, 4.4, 15.5], target: [0.6, 3.6, 0], durationMs: 2600, caption: '从头一条条找，平均要看 15000 条。二分查找每次只看正中间那一本。' },
];

const module: LevelModule<SearchState, SearchAction> = {
  id: 'A02',
  brief: {
    goal: '用二分查找在 3 万条有序记录里亲手找到目标学号，再预测它比顺序查找快多少。',
    steps: ['看金色的中间那本：目标比它小选「在前半段」，比它大选「在后半段」，相等选「就是它」', '找到后，预测二分查找最多比较几次', '预测顺序查找要看多少条，确认后看扫描线从头爬到这本书', '算出二分查找最坏要多少秒'],
    hints: [
      '每次只和剩下部分正中间的那条比，比完扔掉不可能的一半。',
      '30000 一直除以 2 到剩 1 条为止，数一数除了几次；顺序查找要看的条数就是这本书排在第几。',
      '最多比较 15 次；顺序查找要看的条数等于找到时显示的“第几本”；15 × 10 毫秒 = 0.15 秒。',
    ],
    contrast: {
      course: '课件第 4 章：3 万条记录，每次比较 10 毫秒，顺序查找平均 15000 次约 2.5 分钟，折半查找最多 15 次约 0.15 秒；前提是列表有序。',
      here: '你亲手做每一次折半，看着整面书墙一半一半地暗下去；中间项取法和课件例题一致（偶数个时取后半段第一个）。',
    },
    takeaway: '有序的数据可以每次扔掉一半：30000 条只要 15 次比较，这就是 O(log n) 和 O(n) 的差距。',
  },
  layout: 'stage',
  createInitialState: createSearchState,
  reduce: reduceSearch,
  grade: gradeSearch,
  autoSolve: searchDemo,
  serializeDraft: serializeSearchDraft,
  Scene: BookshelfScene,
  Panel: SearchPanel,
  intro: INTRO,
  // three-quarter view so the wall reads as a shelf with depth, not a flat chart
  camera: { position: [-8, 6.05, 17.5], target: [2.1, 2.6, 0] },
};

export default module;
