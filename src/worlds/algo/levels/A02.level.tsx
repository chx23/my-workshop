import type { IntroShot, LevelModule } from '../../../platform/contracts.ts';
import { HallScene } from '../scenes/hall/HallScene.tsx';
import { HALL_CAMERAS, HALL_KEEPSAKES, HALL_SETS, PLACES } from '../scenes/hall/layout.ts';
import { SearchPanel } from '../ui/SearchPanel.tsx';
import { WORST_WORDS, createSearchState, gradeSearch, reduceSearch, searchDemo, serializeSearchDraft, type SearchAction, type SearchState } from './searchRuntime.ts';

const X = PLACES[1];
const INTRO: readonly IntroShot[] = [
  // the cabinets between two places: nothing pale stands behind the caption
  { position: [X - 11.5, 5.6, 3.2], target: [X - 11.5, 5.0, 0], durationMs: 2400, caption: '一整排抽屉，3 万张学生卡片，按学号从小到大排好。' },
  { position: [X + 0.6, 4.4, 15.5], target: [X + 0.6, 3.6, 0], durationMs: 2600, caption: '一张张找，平均要看 15000 张。二分查找（课件叫「折半查找」）每次只看正中间那张。' },
];

const module: LevelModule<SearchState, SearchAction> = {
  id: 'A02',
  brief: {
    goal: '用二分查找（课件叫「折半查找」）在 3 万张排好序的卡片里亲手找到目标学号，再预测它比顺序查找快多少。',
    steps: ['先用八张卡片练手：一张张翻，再从中间翻，看各翻几张', '长抽屉里有 3 万张。比一比中间那张和要找的学号，把不可能的一半推出去；一样就点那张卡片', '找到以后答桌上三题，盖章后看一张张找要翻到哪里', '再把练手的卡片打乱，从中间翻，看会漏掉谁'],
    hints: [
      '每次只和剩下部分正中间的那张比，比完扔掉不可能的一半。',
      '30000 一直除以 2（舍去小数）到剩 1 张，数一数除了几次，再加上最后那 1 张也要比的一次；顺序查找要看的张数就是这张卡片排在第几。',
      `${WORST_WORDS}；顺序查找要看的张数等于找到时显示的“第几张”；15 × 10 毫秒 = 0.15 秒。`,
    ],
    contrast: {
      course: '课件第 4 章：3 万条记录，每次比较 10 毫秒，顺序查找平均 15000 次约 2.5 分钟，折半查找最多 15 次约 0.15 秒。教材第 11 版第 5 章还要求列表先排好序。',
      here: '每一次折半都是你亲手把半抽屉卡片推出去；中间项取法和课件例题一致（偶数个时取后半段第一个）。',
    },
    takeaway: '有序的数据可以每次扔掉一半：30000 张最多比较 15 次，这就是 O(log n) 和 O(n) 的差距。',
  },
  layout: 'stage',
  createInitialState: createSearchState,
  reduce: reduceSearch,
  grade: gradeSearch,
  autoSolve: searchDemo,
  serializeDraft: serializeSearchDraft,
  stageKey: 'archive-hall',
  set: HALL_SETS[1],
  keepsakes: HALL_KEEPSAKES,
  Scene: HallScene,
  Panel: SearchPanel,
  intro: INTRO,
  // three-quarter view so the wall of drawers has depth and is not a flat chart
  camera: HALL_CAMERAS[1],
};

export default module;
